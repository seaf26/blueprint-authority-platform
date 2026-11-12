import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateCommunications } from "./validate-communications.mjs";
import { validateSiteContracts } from "./validate-site.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/communications.fixture.json", import.meta.url), "utf8"));
const site = () => JSON.parse(readFileSync(new URL("../fixtures/site.fixture.json", import.meta.url), "utf8"));
const errorsFor = (mutateFixture, mutateSite, mutateCurrentSite) => {
  const candidate = fixture();
  const source = site();
  mutateFixture?.(candidate);
  mutateSite?.(source);
  const currentSource = mutateCurrentSite ? site() : undefined;
  mutateCurrentSite?.(currentSource);
  return validateCommunications({ overrideFixture: candidate, overrideSiteFixture: source, overrideCurrentSiteFixture: currentSource });
};

test("actual Site source and scoped Communications fixture validate", () => {
  assert.deepEqual(validateCommunications(), []);
});

test("human v2 compatibility preserves the exact accepted Site producer event", () => {
  const sourceEvent = site().events.find((event) => event.eventId === fixture().events[0].eventId);
  assert.deepEqual(fixture().events[0], sourceEvent);
  assert.ok(errorsFor((f) => { f.events[0].source.recordId = "30000000-0000-0000-0000-000000000099"; }).some((error) => error.includes("human")));
});

test("Site owns system deadline events and their exact source chronology", () => {
  assert.equal(fixture().events[1].producer.module, "site-contract");
  assert.ok(errorsFor((f) => { f.sourceBindings.scope.contractId = "10000000-0000-0000-0000-000000000099"; }).some((error) => error.includes("sourceBindings")));
  assert.ok(errorsFor((f) => { f.events[1].occurredAt = "2026-10-23T10:01:00+03:00"; }).some((error) => error.includes("overdue")));
  assert.ok(errorsFor((f) => { f.events[2].occurredAt = "2026-10-23T14:01:00+03:00"; }).some((error) => error.includes("breach")));
});

test("runtime deadline events causally reference the exact Site inspection without a fixture identifier", () => {
  const candidate = fixture();
  const overdue = candidate.events.find((event) => event.eventType === "site.inspection.overdue.detected");
  const breach = candidate.events.find((event) => event.eventType === "site.inspection.consultant-breach.recorded");
  overdue.causation = { kind: "deadline-evaluation", sourceRef: structuredClone(overdue.payload.irRef) };
  breach.causation = { kind: "breach-recording", sourceRef: structuredClone(breach.payload.irRef) };

  assert.deepEqual(validateCommunications({ overrideFixture: candidate }), []);
  overdue.causation.sourceRef.recordId = "30000000-0000-0000-0000-000000000099";
  assert.ok(validateCommunications({ overrideFixture: candidate }).some((error) => error.includes("source/overdue")));
  overdue.causation.sourceRef = structuredClone(overdue.payload.irRef);
  breach.causation.sourceRef.recordId = "30000000-0000-0000-0000-000000000099";
  assert.ok(validateCommunications({ overrideFixture: candidate }).some((error) => error.includes("source/breach")));
});

test("actual Site producer mutations of ID, version and timing remain Site-valid but break Communications bindings", () => {
  for (const mutateSource of [
    (source) => { source.facts.inspectionClocks.find((clock) => clock.status === "overdue").checkedAt = "2026-10-23T11:00:00+03:00"; },
    (source) => { source.facts.inspectionClocks.find((clock) => clock.status === "overdue").irRef.businessVersion = 2; source.facts.records.find((record) => record.ref.recordId.endsWith("000010")).ref.businessVersion = 2; },
    (source) => { const nextId = "30000000-0000-0000-0000-000000000012"; source.facts.inspectionClocks.find((clock) => clock.status === "overdue").irRef.recordId = nextId; source.facts.records.find((record) => record.ref.recordId.endsWith("000010")).ref.recordId = nextId; source.facts.assignments.find((assignment) => assignment.irId.endsWith("000010")).irId = nextId; },
  ]) {
    const source = site();
    mutateSource(source);
    assert.deepEqual(validateSiteContracts({ overrideFixture: source }), []);
    assert.ok(validateCommunications({ overrideSiteFixture: source }).some((error) => error.includes("source/overdue")));
  }
  for (const mutateSource of [
    (source) => { source.events[0].producer.name = "tender-contract"; },
    (source) => { source.events[0].scope.contractId = "10000000-0000-0000-0000-000000000099"; },
  ]) assert.ok(errorsFor(null, mutateSource).some((error) => error.includes("source/site")));
});

