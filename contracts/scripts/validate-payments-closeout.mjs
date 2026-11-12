import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractsRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractsRoot, "schemas");
const fixturePath = join(contractsRoot, "fixtures", "payments-closeout.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/payments-closeout-fixture/v1";
const phaseSchemaId = "https://blueprint-authority.local/contracts/payments-closeout/v1";

function json(path) { return JSON.parse(readFileSync(path, "utf8")); }

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((entry) => entry.endsWith(".json")).sort()) ajv.addSchema(json(join(schemaDirectory, name)));
  return ajv;
}

function sameScope(left, right) {
  return left.projectId === right.projectId && left.companyId === right.companyId && left.contractId === right.contractId;
}

function sameProjectContract(left, right) {
  return left?.projectId === right?.projectId && left?.contractId === right?.contractId;
}

function sameEvidence(left, right) {
  return left.fileVersionId === right.fileVersionId && left.fileId === right.fileId && left.objectVersionId === right.objectVersionId &&
    left.checksumSha256 === right.checksumSha256 && sameScope(left.scope, right.scope) &&
    left.owningBusinessVersion.recordType === right.owningBusinessVersion.recordType &&
    left.owningBusinessVersion.recordId === right.owningBusinessVersion.recordId &&
    left.owningBusinessVersion.businessVersion === right.owningBusinessVersion.businessVersion;
}

function sameVersion(left, right) {
  return Boolean(left && right) && left.recordType === right.recordType && left.recordId === right.recordId && left.businessVersion === right.businessVersion;
}

function targetFor(fixture, commandType, requestedRef) {
  const ipc = fixture.foreign.ipc;
  if (commandType.startsWith("ipc.")) return { ref: { recordType: "ipc-version", recordId: ipc.id, businessVersion: ipc.version }, contractId: ipc.contractId, concurrencyVersion: ipc.concurrencyVersion };
  const type = commandType.startsWith("final-account.") ? "final-account-version" : commandType === "retention.release" ? "retention-release" : "penalty-event";
  return fixture.foreign.otherTargets.find((target) => target.ref.recordType === type && target.ref.recordId === requestedRef?.recordId);
}

function hasCurrentRole(fixture, scenario, target, role) {
  const contract = fixture.foreign.contracts.find((item) => item.id === target?.contractId);
  if (!contract) return false;
  const project = fixture.foreign.projects.find((item) => item.id === contract.projectId);
  if (!project || project.ownerCompanyId !== contract.ownerCompanyId) return false;
  const user = fixture.foreign.users.find((item) => item.id === scenario.input.actorId);
  if (!user || user.status !== "Active") return false;
  const appointments = fixture.foreign.executionAppointments.filter((item) => item.projectId === contract.projectId && item.contractId === contract.id && item.active);
  if ((role === "ExecutionConsultantQs" || role === "ResidentEngineer") && appointments.length !== 1) return false;
  const expectedCompany = role.startsWith("Contractor") ? contract.contractorCompanyId :
    role === "ExecutionConsultantQs" || role === "ResidentEngineer" ?
      appointments[0].consultantCompanyId :
      project.ownerCompanyId;
  if (!expectedCompany) return false;
  return fixture.foreign.grants.some((grant) => grant.actorId === scenario.input.actorId && grant.role === role && grant.active &&
    grant.companyId === user.companyId && grant.companyId === expectedCompany && !scenario.facts.revokedGrantIds?.includes(grant.id) && grant.assignmentActive &&
    grant.phase === "Payment" && sameProjectContract(grant.scope, { projectId: contract.projectId, contractId: contract.id }));
}

function sourceEvidence(fixture, evidence) {
  return evidence && fixture.evidence.some((known) => sameEvidence(known, evidence));
}

