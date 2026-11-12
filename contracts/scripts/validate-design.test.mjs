import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { deriveApprovedRevisionHandoff, deriveDesignOutcome, deriveIssueNumber, deriveIssuedContents, deriveTenderReadiness, projectDesignCommand, projectDesignEvent, validateDesign, validateDesignCommentInbox, validatePublicDesignCommand, validatePublicDesignEvent } from "./validate-design.mjs";

function fixture() { return JSON.parse(readFileSync(new URL("../fixtures/design.fixture.json", import.meta.url), "utf8")); }
function caseById(f, id) { return f.transitions.find((item) => item.id === id); }

test("new Design comment responses require exact correction while response identity and historic compatibility stay explicit", () => {
  const schema = JSON.parse(readFileSync(new URL("../schemas/design-contracts.schema.json", import.meta.url), "utf8"));
  const responseSchema = schema.$defs.DesignComment.properties.responses.items;
  assert.ok(responseSchema.required.includes("correctingRevisionId"));
  assert.deepEqual(responseSchema.properties.correctingRevisionId.anyOf.map((option) => option.type ?? option.$ref), [
    "https://blueprint-authority.local/contracts/workflow-common/v1#/$defs/Uuid",
    "null",
  ]);
  const responses = fixture().facts.comments.flatMap((comment) => comment.responses.map((response) => ({ comment, response })));
  assert.ok(responses.length > 0);
  for (const { comment, response } of responses) {
    assert.equal(response.correctingRevisionId, "12000000-0000-4000-8000-000000000201");
    assert.equal(response.correctingRevisionId, comment.correctingRevisionId);
  }

  const openapi = readFileSync(new URL("../openapi/phases/design.yaml", import.meta.url), "utf8");
  const operationStart = openapi.indexOf("  /api/v1/projects/{projectId}/design/comments/{commentId}/commands/respond:");
  assert.notEqual(operationStart, -1);
  const operationEnd = openapi.indexOf("\n  /api/v1/", operationStart + 1);
  const operation = openapi.slice(operationStart, operationEnd === -1 ? undefined : operationEnd);
  assert.match(operation, /required: \[commandId, commandType, expectedConcurrencyVersion, text, correctingRevisionId\]/);
  assert.match(operation, /correctingRevisionId: \{ type: string, format: uuid \}/);
  const openApiResponseSchema = openapi.slice(openapi.indexOf("    DesignCommentEnvelope:"));
  assert.match(openApiResponseSchema, /required: \[cycleNumber, authorCustomerAccountId, text, correctingRevisionId, recordedAt\]/);
  assert.match(openApiResponseSchema, /correctingRevisionId: \{ type: \[string, 'null'\], format: uuid, description: Null is retained only for historical responses recorded before correction linkage was required\. \}/);
});