test("supplied routes notify the assigned Consultant Site Engineer and leave Owner delivery unresolved", () => {
  const f = fixture();
  assert.deepEqual(f.notices.map((notice) => notice.recipientId), ["50000000-0000-0000-0000-000000000002"]);
  assert.equal(f.intents.length, 3);
  assert.equal(f.intents[0].requiredAction, "review-overdue-ir");
  assert.equal(f.intents[0].dueAt, site().facts.inspectionClocks.find((clock) => clock.status === "overdue").escalationDueAt);
  assert.equal(f.intents[1].state, "routing-unresolved");
  assert.equal(f.intents[2].state, "routing-unresolved");
  assert.ok(errorsFor((candidate) => { candidate.routing[0].eventType = "unmapped.event"; }).some((error) => error.includes("routing")));
  assert.ok(errorsFor((candidate) => { candidate.routing.push(structuredClone(candidate.routing[0])); }).some((error) => error.includes("routing")));
});

test("send and open recheck the current source scope at their own operation time", () => {
  assert.ok(fixture().accessCases.every((item) => item.evaluatedAt));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "open" && item.expected === "allowed").evaluatedAt = "2027-01-01T00:00:01+02:00"; }).some((error) => error.includes("accessCases")));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "open" && item.expected === "allowed").evaluatedAt = "2026-10-22T15:00:00+03:00"; }).some((error) => error.includes("accessCases")));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "open" && item.expected === "allowed").evaluatedAt = "2026-10-23T15:00:00+03:00"; }).some((error) => error.includes("accessCases")));
  assert.ok(errorsFor((f) => { f.noticeEvaluatedAt = "2026-10-23T15:00:00+03:00"; }).some((error) => error.includes("actionState")));
});

test("a logical notice cannot precede its recorded source event", () => {
  assert.ok(errorsFor((f) => { f.notices[0].persistedAt = "2026-10-23T09:59:59+03:00"; }).some((error) => error.includes("persistedAt")));
});

test("a revoked earlier grant does not mask an independent current Consultant Site Engineer grant", () => {
  const errors = errorsFor(null, (source) => {
    const revoked = structuredClone(source.facts.grants.find((item) => item.status === "active" && item.permissionIds.includes("site.ir.claim")));
    revoked.id = "60000000-0000-0000-0000-000000000099";
    revoked.status = "revoked";
    source.facts.grants.unshift(revoked);
  });
  assert.deepEqual(errors, []);
});

test("scoped result projections reject leaked notice metadata, counts, digests and attachments", () => {
  assert.ok(fixture().accessCases.every((item) => item.declaredResult));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "count" && item.expected === "denied").declaredResult.count = 1; }).some((error) => error.includes("accessCases")));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "list").declaredResult.noticeIds.push(f.notices[0].noticeId); }).some((error) => error.includes("accessCases")));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "digest").declaredResult.noticeIds.push(f.notices[0].noticeId); }).some((error) => error.includes("accessCases")));
  assert.ok(errorsFor((f) => { f.accessCases.find((item) => item.operation === "attachment").declaredResult.fileVersionIds.push("90000000-0000-0000-0000-000000000001"); }).some((error) => error.includes("accessCases")));
});

test("one logical notice has stable channel identity and independently numbered external attempts", () => {
  const initial = fixture();
  assert.ok(initial.attempts.every((attempt) => attempt.channelId && attempt.attemptNumber));
  assert.ok(errorsFor((f) => { f.attempts[1].attemptId = f.attempts[0].attemptId; }).some((error) => error.includes("attempts")));
  assert.ok(errorsFor((f) => { f.attempts[1].state = "persisted-in-app"; }).some((error) => error.includes("attempts")));
  assert.ok(errorsFor((f) => { f.attempts[1].state = "evidenced-delivered"; }).some((error) => error.includes("attempts")));
  assert.ok(errorsFor((f) => { const email = f.attempts[1]; email.state = "provider-accepted"; email.providerReceiptRef = "synthetic-receipt"; email.deliveryEvidenceRef = "synthetic-delivery-proof"; }).some((error) => error.includes("attempts")));
  assert.deepEqual(errorsFor((f) => {
    const email = f.attempts.find((attempt) => attempt.channel === "email");
    email.state = "failed";
    f.attempts.push({ ...email, attemptId: `${email.channelId}:2`, attemptNumber: 2, state: "provider-accepted", providerReceiptRef: "synthetic-provider-receipt-2" });
  }), []);
});