function acceptedSiteHandoff(fixture, scenario, contract) {
  const source = scenario.facts.sources?.ir;
  const decision = source?.gradeDecision;
  const quantity = source?.acceptedQuantity;
  const consumption = scenario.facts.sources?.consumption;
  const input = scenario.input;
  const scope = { projectId: contract?.projectId, contractId: contract?.id };
  const appointments = fixture.foreign.executionAppointments.filter((item) => item.projectId === contract?.projectId && item.contractId === contract?.id && item.active);
  if (!source || !decision || !quantity || !contract ||
    appointments.length !== 1 ||
    source.contractId !== contract.id || source.contractorCompanyId !== contract.contractorCompanyId ||
    !sameProjectContract(source.scope, scope) || source.scope.companyId !== contract.contractorCompanyId ||
    !sameVersion(input.irVersion, source.ref) || source.ref.recordType !== "inspection-request" ||
    !sameVersion(input.operativeDecisionRef, source.result?.operativeDecisionRef) ||
    !sameVersion(input.acceptedQuantityRef, source.result?.acceptedQuantityRef) ||
    !sameVersion(decision.ref, source.result?.operativeDecisionRef) || decision.ref.recordType !== "inspection-grade" ||
    !sameVersion(decision.irRef, source.ref) || !sameVersion(decision.acceptedQuantityRef, quantity.ref) ||
    !sameVersion(decision.drawingRef, source.drawingRef) ||
    !sameVersion(quantity.ref, source.result?.acceptedQuantityRef) || quantity.ref.recordType !== "accepted-quantity" ||
    !sameVersion(quantity.irRef, source.ref) || !sameVersion(quantity.decisionRef, decision.ref) ||
    !sameProjectContract(decision.scope, scope) || !sameProjectContract(quantity.scope, scope) ||
    decision.scope.companyId !== contract.contractorCompanyId || quantity.scope.companyId !== contract.contractorCompanyId ||
    quantity.contractId !== contract.id || source.workItemRef !== quantity.workItemRef ||
    input.workItemRef !== quantity.workItemRef || input.unit !== quantity.unit ||
    !["A", "B"].includes(decision.grade) ||
    decision.outcomeState !== (decision.grade === "B" ? "accepted-with-conditions" : "accepted") ||
    JSON.stringify(source.result?.warnings) !== JSON.stringify(decision.warnings) ||
    (decision.grade === "B" ? decision.conditions.length === 0 : decision.conditions.length !== 0) ||
    !decision.conditions.every((item) => item.description && item.responsibleCompanyId && item.status === "open") ||
    !sameVersion(consumption?.acceptedQuantityRef, quantity.ref) ||
    !Number.isFinite(consumption?.consumedQuantity) || consumption.consumedQuantity < 0 ||
    consumption.consumedQuantity > quantity.verifiedQuantity ||
    !Number.isFinite(input.claimedQuantity) || input.claimedQuantity <= 0 ||
    input.claimedQuantity > quantity.verifiedQuantity - consumption.consumedQuantity) return false;
  const evidence = decision.evidenceRefs;
  if (evidence.length < 2 || new Set(evidence.map((ref) => ref.fileVersionId)).size !== evidence.length || input.evidenceRefs.length !== evidence.length ||
    !evidence.every((ref, index) => sourceEvidence(fixture, ref) && sameEvidence(input.evidenceRefs[index], ref) && sameProjectContract(ref.scope, scope))) return false;
  const drawing = evidence.filter((ref) => sameVersion(ref.owningBusinessVersion, decision.drawingRef) && ref.scope.companyId === contract.contractorCompanyId);
  const inspection = evidence.filter((ref) => ref.owningBusinessVersion.recordType === "inspection-evidence" &&
    ref.scope.companyId === appointments[0].consultantCompanyId &&
    source.inspectionEvidence.some((link) => sameVersion(link.irRef, source.ref) && sameEvidence(link.evidence, ref)));
  return drawing.length >= 1 && inspection.length >= 1 && drawing.length + inspection.length === evidence.length &&
    source.inspectionEvidence.length === inspection.length &&
    source.inspectionEvidence.every((link) => sameVersion(link.irRef, source.ref) && inspection.some((ref) => sameEvidence(link.evidence, ref)));
}

