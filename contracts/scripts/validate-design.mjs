import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemaDirectory = new URL("../schemas/", import.meta.url);
const fixtureUrl = new URL("../fixtures/design.fixture.json", import.meta.url);
const commentInboxFixtureUrl = new URL("../fixtures/design-comment-inbox.fixture.json", import.meta.url);
const fixtureSchemaId = "https://blueprint-authority.local/contracts/design-fixture/v1";
const commentInboxSchemaId = "https://blueprint-authority.local/contracts/design/v1#/$defs/DesignCommentInboxEnvelope";
const publicEventSchemaId = "https://blueprint-authority.local/contracts/design/v1#/$defs/DesignPublicEventView";
const publicCommandSchemaId = "https://blueprint-authority.local/contracts/design/v1#/$defs/PublicDesignCommand";
const approvedHandoffSchemaId = "https://blueprint-authority.local/contracts/design/v1#/$defs/DesignApprovedRevisionHandoff";
const readinessSchemaId = "https://blueprint-authority.local/contracts/design/v1#/$defs/DesignTenderReadiness";
const publicActions = new Set([
  "design.transmittal.issue", "design.transmittal.receive", "design.comment.raise", "design.comment.respond", "design.comment.resolve",
  "design.comment.close", "design.comment.dispute", "design.signoff.record", "design.ceo.approve",
  "design.ceo.reject", "design.discipline.freeze", "design.discipline.configure", "design.drawing.submit"
]);