test("Communications checkpoint exposes unresolved Owner routing independently of Reporting", () => {
  const progress = fixture().consumerProgress.find((item) => item.eventId === fixture().events[1].eventId && item.consumer === "communications");
  assert.equal(progress.state, "routing-unresolved");
  assert.ok(errorsFor((f) => { f.consumerProgress.find((item) => item.eventId === f.events[1].eventId && item.consumer === "communications").state = "processed"; }).some((error) => error.includes("consumerProgress")));
  assert.deepEqual(errorsFor((f) => { f.consumerProgress.find((item) => item.eventId === f.events[1].eventId && item.consumer === "reporting").state = "pending"; }), []);
});

test("unknown and malformed envelopes retain visible recoverable failure records without acknowledgement", () => {
  assert.ok(Array.isArray(fixture().rejectedEvents));
  assert.equal(fixture().rejectedEvents.length, 2);
  assert.ok(fixture().rejectedEvents.every((item) => item.progress.acknowledged === false && item.progress.recoverable === true));
  assert.ok(errorsFor((f) => { f.rejectedEvents[0].envelope = structuredClone(f.events[0]); }).some((error) => error.includes("rejectedEvents")));
  assert.ok(errorsFor((f) => { f.rejectedEvents[0].envelope.eventId = f.events[0].eventId; }).some((error) => error.includes("rejectedEvents")));
  assert.ok(errorsFor((f) => { f.rejectedEvents[1].progress.state = "processed"; }).length > 0);
});

test("broken intent references return validation failures rather than crashing a consumer", () => {
  assert.ok(errorsFor((f) => { f.notices[0].intentId = "intent:missing"; }).some((error) => error.includes("notices")));
});

test("reading a persisted notice cannot complete or suppress its separate source action", () => {
  assert.equal(fixture().notices[0].state, "read");
  assert.equal(fixture().notices[0].actionState, "pending");
  assert.ok(errorsFor((f) => { f.notices[0].actionState = "suppressed"; }).some((error) => error.includes("actionState")));
});

test("later completion suppresses the old action and current access conceals its notice", () => {
  const errors = errorsFor((f) => {
    f.notices[0].actionState = "suppressed";
    for (const item of f.accessCases.filter((entry) => entry.actorId.endsWith("000002"))) {
      item.expected = "denied";
      if (item.operation === "send") item.declaredResult = { noticeIds: [] };
      if (item.operation === "open") item.declaredResult = { sourceRefs: [], requiredActions: [], dueAts: [] };
      if (item.operation === "list") item.declaredResult = { noticeIds: [], sourceRefs: [] };
      if (item.operation === "count") item.declaredResult = { count: 0 };
    }
  }, null, (current) => { current.facts.records.find((record) => record.ref.recordId.endsWith("000010")).state = "accepted"; });
  assert.deepEqual(errors, []);
});

test("completed source remains historical when a current grant includes its accepted state", () => {
  const errors = errorsFor((f) => {
    f.notices[0].actionState = "suppressed";
    const send = f.accessCases.find((item) => item.operation === "send");
    send.expected = "suppressed";
    send.declaredResult = { noticeIds: [] };
    const open = f.accessCases.find((item) => item.operation === "open");
    open.declaredResult.requiredActions = [];
    open.declaredResult.dueAts = [];
  }, null, (current) => {
    current.facts.records.find((record) => record.ref.recordId.endsWith("000010")).state = "accepted";
    const accepted = structuredClone(current.facts.grants.find((item) => item.status === "active" && item.permissionIds.includes("site.ir.claim")));
    accepted.id = "60000000-0000-0000-0000-000000000099";
    accepted.restrictions.recordStates = ["accepted"];
    current.facts.grants.push(accepted);
  });
  assert.deepEqual(errors, []);
});

test("irrelevant permission suppresses a current review prompt without concealing source history", () => {
  const errors = errorsFor((f) => {
    f.notices[0].actionState = "suppressed";
    const send = f.accessCases.find((item) => item.operation === "send");
    send.expected = "suppressed";
    send.declaredResult = { noticeIds: [] };
    const open = f.accessCases.find((item) => item.operation === "open");
    open.declaredResult.requiredActions = [];
    open.declaredResult.dueAts = [];
  }, null, (current) => { current.facts.grants.find((item) => item.status === "active" && item.permissionIds.includes("site.ir.claim")).permissionIds = ["site.ncr.close"]; });
  assert.deepEqual(errors, []);
});

test("ambiguous active source assignments cannot silently select an inspector", () => {
  const duplicateAssignment = (source) => {
    const duplicate = structuredClone(source.facts.assignments.find((item) => item.irId.endsWith("000010")));
    duplicate.inspectorId = "50000000-0000-0000-0000-000000000003";
    source.facts.assignments.push(duplicate);
  };
  assert.ok(errorsFor(null, duplicateAssignment).some((error) => error.includes("ambiguous") && error.includes("assignment")));
  assert.ok(errorsFor(null, null, duplicateAssignment).some((error) => error.includes("ambiguous") && error.includes("assignment")));
});

