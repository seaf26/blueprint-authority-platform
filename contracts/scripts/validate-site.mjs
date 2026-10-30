import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractsRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractsRoot, "schemas");
const fixturePath = join(contractsRoot, "fixtures", "site.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/site-fixture/v1";

function readJson(path) { return JSON.parse(readFileSync(path, "utf8")); }
function sameRef(left, right) { return !!left && !!right && left.recordType === right.recordType && left.recordId === right.recordId && left.businessVersion === right.businessVersion; }
function sameOptionalRef(left, right) { return !left && !right || sameRef(left, right); }
function sameScope(left, right) { return !!left && !!right && left.projectId === right.projectId && left.companyId === right.companyId && left.contractId === right.contractId; }
function sameEvidence(left, right) {
  return left?.fileVersionId === right?.fileVersionId && left?.fileId === right?.fileId && left?.objectVersionId === right?.objectVersionId && left?.checksumSha256 === right?.checksumSha256 && sameScope(left?.scope, right?.scope) && sameRef(left?.owningBusinessVersion, right?.owningBusinessVersion);
}
function sameCommandFacts(left, right) {
  return !!left && !!right && left.commandType === right.commandType && sameRef(left.target, right.target) && sameRef(left.businessVersion, right.businessVersion) && left.expectedConcurrencyVersion === right.expectedConcurrencyVersion && left.contractId === right.contractId &&
    sameOptionalRef(left.drawingRef, right.drawingRef) && ["grade", "reason", "workItemRef", "locationGrid", "activity", "discipline", "inspectionType"].every((key) => left[key] === right[key]) && left.evidenceRefs.length === right.evidenceRefs.length && left.evidenceRefs.every((evidence, index) => sameEvidence(evidence, right.evidenceRefs[index]));
}

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function recordFor(fixture, ref) { return fixture.facts.records.find((record) => sameRef(record.ref, ref)); }
function ncrFor(fixture, ref) { return fixture.facts.ncrs.find((record) => sameRef(record.ref, ref)); }
function decisionFor(fixture, command) { return fixture.facts.gradeDecisions.find((decision) => decision.sourceCommandId === command.commandId); }
function stateChangeFor(fixture, command) { return fixture.facts.stateChanges.find((change) => change.sourceCommandId === command.commandId); }
function quantityFor(fixture, ref) { return fixture.facts.acceptedQuantities.find((quantity) => sameRef(quantity.ref, ref)); }
function warningsFor(target, command) {
  const warnings = [];
  if (target?.locationConfirmed === false) warnings.push("location confirmation absent");
  if (command.grade === "B") warnings.push("condition remains visible");
  if (command.grade === "C") warnings.push("correction and linked new IR required");
  return warnings;
}
function knownDrawing(fixture, ref, contractId) { return fixture.facts.drawings.find((drawing) => sameRef(drawing.ref, ref) && drawing.contractId === contractId); }
function effectiveAt(record, at) { const time = Date.parse(at); return Number.isFinite(time) && Date.parse(record.effectiveFrom) <= time && time < Date.parse(record.effectiveUntil); }
function grantAllows(fixture, transition) {
  const grant = fixture.facts.grants.find((candidate) => candidate.id === transition.inputs.grantId);
  const command = transition.inputs.command;
  const role = command.commandType === "site.ir.submit" ? "contractor-site-engineer" : command.commandType === "site.ir.claim" || command.commandType === "site.ncr.close" || command.commandType.startsWith("site.ir.grade-") ? "execution-site-engineer" : "resident-engineer";
  const appointment = fixture.facts.executionAppointment;
  const user = fixture.facts.users.find((candidate) => candidate.id === transition.inputs.actorId);
  const companyId = role === "contractor-site-engineer" ? fixture.facts.contract.contractorCompanyId : appointment.consultantCompanyId;
  const target = recordFor(fixture, command.target) || ncrFor(fixture, command.target);
  const consultantValid = role === "contractor-site-engineer" || appointment.status === "active" && appointment.projectId === fixture.facts.project.id && appointment.contractId === command.contractId && effectiveAt(appointment, transition.inputs.requestedAt);
  return user?.status === "active" && user.companyId === companyId && grant?.status === "active" && grant.customerUserId === user.id && grant.companyId === user.companyId && grant.roleId === role && grant.scope.kind === "contract" && grant.scope.projectId === fixture.facts.project.id && grant.scope.contractId === command.contractId &&
    grant.permissionIds.includes(command.commandType) && grant.restrictions.phases.includes("Execution") && !grant.restrictions.phases.includes("ALL_PHASES") && (!target?.discipline || grant.restrictions.disciplines.includes(target.discipline)) && !grant.restrictions.disciplines.includes("ALL_DISCIPLINES") && (!target || grant.restrictions.recordStates.includes(target.state)) && !grant.restrictions.recordStates.includes("ALL_RECORD_STATES") && effectiveAt(grant, transition.inputs.requestedAt) && consultantValid;
}
function completedFor(fixture, command) { return fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey); }
function handoverActive(fixture, contractId, at) {
  const required = new Set(["owner-project-manager", "contractor-site-manager", "resident-engineer"]);
  const companyByRole = { "owner-project-manager": fixture.facts.project.ownerCompanyId, "contractor-site-manager": fixture.facts.contract.contractorCompanyId, "resident-engineer": fixture.facts.executionAppointment.consultantCompanyId };
  return fixture.facts.contract.active && fixture.facts.contract.ref.recordId === contractId && fixture.facts.executionAppointment.status === "active" && fixture.facts.executionAppointment.projectId === fixture.facts.project.id && fixture.facts.executionAppointment.contractId === contractId && effectiveAt(fixture.facts.executionAppointment, at) && fixture.facts.handover.status === "completed" && fixture.facts.handover.projectId === fixture.facts.project.id && fixture.facts.handover.contractId === contractId && sameRef(fixture.facts.handover.contractRef, fixture.facts.contract.ref) && fixture.facts.handover.ref.recordType === "site-handover" && fixture.facts.handover.ref.businessVersion === fixture.facts.handover.businessVersion &&
    fixture.facts.handover.signers.length === 3 && new Set(fixture.facts.handover.signers.map((signer) => signer.actorId)).size === 3 && fixture.facts.handover.signers.every((signer) => signer.handoverVersion === fixture.facts.handover.businessVersion && required.delete(signer.role) && fixture.facts.users.some((user) => user.id === signer.actorId && user.companyId === companyByRole[signer.role] && user.status === "active")) && required.size === 0;
}