function json(value) { return JSON.parse(readFileSync(value, "utf8")); }
function refEquals(a, b) { return a?.recordType === b?.recordType && a?.recordId === b?.recordId && a?.businessVersion === b?.businessVersion; }
function scopeEquals(a, b) { return a?.projectId === b?.projectId && a?.companyId === b?.companyId && a?.contractId === b?.contractId && a?.tenderId === b?.tenderId; }
function scopeContains(grantScope, recordScope) { return grantScope?.projectId === recordScope?.projectId && (!grantScope.companyId || grantScope.companyId === recordScope.companyId) && (!grantScope.contractId || grantScope.contractId === recordScope.contractId) && (!grantScope.tenderId || grantScope.tenderId === recordScope.tenderId); }
function revisionMatches(record) {
  if (record.ref.recordType !== "design.drawing-revision") return record.versions.businessVersion === record.ref.businessVersion;
  return record.revisions.some((revision) => JSON.stringify(revision) === JSON.stringify(record.currentRevision)) &&
    record.ref.businessVersion === record.currentRevision.businessVersion &&
    record.versions.businessVersion === record.ref.businessVersion &&
    refEquals(record.currentRevision.sourceEvidence.owningBusinessVersion, record.ref) &&
    scopeEquals(record.currentRevision.sourceEvidence.scope, record.scope);
}
function recordFor(facts, target) { return [...facts.records, ...facts.transmittals, ...facts.issuedTransmittals, ...facts.comments, ...facts.disciplinePackages].find((item) => refEquals(item.ref, target)); }
function sameEvidence(a, b) { return a?.fileVersionId === b?.fileVersionId && a?.fileId === b?.fileId && a?.objectVersionId === b?.objectVersionId && a?.checksumSha256 === b?.checksumSha256 && scopeEquals(a?.scope, b?.scope) && refEquals(a?.owningBusinessVersion, b?.owningBusinessVersion); }
function exactEvidenceSet(actual, expected) { return actual.length === expected.length && actual.every((item) => expected.some((other) => sameEvidence(item, other))) && new Set(actual.map((item) => item.fileVersionId)).size === actual.length; }
function exactRevisionSet(actual, expected) { return actual.length === expected.length && actual.every((item) => expected.some((other) => item.revisionId === other.revisionId && item.drawingId === other.drawingId && item.businessVersion === other.businessVersion && sameEvidence(item.sourceEvidence, other.sourceEvidence))) && new Set(actual.map((item) => item.revisionId)).size === actual.length; }
export function deriveIssueNumber(facts, record) {
  if (!facts.numbering || record?.ref.recordType !== "design.transmittal" ||
      facts.numbering.projectId !== record.scope.projectId) return null;
  const number = `${facts.numbering.prefix}-${String(facts.numbering.nextOrdinal).padStart(4, "0")}`;
  return facts.numbering.usedNumbers.includes(number) ? null : number;
}
export function deriveIssuedContents(facts, issueNumber) {
  const issued = facts.issuedTransmittals?.find((item) => item.issueNumber === issueNumber);
  if (!issued) return null;
  return issued.includedRevisions.map(({ drawingId, revisionId, revisionCode, businessVersion }) =>
    ({ drawingId, revisionId, revisionCode, businessVersion }));
}
export function projectDesignEvent(event) {
  if (event.eventType !== "workflow.transition.committed") return null;
  return {
    eventId: event.eventId,
    source: event.source,
    transition: event.payload.transition,
    fileVersionIds: event.payload.evidenceRefs.map((item) => item.fileVersionId)
  };
}
export function validatePublicDesignEvent(view) {
  const validate = createValidator().getSchema(publicEventSchemaId);
  return validate(view) ? [] : validate.errors.map((error) => `public event${error.instancePath || "/"}: ${error.message}`);
}
const revisionActions = new Set(["design.signoff.record", "design.ceo.approve", "design.ceo.reject", "design.drawing.submit"]);
export function projectDesignCommand(command, facts, { reason } = {}) {
  const revisionId = revisionActions.has(command.commandType) ?
    recordFor(facts, command.target)?.currentRevision?.revisionId : undefined;
  return {
    commandId: command.commandId,
    commandType: command.commandType,
    target: command.target,
    expectedConcurrencyVersion: command.expectedConcurrencyVersion,
    fileVersionIds: command.evidenceRefs.map((item) => item.fileVersionId),
    ...(command.reviewerCustomerAccountIds ? { reviewerCustomerAccountIds: command.reviewerCustomerAccountIds } : {}),
    ...(command.retryKey ? { retryKey: command.retryKey } : {}),
    ...(revisionId ? { revisionId } : {}),
    ...(reason !== undefined ? { reason } : {})
  };
}
export function validatePublicDesignCommand(command) {
  const validate = createValidator().getSchema(publicCommandSchemaId);
  return validate(command) ? [] : validate.errors.map((error) => `public command${error.instancePath || "/"}: ${error.message}`);
}
function publicRequestMatches(facts, transition) {
  const request = transition.publicRequest;
  if (!request || validatePublicDesignCommand(request).length) return false;
  const projected = projectDesignCommand(transition.command, facts, { reason: request.reason });
  return request.commandId === projected.commandId &&
    request.commandType === projected.commandType &&
    refEquals(request.target, projected.target) &&
    request.expectedConcurrencyVersion === projected.expectedConcurrencyVersion &&
    request.retryKey === projected.retryKey &&
    request.revisionId === projected.revisionId &&
    request.reason === projected.reason &&
    JSON.stringify(request.reviewerCustomerAccountIds ?? []) === JSON.stringify(projected.reviewerCustomerAccountIds ?? []) &&
    JSON.stringify(request.fileVersionIds ?? []) === JSON.stringify(projected.fileVersionIds);
}

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(fileURLToPath(schemaDirectory)).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(json(join(fileURLToPath(schemaDirectory), name)));
  return ajv;
}

const roles = {
  "design.drawing.register": ["consultant-discipline-engineer"],
  "design.drawing.submit": ["consultant-discipline-engineer"],
  "design.revision.upload": ["consultant-discipline-engineer"],
  "design.transmittal.issue": ["consultant-document-controller"],
  "design.transmittal.receive": ["owner-document-controller"],
  "design.comment.raise": ["owner-technical-reviewer"],
  "design.comment.respond": ["consultant-discipline-engineer"],
  "design.comment.resolve": ["consultant-discipline-engineer"],
  "design.comment.close": ["owner-technical-reviewer"],
  "design.comment.dispute": ["owner-technical-reviewer"],
  "design.signoff.record": ["owner-technical-reviewer"],
  "design.ceo.approve": ["owner-ceo"],
  "design.ceo.reject": ["owner-ceo"],
  "design.discipline.freeze": ["owner-ceo", "consultant-project-director"],
  "design.discipline.configure": ["consultant-project-director"],
  "design.dependency.record": ["consultant-project-director"],
  "design.dependency.close": ["consultant-project-director"],
  "design.evidence.export": ["owner-auditor"]
};