function validTransfer(fixture, transfer, target, previous) {
  const contract = fixture.foreign.contracts.find((item) => item.id === fixture.foreign.ipc.contractId);
  return transfer?.verified === true && Number.isFinite(transfer.amount) && transfer.amount > 0 &&
    Number.isSafeInteger(transfer.amountMinor) && transfer.amountMinor === Math.round(transfer.amount * 100) &&
    transfer.currency === fixture.foreign.ipc.currency &&
    sameVersion(transfer.ipcRef, target) && sourceEvidence(fixture, transfer.evidenceRef) &&
    sameVersion(transfer.evidenceRef.owningBusinessVersion, target) &&
    contract && sameProjectContract(transfer.evidenceRef.scope, { projectId: contract.projectId, contractId: contract.id }) &&
    transfer.reference && transfer.transferredAt &&
    !previous.some((item) => item.reference === transfer.reference || item.id === transfer.id);
}

function paymentTotal(fixture, scenario) {
  const s = scenario.facts.sources;
  const target = scenario.input.target;
  const previous = s?.priorTransfers ?? [];
  if (!Array.isArray(previous) || previous.some((item, index) => !validTransfer(fixture, item, target, previous.slice(0, index)))) return undefined;
  return previous.reduce((sum, item) => sum + item.amount, 0) + s.transfer.amount;
}

function completionReady(fixture, s) {
  const certificate = s?.completion;
  return completionEffective(fixture, s) && Date.parse(s.serverTime) >= Date.parse(certificate.dlpEndsAt) &&
    certificate.requiredDefectsOpen === false;
}

function completionEffective(fixture, s) {
  const certificate = s?.completion;
  const contract = fixture.foreign.contracts.find((item) => item.id === fixture.foreign.ipc.contractId);
  const scope = { projectId: contract?.projectId, contractId: contract?.id };
  const reGrant = fixture.foreign.grants.some((grant) => grant.actorId === certificate?.reIssuerId && grant.role === "ResidentEngineer" && sameProjectContract(grant.scope, scope));
  const ceoGrant = fixture.foreign.grants.some((grant) => grant.actorId === certificate?.ceoSignerId && grant.role === "OwnerCeo" && grant.companyId === contract?.ownerCompanyId && sameProjectContract(grant.scope, scope));
  return sameVersion(certificate?.reIssuedRef, certificate?.ceoCountersignedRef) && reGrant && ceoGrant &&
    certificate.reIssuerId !== certificate.ceoSignerId;
}

function signedFinalVersion(fixture, s, target, ceoId) {
  const signatures = s?.finalAccount?.signatures ?? [];
  const ceo = signatures.find((item) => item.role === "OwnerCeo" && item.actorId === ceoId && sameVersion(item.ref, target));
  const director = signatures.find((item) => item.role === "ContractorDirector" && sameVersion(item.ref, target));
  const contract = fixture.foreign.contracts.find((item) => item.id === fixture.foreign.ipc.contractId);
  const scope = { projectId: contract?.projectId, contractId: contract?.id };
  const directorUser = fixture.foreign.users.find((user) => user.id === director?.actorId && user.status === "Active");
  const ceoUser = fixture.foreign.users.find((user) => user.id === ceoId && user.status === "Active");
  const directorGrant = fixture.foreign.grants.find((grant) => grant.actorId === director?.actorId && grant.role === "ContractorDirector" && grant.active && grant.assignmentActive && grant.phase === "Payment" && sameProjectContract(grant.scope, scope) && grant.companyId === directorUser?.companyId);
  const ceoGrant = fixture.foreign.grants.find((grant) => grant.actorId === ceoId && grant.role === "OwnerCeo" && grant.active && grant.assignmentActive && grant.phase === "Payment" && sameProjectContract(grant.scope, scope) && grant.companyId === ceoUser?.companyId);
  return Boolean(ceo && director && directorGrant && ceoGrant && director.actorId !== ceoId &&
    directorGrant.companyId === contract?.contractorCompanyId && ceoGrant.companyId === contract?.ownerCompanyId);
}