function deriveOutcome(fixture, transition) {
  const { command } = transition.inputs;
  const target = recordFor(fixture, command.target) || ncrFor(fixture, command.target);
  if (!target || !sameRef(command.target, command.businessVersion) || command.contractId !== target.contractId || command.contractId !== fixture.facts.scope.contractId || fixture.facts.contract.ref.recordId !== command.contractId || fixture.facts.contract.projectId !== fixture.facts.project.id || fixture.facts.project.id !== fixture.facts.scope.projectId || fixture.facts.contract.contractorCompanyId !== fixture.facts.scope.companyId || !fixture.facts.contract.active || !sameScope(target.scope, fixture.facts.scope) || command.expectedConcurrencyVersion !== target.concurrencyVersion) return "denied";
  if (!grantAllows(fixture, transition)) return "denied";
  if (command.commandType.startsWith("site.ir.") && command.target.recordType !== "inspection-request") return "denied";
  if (command.commandType === "site.ncr.close" && command.target.recordType !== "ncr") return "denied";
  if (command.commandType.startsWith("site.ir.") && (!sameRef(command.drawingRef ?? target.drawingRef, target.drawingRef) || !fixture.facts.drawings.some((drawing) => drawing.contractId === command.contractId && sameRef(drawing.ref, target.drawingRef) && sameEvidence(drawing.evidence, command.evidenceRefs[0])))) return "denied";
  if (command.commandType === "site.ir.submit" && (command.evidenceRefs.length !== 1 || !sameScope(command.evidenceRefs[0].scope, target.scope))) return "denied";
  if (/^site\.ir\.grade-[abcd]$/.test(command.commandType)) {
    const linkedPhotos = fixture.facts.inspectionEvidence.filter((item) => sameRef(item.irRef, target.ref));
    if (!linkedPhotos.length || !command.evidenceRefs.some((evidence) => linkedPhotos.some((item) => sameEvidence(item.evidence, evidence))) ||
      !command.evidenceRefs.every((evidence) => sameEvidence(evidence, fixture.facts.drawings.find((drawing) => sameRef(drawing.ref, target.drawingRef))?.evidence) || linkedPhotos.some((item) => sameEvidence(item.evidence, evidence)))) return "denied";
  }
  const completed = completedFor(fixture, command);
  if (completed) {
    if (completed.inputFingerprint !== command.inputFingerprint || completed.actorId !== transition.inputs.actorId || completed.commandType !== command.commandType || !sameRef(completed.target, command.target) || !sameCommandFacts(completed.commandSnapshot, command)) return "conflict";
    return "historical-result";
  }
  if (fixture.completedCommands.some((entry) => sameRef(entry.target, command.target) && entry.commandType.startsWith("site.ir.grade-"))) return "denied";
  if (command.commandType === "site.ir.submit") {
    const drawing = knownDrawing(fixture, command.drawingRef, command.contractId);
    return target.state === "draft" && target.submittedByActorId === transition.inputs.actorId && ["workItemRef", "locationGrid", "activity", "discipline", "inspectionType"].every((key) => command[key] === target[key]) && handoverActive(fixture, command.contractId, transition.inputs.requestedAt) && drawing?.fieldEligible && drawing.status === "approved-for-field" && drawing.projectId === target.scope.projectId && drawing.discipline === target.discipline && sameRef(drawing.ref, target.drawingRef) && sameEvidence(drawing.evidence, command.evidenceRefs[0]) ? "committed" : "denied";
  }
  if (command.commandType === "site.ir.claim") {
    const alreadyClaimed = fixture.facts.assignments.some((entry) => entry.irId === command.target.recordId && entry.contractId === command.contractId && entry.status === "active");
    if (target.state !== "submitted" || alreadyClaimed) return "denied";
    if (target.predecessorIrId) {
      const release = fixture.facts.predecessorReleases.find((entry) => sameRef(entry.dependentIrRef, target.ref) && entry.predecessorIrRef.recordId === target.predecessorIrId && sameScope(entry.scope, target.scope) && entry.kind === "required-accepted-grade");
      const decision = fixture.facts.gradeDecisions.find((entry) => sameRef(entry.ref, release?.operativeDecisionRef) && sameRef(entry.irRef, release?.predecessorIrRef) && ["A", "B"].includes(entry.grade));
      if (!release || !decision || Date.parse(decision.inspectedAt) > Date.parse(release.releasedAt) || Date.parse(release.releasedAt) > Date.parse(transition.inputs.requestedAt)) return "denied";
    }
    return "committed";
  }
  if (command.commandType === "site.ncr.close") {
    const response = fixture.facts.ncrResponses.find((item) => sameRef(item.ref, target.responseRef) && sameRef(item.ncrRef, target.ref));
    const responder = fixture.facts.users.find((user) => user.id === response?.actorId);
    const evidenceMatches = response && response.evidenceRefs.length === command.evidenceRefs.length && response.evidenceRefs.every((evidence, index) => sameEvidence(evidence, command.evidenceRefs[index]) && sameScope(evidence.scope, target.scope) && sameRef(evidence.owningBusinessVersion, response.ref));
    const acceptedLinkedIr = !target.requiresInspection || response?.linkedIrRef && fixture.facts.gradeDecisions.some((decision) => sameRef(decision.irRef, response.linkedIrRef) && ["A", "B"].includes(decision.grade));
    return target.state === "closeable" && command.reason && response && responder?.status === "active" && responder.companyId === fixture.facts.contract.contractorCompanyId && Date.parse(response.completedAt) <= Date.parse(response.submittedAt) && response.late === (Date.parse(response.submittedAt) > Date.parse(target.deadlineAt)) && evidenceMatches && acceptedLinkedIr ? "committed" : "denied";
  }
  if (!/^site\.ir\.grade-[abcd]$/.test(command.commandType)) return "denied";
  const assignment = fixture.facts.assignments.find((entry) => entry.irId === command.target.recordId && entry.inspectorId === transition.inputs.actorId && entry.inspectorCompanyId === fixture.facts.executionAppointment.consultantCompanyId && entry.projectId === target.scope.projectId && entry.discipline === target.discipline && entry.contractId === command.contractId && entry.status === "active");
  const requiredGrade = command.commandType.at(-1).toUpperCase();
  if (target.state !== "assigned" || !assignment || target.submittedByActorId === transition.inputs.actorId || command.grade !== requiredGrade) return "denied";
  if (["B", "C", "D"].includes(command.grade) && !command.reason) return "denied";
  if (target.predecessorIrId) {
    const release = fixture.facts.predecessorReleases.find((entry) => sameRef(entry.dependentIrRef, target.ref) && entry.predecessorIrRef.recordId === target.predecessorIrId && sameScope(entry.scope, target.scope) && entry.kind === "required-accepted-grade");
    const decision = fixture.facts.gradeDecisions.find((entry) => sameRef(entry.ref, release?.operativeDecisionRef) && sameRef(entry.irRef, release?.predecessorIrRef) && ["A", "B"].includes(entry.grade));
    if (!release || !decision || Date.parse(decision.inspectedAt) > Date.parse(release.releasedAt) || Date.parse(release.releasedAt) > Date.parse(transition.inputs.requestedAt)) return "denied";
  }
  return "committed";
}

