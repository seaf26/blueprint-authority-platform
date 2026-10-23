import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateCommunications } from "./validate-communications.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/communications.fixture.json", import.meta.url), "utf8"));
const site = () => JSON.parse(readFileSync(new URL("../fixtures/site.fixture.json", import.meta.url), "utf8"));
const errorsFor = (mutateFixture, mutateSite) => {
  const candidate = fixture();
  const source = site();
  mutateFixture?.(candidate);
  mutateSite?.(source);
  return validateCommunications({ overrideFixture: candidate, overrideSiteFixture: source });
};

test("actual Site source and scoped Communications fixture validate", () => {
  assert.deepEqual(validateCommunications(), []);
});

test("system event bindings reject producer, source, version, scope and evaluated time mutations", () => {
  for (const mutate of [
    (f) => { f.events[1].producer.module = "site-contract"; },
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
  assert.ok(errorsFor((f) => { f.attempts.push(structuredClone(f.attempts[0])); }).some((error) => error.includes("repeated channel")));
  assert.deepEqual(errorsFor((f) => { f.attempts.find((attempt) => attempt.channel === "email" && attempt.noticeId.includes("overdue")).state = "provider-accepted"; }), []);
});

test("Reporting progress is independent of Communications progress", () => {
  assert.deepEqual(errorsFor((f) => { f.consumerProgress.find((item) => item.eventId === "73000000-0000-0000-0000-000000000001" && item.consumer === "reporting").state = "pending"; }), []);
});

test("current scoped source access governs send/open/list/count/digest/attachment without invented ordinary-read duty denials", () => {
  for (const mutateSource of [
    (source) => { source.facts.assignments.find((item) => item.irId.endsWith("000010")).status = "revoked"; },
    (source) => { source.facts.records.find((item) => item.ref.recordId.endsWith("000010")).state = "accepted"; },
    (source) => { source.facts.grants.find((item) => item.customerUserId.endsWith("000002")).status = "revoked"; },
  ]) assert.ok(errorsFor(null, mutateSource).some((error) => error.includes("recipient") || error.includes("source/site")));
});

test("a separately current alternate grant and reassignment can remain valid without deciding reassignment authority", () => {
  const errors = errorsFor((f) => {
    for (const notice of f.notices) notice.recipientId = "50000000-0000-0000-0000-000000000003";
    for (const item of f.accessCases.filter((entry) => entry.expected === "allowed")) item.actorId = "50000000-0000-0000-0000-000000000003";
  }, (source) => {
    const grant = structuredClone(source.facts.grants.find((item) => item.customerUserId.endsWith("000002")));
    grant.id = "60000000-0000-0000-0000-000000000099";
    grant.customerUserId = "50000000-0000-0000-0000-000000000003";
    source.facts.grants.push(grant);
    for (const assignment of source.facts.assignments.filter((item) => item.irId.endsWith("000009") || item.irId.endsWith("000010"))) assignment.inspectorId = "50000000-0000-0000-0000-000000000003";
  });
  assert.deepEqual(errors, []);
});