function deriveOutcome(fixture, scenario) {
  const facts = scenario.facts;
  const sources = facts.sources;
  const target = targetFor(fixture, scenario.input.commandType, scenario.input.target);
  if (!target || !sameVersion(scenario.input.target, target.ref) || !sameVersion(scenario.input.businessVersion, scenario.input.target) ||
    !scenario.input.evidenceRefs.every((evidence) => sourceEvidence(fixture, evidence)) ||
    scenario.input.expectedConcurrencyVersion !== target.concurrencyVersion) return "denied";
  const completed = fixture.completedCommands.find((item) => facts.completedCommandIds?.includes(item.commandId) && item.retryKey === scenario.input.retryKey);
  // Current permission is rechecked before a private historic result is disclosed.
  const role = {
    "ipc.submit": "ContractorDocumentController", "ipc.qs-certify": "ExecutionConsultantQs", "ipc.re-certify": "ResidentEngineer",
    "ipc.owner-approve": "OwnerCeo", "ipc.payment-record": "OwnerFinance", "ipc.receipt-confirm": "ContractorDocumentController", "retention.release": "OwnerFinance",
    "final-account.agree": "OwnerCeo", "final-account.complete": "OwnerCeo", "penalty.reserve": "OwnerCeo",
  }[scenario.input.commandType];
  const financeApprover = scenario.input.commandType === "ipc.owner-approve" && hasCurrentRole(fixture, scenario, target, "OwnerFinance") &&
    fixture.foreign.grants.some((grant) => grant.actorId === scenario.input.actorId && grant.role === "OwnerFinance" && grant.capabilities?.includes("ipc.owner-approve"));
  if (!role || (!hasCurrentRole(fixture, scenario, target, role) && !financeApprover)) return "denied";
  if (completed) return completed.fingerprint === scenario.input.fingerprint && completed.commandType === scenario.input.commandType &&
    completed.actorId === scenario.input.actorId && sameVersion(completed.target, scenario.input.target) ? "historical-result" : "conflict";
  const ipc = fixture.foreign.ipc;
  const operativeContract = fixture.foreign.contracts.find((item) => item.id === ipc.contractId);
  switch (scenario.input.commandType) {
    case "ipc.submit":
      return acceptedSiteHandoff(fixture, scenario, operativeContract) &&
        (!sources.vo || (sources.vo.reScopeApproved && sources.vo.ownerValueApproved && sources.vo.sameVersion && sources.vo.irSupported)) &&
        (!sources.advance || (sources.advance.requestedRecovery >= 0 && sources.advance.remainingBefore >= 0)) ? "committed" : "denied";
    case "ipc.qs-certify":
      return sources?.submitted?.locked === true && sameVersion(sources.submitted.ref, scenario.input.target) &&
        scenario.input.qsQuantity >= 0 && scenario.input.qsQuantity <= sources.submitted.quantity &&
        (scenario.input.qsQuantity === sources.submitted.quantity || Boolean(scenario.input.reductionReason)) ? "committed" : "denied";
    case "ipc.re-certify":
      return sources?.qsDecision?.status === "QsCertified" && sameVersion(sources.qsDecision.ref, scenario.input.target) &&
        sources.qsDecision.actorId !== scenario.input.actorId && Boolean(sources.serverTime) ? "committed" : "denied";
    case "ipc.owner-approve":
      {
        const payableFields = [scenario.input.approvedPayableMinor, scenario.input.approvedPayableCurrency, scenario.input.approvedPayableEvidenceFileVersionId];
        const hasPayable = payableFields.some((value) => value !== undefined);
        const payableEvidence = fixture.evidence.find((item) => item.fileVersionId === scenario.input.approvedPayableEvidenceFileVersionId);
        const payableEvidenceKind = fixture.evidenceKinds.find((item) => item.fileVersionId === scenario.input.approvedPayableEvidenceFileVersionId)?.kind;
        const payableIsValid = !hasPayable || (
          Number.isSafeInteger(scenario.input.approvedPayableMinor) &&
          scenario.input.approvedPayableMinor === Math.round(ipc.approvedPayable * 100) &&
          scenario.input.approvedPayableCurrency === ipc.currency &&
          payableEvidence !== undefined && sameVersion(payableEvidence.owningBusinessVersion, scenario.input.target) &&
          payableEvidenceKind === "ipc-approved-payable" &&
          sameProjectContract(payableEvidence.scope, { projectId: operativeContract?.projectId, contractId: operativeContract?.id })
        );
        return payableIsValid && sources?.qsDecision?.status === "QsCertified" && sources?.reDecision?.status === "ReCertified" &&
        sameVersion(sources.qsDecision.ref, scenario.input.target) && sameVersion(sources.reDecision.ref, scenario.input.target) &&
        new Set([sources.qsDecision.actorId, sources.reDecision.actorId, scenario.input.actorId]).size === 3 ? "committed" : "denied";
      }
    case "ipc.payment-record":
      return sources?.ownerDecision?.status === "OwnerApproved" && Boolean(sources.transfer) && sameVersion(sources.ownerDecision.ref, scenario.input.target) &&
        sources.ownerDecision.approvedPayable === ipc.approvedPayable && scenario.input.transferId === sources.transfer?.id &&
        scenario.input.transferReference === sources.transfer.reference && scenario.input.amountMinor === sources.transfer.amountMinor &&
        scenario.input.currency === ipc.currency && scenario.input.transferredAt === sources.transfer.transferredAt &&
        scenario.input.evidenceRefs.length === 1 && sameEvidence(scenario.input.evidenceRefs[0], sources.transfer.evidenceRef) &&
        validTransfer(fixture, sources.transfer, scenario.input.target, sources.priorTransfers ?? []) &&
        paymentTotal(fixture, scenario) <= sources.ownerDecision.approvedPayable ? "committed" : "denied";
    case "ipc.receipt-confirm":
      return sources?.receipt?.paymentEventId && scenario.input.paymentEventId === sources.receipt.paymentEventId &&
        sameVersion(sources.receipt.ipcRef, scenario.input.target) &&
        sources.receipt.paymentVerified === true && sources.receipt.alreadyConfirmed === false && Boolean(sources.serverTime) ? "committed" : "denied";
    case "retention.release":
      return sources.retention?.alreadyReleased === false &&
        (sources.retention.portion === "First" ? completionEffective(fixture, sources) : sources.retention.portion === "Final" ? completionReady(fixture, sources) : false) ? "committed" : "denied";
    case "final-account.agree":
      return completionReady(fixture, sources) && sameVersion(sources.finalAccount?.ref, scenario.input.target) &&
        signedFinalVersion(fixture, sources, scenario.input.target, scenario.input.actorId) &&
        sources.finalAccount?.status !== "Disputed" ? "committed" : "denied";
    case "final-account.complete":
      return completionReady(fixture, sources) && sources.finalAccount?.status === "Agreed" && sameVersion(sources.finalAccount.ref, scenario.input.target) &&
        signedFinalVersion(fixture, sources, scenario.input.target, scenario.input.actorId) &&
        sources.finalAccount?.amountDue === 0 && sources.finalAccount?.verifiedSettlement === true ? "committed" : "denied";
    case "penalty.reserve":
      return sources?.penalty?.liableParty === "Contractor" && sources.penalty.status === "OwnerApproved" &&
        sources.penalty.contractId === ipc.contractId && !sources.penalty.reservedIpcRef &&
        sources?.ownerDecision?.status === "OwnerApproved" && sameVersion(sources.ownerDecision.ref, { recordType: "ipc-version", recordId: ipc.id, businessVersion: ipc.version }) ? "committed" : "denied";
    default: return "denied";
  }
}

