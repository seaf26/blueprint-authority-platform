import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(root, "schemas");
const fixturePath = join(root, "fixtures", "tender.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/tender-fixture/v1";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const sameScope = (left, right) => left && right && ["projectId", "companyId", "contractId", "tenderId"].every((key) => left[key] === right[key]);
const refEqual = (left, right) => left?.recordType === right?.recordType && left?.recordId === right?.recordId && left?.businessVersion === right?.businessVersion;
const evidenceEqual = (left, right) => left?.fileVersionId === right?.fileVersionId && left?.fileId === right?.fileId && left?.objectVersionId === right?.objectVersionId && left?.checksumSha256 === right?.checksumSha256 && sameScope(left?.scope, right?.scope) && refEqual(left?.owningBusinessVersion, right?.owningBusinessVersion);
const memberEqual = (left, right) => left?.drawingId === right?.drawingId && left?.revisionId === right?.revisionId && left?.revisionCode === right?.revisionCode && left?.businessVersion === right?.businessVersion && evidenceEqual(left?.sourceEvidence, right?.sourceEvidence);
const refsEqual = (left, right) => left.length === right.length && left.every((ref, index) => refEqual(ref, right[index]));
const refsSetEqual = (left, right) => left.length === right.length && left.every((ref) => right.some((candidate) => refEqual(ref, candidate))) && new Set(left.map((ref) => ref.recordId)).size === left.length;

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((item) => item.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function currentCompany(facts, actorId, action) {
  const roles = { "tender.publish": ["Procurement.Manager"], "tender.register": ["Contractor.ContractsManager"], "tender.prequalification.submit": ["Contractor.ContractsManager"], "tender.prequalification.evaluate": ["Owner.TechnicalEvaluator"], "tender.documents.read": ["Contractor.Estimator"], "tender.status.read": ["Procurement.Manager", "Contractor.Estimator"], "tender.clarification.answer": ["Design.ProjectDirector"], "tender.addendum.publish": ["Procurement.Manager"], "tender.addendum.acknowledge": ["Contractor.Estimator"], "tender.bid.submit": ["Contractor.Estimator"], "tender.open": ["Tender.CommitteeChair", "Tender.CommitteeMember"], "tender.technical.evaluate": ["Owner.TechnicalEvaluator"], "tender.recommend": ["Procurement.Manager"], "tender.award.approve": ["Owner.CEO"], "tender.loa.accept": ["Contractor.Director"] };
  if (!facts.authenticatedActorIds.includes(actorId)) return null;
  const companies = new Set(facts.grants.filter((grant) => grant.actorId === actorId && grant.action === action && roles[action]?.includes(grant.roleReference) && grant.status === "active" && sameScope(grant.scope, facts.package.scope)).map((grant) => grant.companyId));
  return companies.size === 1 ? [...companies][0] : null;
}

function hasRole(facts, actorId, action, role) {
  return facts.grants.some((grant) => grant.actorId === actorId && grant.action === action && grant.roleReference === role && grant.status === "active" && sameScope(grant.scope, facts.package.scope));
}

export function publicationBlockers(facts) {
  const required = ["Architectural", "Structural", "MEP", "LowCurrent", "Civil"];
  return required.flatMap((discipline) => {
    const matches = facts.designFreezes.filter((item) => item.discipline === discipline);
    if (matches.length !== 1) return [{ discipline, reason: matches.length ? "duplicate-freeze" : "missing-freeze" }];
    const item = matches[0];
    if (!item.current || item.state !== "Frozen") return [{ discipline, reason: "not-current-frozen" }];
    if (item.drawingCondition !== "approved") return [{ discipline, reason: "drawing-condition-blocked" }];
    const source = facts.designSource.disciplinePackages.filter((entry) => entry.discipline === designDiscipline(discipline));
    if (source.length !== 1 || source[0].state !== "frozen" || !refEqual(source[0].ref, item.ref) || !sameScope(source[0].scope, item.scope) || item.ref.recordType !== "design.discipline-package" || item.scope.projectId !== facts.package.scope.projectId || !facts.package.designVersionRefs.some((ref) => refEqual(ref, item.ref))) return [{ discipline, reason: "scope-or-version-mismatch" }];
    if (!sourceMembersReady(facts, source[0])) return [{ discipline, reason: "revision-membership-mismatch" }];
    if (source[0].includedRevisions.some((member) => !facts.package.documentVersions.drawings.some((pin) => evidenceEqual(member.sourceEvidence, pin)))) return [{ discipline, reason: "drawing-pin-mismatch" }];
    return [];
  });
}

function designDiscipline(name) { return { Architectural: "architectural", Structural: "structural", MEP: "mep", LowCurrent: "low-current", Civil: "civil" }[name]; }

function sourceMembersReady(facts, sourcePackage) {
  const { drawingRegister, records } = facts.designSource;
  const registered = drawingRegister.map((ref) => records.find((record) => refEqual(record.ref, ref))).filter((record) => record?.discipline === sourcePackage.discipline);
  const members = sourcePackage.includedRevisions;
  return registered.length > 0 && registered.length === members.length &&
    members.every((member) => registered.some((record) => record.state === "approved" && record.scope.projectId === sourcePackage.scope.projectId && record.scope.companyId === sourcePackage.scope.companyId && record.ref.recordType === "design.drawing-revision" && record.ref.businessVersion === member.businessVersion && refEqual(member.sourceEvidence.owningBusinessVersion, record.ref) && sameScope(member.sourceEvidence.scope, record.scope) && memberEqual(member, record.currentRevision))) &&
    new Set(members.map((member) => member.revisionId)).size === members.length &&
    new Set(members.map((member) => member.drawingId)).size === members.length;
}

function allFiveFreezes(facts) {
  const source = facts.designSource;
  return facts.designFreezes.length === 5 && facts.package.designVersionRefs.length === 5 && source.disciplinePackages.length === 5 && new Set(facts.designFreezes.map((item) => item.ref.recordId)).size === 5 && new Set(source.disciplinePackages.map((item) => item.ref.recordId)).size === 5 && source.drawingRegister.length === source.records.length && new Set(source.drawingRegister.map((ref) => ref.recordId)).size === source.drawingRegister.length && source.drawingRegister.every((ref) => ref.recordType === "design.drawing-revision" && source.records.some((record) => refEqual(record.ref, ref))) && source.records.every((record) => source.drawingRegister.some((ref) => refEqual(ref, record.ref))) && publicationBlockers(facts).length === 0;
}

function packageDocumentsComplete(facts) {
  const { drawings, ...tenderDocuments } = facts.package.documentVersions;
  const own = Object.values(tenderDocuments);
  const all = [...own, ...drawings];
  const members = facts.designSource.disciplinePackages.flatMap((sourcePackage) => sourcePackage.includedRevisions);
  return own.length === 5 && drawings.length === members.length && new Set(all.map((item) => item.fileVersionId)).size === all.length && own.every((item) => validateEvidence(facts, item) && refEqual(item.owningBusinessVersion, packageRef(facts)) && sameScope(item.scope, facts.package.scope)) && drawings.every((item) => validateEvidence(facts, item) && item.owningBusinessVersion.recordType === "design.drawing-revision" && members.some((member) => evidenceEqual(member.sourceEvidence, item))) && members.every((member) => drawings.some((item) => evidenceEqual(item, member.sourceEvidence)));
}

function proposedPublicationRequestAligned(facts) {
  const request = facts.proposedPublicationRequest;
  const { package: tenderPackage, prequalification } = facts;
  const documents = tenderPackage.documentVersions;
  const keysEqual = (left, right) => left.length === right.length && left.every((value) => right.includes(value));
  const expectedKinds = prequalification.requiredEvidenceKinds;
  const hasNoLinePartition = !["boq_lines", "boq_line_ids", "boq_partitions"].some((key) => Object.hasOwn(request ?? {}, key));

  return request?.work_field_id === tenderPackage.workFieldId
    && request.scope?.kind === "sections"
    && Array.isArray(request.scope.section_refs)
    && request.scope.section_refs.length === 1
    && request.scope.section_refs[0] === tenderPackage.sectionNumber
    && request.boq_file_version_id === documents.boq.fileVersionId
    && request.penalty_rules_file_version_id === documents.penaltyRules.fileVersionId
    && JSON.stringify(request.specification_file_version_ids) === JSON.stringify([documents.specifications.fileVersionId])
    && JSON.stringify(request.condition_file_version_ids) === JSON.stringify([documents.conditions.fileVersionId])
    && request.alternatives_allowed === tenderPackage.alternativesAllowed
    && typeof request.proposed_penalty_text === "string" && request.proposed_penalty_text.length > 0
    && request.bid_bond_required === expectedKinds.includes("bidBond")
    && typeof request.bid_bond_requirement_text === "string" && request.bid_bond_requirement_text.length > 0
    && keysEqual(Object.keys(request.required_evidence_formats ?? {}), expectedKinds)
    && keysEqual(Object.keys(request.required_evidence_expiry ?? {}), expectedKinds)
    && expectedKinds.every((kind) => typeof request.required_evidence_expiry?.[kind] === "boolean" && request.required_evidence_expiry[kind] === prequalification.requiredEvidenceExpiry[kind])
    && request.prequalification?.initial_deadline === prequalification.initialDeadline
    && request.prequalification?.resubmission_deadline === prequalification.resubmissionDeadline
    && request.prequalification?.resubmission_rule === prequalification.resubmissionRule
    && request.bid_deadline === tenderPackage.bidDeadline
    && request.opening_at === tenderPackage.openingScheduledAt
    && hasNoLinePartition;
}

const issuedDocumentRefs = (facts) => Object.values(facts.package.documentVersions).flatMap((value) => Array.isArray(value) ? value : [value]);

function qualified(facts, companyId, at = facts.now) {
  const cfg = facts.prequalification;
  const required = cfg.requiredEvidenceKinds;
  if (!prequalificationRequirementsReady(facts)) return false;
  return facts.registrations.some((item) => item.companyId === companyId && item.packageId === facts.package.id) && facts.qualifications.some((item) => {
    if (item.companyId !== companyId || item.packageId !== facts.package.id || item.packageVersion !== facts.package.businessVersion || item.status !== "Pass"
      || item.requirementsVersionId !== cfg.requirementsVersionId || item.decisionRef.recordType !== "tender.qualification"
      || item.submissionRef.recordType !== "tender.qualification-attempt") return false;
    const attempt = cfg.attempts.find((candidate) => candidate.companyId === companyId && candidate.packageId === facts.package.id
      && candidate.attempt === item.attempt && refEqual(candidate.ref, item.submissionRef));
    return attempt?.requirementsVersionId === cfg.requirementsVersionId
      && JSON.stringify(attempt.evidenceRefs) === JSON.stringify(item.evidence.map((entry) => entry.ref))
      && item.evidence.length === required.length
      && new Set(item.evidence.map((entry) => entry.kind)).size === required.length
      && required.every((kind) => item.evidence.some((entry) => entry.kind === kind
        && (!cfg.requiredEvidenceExpiry[kind] || entry.expiresAt != null)
        && (entry.expiresAt == null || Date.parse(entry.expiresAt) > Date.parse(at))
        && validateEvidence(facts, entry.ref) && refEqual(entry.ref.owningBusinessVersion, item.submissionRef)
        && entry.ref.scope.companyId === companyId && entry.ref.scope.tenderId === facts.package.id));
  });
}

function prequalificationRequirementsReady(facts) {
  const cfg = facts.prequalification;
  const baseline = ["companyRegistration", "projectHistory", "employeeCount", "equipment", "financialStatements", "solvencyLetter"];
  const required = cfg?.requiredEvidenceKinds;
  const expiry = cfg?.requiredEvidenceExpiry;
  return cfg?.packageId === facts.package.id && cfg.maxAttempts === 2 && typeof cfg.requirementsVersionId === "string"
    && Array.isArray(required) && required.length >= baseline.length && required.length <= baseline.length + 1
    && new Set(required).size === required.length && baseline.every((kind) => required.includes(kind))
    && required.every((kind) => baseline.includes(kind) || kind === "bidBond")
    && expiry && typeof expiry === "object" && !Array.isArray(expiry)
    && Object.keys(expiry).length === required.length
    && required.every((kind) => typeof expiry[kind] === "boolean");
}

export function projectIssuedTenderDocuments({ facts, actorId, serverTime = facts.now }) {
  const companyId = currentCompany(facts, actorId, "tender.documents.read");
  if (!companyId || !qualified(facts, companyId, serverTime) || !allFiveFreezes(facts) || !packageDocumentsComplete(facts)) return null;
  return {
    package_id: facts.package.id,
    project_id: facts.package.scope.projectId,
    package_business_version: facts.package.businessVersion,
    package_record_version: facts.package.concurrencyVersion,
    issued_at: facts.package.issuedAt,
    documents: Object.entries(facts.package.documentVersions).flatMap(([kind, value]) => (Array.isArray(value) ? value : [value]).map((ref) => {
      const member = kind === "drawings" ? facts.designSource.disciplinePackages.flatMap((sourcePackage) => sourcePackage.includedRevisions.map((revision) => ({ sourcePackage, revision }))).find((entry) => evidenceEqual(entry.revision.sourceEvidence, ref)) : null;
      return { kind, file_version_id: ref.fileVersionId, ...(member ? { source: { design_package_id: member.sourcePackage.ref.recordId, design_package_version: member.sourcePackage.ref.businessVersion, drawing_id: member.revision.drawingId, revision_id: member.revision.revisionId, revision_code: member.revision.revisionCode, revision_version: member.revision.businessVersion } } : {}) };
    })),
    addenda: facts.addenda.map((item) => ({
      id: item.ref.recordId,
      number: item.number,
      business_version: item.ref.businessVersion,
      issued_at: item.issuedAt,
      acknowledged: facts.acknowledgements.some((ack) => ack.companyId === companyId && ack.packageId === facts.package.id
        && ack.addendumNumber === item.number && ack.addendumVersion === item.ref.businessVersion && ack.acknowledged),
      ...(item.supersedesNumber ? { supersedes_number: item.supersedesNumber } : {}),
      changed_file_version_ids: item.affectedEvidenceRefs.map((ref) => ref.fileVersionId),
    }))
  };
}

export function projectTenderStatus({ facts, actorId }) {
  const companyId = currentCompany(facts, actorId, "tender.status.read");
  if (!companyId) return null;
  const receipts = [facts.bidReceipt, ...facts.otherBidReceipts];
  if (companyId === facts.package.ownerCompanyId && hasRole(facts, actorId, "tender.status.read", "Procurement.Manager")) {
    const registered = facts.registrations.filter((item) => item.packageId === facts.package.id);
    const passed = facts.qualifications.filter((item) => item.packageId === facts.package.id && item.status === "Pass" && qualified(facts, item.companyId, facts.now));
    const submitted = receipts.filter((item) => item.state === "sealed" && refEqual(item.packageRef, packageRef(facts)));
    const bidWindowClosed = Date.parse(facts.now) >= Date.parse(facts.package.bidDeadline);
    const pendingItems = facts.clarifications.filter((item) => !item.response || item.response.status === "ScopeChangePending" && !facts.addenda.some((addendum) => refEqual(addendum.sourceClarificationRef, item.response.ref))).map((item) => ({ kind: "clarification", recordId: item.questionRef.recordId, accountableParty: "Design.ProjectDirector", ageMinutes: Math.max(0, Math.floor((Date.parse(facts.now) - Date.parse(item.askedAt)) / 60_000)) }));
    for (const addendum of facts.addenda.filter((item) => item.requiredAcknowledgement)) for (const qualification of passed) if (!facts.acknowledgements.some((ack) => ack.companyId === qualification.companyId && ack.packageId === facts.package.id && ack.addendumNumber === addendum.number && ack.addendumVersion === addendum.ref.businessVersion && ack.acknowledged)) pendingItems.push({ kind: "addendum", recordId: addendum.ref.recordId, accountableParty: "Contractor", ageMinutes: Math.max(0, Math.floor((Date.parse(facts.now) - Date.parse(addendum.issuedAt)) / 60_000)) });
    return { audience: "owner", packageId: facts.package.id, projectId: facts.package.scope.projectId, packageBusinessVersion: facts.package.businessVersion, bidDeadlineVersion: facts.package.bidDeadlineVersion ?? 1, stage: facts.package.state, counts: { registered: registered.length, qualified: passed.length, disqualified: facts.qualifications.filter((item) => item.packageId === facts.package.id && item.status === "Fail").length, bidSubmitted: submitted.length, noBidQualified: bidWindowClosed ? passed.filter((item) => !submitted.some((receipt) => receipt.companyId === item.companyId)).length : 0 }, deadlines: { prequalification: facts.package.prequalificationDeadline, bid: facts.package.bidDeadline, opening: facts.package.openingScheduledAt }, pendingItems };
  }
  if (!hasRole(facts, actorId, "tender.status.read", "Contractor.Estimator")) return null;
  const decision = facts.qualifications.find((item) => item.companyId === companyId && item.packageId === facts.package.id);
  const hasSubmittedBid = receipts.some((item) => item.companyId === companyId && refEqual(item.packageRef, packageRef(facts)));
  const bidWindowClosed = facts.package.state === "closed" || Date.parse(facts.now) >= Date.parse(facts.package.bidDeadline);
  return { audience: "contractor", packageId: facts.package.id, projectId: facts.package.scope.projectId, stage: facts.package.state, packageBusinessVersion: facts.package.businessVersion, bidDeadlineVersion: facts.package.bidDeadlineVersion ?? 1, bidDeadline: facts.package.bidDeadline, registration: facts.registrations.some((item) => item.companyId === companyId && item.packageId === facts.package.id) ? "registered" : "none", qualification: decision?.status === "Pass" && !qualified(facts, companyId, facts.now) ? "not-current" : decision?.status ?? "none", acknowledgedAddendumNumbers: facts.acknowledgements.filter((item) => item.companyId === companyId && item.packageId === facts.package.id && item.acknowledged).map((item) => item.addendumNumber), bidStatus: hasSubmittedBid ? "submitted" : bidWindowClosed ? "no-bid" : "not-submitted", clarificationIds: facts.clarifications.filter((item) => item.requesterCompanyId === companyId).map((item) => item.questionRef.recordId) };
}

function prequalificationSubmitReady(facts, companyId, command, at) {
  const cfg = facts.prequalification;
  const own = cfg.attempts.filter((item) => item.companyId === companyId && item.packageId === facts.package.id).sort((a, b) => a.attempt - b.attempt);
  const submitted = own.find((item) => item.submittedAt === at && refEqual(item.ref, facts.resultRecords["tender.prequalification.submit"]));
  const prior = own.find((item) => item.attempt === submitted?.attempt - 1);
  const limit = submitted?.attempt === 1 ? cfg.initialDeadline : cfg.resubmissionDeadline;
  const decision = facts.qualifications.find((item) => item.companyId === companyId && refEqual(item.submissionRef, submitted?.ref));
  return prequalificationRequirementsReady(facts) && submitted?.requirementsVersionId === cfg.requirementsVersionId
    && decision?.requirementsVersionId === cfg.requirementsVersionId && cfg.packageId === facts.package.id
    && facts.registrations.some((item) => item.companyId === companyId && item.packageId === facts.package.id)
    && submitted?.status === "Submitted" && submitted.attempt <= cfg.maxAttempts && Date.parse(at) < Date.parse(limit)
    && (submitted.attempt === 1 || prior?.status === "Fail" && prior.failureReason && refEqual(prior.decisionRef, command.sourceRefs[0]))
    && submitted.evidenceRefs.length === cfg.requiredEvidenceKinds.length && JSON.stringify(submitted.evidenceRefs) === JSON.stringify(command.evidenceRefs)
    && submitted.evidenceRefs.every((ref) => validateEvidence(facts, ref) && refEqual(ref.owningBusinessVersion, submitted.ref) && ref.scope.companyId === companyId)
    && decision?.evidence.length === cfg.requiredEvidenceKinds.length
    && cfg.requiredEvidenceKinds.every((kind) => decision.evidence.some((entry) => entry.kind === kind
      && (entry.expiresAt == null || Date.parse(entry.expiresAt) > Date.parse(at))
      && submitted.evidenceRefs.some((ref) => ref.fileVersionId === entry.ref.fileVersionId)))
    && new Set(cfg.requiredEvidenceKinds).size === cfg.requiredEvidenceKinds.length;
}

function prequalificationEvaluationReady(facts, actorId, command, at) {
  const q = facts.qualifications.find((item) => item.decisionAt === at && item.evaluatorActorId === actorId);
  const decision = command.qualificationDecision;
  return q && decision?.status === q.status && decision.requirementsVersionId === facts.prequalification.requirementsVersionId
    && q.requirementsVersionId === facts.prequalification.requirementsVersionId
    && refEqual(q.decisionRef, facts.resultRecords["tender.prequalification.evaluate"])
    && q.packageId === facts.package.id && q.packageVersion === facts.package.businessVersion
    && q.attempt <= facts.prequalification.maxAttempts && refsEqual(command.sourceRefs, [q.submissionRef])
    && qualified(facts, q.companyId, at);
}

function acknowledgementsComplete(facts, companyId) {
  const acknowledgements = facts.acknowledgements.filter((item) => item.companyId === companyId && item.packageId === facts.package.id);
  return new Set(facts.addenda.map((item) => item.number)).size === facts.addenda.length && facts.addenda.every((item) => item.packageId === facts.package.id && item.packageVersion === facts.package.businessVersion && item.ref.recordType === "tender.addendum" && item.affectedEvidenceRefs.every((ref) => validateEvidence(facts, ref) && refEqual(ref.owningBusinessVersion, item.ref)) && (!item.supersedesNumber || facts.addenda.some((prior) => prior.number === item.supersedesNumber && prior.number < item.number))) && facts.addenda.filter((item) => item.requiredAcknowledgement).every((item) => acknowledgements.some((ack) => ack.addendumNumber === item.number && ack.addendumVersion === item.ref.businessVersion && ack.packageVersion === facts.package.businessVersion && ack.acknowledged && Date.parse(ack.acknowledgedAt) >= Date.parse(item.issuedAt)));
}

function clarificationReady(facts, actorId, companyId, command, at) {
  const clarification = facts.clarifications.find((item) => refEqual(item.questionRef, command.target));
  const appointment = facts.clarificationAppointment;
  if (!clarification || !appointment.active || appointment.phase !== "Tender" || appointment.actorId !== actorId || appointment.companyId !== companyId || appointment.projectId !== facts.package.scope.projectId || appointment.packageId !== facts.package.id || !refsEqual(command.sourceRefs, [clarification.questionRef])) return false;
  const response = clarification.response;
  if (!response) return false;
  const addendum = facts.addenda.find((item) => item.number === response.publishedAddendumNumber && item.packageId === facts.package.id && Date.parse(item.issuedAt) >= Date.parse(response.respondedAt));
  return refEqual(clarification.packageRef, packageRef(facts)) && clarification.questionRef.recordType === "tender.clarification" && response.ref.recordId === clarification.questionRef.recordId && response.ref.businessVersion > clarification.questionRef.businessVersion && qualified(facts, clarification.requesterCompanyId, clarification.askedAt) && issuedDocumentRefs(facts).some((item) => item.fileVersionId === clarification.sourceFileVersionId) && Date.parse(clarification.askedAt) < Date.parse(facts.clarificationDeadline) && response.authorActorId === actorId && response.authorCompanyId === companyId && response.respondedAt === at && Date.parse(at) >= Date.parse(clarification.askedAt) && command.responseIntent?.status === response.status && command.responseIntent.reason === response.reason && (response.status === "OutOfScope" ? Boolean(response.reason) && (response.visibility === "requester-only" || response.visibility === "published-addendum" && addendum) : response.status === "ScopeChangePending" ? response.visibility === "requester-only" && Number.isInteger(response.requiredAddendumNumber) && !response.publishedAddendumNumber : response.visibility === "requester-only");
}

function addendumReady(facts, command, at) {
  const addendum = facts.addenda.find((item) => refEqual(item.ref, facts.resultRecords["tender.addendum.publish"]));
  const clarification = facts.clarifications.find((item) => refEqual(item.response?.ref, addendum?.sourceClarificationRef));
  return addendum?.state === "issued" && addendum.packageId === facts.package.id && addendum.packageVersion === facts.package.businessVersion && addendum.issuedAt === at && clarification?.response.status === "ScopeChangePending" && clarification.response.requiredAddendumNumber === addendum.number && Date.parse(at) > Date.parse(clarification.response.respondedAt) && refsEqual(command.sourceRefs, [clarification.response.ref]) && JSON.stringify(command.evidenceRefs) === JSON.stringify(addendum.affectedEvidenceRefs) && addendum.affectedEvidenceRefs.every((ref) => validateEvidence(facts, ref) && refEqual(ref.owningBusinessVersion, addendum.ref));
}

function openingReady(facts) {
  const { opening } = facts;
  return opening.configurationPresent && opening.appointedAttendeeActorIds.length >= opening.threshold && Date.parse(facts.now) >= Date.parse(opening.scheduledAt) && new Set(opening.actualAttendeeActorIds).size === opening.actualAttendeeActorIds.length && opening.actualAttendeeActorIds.length >= opening.threshold && opening.actualAttendeeActorIds.every((actorId) => opening.appointedAttendeeActorIds.includes(actorId) && opening.appointments.some((appointment) => appointment.actorId === actorId && appointment.companyId === facts.package.ownerCompanyId && appointment.packageId === facts.package.id && appointment.active) && currentCompany(facts, actorId, "tender.open") === facts.package.ownerCompanyId) && eligibleSealedReceipts(facts).length > 0 && refsSetEqual(facts.openingRecord.openedBidRefs, eligibleSealedReceipts(facts).map((item) => item.ref));
}

function eligibleSealedReceipts(facts) {
  return [facts.bidReceipt, ...facts.otherBidReceipts].filter((receipt) => {
    const technical = facts.evidence.find((item) => item.fileVersionId === receipt.technicalFileVersionId);
    const financial = facts.financialEnvelopes.find((item) => item.id === receipt.financialEnvelopeId);
    return receipt.state === "sealed" && receipt.ref.recordType === "tender.bid" && refEqual(receipt.packageRef, packageRef(facts)) && Date.parse(receipt.receivedAt) < Date.parse(facts.package.bidDeadline) && qualified(facts, receipt.companyId, receipt.receivedAt) && acknowledgementsComplete(facts, receipt.companyId) && technical && technical.scope.companyId === receipt.companyId && refEqual(technical.owningBusinessVersion, receipt.ref) && validateEvidence(facts, technical) && financial && financial.tenderId === facts.package.id && financial.projectId === facts.package.scope.projectId && financial.companyId === receipt.companyId && financial.sealedBidId === receipt.ref.recordId && financial.protection === "aes-256-gcm";
  });
}

function minutesSigned(facts) {
  const actual = facts.opening.actualAttendeeActorIds;
  const minutes = facts.minutes;
  return refEqual(minutes.openingRef, facts.openingRecord.ref) && refEqual(minutes.packageRef, packageRef(facts)) && minutes.openedAt === facts.openingRecord.openedAt && JSON.stringify(minutes.actualAttendeeActorIds) === JSON.stringify(actual) && refsSetEqual(minutes.bidLines.map((item) => item.bidRef), facts.openingRecord.openedBidRefs) && [...minutes.excludedBidRefs, ...minutes.withdrawnBidRefs, ...minutes.tiedBidRefs].every((ref) => facts.openingRecord.openedBidRefs.some((item) => refEqual(item, ref))) && new Set(actual).size === actual.length && minutes.signatures.length === actual.length && new Set(minutes.signatures.map((item) => item.actorId)).size === actual.length && minutes.signatures.every((item) => actual.includes(item.actorId) && item.version === minutes.version && item.companyId === facts.package.ownerCompanyId && item.roleReference.startsWith("Tender.Committee") && Date.parse(item.signedAt) >= Date.parse(facts.openingRecord.openedAt));
}

function targetMatches(facts, command) {
  const target = command.commandType === "tender.loa.accept" ? { recordType: "tender.loa", recordId: facts.loa.id, businessVersion: facts.loa.businessVersion } : command.commandType === "tender.clarification.answer" ? facts.clarifications.find((item) => refEqual(item.questionRef, command.target))?.questionRef : command.commandType === "tender.addendum.acknowledge" ? facts.addenda.find((item) => refEqual(item.ref, command.target))?.ref : { recordType: "tender.package", recordId: facts.package.id, businessVersion: facts.package.businessVersion };
  const version = command.commandType === "tender.loa.accept" ? facts.loa.concurrencyVersion : command.commandType === "tender.clarification.answer" ? facts.clarifications.find((item) => refEqual(item.questionRef, target))?.questionConcurrencyVersion : command.commandType === "tender.addendum.acknowledge" ? facts.addenda.find((item) => refEqual(item.ref, target))?.concurrencyVersion : facts.package.concurrencyVersion;
  return refEqual(command.target, target) && command.expectedConcurrencyVersion === version;
}

function packageRef(facts) { return { recordType: "tender.package", recordId: facts.package.id, businessVersion: facts.package.businessVersion }; }

function technicalReady(facts) {
  const report = facts.technicalReport;
  const receipts = eligibleSealedReceipts(facts);
  return refEqual(report.ref, facts.resultRecords["tender.technical.evaluate"]) && refEqual(report.packageRef, packageRef(facts)) && refEqual(report.openingRef, facts.openingRecord.ref) && report.criteriaVersion === facts.package.technicalCriteriaVersion && refsSetEqual(facts.openingRecord.openedBidRefs, receipts.map((item) => item.ref)) && report.assessments.length === receipts.length && receipts.every((receipt) => report.assessments.filter((assessment) => refEqual(assessment.bidRef, receipt.ref) && assessment.reason.length > 0 && assessment.evidenceRef.fileVersionId === receipt.technicalFileVersionId && validateEvidence(facts, assessment.evidenceRef)).length === 1);
}

function comparisonReady(facts) {
  const { comparison, recommendation } = facts;
  const eligible = comparison.ranking.filter((row) => row.technicalStatus === "Pass");
  const selected = eligible.find((row) => refEqual(row.bidRef, recommendation.selectedBidRef));
  return technicalReady(facts) && comparison.final && refEqual(comparison.packageRef, packageRef(facts)) && refEqual(comparison.technicalReportRef, facts.technicalReport.ref) && eligible.length > 0 && eligible.length === facts.technicalReport.assessments.filter((item) => item.status === "Pass").length && comparison.ranking.every((row) => refEqual(row.packageRef, packageRef(facts)) && row.technicalStatus === "Pass" && facts.technicalReport.assessments.some((assessment) => refEqual(assessment.bidRef, row.bidRef) && assessment.status === row.technicalStatus)) && selected?.rank === 1 && (eligible.length > 1 && eligible.filter((row) => row.rank === 1).length === 1 || comparison.committeeDecisionRef?.recordType === "tender.committee-decision");
}

function recommendationReady(facts) {
  const r = facts.recommendation;
  return minutesSigned(facts) && comparisonReady(facts) && refEqual(r.ref, facts.resultRecords["tender.recommend"]) && refEqual(r.packageRef, packageRef(facts)) && refEqual(r.minutesRef, facts.minutes.ref) && refEqual(r.comparisonRef, facts.comparison.ref) && r.writtenJustification.length > 0 && facts.comparison.ranking.some((row) => refEqual(row.bidRef, r.selectedBidRef) && row.rank === 1 && row.technicalStatus === "Pass");
}

function loaReady(facts) {
  const { loa, awardApproval, recommendation, comparison, package: tenderPackage } = facts;
  const selected = comparison.ranking.find((row) => refEqual(row.bidRef, recommendation.selectedBidRef));
  return recommendationReady(facts) && refEqual(awardApproval.recommendationRef, recommendation.ref) && refEqual(loa.awardRef, awardApproval.ref) && refEqual(loa.recommendationRef, recommendation.ref) && refEqual(loa.selectedBidRef, recommendation.selectedBidRef) && refEqual(loa.packageRef, packageRef(facts)) && loa.packageId === tenderPackage.id && loa.companyId === selected?.companyId && loa.sectionNumber === tenderPackage.sectionNumber && JSON.stringify(loa.addendumNumbers) === JSON.stringify(facts.addenda.map((item) => item.number)) && loa.penaltyRuleFileVersionId === tenderPackage.documentVersions.penaltyRules.fileVersionId;
}

function handoffReady(facts, command) {
  const { handoff, loa, loaAcceptance } = facts;
  return refEqual(handoff.acceptedLoaRef, command.target) && refEqual(handoff.acceptanceRef, loaAcceptance.ref) && refEqual(handoff.awardRef, loa.awardRef) && refEqual(handoff.recommendationRef, loa.recommendationRef) && handoff.companyId === loa.companyId && refEqual(handoff.packageRef, loa.packageRef) && handoff.sectionNumber === loa.sectionNumber && JSON.stringify(handoff.addendumNumbers) === JSON.stringify(loa.addendumNumbers) && handoff.acceptanceEvidenceRef.fileVersionId === loaAcceptance.evidenceRef.fileVersionId && validateEvidence(facts, handoff.acceptanceEvidenceRef);
}

function derive(fixture, transition) {
  const { facts } = fixture;
  const { command, actorId, serverTime } = transition;
  const companyId = currentCompany(facts, actorId, command.commandType);
  if (!companyId) return "denied";
  const completed = fixture.completedCommands.find((item) => item.retryKey === command.retryKey);
  if (completed) return completed.inputFingerprint === command.inputFingerprint && completed.commandType === command.commandType && completed.actorId === actorId && refEqual(completed.target, command.target) && completed.expectedConcurrencyVersion === command.expectedConcurrencyVersion && refsEqual(completed.sourceRefs, command.sourceRefs) && JSON.stringify(completed.evidenceRefs) === JSON.stringify(command.evidenceRefs) ? "historical-result" : "conflict";
  if (!targetMatches(facts, command)) return "denied";
  switch (command.commandType) {
    case "tender.publish": return companyId === facts.package.ownerCompanyId && serverTime === facts.package.issuedAt && allFiveFreezes(facts) && packageDocumentsComplete(facts) && refsEqual(command.sourceRefs, facts.package.designVersionRefs) && JSON.stringify(command.evidenceRefs) === JSON.stringify(issuedDocumentRefs(facts)) ? "committed" : "denied";
    case "tender.register": return Date.parse(serverTime) >= Date.parse(facts.package.issuedAt) && Date.parse(serverTime) < Date.parse(facts.package.bidDeadline) && companyId !== facts.package.ownerCompanyId ? (facts.registrations.some((item) => item.companyId === companyId && item.packageId === facts.package.id) ? "historical-result" : "committed") : "denied";
    case "tender.prequalification.submit": return companyId !== facts.package.ownerCompanyId && prequalificationSubmitReady(facts, companyId, command, serverTime) ? "committed" : "denied";
    case "tender.prequalification.evaluate": return companyId === facts.package.ownerCompanyId && prequalificationEvaluationReady(facts, actorId, command, serverTime) ? "committed" : "denied";
    case "tender.documents.read": return projectIssuedTenderDocuments({ facts, actorId, serverTime }) ? "allowed" : "denied";
    case "tender.status.read": return projectTenderStatus({ facts, actorId }) ? "allowed" : "denied";
    case "tender.clarification.answer": return clarificationReady(facts, actorId, companyId, command, serverTime) ? "committed" : "denied";
    case "tender.addendum.publish": return companyId === facts.package.ownerCompanyId && addendumReady(facts, command, serverTime) ? "committed" : "denied";
    case "tender.addendum.acknowledge": {
      const addendum = facts.addenda.find((item) => refEqual(item.ref, command.target));
      const ack = facts.acknowledgements.find((item) => item.companyId === companyId && item.packageId === facts.package.id && item.addendumNumber === addendum?.number && item.addendumVersion === addendum.ref.businessVersion);
      return qualified(facts, companyId, serverTime) && addendum?.state === "issued" && Date.parse(serverTime) >= Date.parse(addendum.issuedAt) && ack?.acknowledged && ack.actorId === actorId && ack.acknowledgedAt === serverTime && refEqual(ack.ref, facts.resultRecords["tender.addendum.acknowledge"]) && refsEqual(command.sourceRefs, [packageRef(facts)]) ? "committed" : "denied";
    }
    case "tender.bid.submit": return Date.parse(serverTime) >= Date.parse(facts.package.issuedAt) && qualified(facts, companyId, serverTime) && acknowledgementsComplete(facts, companyId) && command.evidenceRefs.length === 1 && command.evidenceRefs[0].fileVersionId === facts.bidFiles.technical.fileVersionId && validateEvidence(facts, command.evidenceRefs[0]) && command.financialEnvelopeId === facts.bidReceipt.financialEnvelopeId && facts.financialEnvelopes.some((item) => item.id === command.financialEnvelopeId && item.tenderId === facts.package.id && item.companyId === companyId && item.protection === "aes-256-gcm") && facts.bidReceipt.companyId === companyId && refEqual(facts.bidReceipt.packageRef, command.target) && facts.bidReceipt.receivedAt === serverTime && Date.parse(serverTime) < Date.parse(facts.package.bidDeadline) ? "committed" : "denied";
    case "tender.open": return facts.package.state === "closed" && companyId === facts.package.ownerCompanyId && hasRole(facts, actorId, "tender.open", "Tender.CommitteeChair") && openingReady(facts) && Date.parse(serverTime) >= Date.parse(facts.opening.scheduledAt) && Date.parse(serverTime) >= Date.parse(facts.package.bidDeadline) ? "committed" : "denied";
    case "tender.technical.evaluate": return companyId === facts.package.ownerCompanyId && refsEqual(command.sourceRefs, [facts.openingRecord.ref, facts.bidReceipt.ref]) && refEqual(command.technicalDecision?.bidRef, facts.bidReceipt.ref) && command.technicalDecision?.status === facts.technicalReport.assessments[0].status && command.technicalDecision.reason === facts.technicalReport.assessments[0].reason && technicalReady(facts) ? "committed" : "denied";
    case "tender.recommend": return companyId === facts.package.ownerCompanyId && actorId === facts.recommendation.preparedByActorId && serverTime === facts.recommendation.submittedAt && refsEqual(command.sourceRefs, [facts.minutes.ref, facts.comparison.ref, facts.bidReceipt.ref]) && recommendationReady(facts) ? "committed" : "denied";
    case "tender.award.approve": return companyId === facts.package.ownerCompanyId && actorId === facts.awardApproval.approvedByActorId && serverTime === facts.awardApproval.approvedAt && facts.recommendation.preparedByActorId !== actorId && refsEqual(command.sourceRefs, [facts.recommendation.ref]) && recommendationReady(facts) && refEqual(facts.awardApproval.recommendationRef, facts.recommendation.ref) && loaReady(facts) ? "committed" : "denied";
    case "tender.loa.accept": return facts.loa.state === "issued" && companyId === facts.loa.companyId && Date.parse(serverTime) < Date.parse(facts.loa.deadline) && refsEqual(command.sourceRefs, [facts.awardApproval.ref]) && loaReady(facts) && refEqual(facts.loaAcceptance.issuedLoaRef, command.target) && refEqual(facts.loaAcceptance.ref, facts.resultRecords["tender.loa.accept"]) && facts.loaAcceptance.companyId === companyId && facts.loaAcceptance.actorId === actorId && facts.loaAcceptance.acceptedAt === serverTime && validateEvidence(facts, facts.loaAcceptance.evidenceRef) && handoffReady(facts, command) ? "committed" : "denied";
    default: return "denied";
  }
}

function bidDenialReason(facts, transition) {
  const { command, actorId, serverTime } = transition;
  const companyId = currentCompany(facts, actorId, "tender.bid.submit");
  if (!companyId) return "FORBIDDEN";
  if (!targetMatches(facts, command)) return "STALE_VERSION";
  if (!qualified(facts, companyId, serverTime)) return "NOT_QUALIFIED";
  if (!acknowledgementsComplete(facts, companyId)) return "MISSING_ADDENDUM_ACK";
  if (Date.parse(serverTime) >= Date.parse(facts.package.bidDeadline)) return "BID_DEADLINE_PASSED";
  if (command.evidenceRefs.length < 2) return "INCOMPLETE_BID_FILES";
  if (facts.bidReceipt.companyId === companyId && facts.bidReceipt.receivedAt !== serverTime) return "DUPLICATE_SEALED_BID";
  return "FORBIDDEN";
}

function validateEvidence(facts, evidence) {
  return facts.evidence.some((candidate) => candidate.fileVersionId === evidence.fileVersionId && candidate.fileId === evidence.fileId && candidate.objectVersionId === evidence.objectVersionId && candidate.checksumSha256 === evidence.checksumSha256 && sameScope(candidate.scope, evidence.scope) && refEqual(candidate.owningBusinessVersion, evidence.owningBusinessVersion));
}

function semanticErrors(fixture) {
  const errors = [];
  if (fixture.facts.package.scope.tenderId !== fixture.facts.package.id) errors.push("package scope does not identify its exact tender");
  if (!proposedPublicationRequestAligned(fixture.facts)) errors.push("proposed publication request does not align with declared section, exact document versions, evidence-expiry policy, and source facts");
  if (fixture.facts.package.prequalificationDeadline !== fixture.facts.prequalification.resubmissionDeadline) errors.push("package and prequalification deadline sources disagree");
  if (fixture.facts.package.openingScheduledAt !== fixture.facts.opening.scheduledAt) errors.push("package and opening schedule sources disagree");
  if (Date.parse(fixture.facts.now) > Date.parse(fixture.facts.package.bidDeadline) && fixture.facts.package.state !== "closed") errors.push("post-deadline package must be closed");
  const criteria = ["BA-D14 AC1", "BA-D14 AC2", "BA-D14 AC3", "BA-D14 AC4", "BA-T01 AC2", "BA-T02 AC2", "BA-T03 AC2", "BA-T04 AC2", "BA-T05 AC2", "BA-T05 AC3", "BA-T06 AC3", "BA-T07 AC3", "BA-T07 AC4", "BA-T08 AC3", "BA-T09 AC1", "BA-T09 AC3", "BA-T10 AC2", "BA-T11 AC2", "BA-T11 AC4", "BA-T12 AC2", "BA-T13 AC3", "BA-T14 AC3", "BA-T15 AC1", "BA-T16 AC1", "BA-T17 AC3", "BA-T17 AC4", "BA-C03 AC5", "BA-SUB04 AC2"];
  for (const criterion of criteria) if (!fixture.provenance.criteria.includes(criterion)) errors.push(`provenance criteria missing ${criterion}`);
  for (const decision of ["DEC-03", "DEC-13", "DEC-16"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance decision missing ${decision}`);
  for (const task of ["T-01", "T-02", "T-03", "T-04", "T-05", "T-06", "T-07"]) if (!fixture.provenance.tasks.includes(task)) errors.push(`provenance task missing ${task}`);
  const ids = new Set();
  for (const transition of fixture.transitions) {
    if (ids.has(transition.id)) errors.push(`transitions duplicate id ${transition.id}`);
    ids.add(transition.id);
    const actual = derive(fixture, transition);
    if (actual !== transition.expected.outcome) errors.push(`${transition.id}: derived outcome is ${actual}, not ${transition.expected.outcome}`);
    if (actual === "denied" && transition.command.commandType === "tender.bid.submit" && transition.expected.reason && bidDenialReason(fixture.facts, transition) !== transition.expected.reason) errors.push(`${transition.id}: denial reason does not match source facts`);
    const attempted = fixture.facts.deniedAttempts.find((item) => item.commandId === transition.command.commandId);
    if (attempted && (actual !== "denied" || attempted.actorId !== transition.actorId || attempted.companyId !== currentCompany(fixture.facts, transition.actorId, transition.command.commandType) || !refEqual(attempted.target, transition.command.target) || attempted.attemptedAt !== transition.serverTime || attempted.reason !== transition.expected.reason)) errors.push(`${transition.id}: attempted audit does not bind denied command and reason`);
    const prior = fixture.completedCommands.find((item) => item.retryKey === transition.command.retryKey)?.result ?? fixture.facts.registrations.find((item) => item.packageId === fixture.facts.package.id && item.companyId === currentCompany(fixture.facts, transition.actorId, transition.command.commandType));
    if (actual === "historical-result" && transition.expected.resultId !== prior?.resultId) errors.push(`${transition.id}: historical retry must reuse exact stored result`);
    const read = actual === "allowed" ? projectIssuedTenderDocuments({ facts: fixture.facts, actorId: transition.actorId, serverTime: transition.serverTime }) : null;
    if (actual === "allowed" && transition.command.commandType === "tender.documents.read" && JSON.stringify(transition.expected.documentFileVersionIds) !== JSON.stringify(read?.documents.map((item) => item.file_version_id))) errors.push(`${transition.id}: allowed read must return exact issued file versions only`);
    if (actual === "allowed" && transition.command.commandType === "tender.status.read" && JSON.stringify(transition.expected.status) !== JSON.stringify(projectTenderStatus({ facts: fixture.facts, actorId: transition.actorId }))) errors.push(`${transition.id}: status projection is not derived from current actor's package/company facts`);
    if (transition.expected.outcome === "committed" && transition.command.commandType === "tender.bid.submit") {
      const receipt = fixture.facts.bidReceipt;
      const companyId = currentCompany(fixture.facts, transition.actorId, transition.command.commandType);
      if (!refEqual(receipt.ref, fixture.facts.resultRecords["tender.bid.submit"]) || receipt.companyId !== companyId || !refEqual(receipt.packageRef, transition.command.target) || receipt.receivedAt !== transition.serverTime || receipt.technicalFileVersionId !== fixture.facts.bidFiles.technical.fileVersionId || receipt.financialEnvelopeId !== transition.command.financialEnvelopeId) errors.push(`${transition.id}: sealed receipt does not bind bidder, package, server time, exact technical version and financial envelope`);
    }
    if (actual === "committed" && transition.command.commandType === "tender.open") {
      const opening = fixture.facts.openingRecord;
      if (!refEqual(opening.ref, fixture.facts.resultRecords["tender.open"]) || !refEqual(opening.packageRef, transition.command.target) || opening.chairActorId !== transition.actorId || opening.openedAt !== transition.serverTime || JSON.stringify(opening.actualAttendeeActorIds) !== JSON.stringify(fixture.facts.opening.actualAttendeeActorIds) || !refsSetEqual(opening.openedBidRefs, eligibleSealedReceipts(fixture.facts).map((item) => item.ref))) errors.push(`${transition.id}: opening record does not bind actual attendees and every eligible sealed receipt`);
    }
    const priorEventId = fixture.completedCommands.find((item) => item.retryKey === transition.command.retryKey)?.result.eventId ?? fixture.facts.registrations.find((item) => item.packageId === fixture.facts.package.id && item.companyId === currentCompany(fixture.facts, transition.actorId, transition.command.commandType))?.eventId;
    const expectedEventIds = actual === "historical-result" ? [priorEventId] : actual === "committed" ? fixture.events.filter((event) => event.causationId === transition.command.commandId && event.payload.transition === transition.command.commandType).map((event) => event.eventId) : [];
    if (JSON.stringify(expectedEventIds) !== JSON.stringify(transition.expected.eventIds) || (actual === "committed" && expectedEventIds.length !== 1)) errors.push(`${transition.id}: event identity is not derived from committed command`);
    if (["denied", "conflict"].includes(actual) && transition.expected.eventIds.length) errors.push(`${transition.id}: denied/conflict command must not emit events`);
    if (actual === "denied" && !transition.expected.forbiddenEffects.some((item) => item.startsWith("no "))) errors.push(`${transition.id}: denied command must assert forbidden mutation/disclosure`);
  }
  for (const attempted of fixture.facts.deniedAttempts) if (!fixture.transitions.some((transition) => transition.command.commandId === attempted.commandId && transition.expected.outcome === "denied")) errors.push(`attempted audit ${attempted.commandId}: no denied source command`);
  const completedRegistration = fixture.completedCommands.find((item) => item.commandType === "tender.register");
  const registrationCompany = completedRegistration && currentCompany(fixture.facts, completedRegistration.actorId, "tender.register");
  const registration = fixture.facts.registrations.find((item) => item.companyId === registrationCompany && item.packageId === fixture.facts.package.id);
  const registrationEvent = fixture.events.find((item) => item.eventId === completedRegistration?.result.eventId);
  if (!completedRegistration || !registration || !registrationEvent || registration.resultId !== completedRegistration.result.resultId || registration.eventId !== registrationEvent.eventId || registration.representativeActorId !== completedRegistration.actorId || registration.registeredAt !== registrationEvent.occurredAt || !refEqual(registrationEvent.source, fixture.facts.resultRecords["tender.register"])) errors.push("completed registration result/event does not bind original company, package, representative and time");
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`event ${event.eventId}: duplicate event identity`);
    eventIds.add(event.eventId);
    if (!sameScope(event.scope, fixture.facts.package.scope)) errors.push(`event ${event.eventId}: scope differs from tender package`);
    if (event.producer.name !== "tender") errors.push(`event ${event.eventId}: producer must be tender`);
    if (!event.source.recordType.startsWith("tender.")) errors.push(`event ${event.eventId}: source must be tender record`);
    if (!refEqual(event.source, event.payload.result)) errors.push(`event ${event.eventId}: result must equal source`);
    const expectedSource = event.payload.transition === "tender.clarification.answer" ? fixture.facts.clarifications.find((item) => refEqual(item.response?.ref, event.source))?.response.ref : fixture.facts.resultRecords[event.payload.transition];
    if (!refEqual(event.source, expectedSource)) errors.push(`event ${event.eventId}: source must match the exact phase result record`);
    const transition = fixture.transitions.find((item) => item.command.commandId === event.causationId && item.expected.outcome === "committed");
    const completed = fixture.completedCommands.find((item) => item.result.eventId === event.eventId);
    if (!transition && !completed) errors.push(`event ${event.eventId}: no committed source command`);
    if (transition && (event.payload.transition !== transition.command.commandType || event.attribution.actorId !== transition.actorId || event.attribution.organisationId !== currentCompany(fixture.facts, transition.actorId, transition.command.commandType) || !hasRole(fixture.facts, transition.actorId, transition.command.commandType, event.attribution.roleReference) || Date.parse(event.occurredAt) < Date.parse(transition.serverTime))) errors.push(`event ${event.eventId}: command, actor, company, role or time mismatch`);
    if (completed && (event.causationId !== completed.commandId || event.payload.transition !== completed.commandType || event.attribution.actorId !== completed.actorId || event.attribution.organisationId !== currentCompany(fixture.facts, completed.actorId, completed.commandType) || !hasRole(fixture.facts, completed.actorId, completed.commandType, event.attribution.roleReference))) errors.push(`event ${event.eventId}: completed result attribution mismatch`);
    if (Date.parse(event.recordedAt) < Date.parse(event.occurredAt)) errors.push(`event ${event.eventId}: recorded before occurrence`);
    for (const evidence of event.payload.evidenceRefs) if (!validateEvidence(fixture.facts, evidence)) errors.push(`event ${event.eventId}: evidence is unknown or mismatched`);
    if (transition && JSON.stringify(event.payload.evidenceRefs) !== JSON.stringify(transition.command.evidenceRefs)) errors.push(`event ${event.eventId}: evidence differs from source command`);
    if (Object.hasOwn(event.payload, "price") || Object.hasOwn(event.payload, "amount") || Object.hasOwn(event.payload, "financial")) errors.push(`event ${event.eventId}: financial disclosure is forbidden`);
  }
  return errors;
}


export function validateTenderContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `tender fixture/event schema${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`tender schema compilation failed: ${error.message}`]; }
  return semanticErrors(fixture);
}

export function validateTenderEvaluationConfiguration(configuration) {
  if (!configuration || !Array.isArray(configuration.criteria) || configuration.criteria.length === 0) return false;
  const ids = new Set();
  return configuration.criteria.every((criterion) => {
    if (!criterion || typeof criterion.id !== "string" || ids.has(criterion.id)) return false;
    ids.add(criterion.id);
    return Number.isFinite(criterion.weight) && criterion.weight >= 0 && criterion.weight <= 100 &&
      Number.isFinite(criterion.scale?.minimum) && Number.isFinite(criterion.scale?.maximum) && criterion.scale.minimum < criterion.scale.maximum;
  });
}


if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateTenderContracts();
  if (errors.length) { console.error(`Tender contract validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Tender contract validation passed: proposed schemas and synthetic deterministic facts are coherent.");
}