function authority(facts, transition, record) {
  const { command, actorId, grantId } = transition;
  const grant = facts.grants.find((item) => item.grantId === grantId && item.actorId === actorId);
  const appointment = facts.appointments.find((item) => item.actorId === actorId && item.projectId === record.scope.projectId && item.companyId === grant?.companyId && item.role === grant?.role && item.status === "active");
  const party = appointment?.role.startsWith("owner-") ? facts.projectParties.ownerCompanyId : facts.projectParties.consultantCompanyId;
  return !!(grant && appointment && party === appointment.companyId &&
    grant.status === "active" && grant.version === record.versions.grantVersion &&
    grant.action === command.commandType && roles[command.commandType]?.includes(grant.role) &&
    scopeContains(grant.scope, record.scope));
}

export function deriveTenderReadiness(facts) {
  const required = ["architectural", "structural", "mep", "low-current", "civil"];
  if (!Array.isArray(facts.disciplinePackages)) return { ready: false, missing: required, freezeRefs: [] };
  const missing = required.filter((discipline) => {
    const entries = facts.disciplinePackages.filter((item) => item.discipline === discipline);
    return entries.length !== 1 || entries[0].state !== "frozen" || !completePackage(facts, entries[0]);
  });
  const ready = missing.length === 0 && facts.disciplinePackages.length === required.length;
  return {
    ready, missing,
    freezeRefs: ready ? required.map((discipline) => {
      const item = facts.disciplinePackages.find((entry) => entry.discipline === discipline);
      return { discipline, packageRef: item.ref, revisionRefs: item.includedRevisions.map(({ drawingId, revisionId, revisionCode, businessVersion, sourceEvidence }) =>
        ({ drawingId, revisionId, revisionCode, businessVersion, fileVersionId: sourceEvidence.fileVersionId })) };
    }) : []
  };
}
export function deriveApprovedRevisionHandoff(facts, drawingRef) {
  const record = facts.records.find((item) => refEquals(item.ref, drawingRef));
  if (!record || record.state !== "approved" || !revisionMatches(record)) return null;
  const revision = record.currentRevision;
  const approval = facts.approvals.find((item) => refEquals(item.recordRef, record.ref) &&
    item.revisionId === revision.revisionId && item.state === "approved");
  if (!approval || approval.ceoActorId === approval.technicalSignerId ||
      !facts.signoffs.some((item) => item.recordId === record.ref.recordId &&
        item.revisionId === revision.revisionId && item.actorId === approval.technicalSignerId && item.state === "recorded") ||
      !facts.appointments.some((item) => item.actorId === approval.ceoActorId &&
        item.role === "owner-ceo" && item.companyId === facts.projectParties.ownerCompanyId &&
        item.projectId === record.scope.projectId && item.status === "active") ||
      facts.comments.some((item) => item.drawingId === revision.drawingId &&
        item.classification === "major" && item.state !== "closed")) return null;
  return {
    drawingRef: record.ref,
    revision: { drawingId: revision.drawingId, revisionId: revision.revisionId,
      revisionCode: revision.revisionCode, businessVersion: revision.businessVersion,
      fileVersionId: revision.sourceEvidence.fileVersionId },
    technicalSignerId: approval.technicalSignerId,
    ceoActorId: approval.ceoActorId,
    closedMajorCommentRefs: facts.comments.filter((item) => item.drawingId === revision.drawingId &&
      item.classification === "major" && item.state === "closed").map((item) => item.ref)
  };
}

function completePackage(facts, packageRecord) {
  const register = facts.drawingRegister.map((ref) => recordFor(facts, ref));
  if (register.some((item) => !item || item.ref.recordType !== "design.drawing-revision" ||
      item.scope.projectId !== packageRecord.scope.projectId) ||
      new Set(register.map((item) => item.ref.recordId)).size !== register.length) return false;
  const knownIds = new Set(facts.records.filter((item) => item.discipline === packageRecord.discipline &&
    item.scope.projectId === packageRecord.scope.projectId).map((item) => item.ref.recordId));
  const registered = facts.drawingRegister.map((ref) => recordFor(facts, ref)).filter((item) => item?.discipline === packageRecord.discipline && item.scope.projectId === packageRecord.scope.projectId);
  const allForDiscipline = facts.drawingRegister.filter((ref) => {
    const record = recordFor(facts, ref);
    return record?.discipline === packageRecord.discipline && record.scope.projectId === packageRecord.scope.projectId;
  });
  if (!registered.length || registered.length !== allForDiscipline.length ||
      new Set(registered.map((item) => item.ref.recordId)).size !== registered.length ||
      registered.length !== knownIds.size ||
      registered.some((item) => item.ref.businessVersion !== Math.max(...facts.records.filter((snapshot) =>
        snapshot.ref.recordId === item.ref.recordId).map((snapshot) => snapshot.ref.businessVersion)))) return false;
  if (registered.some((item) => item.state !== "approved" || !revisionMatches(item) ||
      facts.comments.some((comment) => comment.drawingId === item.currentRevision.drawingId && comment.classification === "major" && comment.state !== "closed"))) return false;
  return exactRevisionSet(packageRecord.includedRevisions, registered.map((item) => item.currentRevision));
}