function derivedPaymentStatus(fixture, scenario, outcome) {
  if (scenario.input.commandType !== "ipc.payment-record" || outcome !== "committed") return undefined;
  const total = paymentTotal(fixture, scenario);
  return total === fixture.foreign.ipc.approvedPayable ? "Paid" : total > 0 ? "PartiallyPaid" : "Unpaid";
}

function derivedPenaltyState(scenario, outcome) {
  if (scenario.input.commandType !== "penalty.reserve") return undefined;
  const penalty = scenario.facts.sources?.penalty;
  if (penalty?.liableParty !== "Contractor") return "Excluded";
  if (penalty.status === "Reserved") return "Reserved";
  if (penalty.status === "Applied") return "Applied";
  return penalty.status === "OwnerApproved" && outcome === "committed" ? "Reserved" : "Excluded";
}

function paymentPenaltyStates(scenario, paymentStatus) {
  const states = {};
  for (const penalty of scenario.facts.sources?.penalties ?? []) {
    const reservedHere = penalty.status === "Reserved" && sameVersion(penalty.reservedIpcRef, scenario.input.target);
    states[penalty.id] = penalty.liableParty === "Contractor" && reservedHere ?
      paymentStatus === "Paid" ? "Applied" : "Reserved" : "Excluded";
  }
  return states;
}