test("accepted Design contract fixture validates", () => assert.deepEqual(validateDesign(), []));
test("Design comment inbox contract accepts scoped synthetic rows and rejects storage metadata", () => {
  const inbox = JSON.parse(readFileSync(new URL("../fixtures/design-comment-inbox.fixture.json", import.meta.url), "utf8"));
  assert.deepEqual(validateDesignCommentInbox(inbox), []);
  const leaked = structuredClone(inbox);
  leaked.data.comments[0].storageKey = "private/object-key";
  assert.notDeepEqual(validateDesignCommentInbox(leaked), []);
});
test("asserted outcomes cannot turn a denied fact into a commit", () => {
  const f = fixture();
  caseById(f, "DES-REVOKED-GRANT-DENIED").expected.outcome = "committed";
  assert.match(validateDesign({ overrideFixture: f }).join(" "), /derived outcome is denied/);
});
test("remaining commands cannot commit on a matching grant alone", () => {
  const f = fixture();
  const exportAttempt = structuredClone(caseById(f, "DES-MAJOR-BLOCKS-SIGNOFF"));
  exportAttempt.command.commandType = "design.evidence.export";
  exportAttempt.actorId = f.facts.grants[6].actorId;
  exportAttempt.grantId = f.facts.grants[6].grantId;
  assert.equal(deriveDesignOutcome(f, exportAttempt), "unevaluated");
  assert.equal(deriveDesignOutcome(f, caseById(f, "DES-COMMENT-CLOSE-WRONG-TARGET")), "denied");
});
test("signoff needs current appointment, role, grant version, exact scope and assignment", () => {
  for (const mutate of [
    (f) => { f.facts.appointments[2].status = "revoked"; },
    (f) => { f.facts.appointments[2].companyId = "30000000-0000-4000-8000-000000000099"; },
    (f) => { f.facts.grants[2].role = "consultant-discipline-engineer"; },
    (f) => { f.facts.grants[2].version = 3; },
    (f) => { f.facts.grants[2].scope.projectId = "20000000-0000-4000-8000-000000000099"; },
    (f) => { f.facts.assignments = []; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, "DES-MAJOR-BLOCKS-SIGNOFF")), "denied"); }
});
test("signoff requires submitted current revision and every Major on the drawing closed", () => {
  const original = fixture();
  assert.equal(deriveDesignOutcome(original, caseById(original, "DES-MAJOR-BLOCKS-SIGNOFF")), "committed");
  for (const state of ["open", "in-progress", "resolved", "disputed", "on-hold"]) {
    const f = fixture(); f.facts.comments[0].state = state;
    assert.equal(deriveDesignOutcome(f, caseById(f, "DES-MAJOR-BLOCKS-SIGNOFF")), "denied");
  }
  const f = fixture(); f.facts.records[0].state = "approved";
  assert.equal(deriveDesignOutcome(f, caseById(f, "DES-MAJOR-BLOCKS-SIGNOFF")), "denied");
});
test("CEO exact-revision approval requires prior signoff and assigned current CEO", () => {
  const f = fixture(); const t = caseById(f, "DES-CEO-APPROVAL");
  assert.equal(deriveDesignOutcome(f, t), "committed");
  const wrongSelector = fixture();
  caseById(wrongSelector, "DES-CEO-APPROVAL").publicRequest.revisionId = wrongSelector.facts.records[0].currentRevision.revisionId;
  assert.equal(deriveDesignOutcome(wrongSelector, caseById(wrongSelector, "DES-CEO-APPROVAL")), "denied");
  f.facts.signoffs = [];
  assert.equal(deriveDesignOutcome(f, t), "denied");
  f.facts.signoffs = fixture().facts.signoffs;
  f.facts.assignments[2].revisionId = f.facts.records[0].currentRevision.revisionId;
  assert.equal(deriveDesignOutcome(f, t), "denied");
  f.facts.assignments[2].revisionId = fixture().facts.assignments[2].revisionId;
  f.facts.signoffs[0].actorId = t.actorId;
  assert.equal(deriveDesignOutcome(f, t), "denied");
});
test("CEO rejection needs a nonblank reason, exact revision, distinct signer and current authority", () => {
  const original = fixture(); const id = "DES-CEO-REJECTION-WITH-REASON";
  const before = JSON.stringify({ signoffs: original.facts.signoffs, approvals: original.facts.approvals });
  assert.equal(deriveDesignOutcome(original, caseById(original, id)), "committed");
  assert.equal(JSON.stringify({ signoffs: original.facts.signoffs, approvals: original.facts.approvals }), before);
  for (const mutate of [
    (f) => { caseById(f, id).publicRequest.reason = "   "; },
    (f) => { caseById(f, id).publicRequest.revisionId = f.facts.records[0].currentRevision.revisionId; },
    (f) => { f.facts.rejections[0].reason = "Different decision"; },
    (f) => { f.facts.rejections[0].priorApprovalRefs[0].businessVersion = 4; },
    (f) => { f.facts.signoffs.find((item) => item.revisionId === f.facts.rejections[0].revisionId).actorId = caseById(f, id).actorId; },
    (f) => { f.facts.grants.find((item) => item.grantId === caseById(f, id).grantId).status = "revoked"; },
    (f) => { f.facts.appointments.find((item) => item.actorId === caseById(f, id).actorId).companyId = f.facts.projectParties.consultantCompanyId; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, id)), "denied"); }
  const wrongNotice = fixture();
  wrongNotice.events.find((item) => item.eventId === "70000000-0000-4000-8000-000000000026").payload.requiredAction = "design.ceo-decision";
  assert.match(validateDesign({ overrideFixture: wrongNotice }).join(" "), /notification does not match committed source/);
});
test("public CEO rejection wire and every core action have exact closed request selectors", () => {
  const f = fixture(); const reject = caseById(f, "DES-CEO-REJECTION-WITH-REASON");
  assert.deepEqual(validatePublicDesignCommand(reject.publicRequest), []);
  for (const mutate of [
    (request) => { delete request.reason; },
    (request) => { request.reason = "   "; },
    (request) => { delete request.revisionId; },
    (request) => { request.companyId = "30000000-0000-4000-8000-000000000099"; },
    (request) => { request.approved = true; }
  ]) { const request = structuredClone(reject.publicRequest); mutate(request); assert.notDeepEqual(validatePublicDesignCommand(request), []); }
  for (const transition of f.transitions.filter((item) => item.publicRequest)) {
    assert.deepEqual(validatePublicDesignCommand(transition.publicRequest), [], transition.id);
    const reason = transition.command.commandType === "design.ceo.reject" ? transition.publicRequest.reason : undefined;
    assert.deepEqual(projectDesignCommand(transition.command, f.facts, { reason }), transition.publicRequest, transition.id);
  }
  const wrong = fixture(); caseById(wrong, "DES-CEO-REJECTION-WITH-REASON").publicRequest.target.businessVersion = 7;
  assert.match(validateDesign({ overrideFixture: wrong }).join(" "), /public request does not match normalized command/);
  const changedReviewers = fixture();
  caseById(changedReviewers, "DES-OWNER-RECEIPT").publicRequest.reviewerCustomerAccountIds = ["50000000-0000-4000-8000-000000000012"];
  assert.match(validateDesign({ overrideFixture: changedReviewers }).join(" "), /public request does not match normalized command/);
});
test("record versions and revision membership cannot silently diverge", () => {
  for (const mutate of [
    (f) => { f.facts.records[0].currentRevision.revisionId = "12000000-0000-4000-8000-000000000099"; },
    (f) => { f.facts.records[0].versions.businessVersion = 6; },
    (f) => { caseById(f, "DES-MAJOR-BLOCKS-SIGNOFF").command.expectedConcurrencyVersion = 6; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, "DES-MAJOR-BLOCKS-SIGNOFF")), "denied"); }
});
test("same completed retry reuses original event, changed retry conflicts, new stale command denies", () => {
  const f = fixture();
  assert.equal(deriveDesignOutcome(f, caseById(f, "DES-SIGNOFF-HISTORICAL-RETRY")), "historical-result");
  assert.equal(deriveDesignOutcome(f, caseById(f, "DES-SIGNOFF-CONFLICTING-RETRY")), "conflict");
  assert.equal(deriveDesignOutcome(f, caseById(f, "DES-STALE-VERSION-DENIED")), "denied");
  f.facts.grants[2].status = "revoked";
  assert.equal(deriveDesignOutcome(f, caseById(f, "DES-SIGNOFF-HISTORICAL-RETRY")), "denied");
});
test("all five distinct frozen and approved discipline facts are needed for tender readiness", () => {
  const f = fixture();
  assert.deepEqual(deriveTenderReadiness(f.facts), { ready: false, missing: ["architectural"], freezeRefs: [] });
  f.facts.disciplinePackages[0] = structuredClone(f.facts.freezeResults[0].frozenPackage);
  const ready = deriveTenderReadiness(f.facts);
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.missing, []);
  assert.equal(ready.freezeRefs.length, 5);
  assert.equal(ready.freezeRefs[0].revisionRefs.length, 2);
  assert.equal(ready.freezeRefs[0].revisionRefs[0].fileVersionId, f.facts.disciplinePackages[0].includedRevisions[0].sourceEvidence.fileVersionId);
  f.facts.disciplinePackages[4].state = "draft";
  assert.deepEqual(deriveTenderReadiness(f.facts), { ready: false, missing: ["civil"], freezeRefs: [] });
  f.facts.disciplinePackages[4] = { ...f.facts.disciplinePackages[0] };
  assert.deepEqual(deriveTenderReadiness(f.facts), { ready: false, missing: ["architectural", "civil"], freezeRefs: [] });
});
test("formal unfreeze retains the prior immutable freeze and requires a reason", () => {
  const f = fixture();
  assert.deepEqual(validateDesign({ overrideFixture: f }), []);
  const staleReference = fixture();
  staleReference.facts.unfreezeDecisions[0].priorFreezeRef.businessVersion = 1;
  assert.match(validateDesign({ overrideFixture: staleReference }).join(" "), /unfreezeDecisions/);
  const missingReason = fixture();
  missingReason.facts.unfreezeDecisions[0].reason = "   ";
  assert.match(validateDesign({ overrideFixture: missingReason }).join(" "), /unfreezeDecisions/);
});
test("public unfreeze wire requires a bounded nonblank reason and exact package versions", () => {
  const command = {
    commandId: "80000000-0000-4000-8000-000000000012",
    commandType: "design.discipline.unfreeze",
    target: {
      recordType: "design.discipline-package",
      recordId: "00000201-0000-4000-8000-000000000001",
      businessVersion: 2,
    },
    expectedConcurrencyVersion: 2,
    fileVersionIds: [],
    reason: "Reopen after the formal Owner coordination review.",
  };
  assert.deepEqual(validatePublicDesignCommand(command), []);
  for (const mutate of [
    (value) => { delete value.reason; },
    (value) => { value.reason = "   "; },
    (value) => { value.reason = "x".repeat(2001); },
    (value) => { value.target.recordType = "design.drawing-revision"; },
  ]) {
    const invalid = structuredClone(command);
    mutate(invalid);
    assert.notDeepEqual(validatePublicDesignCommand(invalid), []);
  }
});
test("issue needs nonempty exact revisions, correct recipient, controller assignment and immutable source evidence", () => {
  const original = fixture(); const id = "DES-NONEMPTY-ISSUE";
  assert.equal(deriveDesignOutcome(original, caseById(original, id)), "committed");
  for (const mutate of [
    (f) => { f.facts.transmittals[0].includedRevisions = []; },
    (f) => { f.facts.transmittals[0].recipientCompanyId = f.facts.projectParties.consultantCompanyId; },
    (f) => { f.facts.assignments = f.facts.assignments.filter((a) => a.kind !== "document-controller"); },
    (f) => { caseById(f, id).command.evidenceRefs = []; },
    (f) => { f.facts.transmittals[0].includedRevisions[0].sourceEvidence.checksumSha256 = "f".repeat(64); },
    (f) => { f.facts.transmittals[0].state = "sent"; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, id)), "denied"); }
  const f = fixture();
  assert.equal(deriveIssueNumber(f.facts, f.facts.transmittals[0]), "BA-TR-0018");
  f.facts.numbering.usedNumbers.push("BA-TR-0018");
  assert.equal(deriveDesignOutcome(f, caseById(f, id)), "denied");
});
test("issued package survives later source changes and corrupt issued membership fails validation", () => {
  const f = fixture();
  const before = deriveIssuedContents(f.facts, "BA-TR-0018");
  f.facts.records[2].currentRevision.revisionId = "12000000-0000-4000-8000-000000000099";
  assert.deepEqual(deriveIssuedContents(f.facts, "BA-TR-0018"), before);
  const corrupt = fixture();
  corrupt.facts.issuedTransmittals[0].includedRevisions[0].revisionId = "12000000-0000-4000-8000-000000000099";
  assert.match(validateDesign({ overrideFixture: corrupt }).join(" "), /issued snapshot differs/);
});
test("Owner receipt is distinct from sent and requires the appointed Owner controller", () => {
  const f = fixture(); const t = caseById(f, "DES-OWNER-RECEIPT");
  assert.equal(f.facts.issuedTransmittals[0].status, "sent");
  assert.equal(f.facts.issuedTransmittals[0].receivedAt, null);
  assert.equal(deriveDesignOutcome(f, t), "committed");
  f.facts.appointments.find((a) => a.actorId === t.actorId).companyId = f.facts.projectParties.consultantCompanyId;
  assert.equal(deriveDesignOutcome(f, t), "denied");
  const bad = fixture(); bad.facts.receipts[0].receivedAt = "2026-10-23T08:00:00Z";
  assert.notDeepEqual(validateDesign({ overrideFixture: bad }), []);
});
test("issued transmittal requests exactly one source-bound Owner review notification", () => {
  const f = fixture(); const t = caseById(f, "DES-NONEMPTY-ISSUE");
  assert.equal(t.expected.notificationEventIds.length, 1);
  f.events.find((event) => event.eventId === t.expected.notificationEventIds[0]).payload.requiredAction = "design.ceo-decision";
  assert.match(validateDesign({ overrideFixture: f }).join(" "), /notification does not match/);
});
test("resolve requires both response and a linked correcting FileVersion; close requires assigned Owner reviewer", () => {
  const original = fixture();
  assert.equal(deriveDesignOutcome(original, caseById(original, "DES-RESPONSE-AND-CORRECTION")), "committed");
  assert.equal(deriveDesignOutcome(original, caseById(original, "DES-ASSIGNED-OWNER-CLOSE")), "committed");
  for (const mutate of [
    (f) => { f.facts.comments[1].responses = []; },
    (f) => { f.facts.comments[1].correctingRevisionId = null; },
    (f) => { caseById(f, "DES-RESPONSE-AND-CORRECTION").command.evidenceRefs = []; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, "DES-RESPONSE-AND-CORRECTION")), "denied"); }
  for (const mutate of [
    (f) => { f.facts.comments[2].state = "open"; },
    (f) => { f.facts.comments[2].assignedReviewerId = f.facts.comments[2].assignedEngineerId; },
    (f) => { f.facts.comments[2].responses = []; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, "DES-ASSIGNED-OWNER-CLOSE")), "denied"); }
});
test("freeze uses the complete authoritative register, approved current drawings and closed Majors", () => {
  const id = "DES-FREEZE-COMPLETE-REGISTER"; const original = fixture();
  assert.equal(deriveDesignOutcome(original, caseById(original, id)), "committed");
  for (const mutate of [
    (f) => { f.facts.disciplinePackages[0].includedRevisions.pop(); },
    (f) => { f.facts.drawingRegister.pop(); },
    (f) => { f.facts.drawingRegister.push({ recordType: "design.drawing-revision", recordId: "10000101-0000-4000-8000-000000000099", businessVersion: 1 }); },
    (f) => { f.facts.records.find((r) => r.ref.recordId === f.facts.records[0].ref.recordId && r.ref.businessVersion === 9).state = "submitted"; },
    (f) => { f.facts.comments[0].state = "resolved"; },
    (f) => { f.facts.disciplinePackages[0].state = "frozen"; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, caseById(f, id)), "denied"); }
  const changed = fixture();
  changed.facts.freezeResults[0].frozenPackage.includedRevisions.pop();
  assert.equal(deriveDesignOutcome(changed, caseById(changed, id)), "denied");
  assert.match(validateDesign({ overrideFixture: changed }).join(" "), /frozen membership or source differs/);
});
test("committed event must bind command, actor, exact revision and transition", () => {
  for (const mutate of [
    (f) => { f.events[3].causationId = f.events[1].causationId; },
    (f) => { f.events[3].attribution.actorId = f.events[1].attribution.actorId; },
    (f) => { f.events[3].source.businessVersion = 8; },
    (f) => { f.events[3].payload.transition = "design.ceo.approve"; },
    (f) => { f.events[3].payload.result.businessVersion = 8; }
  ]) { const f = fixture(); mutate(f); assert.notDeepEqual(validateDesign({ overrideFixture: f }), []); }
});
test("closed event schema rejects wrong producer and extra private payload", () => {
  for (const mutate of [
    (f) => { f.events[0].producer.name = "tender"; },
    (f) => { f.events[0].payload.privateRecipient = "forbidden"; }
  ]) { const f = fixture(); mutate(f); assert.notDeepEqual(validateDesign({ overrideFixture: f }), []); }
});
test("full FileVersion pin stays on internal event and public projection rejects storage fields", () => {
  const f = fixture(); const event = f.events.find((item) => item.eventId.endsWith("000000000020"));
  assert.equal(event.payload.evidenceRefs[0].objectVersionId.length > 0, true);
  const view = projectDesignEvent(event);
  assert.deepEqual(validatePublicDesignEvent(view), []);
  assert.equal(JSON.stringify(view).includes("objectVersionId"), false);
  assert.notDeepEqual(validatePublicDesignEvent(event), []);
  assert.notDeepEqual(validatePublicDesignEvent({ ...view, objectVersionId: "leak" }), []);
  event.payload.evidenceRefs[0].checksumSha256 = "f".repeat(64);
  assert.match(validateDesign({ overrideFixture: f }).join(" "), /event does not match command/);
});
test("public command has only exact source selectors and rejects caller authority or storage fields", () => {
  const f = fixture(); const request = projectDesignCommand(caseById(f, "DES-NONEMPTY-ISSUE").command);
  assert.deepEqual(validatePublicDesignCommand(request), []);
  assert.equal(JSON.stringify(request).includes("objectVersionId"), false);
  for (const field of ["actorId", "companyId", "state", "approval", "objectVersionId", "inputFingerprint"]) {
    assert.notDeepEqual(validatePublicDesignCommand({ ...request, [field]: "caller-choice" }), []);
  }
});
test("unset and enabled architectural concept gates block formal submission; disabled gate preserves it", () => {
  const f = fixture(); const t = caseById(f, "DES-CONCEPT-GATE-BLOCKS-SUBMISSION");
  assert.equal(deriveDesignOutcome(f, t), "denied");
  f.facts.conceptApproval = { projectId: f.facts.numbering.projectId, state: "revise", fileVersionId: "13000000-0000-4000-8000-000000000001" };
  assert.equal(deriveDesignOutcome(f, t), "denied");
  f.facts.conceptGateEnabled = true;
  f.facts.conceptApproval.state = "approved";
  assert.equal(deriveDesignOutcome(f, t), "committed");
  f.facts.conceptApproval = null; f.facts.conceptGateEnabled = false;
  assert.equal(deriveDesignOutcome(f, t), "committed");
  f.facts.conceptGateEnabled = null;
  assert.equal(deriveDesignOutcome(f, t), "denied");
});
test("Contracts handoff pins approved revision, signer and CEO actors, and closed Majors", () => {
  const f = fixture(); const ref = f.facts.approvals[0].recordRef;
  const handoff = deriveApprovedRevisionHandoff(f.facts, ref);
  assert.equal(handoff.revision.revisionId, f.facts.approvals[0].revisionId);
  assert.equal(handoff.revision.fileVersionId, f.facts.records.find((r) => r.ref.recordId === ref.recordId && r.ref.businessVersion === ref.businessVersion).currentRevision.sourceEvidence.fileVersionId);
  assert.equal(handoff.closedMajorCommentRefs.length, 1);
  f.facts.approvals[0].ceoActorId = f.facts.approvals[0].technicalSignerId;
  assert.equal(deriveApprovedRevisionHandoff(f.facts, ref), null);
  f.facts.approvals[0].ceoActorId = fixture().facts.approvals[0].ceoActorId;
  f.facts.comments[0].state = "resolved";
  assert.equal(deriveApprovedRevisionHandoff(f.facts, ref), null);
});