test("later reassignment suppresses the previous pending request while a readable notice stays historical", () => {
  const errors = errorsFor((f) => {
    f.notices[0].actionState = "suppressed";
    const send = f.accessCases.find((item) => item.operation === "send");
    send.expected = "suppressed";
    send.declaredResult = { noticeIds: [] };
    const open = f.accessCases.find((item) => item.operation === "open");
    open.declaredResult.requiredActions = [];
    open.declaredResult.dueAts = [];
  }, null, (current) => { current.facts.assignments.find((assignment) => assignment.irId.endsWith("000010")).inspectorId = "50000000-0000-0000-0000-000000000003"; });
  assert.deepEqual(errors, []);
});

test("Consultant Site Engineer source read survives removal of an inspector assignment while action is suppressed", () => {
  const errors = errorsFor((f) => {
    f.notices[0].actionState = "suppressed";
    const send = f.accessCases.find((item) => item.operation === "send");
    send.expected = "suppressed";
    send.declaredResult = { noticeIds: [] };
    const open = f.accessCases.find((item) => item.operation === "open");
    open.declaredResult.requiredActions = [];
    open.declaredResult.dueAts = [];
  }, null, (current) => { current.facts.assignments.find((assignment) => assignment.irId.endsWith("000010")).status = "revoked"; });
  assert.deepEqual(errors, []);
});

test("system event bindings reject producer, source, version, scope and evaluated time mutations", () => {
  for (const mutate of [
    (f) => { f.events[1].producer.module = "communications-deadline-evaluator"; },
    (f) => { f.events[1].source.recordId = "30000000-0000-0000-0000-000000000009"; },
    (f) => { f.events[1].scope.contractId = "10000000-0000-0000-0000-000000000099"; },
    (f) => { f.events[1].evaluation.evaluatedAt = "2026-10-23T09:00:00+03:00"; },
    (f) => { f.events[2].payload.breachRef.businessVersion = 2; },
  ]) assert.notDeepEqual(errorsFor(mutate), []);
});

test("on-time source creates no notice while overdue and breach retain exact Site facts", () => {
  assert.ok(errorsFor((f) => { f.events[1].payload.irRef.recordId = "30000000-0000-0000-0000-000000000001"; }).some((error) => error.includes("on-time") || error.includes("overdue")));
  assert.ok(errorsFor((f) => { f.events[1].payload.adjustedDueAt = "2026-10-23T08:00:00+03:00"; }).some((error) => error.includes("overdue")));
  assert.ok(errorsFor((f) => { f.events[2].payload.responsibility = "Contractor"; }).some((error) => error.includes("Consultant") || error.includes("must be equal")));
});

test("human v2 and system v1 are explicit compatibility forms; malformed or unsupported versions fail visibly", () => {
  assert.notDeepEqual(errorsFor((f) => { f.events[0].attribution.actorId = "not-a-uuid"; }), []);
  assert.notDeepEqual(errorsFor((f) => { f.events[1].schemaVersion = 99; }), []);
});

test("logical notice identity deduplicates separately from channels and preserves honest external outcomes", () => {
  assert.ok(errorsFor((f) => { f.notices.push(structuredClone(f.notices[0])); }).some((error) => error.includes("duplicate logical")));
  assert.ok(errorsFor((f) => { f.attempts.push(structuredClone(f.attempts[0])); }).some((error) => error.includes("duplicate attempt")));
  assert.deepEqual(errorsFor((f) => { const email = f.attempts.find((attempt) => attempt.channel === "email"); email.state = "provider-accepted"; email.providerReceiptRef = "synthetic-provider-receipt-1"; }), []);
});

test("Reporting progress is independent of Communications progress", () => {
  assert.deepEqual(errorsFor((f) => { f.consumerProgress.find((item) => item.eventId === "73000000-0000-0000-0000-000000000001" && item.consumer === "reporting").state = "pending"; }), []);
});

test("current revocation and wrong contract scope remove notice visibility without an invented read duty", () => {
  for (const mutateCurrent of [
    (source) => { source.facts.grants.find((item) => item.status === "active" && item.permissionIds.includes("site.ir.claim")).status = "revoked"; },
    (source) => { source.facts.grants.find((item) => item.status === "active" && item.permissionIds.includes("site.ir.claim")).scope.contractId = "10000000-0000-0000-0000-000000000099"; },
  ]) assert.ok(errorsFor(null, null, mutateCurrent).some((error) => error.includes("accessCases")));
});