export function deriveDesignOutcome(fixture, transition) {
  const { facts } = fixture;
  const { command } = transition;
  const record = recordFor(facts, command.target);
  if (!record || !refEquals(command.businessVersion, command.target) ||
      command.expectedConcurrencyVersion !== record.versions.concurrencyVersion ||
      !revisionMatches(record)) return "denied";
  if (publicActions.has(command.commandType) && !publicRequestMatches(facts, transition)) return "denied";
  if (!authority(facts, transition, record)) return "denied";
  const completed = command.retryKey && fixture.completedCommands.find((item) => item.retryKey === command.retryKey);
  if (completed) return completed.inputFingerprint === command.inputFingerprint &&
    completed.actorId === transition.actorId && completed.commandType === command.commandType &&
    refEquals(completed.target, command.target) ? "historical-result" : "conflict";
  const revisionId = record.currentRevision?.revisionId;
  if (command.commandType === "design.signoff.record") {
    if (record.state !== "submitted" ||
        !facts.assignments.some((item) => item.actorId === transition.actorId && item.revisionId === revisionId && item.kind === "technical-reviewer") ||
        facts.comments.some((item) => item.drawingId === record.currentRevision.drawingId && item.classification === "major" && item.state !== "closed")) return "denied";
    return "committed";
  }
  if (command.commandType === "design.ceo.approve" || command.commandType === "design.ceo.reject") {
    const signoff = facts.signoffs.find((item) => item.revisionId === revisionId &&
      item.recordId === record.ref.recordId && item.state === "recorded" &&
      item.actorId !== transition.actorId);
    if (record.state !== "pending-ceo-approval" ||
        !facts.assignments.some((item) => item.actorId === transition.actorId && item.revisionId === revisionId && item.kind === "ceo") ||
        !signoff) return "denied";
    if (command.commandType === "design.ceo.reject") {
      const request = transition.publicRequest;
      if (request?.revisionId !== revisionId || !request.reason?.trim() ||
          !facts.rejections.some((item) => refEquals(item.sourceRef, record.ref) &&
            item.revisionId === revisionId && item.actorId === transition.actorId &&
            item.technicalSignerId === signoff.actorId && item.reason === request.reason &&
            item.status === "rejected" &&
            item.returnCompanyId === facts.projectParties.consultantCompanyId &&
            item.priorApprovalRefs.every((ref) => {
              const approved = recordFor(facts, ref);
              return ref.recordId === record.ref.recordId &&
                ref.businessVersion < record.ref.businessVersion &&
                approved?.state === "approved" &&
                facts.approvals.some((approval) => refEquals(approval.recordRef, ref));
            }))) return "denied";
    }
    return "committed";
  }
  if (command.commandType === "design.transmittal.issue") {
    if (record.ref.recordType !== "design.transmittal" || record.state !== "draft" ||
        !deriveIssueNumber(facts, record) ||
        record.recipientCompanyId !== facts.projectParties.ownerCompanyId ||
        !record.includedRevisions.length ||
        !facts.assignments.some((item) => item.actorId === transition.actorId && item.kind === "document-controller" && item.revisionId === record.ref.recordId) ||
        !record.coverLetter?.fileVersionId ||
        !exactEvidenceSet(command.evidenceRefs, record.includedRevisions.map((item) => item.sourceEvidence)) ||
        record.includedRevisions.some((revision) => !facts.records.some((drawing) =>
          drawing.currentRevision?.revisionId === revision.revisionId &&
          drawing.currentRevision.drawingId === revision.drawingId &&
          sameEvidence(drawing.currentRevision.sourceEvidence, revision.sourceEvidence) &&
          drawing.scope.projectId === record.scope.projectId))) return "denied";
    return "committed";
  }
  if (command.commandType === "design.transmittal.receive") {
    if (record.ref.recordType !== "design.transmittal" || record.status !== "sent" ||
        record.receivedAt !== null || record.recipientCompanyId !== facts.projectParties.ownerCompanyId ||
        !facts.assignments.some((item) => item.actorId === transition.actorId &&
          item.kind === "owner-document-controller" && item.revisionId === record.ref.recordId) ||
        command.evidenceRefs.length || !facts.receipts.some((item) =>
          refEquals(item.sourceIssueRef, record.ref) && item.issueNumber === record.issueNumber &&
          item.receiverId === transition.actorId && Date.parse(item.receivedAt) >= Date.parse(record.sentAt)))
      return "denied";
    return "committed";
  }
  if (command.commandType === "design.comment.resolve") {
    if (record.ref.recordType !== "design.comment" || !["open", "in-progress", "disputed"].includes(record.state) ||
        record.assignedEngineerId !== transition.actorId || !record.correctingRevisionId ||
        !record.responses.some((item) => item.actorId === transition.actorId && item.text.trim()) ||
        !facts.records.some((drawing) => drawing.revisions?.some((revision) =>
          revision.revisionId === record.correctingRevisionId && revision.drawingId === record.drawingId &&
          revision.revisionId !== record.revisionId &&
          exactEvidenceSet(command.evidenceRefs, [revision.sourceEvidence])))) return "denied";
    return "committed";
  }
  if (command.commandType === "design.comment.close") {
    if (record.ref.recordType !== "design.comment" || record.state !== "resolved" ||
        record.assignedReviewerId !== transition.actorId ||
        transition.actorId === record.assignedEngineerId || command.evidenceRefs.length ||
        !record.responses.some((item) => item.actorId === record.assignedEngineerId && item.text.trim()) ||
        !facts.records.some((drawing) => drawing.revisions?.some((revision) =>
          revision.revisionId === record.correctingRevisionId && revision.drawingId === record.drawingId &&
          revision.revisionId !== record.revisionId))) return "denied";
    return "committed";
  }
  if (command.commandType === "design.discipline.freeze") {
    if (record.ref.recordType !== "design.discipline-package" || record.state !== "draft" ||
        !completePackage(facts, record) || command.evidenceRefs.length ||
        !facts.freezeResults.some((item) => refEquals(item.sourceDraftRef, record.ref) &&
          item.frozenPackage.state === "frozen" &&
          item.frozenPackage.ref.recordId === record.ref.recordId &&
          item.frozenPackage.ref.businessVersion === record.ref.businessVersion + 1 &&
          item.frozenPackage.freezeActorId === transition.actorId &&
          scopeEquals(item.frozenPackage.scope, record.scope) &&
          exactRevisionSet(item.frozenPackage.includedRevisions, record.includedRevisions))) return "denied";
    return "committed";
  }
  if (command.commandType === "design.drawing.submit") {
    if (record.ref.recordType !== "design.drawing-revision" || record.state !== "draft" ||
        !facts.assignments.some((item) => item.actorId === transition.actorId &&
          item.kind === "discipline-engineer" && item.revisionId === revisionId) ||
        (record.discipline === "architectural" && facts.conceptGateEnabled !== false &&
          (facts.conceptApproval?.projectId !== record.scope.projectId ||
            facts.conceptApproval?.state !== "approved"))) return "denied";
    return "committed";
  }
  // These commands require package, comment, source-file, or concept aggregates not
  // supplied by this narrow fixture. Never turn their grant alone into success.
  return "unevaluated";
}