function eventFor(fixture, id) { return fixture.events.find((event) => event.eventId === id); }
function expectedEventBinding(fixture, transition, event) {
  const command = transition.inputs.command;
  const grant = fixture.facts.grants.find((candidate) => candidate.id === transition.inputs.grantId);
  const resultRef = command.commandType.startsWith("site.ir.grade-") ? decisionFor(fixture, command)?.ref : stateChangeFor(fixture, command)?.resultRef;
  return event && event.producer.name === "site-contract" && event.producer.version === "1.0.0" && event.eventType === "workflow.transition.committed" &&
    sameRef(event.source, command.target) && sameScope(event.scope, fixture.facts.scope) && sameRef(event.payload.result, resultRef) && event.payload.transition === command.commandType &&
    event.attribution.actorId === transition.inputs.actorId && event.attribution.organisationId === grant?.companyId && event.attribution.roleReference === grant?.roleId && event.payload.evidenceRefs.length === command.evidenceRefs.length && event.payload.evidenceRefs.every((evidence, index) => sameEvidence(evidence, command.evidenceRefs[index]));
}

function checkSla(fixture) {
  const errors = [];
  const ownerCompanyId = fixture.facts.project.ownerCompanyId;
  const appointmentCompanyId = fixture.facts.executionAppointment.consultantCompanyId;
  const outages = [...fixture.facts.outages].sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt));
  for (const [index, outage] of outages.entries()) {
    const verifier = fixture.facts.users.find((user) => user.id === outage.verifiedByActorId);
    const grant = fixture.facts.grants.find((candidate) => candidate.customerUserId === verifier?.id && candidate.companyId === ownerCompanyId && candidate.roleId === "owner-administrator" && candidate.permissionIds.includes("site.outage.verify") && candidate.scope.kind === "contract" && candidate.scope.projectId === fixture.facts.project.id && candidate.scope.contractId === outage.contractId && candidate.restrictions.phases.includes("Execution") && !candidate.restrictions.phases.includes("ALL_PHASES") && candidate.status === "active" && effectiveAt(candidate, outage.verifiedAt));
    if (outage.projectId !== fixture.facts.project.id || outage.contractId !== fixture.facts.contract.ref.recordId || outage.status !== "verified" || !verifier || verifier.companyId !== ownerCompanyId || verifier.status !== "active" || !grant || Date.parse(outage.startAt) >= Date.parse(outage.endAt) || Date.parse(outage.verifiedAt) < Date.parse(outage.endAt) || outage.evidence.owningBusinessVersion.recordType !== "system-outage" || outage.evidence.owningBusinessVersion.recordId !== outage.id || outage.evidence.scope.projectId !== outage.projectId || outage.evidence.scope.contractId !== outage.contractId || outage.evidence.scope.companyId !== ownerCompanyId) errors.push(`outages/${outage.id}: verified outage lacks exact Owner authority, time or evidence`);
    if (index && Date.parse(outages[index - 1].endAt) > Date.parse(outage.startAt)) errors.push(`outages/${outage.id}: overlapping outage windows`);
  }
  const breachIds = new Set();
  for (const clock of fixture.facts.inspectionClocks) {
    const ir = recordFor(fixture, clock.irRef);
    if (!ir || ir.inspectionType !== clock.inspectionType || ir.contractId !== fixture.facts.contract.ref.recordId) { errors.push(`inspectionClocks: unknown or mismatched IR`); continue; }
    const submitted = Date.parse(clock.submittedAt);
    const checked = Date.parse(clock.checkedAt);
    const hours = fixture.facts.contract.slaHours[clock.inspectionType];
    const originalDue = submitted + hours * 3600000;
    let adjustedDue = originalDue;
    const applied = [];
    for (const outage of outages) {
      const start = Date.parse(outage.startAt);
      const end = Date.parse(outage.endAt);
      if (start < adjustedDue && end > submitted) {
        adjustedDue += end - Math.max(start, submitted);
        applied.push(outage.id);
      }
    }
    if (submitted >= checked || originalDue !== Date.parse(clock.originalDueAt) || adjustedDue !== Date.parse(clock.adjustedDueAt) || applied.length !== clock.verifiedOutageIds.length || !applied.every((id) => clock.verifiedOutageIds.includes(id))) errors.push(`inspectionClocks/${clock.irRef.recordId}: continuous-hour deadline or verified outage is wrong`);
    const escalationDue = adjustedDue + 4 * 3600000;
    const status = checked <= adjustedDue ? "on-time" : checked <= escalationDue ? "overdue" : "breached";
    if (clock.status !== status || (status === "on-time" && (clock.escalationAt || clock.escalationDueAt || clock.breachRef || clock.notifiedRoles.length)) || (status !== "on-time" && (Date.parse(clock.escalationAt) !== adjustedDue || Date.parse(clock.escalationDueAt) !== escalationDue || clock.notifiedRoles.length !== 2 || !clock.notifiedRoles.includes("resident-engineer") || !clock.notifiedRoles.includes("owner")))) errors.push(`inspectionClocks/${clock.irRef.recordId}: overdue escalation or four-hour RE window is wrong`);
    const breach = fixture.facts.breaches.find((candidate) => sameRef(candidate.ref, clock.breachRef));
    if (status === "breached") {
      if (!breach || breach.ref.recordType !== "consultant-sla-breach" || !sameRef(breach.irRef, clock.irRef) || Date.parse(breach.originalDueAt) !== originalDue || Date.parse(breach.adjustedDueAt) !== adjustedDue || Date.parse(breach.escalationAt) !== adjustedDue || Date.parse(breach.escalationDueAt) !== escalationDue || Date.parse(breach.recordedAt) < escalationDue || breach.responsibleCompanyId !== appointmentCompanyId || breach.attribution !== "consultant") errors.push(`inspectionClocks/${clock.irRef.recordId}: consultant breach identity or attribution is wrong`);
      if (breachIds.has(clock.breachRef?.recordId)) errors.push(`inspectionClocks/${clock.irRef.recordId}: duplicate consultant breach`);
      breachIds.add(clock.breachRef?.recordId);
    } else if (clock.breachRef) errors.push(`inspectionClocks/${clock.irRef.recordId}: premature consultant breach`);
  }
  if (breachIds.size !== fixture.facts.breaches.length) errors.push(`breaches: unbound consultant breach fact`);
  return errors;
}