function checkEvent(fixture, event, index) {
  const errors = [];
  const target = targetFor(fixture, event.payload.transition, event.source);
  const contract = fixture.foreign.contracts.find((item) => item.id === target?.contractId);
  const expectedScope = contract && { projectId: contract.projectId, companyId: contract.ownerCompanyId, contractId: contract.id };
  if (event.producer.name !== "payments-closeout" || event.producer.version !== "1.0.0") errors.push(`events/${index}: foreign producer`);
  if (!target || !sameVersion(event.source, target.ref)) errors.push(`events/${index}: source record type or exact version is invalid`);
  if (!expectedScope || !sameScope(event.scope, expectedScope)) errors.push(`events/${index}: source scope is invalid`);
  if (!fixture.foreign.grants.some((grant) => grant.actorId === event.attribution.actorId && grant.role === event.attribution.roleReference && grant.companyId === event.attribution.organisationId) ||
    !fixture.foreign.users.some((user) => user.id === event.attribution.actorId && user.companyId === event.attribution.organisationId))
    errors.push(`events/${index}: attribution does not match the supplied actor audit record`);
  if (event.payload.kind !== "workflow-transition") errors.push(`events/${index}: transition is outside phase contract`);
  if (!sameVersion(event.payload.result, event.source)) errors.push(`events/${index}: result differs from source`);
  if (Date.parse(event.recordedAt) < Date.parse(event.occurredAt)) errors.push(`events/${index}: recorded time precedes occurrence`);
  for (const evidence of event.payload.evidenceRefs) if (!fixture.evidence.some((known) => sameEvidence(known, evidence)) ||
    !sameProjectContract(evidence.scope, event.scope)) errors.push(`events/${index}: evidence is not immutable in-scope source evidence`);
  return errors;
}