function checkFixture(fixture) {
  const errors = [];
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`events/${event.eventId}: duplicate event ID`);
    eventIds.add(event.eventId);
    const record = recordFor(fixture.facts, event.source);
    if (!record || !scopeEquals(event.scope, record.scope)) errors.push(`events/${event.eventId}: source or exact scope is unknown`);
    if (Date.parse(event.recordedAt) < Date.parse(event.occurredAt)) errors.push(`events/${event.eventId}: recordedAt precedes occurredAt`);
    if (event.payload.kind === "workflow-transition" && !refEquals(event.payload.result, event.source)) errors.push(`events/${event.eventId}: result differs from source`);
    if (event.payload.kind === "workflow-notification" && !refEquals(event.payload.sourceRecord, event.source)) errors.push(`events/${event.eventId}: notification differs from source`);
  }
  for (const transition of fixture.transitions) {
    if (publicActions.has(transition.command.commandType) && !publicRequestMatches(fixture.facts, transition))
      errors.push(`transitions/${transition.id}: public request does not match normalized command and exact revision`);
    const actual = deriveDesignOutcome(fixture, transition);
    if (transition.expected.outcome !== actual) errors.push(`transitions/${transition.id}: derived outcome is ${actual}`);
    if (["denied", "conflict", "unevaluated"].includes(actual) && transition.expected.eventIds.length) errors.push(`transitions/${transition.id}: ${actual} cannot emit an event`);
    if (["denied", "conflict", "unevaluated"].includes(actual) && transition.expected.notificationEventIds?.length)
      errors.push(`transitions/${transition.id}: ${actual} cannot notify`);
    if (actual === "committed" && transition.expected.eventIds.length !== 1) errors.push(`transitions/${transition.id}: committed command requires one matched event`);
    if (transition.command.commandType === "design.transmittal.issue" &&
        transition.expected.issuedTransmittalNumber !== (actual === "committed" ?
          deriveIssueNumber(fixture.facts, recordFor(fixture.facts, transition.command.target)) : undefined))
      errors.push(`transitions/${transition.id}: issue number must come from current numbering facts`);
    if (actual === "historical-result") {
      const completed = fixture.completedCommands.find((item) => item.retryKey === transition.command.retryKey);
      if (!completed || transition.expected.eventIds.length !== 1 || transition.expected.eventIds[0] !== completed.result.eventId) errors.push(`transitions/${transition.id}: retry must return original event identity`);
    }
    for (const eventId of transition.expected.eventIds) {
      const event = fixture.events.find((item) => item.eventId === eventId);
      if (!event) { errors.push(`transitions/${transition.id}: unknown event ${eventId}`); continue; }
      if (actual === "committed" && (event.eventType !== "workflow.transition.committed" ||
          event.causationId !== transition.command.commandId || event.attribution.actorId !== transition.actorId ||
          !refEquals(event.source, transition.command.target) || event.payload.transition !== transition.command.commandType ||
          !exactEvidenceSet(event.payload.evidenceRefs, transition.command.evidenceRefs)))
        errors.push(`transitions/${transition.id}: event does not match command, actor, target and action`);
    }
    for (const eventId of transition.expected.notificationEventIds ?? []) {
      const event = fixture.events.find((item) => item.eventId === eventId);
      if (!event || event.eventType !== "workflow.notification.requested" ||
          event.causationId !== transition.command.commandId ||
          event.attribution.actorId !== transition.actorId ||
          !refEquals(event.source, transition.command.target) ||
          !refEquals(event.payload.sourceRecord, transition.command.target) ||
          (transition.command.commandType === "design.transmittal.issue" &&
            event.payload.requiredAction !== "design.review-transmittal") ||
          (transition.command.commandType === "design.ceo.reject" &&
            event.payload.requiredAction !== "design.revise-rejected-drawing"))
        errors.push(`transitions/${transition.id}: notification does not match committed source`);
    }
    if (transition.command.commandType === "design.transmittal.issue" && actual === "committed" &&
        transition.expected.notificationEventIds?.length !== 1)
      errors.push(`transitions/${transition.id}: issued transmittal requires one Owner review request`);
    if (transition.command.commandType === "design.ceo.reject" && actual === "committed" &&
        transition.expected.notificationEventIds?.length !== 1)
      errors.push(`transitions/${transition.id}: rejection requires one Consultant revision request`);
  }
  for (const completed of fixture.completedCommands) {
    const event = fixture.events.find((item) => item.eventId === completed.result.eventId);
    if (!event || event.eventType !== "workflow.transition.committed" || !refEquals(event.source, completed.target) ||
        event.payload.transition !== completed.commandType || event.attribution.actorId !== completed.actorId)
      errors.push(`completedCommands/${completed.retryKey}: original event mismatch`);
  }
  for (const event of fixture.events.filter((item) => item.eventType === "workflow.transition.committed"))
    if (validatePublicDesignEvent(projectDesignEvent(event)).length)
      errors.push(`events/${event.eventId}: invalid public projection`);
  const issueNumbers = new Set();
  for (const issued of fixture.facts.issuedTransmittals) {
    if (issueNumbers.has(issued.issueNumber)) errors.push(`issuedTransmittals/${issued.issueNumber}: duplicate issue number`);
    issueNumbers.add(issued.issueNumber);
    const draft = fixture.facts.transmittals.find((item) => refEquals(item.ref, issued.sourceDraftRef));
    if (!draft || !scopeEquals(draft.scope, issued.scope) || !exactRevisionSet(draft.includedRevisions, issued.includedRevisions) ||
        !sameEvidence(draft.coverLetter, issued.coverLetter) || draft.recipientCompanyId !== issued.recipientCompanyId)
      errors.push(`issuedTransmittals/${issued.issueNumber}: issued snapshot differs from original draft`);
  }
  for (const receipt of fixture.facts.receipts) {
    const issued = fixture.facts.issuedTransmittals.find((item) => refEquals(item.ref, receipt.sourceIssueRef));
    if (!issued || issued.issueNumber !== receipt.issueNumber ||
        Date.parse(receipt.receivedAt) < Date.parse(issued.sentAt) ||
        receipt.assignedReviewerIds.some((id) => !fixture.facts.appointments.some((item) =>
          item.actorId === id && item.projectId === issued.scope.projectId &&
          item.companyId === fixture.facts.projectParties.ownerCompanyId &&
          item.role === "owner-technical-reviewer" && item.status === "active")))
      errors.push(`receipts/${receipt.issueNumber}: invalid source, time or assigned Owner reviewer`);
  }
  for (const result of fixture.facts.freezeResults) {
    const draft = fixture.facts.disciplinePackages.find((item) => refEquals(item.ref, result.sourceDraftRef));
    if (!draft || result.frozenPackage.state !== "frozen" ||
        result.frozenPackage.ref.recordId !== draft.ref.recordId ||
        result.frozenPackage.ref.businessVersion !== draft.ref.businessVersion + 1 ||
        !scopeEquals(result.frozenPackage.scope, draft.scope) ||
        !exactRevisionSet(result.frozenPackage.includedRevisions, draft.includedRevisions))
      errors.push(`freezeResults/${result.sourceDraftRef.recordId}: frozen membership or source differs`);
  }
  for (const decision of fixture.facts.unfreezeDecisions) {
    const priorFreeze = fixture.facts.freezeResults.find((result) => refEquals(result.frozenPackage.ref, decision.priorFreezeRef));
    if (!priorFreeze ||
        decision.reopenedPackageRef.recordType !== 'design.discipline-package' ||
        decision.reopenedPackageRef.recordId !== decision.priorFreezeRef.recordId ||
        decision.reopenedPackageRef.businessVersion !== decision.priorFreezeRef.businessVersion + 1 ||
        !decision.reason.trim())
      errors.push(`unfreezeDecisions/${decision.priorFreezeRef.recordId}: prior freeze, version, or reason is invalid`);
  }
  const validateHandoff = createValidator().getSchema(approvedHandoffSchemaId);
  for (const approval of fixture.facts.approvals) {
    const handoff = deriveApprovedRevisionHandoff(fixture.facts, approval.recordRef);
    if (!handoff || !validateHandoff(handoff)) errors.push(`approvals/${approval.recordRef.recordId}: invalid exact approved-revision handoff`);
  }
  if (!createValidator().getSchema(readinessSchemaId)(deriveTenderReadiness(fixture.facts)))
    errors.push("facts/disciplinePackages: invalid Tender readiness handoff");
  for (const transition of fixture.transitions.filter((item) => item.command.commandType === "design.transmittal.issue" &&
      item.expected.outcome === "committed")) {
    const issued = fixture.facts.issuedTransmittals.find((item) => item.issueNumber === transition.expected.issuedTransmittalNumber);
    if (!issued || !refEquals(issued.sourceDraftRef, transition.command.target) || issued.issuerId !== transition.actorId)
      errors.push(`transitions/${transition.id}: issued snapshot does not match actor and draft`);
  }
  return errors;
}

export function validateDesign({ overrideFixture = {} } = {}) {
  const fixture = { ...json(fixtureUrl), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `design fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
  return [...checkFixture(fixture), ...validateDesignCommentInbox()];
}

export function validateDesignCommentInbox(envelope = json(commentInboxFixtureUrl)) {
  const validate = createValidator().getSchema(commentInboxSchemaId);
  if (!validate) return [`Missing schema ${commentInboxSchemaId}`];
  if (!validate(envelope)) return validate.errors.map((error) => `Design comment inbox${error.instancePath || "/"}: ${error.message}`);
  return [];
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateDesign();
  if (errors.length) { console.error(`Design contract validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Design contract validation passed: schemas, events, and derived synthetic cases are coherent.");
}