function checkReferences(fixture) {
  const errors = checkSla(fixture);
  const team = fixture.facts.teamChange;
  const approval = team.approval;
  const commencement = team.commencement;
  const approved = approval.decision === "approved" && approval.memberId === team.memberId && approval.teamVersion === team.teamVersion && approval.cvFileVersionId === team.cvFileVersionId && approval.cvVersion === team.cvVersion;
  if (team.contractId !== fixture.facts.contract.ref.recordId || commencement.allowed !== approved || commencement.memberId !== team.memberId || commencement.teamVersion !== team.teamVersion || commencement.approvalId !== approval.id || commencement.approvalVersion !== approval.version) errors.push("teamChange: commencement must reference current Consultant approval for exact contract, person, team and CV version");
  for (const transition of fixture.transitions) {
    const derived = deriveOutcome(fixture, transition);
    const expected = transition.expected;
    const command = transition.inputs.command;
    if (expected.outcome !== derived) errors.push(`transitions/${transition.id}: derived outcome is ${derived}`);
    if (["denied", "conflict"].includes(derived) && (expected.eventIds.length || expected.result || expected.operativeDecisionRef || expected.acceptedQuantityRef || expected.linkedNcrRef || expected.correctionIrRef || stateChangeFor(fixture, command))) errors.push(`transitions/${transition.id}: ${derived} cannot emit events, mutate state or disclose private results`);
    if (derived === "historical-result") {
      const completed = completedFor(fixture, command);
      if (!completed || expected.eventIds.length !== 1 || expected.eventIds[0] !== completed.result.eventId || expected.result?.resultId !== completed.result.resultId || expected.result?.eventId !== completed.result.eventId || JSON.stringify(expected.result?.warnings) !== JSON.stringify(completed.result.warnings) || !["recordRef", "operativeDecisionRef", "acceptedQuantityRef", "linkedNcrRef", "correctionIrRef"].every((key) => sameOptionalRef(expected.result?.[key], completed.result[key]))) errors.push(`transitions/${transition.id}: historical retry must retain original result and event identity`);
      if (!["operativeDecisionRef", "acceptedQuantityRef", "linkedNcrRef", "correctionIrRef"].every((key) => sameOptionalRef(expected.result?.[key], expected[key]))) errors.push(`transitions/${transition.id}: historical result differs from operative references`);
      if (!expectedEventBinding(fixture, transition, eventFor(fixture, completed?.result.eventId))) errors.push(`transitions/${transition.id}: historical event binding is not exact`);
    }
    if (derived === "committed") {
      if (expected.eventIds.length !== 1) errors.push(`transitions/${transition.id}: committed decision needs one event`);
      if (!expected.result || expected.result.eventId !== expected.eventIds[0] || !["operativeDecisionRef", "acceptedQuantityRef", "linkedNcrRef", "correctionIrRef"].every((key) => sameOptionalRef(expected.result[key], expected[key]))) errors.push(`transitions/${transition.id}: result must publish exact operative references`);
      for (const eventId of expected.eventIds) {
        const event = eventFor(fixture, eventId);
        if (!expectedEventBinding(fixture, transition, event) || event.causationId !== command.commandId) errors.push(`transitions/${transition.id}: event binding is not exact`);
      }
    }
    const target = recordFor(fixture, command.target);
    const source = target || ncrFor(fixture, command.target);
    const derivedWarnings = warningsFor(source, command);
    if (JSON.stringify(expected.warnings) !== JSON.stringify(derivedWarnings) || ["committed", "historical-result"].includes(derived) && JSON.stringify(expected.result?.warnings) !== JSON.stringify(derivedWarnings)) errors.push(`transitions/${transition.id}: visible warnings differ from source facts`);
    if (["committed", "historical-result"].includes(derived)) {
      const change = stateChangeFor(fixture, command);
      const nextState = { "site.ir.submit": "submitted", "site.ir.grade-a": "accepted", "site.ir.grade-b": "accepted", "site.ir.grade-c": "failed", "site.ir.grade-d": "rejected", "site.ncr.close": "closed" }[command.commandType];
      if (!change || !sameRef(change.sourceRef, command.target) || !sameRef(change.resultRef, expected.result?.recordRef) || change.resultRef.recordType !== command.target.recordType || change.resultRef.recordId !== command.target.recordId || change.resultRef.businessVersion !== command.target.businessVersion + 1 || change.fromState !== source.state || change.toState !== nextState || change.fromConcurrencyVersion !== source.concurrencyVersion || change.toConcurrencyVersion !== source.concurrencyVersion + 1) errors.push(`transitions/${transition.id}: guarded state change or version increment is wrong`);
    }
    if (target && !target.locationConfirmed && !expected.warnings.includes("location confirmation absent")) errors.push(`transitions/${transition.id}: location warning is required`);
    if (command.commandType.startsWith("site.ir.grade-") && ["committed", "historical-result"].includes(derived)) {
      const decision = decisionFor(fixture, command);
      const event = eventFor(fixture, expected.eventIds[0]);
      const state = { A: "accepted", B: "accepted-with-conditions", C: "failed", D: "rejected" }[command.grade];
      if (!decision || !sameRef(decision.ref, expected.operativeDecisionRef) || !sameRef(decision.irRef, command.target) || !sameScope(decision.scope, target.scope) || decision.actorId !== transition.inputs.actorId || decision.grade !== command.grade || decision.reason !== command.reason || decision.outcomeState !== state || JSON.stringify(decision.warnings) !== JSON.stringify(derivedWarnings) || decision.inspectedAt !== event?.occurredAt || !sameRef(decision.drawingRef, target.drawingRef) || decision.evidenceRefs.length !== command.evidenceRefs.length || !decision.evidenceRefs.every((evidence, index) => sameEvidence(evidence, command.evidenceRefs[index]))) errors.push(`transitions/${transition.id}: immutable grade decision is not bound to source facts`);
      if (command.grade === "B" && (!decision?.conditions.length || !decision.conditions.every((condition) => condition.status === "open" && condition.responsibleCompanyId === fixture.facts.contract.contractorCompanyId))) errors.push(`transitions/${transition.id}: Grade B requires retained open conditions`);
      if (command.grade !== "B" && decision?.conditions.length) errors.push(`transitions/${transition.id}: only Grade B may carry open conditions`);
      if (command.grade === "A" || command.grade === "B") {
        const quantity = quantityFor(fixture, expected.acceptedQuantityRef);
        if (!quantity || !sameRef(quantity.decisionRef, decision?.ref) || !sameRef(quantity.irRef, command.target) || !sameScope(quantity.scope, target.scope) || quantity.contractId !== command.contractId || quantity.workItemRef !== target.workItemRef || !sameRef(decision?.acceptedQuantityRef, quantity.ref)) errors.push(`transitions/${transition.id}: accepted quantity is not bound to operative decision`);
      } else if (decision?.acceptedQuantityRef) errors.push(`transitions/${transition.id}: rejected grade cannot produce accepted quantity`);
      if (command.grade === "C" && !sameRef(decision?.correctionIrRef, expected.correctionIrRef)) errors.push(`transitions/${transition.id}: correction reference differs from decision`);
      if (command.grade === "D" && !sameRef(decision?.linkedNcrRef, expected.linkedNcrRef)) errors.push(`transitions/${transition.id}: NCR reference differs from decision`);
    }
    if (command.grade === "C") {
      if (expected.eventIds.some((id) => id === fixture.ids.ncrEventId) || expected.linkedNcrRef || !expected.forbiddenEffects.includes("no automatic NCR")) errors.push(`transitions/${transition.id}: Grade C must not create an NCR`);
      const correction = recordFor(fixture, expected.correctionIrRef);
      if (!correction || correction.predecessorIrId !== command.target.recordId || correction.contractId !== command.contractId || !sameScope(correction.scope, target.scope) || expected.acceptedQuantityRef) errors.push(`transitions/${transition.id}: Grade C needs a linked correction IR and no payable quantity`);
    }
    if (command.grade === "D") {
      const ncr = ncrFor(fixture, expected.linkedNcrRef);
      if (!ncr || ncr.origin !== "grade-d" || ncr.originIrId !== command.target.recordId || ncr.contractId !== command.contractId || !sameScope(ncr.scope, target.scope) || !expected.forbiddenEffects.includes("no duplicate NCR")) errors.push(`transitions/${transition.id}: Grade D needs one linked NCR`);
      if (expected.acceptedQuantityRef) errors.push(`transitions/${transition.id}: Grade D must not create payable quantity`);
    }
    if (["A", "B"].includes(command.grade) && derived === "committed" && !expected.acceptedQuantityRef) errors.push(`transitions/${transition.id}: accepted grade needs operative accepted-quantity reference`);
    if (command.grade === "B" && !expected.warnings.includes("condition remains visible")) errors.push(`transitions/${transition.id}: Grade B condition warning is required`);
    if (command.commandType === "site.ncr.close" && (expected.acceptedQuantityRef || !expected.forbiddenEffects.includes("no payable quantity"))) errors.push(`transitions/${transition.id}: NCR closure must not create payable quantity`);
    if (target?.predecessorIrId && derived === "committed" && !sameRef(decisionFor(fixture, command)?.irRef, target.ref)) errors.push(`transitions/${transition.id}: predecessor completion must not silently accept dependent work`);
  }
  const ids = new Set();
  for (const event of fixture.events) {
    if (ids.has(event.eventId)) errors.push(`events: duplicate eventId ${event.eventId}`);
    ids.add(event.eventId);
  }
  const acceptedIds = new Set();
  for (const transition of fixture.transitions.filter((item) => item.expected.outcome === "committed" && ["A", "B"].includes(item.inputs.command.grade))) {
    const id = transition.expected.acceptedQuantityRef?.recordId;
    if (id && acceptedIds.has(id)) errors.push(`transitions/${transition.id}: accepted-quantity identity is reused`);
    if (id) acceptedIds.add(id);
  }
  const recordIds = new Set();
  for (const record of [...fixture.facts.records, ...fixture.facts.ncrs]) {
    const key = `${record.ref.recordType}/${record.ref.recordId}/${record.ref.businessVersion}`;
    if (recordIds.has(key)) errors.push(`facts: duplicate business record ${key}`);
    recordIds.add(key);
  }
  const changedCommands = new Set();
  for (const change of fixture.facts.stateChanges) {
    if (changedCommands.has(change.sourceCommandId) || !fixture.transitions.some((transition) => transition.inputs.command.commandId === change.sourceCommandId && ["committed", "historical-result"].includes(transition.expected.outcome))) errors.push(`stateChanges/${change.sourceCommandId}: duplicate or unbound mutation`);
    changedCommands.add(change.sourceCommandId);
  }
  const decisionIds = new Set();
  const gradedIrs = new Set();
  for (const decision of fixture.facts.gradeDecisions) {
    const refKey = `${decision.ref.recordType}/${decision.ref.recordId}/${decision.ref.businessVersion}`;
    if (decision.ref.recordType !== "inspection-grade" || decisionIds.has(refKey)) errors.push(`facts: duplicate or invalid grade decision ${refKey}`);
    decisionIds.add(refKey);
    if (gradedIrs.has(decision.irRef.recordId)) errors.push(`facts: original grade overwritten for ${decision.irRef.recordId}`);
    gradedIrs.add(decision.irRef.recordId);
    if (!fixture.transitions.some((transition) => transition.inputs.command.commandId === decision.sourceCommandId && ["committed", "historical-result"].includes(transition.expected.outcome))) errors.push(`facts: unbound grade decision ${refKey}`);
  }
  const quantityIds = new Set();
  for (const quantity of fixture.facts.acceptedQuantities) {
    if (quantity.ref.recordType !== "accepted-quantity" || quantityIds.has(quantity.ref.recordId)) errors.push(`facts: duplicate or invalid accepted quantity ${quantity.ref.recordId}`);
    quantityIds.add(quantity.ref.recordId);
    if (!fixture.facts.gradeDecisions.some((decision) => sameRef(decision.ref, quantity.decisionRef) && ["A", "B"].includes(decision.grade))) errors.push(`facts: quantity lacks accepted decision ${quantity.ref.recordId}`);
  }
  for (const ncr of fixture.facts.ncrs) {
    const linkedGrade = fixture.facts.gradeDecisions.find((decision) => decision.grade === "D" && sameRef(decision.linkedNcrRef, ncr.ref));
    if (!sameScope(ncr.scope, fixture.facts.scope) || ncr.responsibleCompanyId !== fixture.facts.contract.contractorCompanyId || ncr.origin === "manual" && (ncr.originIrId || linkedGrade) || ncr.origin === "grade-d" && (!linkedGrade || linkedGrade.irRef.recordId !== ncr.originIrId || ncr.discipline !== recordFor(fixture, linkedGrade.irRef)?.discipline)) errors.push(`ncrs/${ncr.ref.recordId}: origin, scope or responsibility is wrong`);
    if (ncr.origin === "manual" && !ncr.evidenceRefs.every((evidence) => sameRef(evidence.owningBusinessVersion, ncr.ref) && sameScope(evidence.scope, ncr.scope))) errors.push(`ncrs/${ncr.ref.recordId}: manual observation evidence is not pinned to its source`);
    if (ncr.origin === "grade-d" && (!linkedGrade || ncr.evidenceRefs.length !== linkedGrade.evidenceRefs.length || !ncr.evidenceRefs.every((evidence, index) => sameEvidence(evidence, linkedGrade.evidenceRefs[index])))) errors.push(`ncrs/${ncr.ref.recordId}: Grade D evidence differs from original decision`);
  }
  for (const response of fixture.facts.ncrResponses) {
    const ncr = ncrFor(fixture, response.ncrRef);
    const user = fixture.facts.users.find((candidate) => candidate.id === response.actorId);
    const grant = fixture.facts.grants.find((candidate) => candidate.customerUserId === response.actorId && candidate.companyId === fixture.facts.contract.contractorCompanyId && candidate.roleId === "contractor-site-manager" && candidate.permissionIds.includes("site.ncr.respond") && candidate.scope.kind === "contract" && candidate.scope.projectId === fixture.facts.project.id && candidate.scope.contractId === fixture.facts.contract.ref.recordId && candidate.restrictions.phases.includes("Execution") && candidate.restrictions.disciplines.includes(ncr?.discipline) && candidate.restrictions.recordStates.includes("open") && candidate.status === "active" && effectiveAt(candidate, response.submittedAt));
    if (response.ref.recordType !== "ncr-response" || !ncr || user?.status !== "active" || user.companyId !== fixture.facts.contract.contractorCompanyId || !grant || response.late !== (Date.parse(response.submittedAt) > Date.parse(ncr.deadlineAt)) || Date.parse(response.completedAt) > Date.parse(response.submittedAt) || !response.evidenceRefs.every((evidence) => sameRef(evidence.owningBusinessVersion, response.ref) && sameScope(evidence.scope, ncr.scope))) errors.push(`ncrResponses/${response.ref.recordId}: response authority, time or evidence is wrong`);
  }
  for (const release of fixture.facts.predecessorReleases) {
    const predecessor = recordFor(fixture, release.predecessorIrRef);
    const dependent = recordFor(fixture, release.dependentIrRef);
    const decision = fixture.facts.gradeDecisions.find((item) => sameRef(item.ref, release.operativeDecisionRef) && sameRef(item.irRef, release.predecessorIrRef) && ["A", "B"].includes(item.grade));
    if (!predecessor || !dependent || dependent.predecessorIrId !== predecessor.ref.recordId || !sameScope(predecessor.scope, dependent.scope) || !sameScope(release.scope, dependent.scope) || !decision || Date.parse(decision.inspectedAt) > Date.parse(release.releasedAt)) errors.push(`predecessorReleases/${release.dependentIrRef.recordId}: required accepted grade is not linked`);
  }
  for (const dispute of fixture.facts.gradeDisputes) {
    const decision = fixture.facts.gradeDecisions.find((item) => sameRef(item.ref, dispute.originalDecisionRef) && sameRef(item.irRef, dispute.irRef) && ["C", "D"].includes(item.grade));
    const ir = recordFor(fixture, dispute.irRef);
    const user = fixture.facts.users.find((item) => item.id === dispute.submitterActorId);
    const grant = fixture.facts.grants.find((item) => item.customerUserId === dispute.submitterActorId && item.companyId === fixture.facts.contract.contractorCompanyId && item.roleId === "contractor-site-manager" && item.permissionIds.includes("site.ir.dispute") && item.scope.kind === "contract" && item.scope.projectId === fixture.facts.project.id && item.scope.contractId === fixture.facts.contract.ref.recordId && item.restrictions.phases.includes("Execution") && item.restrictions.disciplines.includes(ir?.discipline) && item.status === "active" && effectiveAt(item, dispute.submittedAt));
    if (dispute.ref.recordType !== "grade-dispute" || !decision || !ir || !sameScope(dispute.scope, ir.scope) || !user || user.companyId !== fixture.facts.contract.contractorCompanyId || user.status !== "active" || !grant || Date.parse(dispute.submittedAt) <= Date.parse(decision.inspectedAt) || !dispute.evidenceRefs.every((evidence) => fixture.facts.drawings.some((drawing) => sameEvidence(drawing.evidence, evidence) && sameRef(drawing.ref, ir.drawingRef)))) errors.push(`gradeDisputes/${dispute.ref.recordId}: dispute is not linked to an immutable C/D grade or current authority`);
  }
  for (const history of fixture.facts.prematureIrHistory) {
    const decision = fixture.facts.gradeDecisions.find((item) => sameRef(item.ref, history.decisionRef) && sameRef(item.irRef, history.irRef) && item.grade === "C");
    if (history.ref.recordType !== "premature-ir-history" || !decision || history.reason !== decision.reason || !/not ready/i.test(history.reason) || history.recordedAt !== decision.inspectedAt) errors.push(`prematureIrHistory/${history.ref.recordId}: false-IR history lacks exact C decision`);
  }
  for (const drawing of fixture.facts.drawings) if (drawing.ref.recordType !== "shop-drawing" || !sameRef(drawing.evidence.owningBusinessVersion, drawing.ref) || drawing.evidence.scope.projectId !== drawing.projectId || drawing.evidence.scope.contractId !== drawing.contractId || drawing.evidence.scope.companyId !== fixture.facts.contract.contractorCompanyId) errors.push(`drawings/${drawing.ref.recordId}: field evidence is not pinned to its source revision`);
  for (const item of fixture.facts.inspectionEvidence) {
    const ir = recordFor(fixture, item.irRef);
    if (!ir || item.evidence.owningBusinessVersion.recordType !== "inspection-evidence" || item.evidence.scope.projectId !== ir.scope.projectId || item.evidence.scope.contractId !== ir.scope.contractId || item.evidence.scope.companyId !== fixture.facts.executionAppointment.consultantCompanyId) errors.push(`inspectionEvidence/${item.evidence.fileVersionId}: photo is not pinned to its original Consultant source and linked IR`);
  }
  const pins = new Map();
  const evidenceGroups = [
    ...fixture.facts.drawings.map((item) => [item.evidence]),
    ...fixture.facts.inspectionEvidence.map((item) => [item.evidence]),
    ...fixture.facts.outages.map((item) => [item.evidence]),
    ...fixture.facts.ncrs.map((item) => item.evidenceRefs),
    ...fixture.facts.ncrResponses.map((item) => item.evidenceRefs),
    ...fixture.facts.gradeDecisions.map((item) => item.evidenceRefs),
    ...fixture.facts.gradeDisputes.map((item) => item.evidenceRefs),
    ...fixture.transitions.map((item) => item.inputs.command.evidenceRefs),
    ...fixture.events.map((item) => item.payload.evidenceRefs)
  ];
  for (const evidence of evidenceGroups.flat()) {
    const original = pins.get(evidence.fileVersionId);
    if (original && !sameEvidence(original, evidence)) errors.push(`evidence/${evidence.fileVersionId}: one FileVersion ID has incompatible pins`);
    pins.set(evidence.fileVersionId, evidence);
  }
  return errors;
}

export function validateSiteContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `event binding/schema${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
  return checkReferences(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateSiteContracts();
  if (errors.length) {
    console.error(`Site contract validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else console.log("Site contract validation passed: proposed Site facts and transitions are coherent.");
}