function checkFixture(fixture) {
  const errors = [];
  for (const entry of fixture.foreign.consultantFeeLedger ?? []) {
    const source = fixture.scenarios.find((item) => item.facts.sources?.penalty?.id === entry.penaltyId)?.facts.sources.penalty;
    if (!source || source.liableParty !== "ExecutionConsultant" || source.status !== "OwnerApproved" || entry.contractId !== source.contractId ||
      entry.approvedAmount !== source.approvedAmount || !entry.adjustmentRef)
      errors.push(`consultantFeeLedger/${entry.penaltyId}: fee adjustment must link an approved Consultant event and remain outside Contractor deductions`);
  }
  const eventIds = new Set();
  const eventById = new Map();
  for (const [index, event] of fixture.events.entries()) {
    if (eventIds.has(event.eventId)) errors.push(`events/${index}: duplicate event id`);
    eventIds.add(event.eventId);
    eventById.set(event.eventId, event);
    errors.push(...checkEvent(fixture, event, index));
  }
  const requiredCriteria = ["BA-F01 AC2", "BA-F02 AC2", "BA-F05 AC3", "BA-F07 AC2", "BA-F08 AC2", "BA-F08 AC3", "BA-F09 AC1", "BA-F09 AC2", "BA-F09 AC3", "BA-F14 AC3", "BA-F14 AC5", "BA-PEN08 AC1", "BA-PEN08 AC2"];
  for (const criterion of requiredCriteria) if (!fixture.provenance.sourceCriteria.includes(criterion)) errors.push(`provenance/sourceCriteria: missing ${criterion}`);
  for (const decision of ["DEC-05", "DEC-08", "DEC-10", "DEC-11", "DEC-15", "DEC-21"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance/decisions: missing ${decision}`);
  for (const scenario of fixture.scenarios) {
    const outcome = deriveOutcome(fixture, scenario);
    if (scenario.expected.outcome !== outcome) errors.push(`${scenario.id}: derived outcome is ${outcome}`);
    const eventIdsExpected = scenario.expected.eventIds;
    if (["denied", "conflict"].includes(outcome) && eventIdsExpected.length) errors.push(`${scenario.id}: denied/conflicting command cannot emit an event`);
    if (outcome === "committed" && eventIdsExpected.length !== 1) errors.push(`${scenario.id}: committed command requires one bound event`);
    if (outcome === "committed" && !scenario.expected.resultId) errors.push(`${scenario.id}: committed command requires one result identity`);
    for (const eventId of eventIdsExpected) if (!eventIds.has(eventId)) errors.push(`${scenario.id}: expected event is unknown`);
    for (const eventId of eventIdsExpected) {
      const event = eventById.get(eventId);
      if (!event) continue;
      const original = outcome === "historical-result" ? fixture.completedCommands.find((item) => item.retryKey === scenario.input.retryKey) : undefined;
      if (event.payload.transition !== scenario.input.commandType || !sameVersion(event.source, scenario.input.target) ||
        event.attribution.actorId !== scenario.input.actorId || event.causationId !== (original?.commandId ?? scenario.input.commandId))
        errors.push(`${scenario.id}: event action, source, actor or command does not match`);
    }
    if (outcome === "historical-result") {
      const completed = fixture.completedCommands.find((item) => item.retryKey === scenario.input.retryKey);
      if (!completed || eventIdsExpected.length !== 1 || eventIdsExpected[0] !== completed.eventId || scenario.expected.resultId !== completed.resultId)
        errors.push(`${scenario.id}: retry must retain original result and event identity`);
      if (scenario.expected.dueClockOrigin !== completed?.dueClockOrigin) errors.push(`${scenario.id}: due-clock origin must remain original certification`);
    }
    const paymentStatus = derivedPaymentStatus(fixture, scenario, outcome);
    if (paymentStatus && scenario.expected.paymentStatus !== paymentStatus) errors.push(`${scenario.id}: derived payment status is ${paymentStatus}`);
    if (scenario.input.commandType === "ipc.payment-record" && outcome === "committed") {
      const total = paymentTotal(fixture, scenario);
      if (scenario.expected.verifiedPaid !== total || scenario.expected.balanceDue !== scenario.facts.sources.ownerDecision.approvedPayable - total)
        errors.push(`${scenario.id}: verified paid or balance due does not reconcile`);
      const event = eventById.get(eventIdsExpected[0]);
      if (!event || event.payload.evidenceRefs.length !== 1 || !sameEvidence(event.payload.evidenceRefs[0], scenario.facts.sources.transfer.evidenceRef))
        errors.push(`${scenario.id}: payment event must retain the exact bank evidence version`);
      if (JSON.stringify(scenario.expected.penaltyStates ?? {}) !== JSON.stringify(paymentPenaltyStates(scenario, paymentStatus)))
        errors.push(`${scenario.id}: reserved, applied and excluded penalty states are inconsistent`);
    }
    if (scenario.input.commandType === "ipc.re-certify" && outcome === "committed") {
      const event = eventById.get(eventIdsExpected[0]);
      if (scenario.expected.dueClockOrigin !== scenario.facts.sources.serverTime || event?.occurredAt !== scenario.facts.sources.serverTime)
        errors.push(`${scenario.id}: first RE certification must start the due clock at server time`);
    }
    if (scenario.input.commandType === "ipc.receipt-confirm" && outcome === "committed") {
      const event = eventById.get(eventIdsExpected[0]);
      if (scenario.expected.receiptAt !== scenario.facts.sources.serverTime || event?.occurredAt !== scenario.facts.sources.serverTime)
        errors.push(`${scenario.id}: receipt must be a separately dated event`);
    }
    if (scenario.input.commandType === "ipc.owner-approve" && outcome === "committed" && scenario.expected.paymentStatus !== "Unpaid")
      errors.push(`${scenario.id}: Owner instruction must remain unpaid`);
    if (scenario.input.commandType === "ipc.submit" && outcome === "committed") {
      const decision = scenario.facts.sources.ir.gradeDecision;
      if (JSON.stringify(scenario.expected.warnings ?? []) !== JSON.stringify(decision.warnings) ||
        JSON.stringify(scenario.expected.gradeConditions ?? []) !== JSON.stringify(decision.conditions))
        errors.push(`${scenario.id}: accepted Grade B warnings and every condition must follow the claim`);
      const event = eventById.get(eventIdsExpected[0]);
      if (!event || event.payload.evidenceRefs.length !== scenario.input.evidenceRefs.length ||
        !event.payload.evidenceRefs.every((ref, index) => sameEvidence(ref, scenario.input.evidenceRefs[index])))
        errors.push(`${scenario.id}: submission event must retain all original Site FileVersion pins`);
      if (scenario.facts.sources.advance && scenario.expected.advanceRecovery !== Math.min(scenario.facts.sources.advance.requestedRecovery, scenario.facts.sources.advance.remainingBefore))
        errors.push(`${scenario.id}: advance recovery must cap at remaining balance`);
    }
    const penaltyState = derivedPenaltyState(scenario, outcome);
    if (penaltyState && scenario.expected.penaltyState !== penaltyState) errors.push(`${scenario.id}: derived penalty state is ${penaltyState}`);
    if (scenario.input.commandType === "final-account.agree" && outcome === "committed") {
      const status = "Agreed";
      if (scenario.expected.status !== status) errors.push(`${scenario.id}: derived final-account status is ${status}`);
    }
    if (outcome === "denied" && !scenario.expected.forbiddenEffects.length) errors.push(`${scenario.id}: denied outcome must assert forbidden effects`);
  }
  return errors;
}

export function validatePaymentsCloseoutContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...json(fixturePath), ...overrideFixture };
  try {
    const ajv = createValidator();
    if (!ajv.getSchema(phaseSchemaId)) return [`Missing schema ${phaseSchemaId}`];
    const validate = ajv.getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `payments-closeout fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
  return checkFixture(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validatePaymentsCloseoutContracts();
  if (errors.length) { console.error(`Payments/closeout contract validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Payments/closeout contract validation passed: synthetic facts and phase contracts are coherent.");
}
