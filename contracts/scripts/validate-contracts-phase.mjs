import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(root, "schemas");
const fixturePath = join(root, "fixtures", "contracts-phase.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/contracts-phase-fixture/v1";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const sameRef = (left, right) => Boolean(left && right) && left.recordType === right.recordType && left.recordId === right.recordId && left.businessVersion === right.businessVersion;
const sameScope = (left, right) => Boolean(left && right) && Object.entries(left).every(([key, value]) => right[key] === value) && Object.entries(right).every(([key, value]) => left[key] === value);
const sameProjectContractScope = (left, right) => Boolean(left && right) && left.projectId === right.projectId && left.contractId === right.contractId;
const sameEvidence = (left, right) => Boolean(left && right) && left.fileVersionId === right.fileVersionId && left.fileId === right.fileId && left.objectVersionId === right.objectVersionId && left.checksumSha256 === right.checksumSha256 && sameScope(left.scope, right.scope) && sameRef(left.owningBusinessVersion, right.owningBusinessVersion);

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((entry) => entry.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function contractFor(fixture, ref) {
  return fixture.facts.contracts.find((contract) => sameRef(contract.ref, ref));
}

function currentGrant(fixture, command, contract) {
  const grant = fixture.facts.grants.find((candidate) => candidate.grantId === command.grantId);
  return grant?.status === "active" && sameProjectContractScope(grant.scope, contract?.scope) && grantCompanyMatches(fixture, grant, contract) ? grant : undefined;
}

function grantCompanyMatches(fixture, grant, contract) {
  const owner = fixture.facts.projects.find((project) => project.projectId === contract.scope.projectId)?.ownerCompanyId;
  const company = grant.role.startsWith("Owner") ? owner : grant.role.startsWith("Contractor") ? contract.awardedCompanyId : currentAppointment(fixture, contract)?.companyId;
  return Boolean(company) && grant.companyId === company;
}

function authorizedSignature(fixture, signature, contract, requiredRole) {
  return signature.role === requiredRole && signature.businessVersion === contract.ref.businessVersion &&
    fixture.facts.grants.some((grant) =>
    grant.status === "active" && grant.actions.includes("contract.record-signature") && sameProjectContractScope(grant.scope, contract.scope) && grantCompanyMatches(fixture, grant, contract) &&
    grant.actorId === signature.actorId && grant.companyId === signature.companyId && grant.role === signature.role);
}

function contractHasSameVersionSignatures(fixture, contract) {
  const owner = contract.signatures.find((signature) => authorizedSignature(fixture, signature, contract, "OwnerCEO"));
  const contractor = contract.signatures.find((signature) => authorizedSignature(fixture, signature, contract, "ContractorDirector"));
  return Boolean(owner && contractor && owner.actorId !== contractor.actorId);
}

function handoverUnlocks(fixture, contract, requestedRef) {
  const handover = currentHandover(fixture, contract, requestedRef);
  if (!handover || !handover.effectiveDate) return false;
  const appointment = currentAppointment(fixture, contract);
  if (!appointment) return false;
  return ["OwnerProjectManager", "ContractorSiteManager", "ExecutionResidentEngineer"].every((role) => handover.signatures.some((signature) =>
    signature.role === role && signature.businessVersion === handover.ref.businessVersion &&
    (role !== "OwnerProjectManager" || signature.actorId === handover.designatedOwnerProjectManagerId) &&
    (role !== "ContractorSiteManager" || signature.companyId === contract.awardedCompanyId) && fixture.facts.grants.some((grant) =>
      grant.status === "active" && sameProjectContractScope(grant.scope, contract.scope) && grantCompanyMatches(fixture, grant, contract) && grant.actorId === signature.actorId && grant.companyId === signature.companyId && grant.role === role &&
      (role !== "ExecutionResidentEngineer" || (grant.actorId === appointment.residentEngineerActorId && grant.companyId === appointment.companyId)))));
}

function currentAppointment(fixture, contract) {
  const appointment = fixture.facts.executionAppointments.find((item) => sameRef(item.contractRef, contract.ref) && item.projectId === contract.scope.projectId);
  if (!appointment) return undefined;
  return appointment.ref.recordType === "execution-appointment" && appointment.status === "active" && appointment.effectiveDate <= fixture.facts.asOfDate && sameRef(appointment.contractRef, contract.ref) && appointment.projectId === contract.scope.projectId ? appointment : undefined;
}

function currentHandover(fixture, contract, requestedRef) {
  if (!sameRef(requestedRef, contract.requiredHandoverRef)) return undefined;
  return fixture.facts.handover.find((candidate) => candidate.ref.recordType === "site-handover" && sameRef(candidate.ref, requestedRef) && sameRef(candidate.contractRef, contract.ref) && sameProjectContractScope(candidate.scope, contract.scope));
}

function acceptedLoaMatches(fixture, contract) {
  const loa = fixture.facts.loaAcceptances.find((candidate) => sameRef(candidate.ref, contract.acceptedLoa));
  if (!loa || loa.ref.recordType !== "letter-of-award" || !loa.accepted || !sameProjectContractScope(loa.scope, contract.scope)) return false;
  if (loa.awardedCompanyId !== contract.awardedCompanyId || loa.awardedScope !== contract.awardedScope || loa.tender.recordType !== "tender" || loa.penaltyRulesRef.recordType !== "penalty-rules" || !sameRef(loa.tender, contract.acceptedTender) ||
    loa.addenda.length !== contract.acceptedAddenda.length || !loa.addenda.every((item, index) => item.recordType === "addendum" && sameRef(item, contract.acceptedAddenda[index]))) return false;
  const refText = (ref) => `${ref.recordType}/${ref.recordId}@${ref.businessVersion}`;
  const differences = [
    ["awardValueMinor", String(loa.awardValueMinor), String(contract.awardValueMinor)],
    ["currency", loa.currency, contract.currency],
    ["penaltyRulesRef", refText(loa.penaltyRulesRef), refText(contract.penaltyRulesRef)]
  ].filter(([, source, revised]) => source !== revised);
  return differences.length === contract.recordedDifferences.length && differences.every(([field, sourceValue, revisedValue]) => contract.recordedDifferences.some((difference) =>
    difference.field === field && difference.sourceValue === sourceValue && difference.revisedValue === revisedValue && difference.reason.trim() &&
    fixture.facts.grants.some((grant) => grant.actorId === difference.ownerReviewedBy && grant.role === "OwnerCEO" && grant.status === "active" && sameProjectContractScope(grant.scope, contract.scope) && grantCompanyMatches(fixture, grant, contract)) &&
    fixture.facts.grants.some((grant) => grant.actorId === difference.contractorReviewedBy && grant.role === "ContractorDirector" && grant.status === "active" && sameProjectContractScope(grant.scope, contract.scope) && grantCompanyMatches(fixture, grant, contract))));
}

function designSourceValid(fixture, design, contract) {
  const project = fixture.facts.projects.find((item) => item.projectId === contract.scope.projectId);
  const revision = design.currentRevision;
  const evidence = revision.sourceEvidence;
  if (!project || design.ref.recordType !== "design.drawing-revision" || Object.hasOwn(design.scope, "contractId") || design.scope.projectId !== project.projectId ||
    design.scope.companyId !== project.designConsultantCompanyId || revision.businessVersion !== design.ref.businessVersion ||
    !sameRef(evidence.owningBusinessVersion, design.ref) || !sameScope(evidence.scope, design.scope) ||
    !fixture.facts.fileVersions.some((item) => sameEvidence(item, evidence))) return false;
  const handoff = design.approvedHandoff;
  if (design.state !== "approved") return handoff === null;
  if (!handoff || !sameRef(handoff.drawingRef, design.ref) || handoff.revision.drawingId !== revision.drawingId ||
    handoff.revision.revisionId !== revision.revisionId || handoff.revision.revisionCode !== revision.revisionCode ||
    handoff.revision.businessVersion !== revision.businessVersion || handoff.revision.fileVersionId !== evidence.fileVersionId ||
    handoff.technicalSignerId === handoff.ceoActorId || design.designDecisionActorIds.length !== 2 ||
    !design.designDecisionActorIds.includes(handoff.technicalSignerId) || !design.designDecisionActorIds.includes(handoff.ceoActorId) ||
    design.majorComments.some((item) => item.state !== "closed") ||
    handoff.closedMajorCommentRefs.length !== design.majorComments.length ||
    !handoff.closedMajorCommentRefs.every((ref) => design.majorComments.some((item) => sameRef(item.ref, ref)))) return false;
  return true;
}

function designApproved(design) {
  return design.state === "approved" && design.approvedHandoff !== null;
}

function exactShop(fixture, phaseCommand, contract) {
  const shop = fixture.facts.shops.find((item) => sameRef(item.ref, phaseCommand.shopRevision));
  const design = fixture.facts.designRevisions.find((item) => sameRef(item.ref, phaseCommand.designRevision));
  if (!shop || !design || shop.ref.recordType !== "shop-drawing" || !sameRef(shop.contractRef, contract.ref) ||
    !sameProjectContractScope(shop.scope, contract.scope) || !sameRef(shop.designRevision, design.ref) ||
    shop.designRevisionId !== phaseCommand.designRevisionId || shop.designRevisionId !== design.currentRevision.revisionId ||
    !designSourceValid(fixture, design, contract)) return undefined;
  if (!sameRef(shop.sourceEvidence.owningBusinessVersion, shop.ref) || !sameProjectContractScope(shop.sourceEvidence.scope, shop.scope)) return undefined;
  return { shop, design };
}

function exactContractTerms(contract) {
  return contract.signedTermsEvidenceRefs.length > 0 && contract.signedTermsEvidenceRefs.every((evidence) => sameRef(evidence.owningBusinessVersion, contract.ref) && sameProjectContractScope(evidence.scope, contract.scope));
}

function actionEvidence(fixture, phaseCommand, contract) {
  if (phaseCommand.action.startsWith("contract.")) return contract.signedTermsEvidenceRefs[0];
  if (phaseCommand.action === "site.activate") return currentHandover(fixture, contract, phaseCommand.handoverRevision)?.attachmentEvidenceRefs[0];
  if (phaseCommand.action.startsWith("shop.")) return fixture.facts.shops.find((shop) => sameRef(shop.ref, phaseCommand.shopRevision))?.sourceEvidence;
  if (phaseCommand.action.startsWith("programme.")) return fixture.facts.programme.sourceEvidence;
  return undefined;
}

function deriveOutcome(fixture, transition) {
  const phaseCommand = transition.command;
  const command = phaseCommand.command;
  const contract = contractFor(fixture, command.target);
  if (!contract || !sameRef(command.businessVersion, command.target)) return "denied";
  const grant = currentGrant(fixture, phaseCommand, contract);
  if (!grant || !grant.actions.includes(phaseCommand.action) || command.commandType !== phaseCommand.action) return "denied";
  const evidence = actionEvidence(fixture, phaseCommand, contract);
  if (!evidence || command.evidenceRefs.length !== 1 || !sameEvidence(command.evidenceRefs[0], evidence) ||
    !fixture.facts.fileVersions.some((fileVersion) => sameEvidence(fileVersion, evidence))) return "denied";
  if (phaseCommand.action === "contract.create-draft" && (!sameRef(phaseCommand.acceptedLoaRevision, contract.acceptedLoa) || phaseCommand.termsFileVersionId !== evidence.fileVersionId)) return "denied";
  const completed = command.retryKey && fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey);
  if (completed) {
    if (completed.inputFingerprint !== command.inputFingerprint || completed.grantId !== phaseCommand.grantId || completed.action !== phaseCommand.action || !sameRef(completed.target, command.target)) return "conflict";
    return "historical-result";
  }
  if (command.expectedConcurrencyVersion !== contract.versions.concurrencyVersion) return "denied";
  if (phaseCommand.action === "contract.create-draft") return grant.role === "OwnerProcurementManager" && contract.state === "Draft" && contract.signatures.length === 0 && acceptedLoaMatches(fixture, contract) && exactContractTerms(contract) ? "committed" : "denied";
  if (phaseCommand.action === "contract.record-signature") return ["OwnerCEO", "ContractorDirector"].includes(grant.role) && contract.signatures.some((signature) => signature.actorId === grant.actorId && signature.companyId === grant.companyId && signature.role === grant.role && signature.businessVersion === contract.ref.businessVersion) && contractHasSameVersionSignatures(fixture, contract) && exactContractTerms(contract) ? "committed" : "denied";
  if (phaseCommand.action === "site.activate") return grant.role === "OwnerProjectManager" && grant.actorId === currentHandover(fixture, contract, phaseCommand.handoverRevision)?.designatedOwnerProjectManagerId && contract.state === "Active" && contractHasSameVersionSignatures(fixture, contract) && handoverUnlocks(fixture, contract, phaseCommand.handoverRevision) ? "committed" : "denied";
  if (phaseCommand.action === "shop.submit") {
    const match = exactShop(fixture, phaseCommand, contract);
    if (contract.state !== "Active" || grant.companyId !== contract.awardedCompanyId || !contract.permittedSubmitterRoles.includes(grant.role) || !match || match.shop.status !== "Prepared" || match.shop.submitterGrantId !== grant.grantId) return "denied";
    const { design } = match;
    return designApproved(design) || phaseCommand.confirmedDesignWarning === true ? "committed" : "denied";
  }
  if (phaseCommand.action === "shop.decide") {
    const match = exactShop(fixture, phaseCommand, contract);
    const appointment = currentAppointment(fixture, contract);
    const assigned = fixture.facts.shopAssignments.some((item) => item.reviewerGrantId === phaseCommand.grantId && sameRef(item.contractRef, contract.ref) && sameRef(item.shopRevision, phaseCommand.shopRevision) && item.discipline === match?.shop.discipline);
    if (contract.state !== "Active" || grant.role !== "ExecutionSiteEngineer" || !match || match.shop.status !== "Submitted" || !appointment || grant.companyId !== appointment.companyId || !appointment.assignedReviewers.some((item) => item.actorId === grant.actorId && item.discipline === match.shop.discipline) || !assigned || match.design.designDecisionActorIds.includes(grant.actorId)) return "denied";
    const { design } = match;
    if (["Approved", "ApprovedWithComments"].includes(phaseCommand.decision) && !designApproved(design)) return "denied";
    if (["Rejected", "ReviseAndResubmit"].includes(phaseCommand.decision) && !phaseCommand.decisionReason?.trim()) return "denied";
    return "committed";
  }
  if (phaseCommand.action === "programme.approve") {
    const programme = fixture.facts.programme;
    const appointment = currentAppointment(fixture, contract);
    const override = programme.residentEngineerOverride;
    const overrideGrant = fixture.facts.grants.some((item) => item.status === "active" && item.actorId === override.actorId && item.role === "ExecutionResidentEngineer" && sameProjectContractScope(item.scope, contract.scope) && grantCompanyMatches(fixture, item, contract));
    const plannedCompletion = programme.activities.map((activity) => activity.plannedEnd).sort().at(-1);
    const validActivityDates = programme.activities.every((activity) => activity.plannedStart <= activity.plannedEnd);
    return contract.state === "Active" && appointment && grant.companyId === appointment.companyId && ["ExecutionResidentEngineer", "ExecutionScheduler"].includes(grant.role) && programme.ref.recordType === "programme" && sameRef(programme.contractRef, contract.ref) && sameRef(programme.ref, phaseCommand.programmeRevision) && sameRef(programme.sourceEvidence.owningBusinessVersion, programme.ref) && sameProjectContractScope(programme.scope, contract.scope) && sameProjectContractScope(programme.sourceEvidence.scope, contract.scope) && programme.status === "PendingApproval" && validActivityDates && (plannedCompletion === contract.completionDate || (sameRef(override.programmeRef, programme.ref) && override.actorId === appointment.residentEngineerActorId && overrideGrant && override.reason.trim().length > 0)) ? "committed" : "denied";
  }
  return "denied";
}

function semanticErrors(fixture) {
  const errors = [];
  for (const handoff of fixture.facts.tenderAwardHandoffs) {
    const contract = fixture.facts.contracts.find((item) => item.ref.recordId === handoff.contractId);
    const contractHandoff = contract?.tenderAwardHandoff;
    const expectedContractHandoff = {
      tender_id: handoff.tenderId, package_version: handoff.packageVersion, bid_id: handoff.bidId,
      bid_version: handoff.bidVersion, option_type: handoff.optionType, alternative_id: handoff.alternativeId,
      alternative_version: handoff.alternativeVersion, base_bid_version: handoff.baseBidVersion,
      base_scope_ref: handoff.baseScopeRef,
      team_members: handoff.teamMembers.map((member) => ({ member_id: member.memberId, team_version: member.teamVersion, cv_file_version_id: member.cvFileVersionId, cv_version: member.cvVersion })),
    };
    if (!contract || !contractHandoff || JSON.stringify(contractHandoff) !== JSON.stringify(expectedContractHandoff) || handoff.tenderId !== contract.acceptedTender.recordId || handoff.packageVersion !== contract.acceptedTender.businessVersion || handoff.bidVersion !== handoff.baseBidVersion || handoff.baseScopeRef.recordType !== "tender.bid-scope" || handoff.baseScopeRef.businessVersion !== handoff.baseBidVersion || handoff.teamMembers.some((member) => !member.memberId || !member.cvFileVersionId || member.teamVersion < 1 || member.cvVersion < 1) || (handoff.optionType === "alternative" && (!handoff.alternativeId || !handoff.alternativeVersion))) errors.push(`tenderAwardHandoffs/${handoff.contractId}: handoff must preserve exact awarded bid, option, base, and team/CV versions`);
  }
  for (const collection of ["contracts", "loaAcceptances", "handover", "designRevisions", "shops", "executionAppointments"]) {
    const seen = new Set();
    for (const item of fixture.facts[collection]) {
      const key = `${item.ref.recordType}/${item.ref.recordId}@${item.ref.businessVersion}`;
      if (seen.has(key)) errors.push(`${collection}: duplicate exact revision ${key}`);
      seen.add(key);
    }
  }
  const grantIds = new Set();
  for (const grant of fixture.facts.grants) {
    if (grantIds.has(grant.grantId)) errors.push(`grants: duplicate grant ${grant.grantId}`);
    grantIds.add(grant.grantId);
  }
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`events: duplicate event ${event.eventId}`);
    eventIds.add(event.eventId);
  }
  const fileVersions = new Map();
  for (const evidence of fixture.facts.fileVersions) {
    if (fileVersions.has(evidence.fileVersionId)) errors.push(`fileVersions/${evidence.fileVersionId}: duplicate identity`);
    fileVersions.set(evidence.fileVersionId, evidence);
  }
  const evidenceIsControlled = (evidence) => sameEvidence(fileVersions.get(evidence.fileVersionId), evidence);
  for (const transition of fixture.transitions) for (const ref of transition.sourceRefs) {
    const covered = fixture.provenance.sourceCriteria.some((declared) => {
      if (declared === ref) return true;
      const range = declared.match(/^(.*)\.(\d+)-(\d+)$/);
      const item = ref.match(/^(.*)\.(\d+)$/);
      return Boolean(range && item && range[1] === item[1] && Number(item[2]) >= Number(range[2]) && Number(item[2]) <= Number(range[3]));
    });
    if (!covered && !fixture.provenance.decisions.includes(ref)) errors.push(`transitions/${transition.id}: untraced source ${ref}`);
  }
  for (const contract of fixture.facts.contracts) {
    if (contract.ref.recordType !== "contract" || contract.ref.businessVersion !== contract.versions.businessVersion) errors.push(`contract/${contract.ref.recordId}: version facts disagree`);
    if (!acceptedLoaMatches(fixture, contract)) errors.push(`contract/${contract.ref.recordId}: accepted LOA inheritance is not exact`);
    if (!exactContractTerms(contract) || !contract.signedTermsEvidenceRefs.every(evidenceIsControlled)) errors.push(`contract/${contract.ref.recordId}: terms evidence is not immutable for this version and scope`);
    if (contract.state === "Active" && !contractHasSameVersionSignatures(fixture, contract)) errors.push(`contract/${contract.ref.recordId}: Active requires current same-version signatures`);
  }
  for (const design of fixture.facts.designRevisions) {
    const relatedContract = fixture.facts.contracts.find((contract) => contract.scope.projectId === design.scope.projectId);
    if (!relatedContract || !designSourceValid(fixture, design, relatedContract)) errors.push(`design/${design.ref.recordId}@${design.ref.businessVersion}: original source or approved handoff is inconsistent`);
  }
  for (const shop of fixture.facts.shops) if (!evidenceIsControlled(shop.sourceEvidence) || !sameRef(shop.sourceEvidence.owningBusinessVersion, shop.ref)) errors.push(`shop/${shop.ref.recordId}: source FileVersion does not bind exact revision`);
  const programme = fixture.facts.programme;
  const preview = programme.runtimeCompatibility?.sourcePreview;
  if (!evidenceIsControlled(programme.sourceEvidence) || !sameRef(programme.sourceEvidence.owningBusinessVersion, programme.ref)) errors.push("programme: source FileVersion does not bind exact revision");
  if (programme.runtimeCompatibility?.legacyApproval?.action !== "programme.approve" || programme.runtimeCompatibility.legacyApproval.mapsToReviewDecision !== "approve" || programme.runtimeCompatibility.submitAction !== "programme.submit" || programme.runtimeCompatibility.reviewAction !== "programme.review") errors.push("programme: legacy approval compatibility must map to the runtime submit/review vocabulary");
  if (!preview || preview.contractId !== programme.contractRef.recordId || preview.programmeId !== programme.ref.recordId || preview.businessVersion !== programme.ref.businessVersion || preview.fileVersionId !== programme.sourceEvidence.fileVersionId || preview.privateNoStore !== true) errors.push("programme: private source preview must pin the exact contract, programme revision, and FileVersion");
  const eventById = new Map(fixture.events.map((event) => [event.eventId, event]));
  const seenRetries = new Set();
  for (const item of fixture.completedCommands) {
    if (seenRetries.has(item.retryKey)) errors.push(`completedCommands: duplicate retryKey ${item.retryKey}`);
    seenRetries.add(item.retryKey);
    if (!eventById.has(item.result.eventId)) errors.push(`completedCommands/${item.retryKey}: result event is unknown`);
  }
  for (const transition of fixture.transitions) {
    const result = deriveOutcome(fixture, transition);
    if (transition.expected.outcome !== result) errors.push(`transitions/${transition.id}: derived outcome is ${result}`);
    const ids = transition.expected.eventIds;
    if (["denied", "conflict"].includes(result) && ids.length !== 0) errors.push(`transitions/${transition.id}: ${result} cannot emit an event`);
    if (["denied", "conflict"].includes(result) && !transition.expected.forbiddenEffects.includes("no mutation or event")) errors.push(`transitions/${transition.id}: denied/conflict outcome must forbid mutation and event`);
    if (result === "historical-result") {
      const prior = fixture.completedCommands.find((item) => item.retryKey === transition.command.command.retryKey);
      if (!prior || ids.length !== 1 || ids[0] !== prior.result.eventId) errors.push(`transitions/${transition.id}: retry must return stored event identity`);
    }
    if (result === "committed") {
      const event = eventById.get(ids[0]);
      const grant = fixture.facts.grants.find((item) => item.grantId === transition.command.grantId);
      const contract = contractFor(fixture, transition.command.command.target);
      const action = transition.command.action;
      const source = action === "site.activate" ? currentHandover(fixture, contract, transition.command.handoverRevision)?.ref : action.startsWith("shop.") ? transition.command.shopRevision : action === "programme.approve" ? transition.command.programmeRevision : transition.command.command.target;
      const resultRef = action.startsWith("shop.") || action === "programme.approve" ? source : transition.command.command.target;
      if (ids.length !== 1 || !event || !sameRef(event.source, source) || !sameRef(event.payload.result, resultRef) || !sameScope(event.scope, contract?.scope) || event.payload.transition !== action || event.causationId !== transition.command.command.commandId || event.attribution.actorId !== grant?.actorId || event.attribution.organisationId !== grant?.companyId || event.attribution.roleReference !== grant?.role || event.payload.evidenceRefs.length !== transition.command.command.evidenceRefs.length || event.payload.evidenceRefs.some((item, index) => !sameEvidence(item, transition.command.command.evidenceRefs[index]))) errors.push(`transitions/${transition.id}: committed event does not bind command, current actor and source`);
    }
    for (const eventId of ids) if (!eventById.has(eventId)) errors.push(`transitions/${transition.id}: expected event is unknown`);
  }
  const approved = fixture.transitions.filter((transition) => transition.command.action === "shop.decide" &&
    ["Approved", "ApprovedWithComments"].includes(transition.command.decision) && deriveOutcome(fixture, transition) === "committed")
    .map((transition) => fixture.facts.shops.find((shop) => sameRef(shop.ref, transition.command.shopRevision)));
  const currentApproved = approved.filter((shop) => shop && !approved.some((candidate) => candidate !== shop && candidate.ref.recordId === shop.ref.recordId && candidate.ref.businessVersion > shop.ref.businessVersion));
  if (fixture.facts.fieldRegister.length !== currentApproved.length) errors.push("fieldRegister: eligible decision count disagrees");
  for (const shop of currentApproved) if (!fixture.facts.fieldRegister.some((entry) => sameRef(entry.contractRef, shop.contractRef) && sameRef(entry.shopRevision, shop.ref) && sameRef(entry.designRevision, shop.designRevision) && entry.designRevisionId === shop.designRevisionId && entry.discipline === shop.discipline && entry.fileVersionId === shop.sourceEvidence.fileVersionId)) errors.push(`fieldRegister/${shop.ref.recordId}: exact eligible reference missing`);
  for (const entry of fixture.facts.fieldRegister) if (!currentApproved.some((shop) => sameRef(entry.shopRevision, shop.ref) && sameRef(entry.contractRef, shop.contractRef) && sameRef(entry.designRevision, shop.designRevision) && entry.designRevisionId === shop.designRevisionId && entry.fileVersionId === shop.sourceEvidence.fileVersionId)) errors.push(`fieldRegister/${entry.shopRevision.recordId}: ineligible or mismatched reference`);
  return errors;
}

export function validateContractsPhase({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = validator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `contracts-phase fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return semanticErrors(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateContractsPhase();
  if (errors.length) {
    console.error(`Contracts phase validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else console.log("Contracts phase validation passed: synthetic contract facts and guards are coherent.");
}
