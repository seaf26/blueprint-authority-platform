import assert from "node:assert/strict";
import test from "node:test";

import { existsSync, readFileSync } from "node:fs";
import { validateAuditEvent, validateAuditEventFixture } from "./validate-audit-event.mjs";

const schemaPath = new URL("../schemas/audit-event.schema.json", import.meta.url);
const fixturePath = new URL("../fixtures/audit-event.fixture.json", import.meta.url);

function fixture() {
  assert.ok(existsSync(schemaPath), "shared audit-event schema is missing");
  assert.ok(existsSync(fixturePath), "shared audit-event fixture is missing");
  return JSON.parse(readFileSync(fixturePath, "utf8"));
}

test("committed grant issue, narrowing, and revocation carry complete actor, scope, record and version evidence", () => {
  const data = fixture();
  assert.deepEqual(validateAuditEventFixture(data), []);
  assert.ok(data.events.every(validateAuditEvent));
  assert.deepEqual(data.events.map((event) => [event.eventType, event.record.beforeVersion, event.record.afterVersion]), [
    ["identity.access-grant.issued", null, 1],
    ["identity.access-grant.narrowed", 1, 2],
    ["identity.access-grant.revoked", 2, 3],
  ]);
});

test("audit events reject missing IP, actor role, organisation, decision or version identity", () => {
  const original = fixture().events[0];
  for (const mutate of [
    (event) => { delete event.actor.ipAddress; },
    (event) => { delete event.actor.roleReference; },
    (event) => { delete event.actor.organisationId; },
    (event) => { delete event.decision; },
    (event) => { event.record.afterVersion = event.record.beforeVersion; },
  ]) {
    const event = structuredClone(original);
    mutate(event);
    assert.equal(validateAuditEvent(event), false);
  }
});

test("grant events cannot point at a different record type", () => {
  const event = structuredClone(fixture().events[0]);
  event.record.recordType = "paymob-refund";
  assert.equal(validateAuditEvent(event), false);
});

test("audit scope cannot combine unrelated project, tender and contract scopes", () => {
  const event = structuredClone(fixture().events[0]);
  event.scope.tenderId = "51000000-0000-4000-8000-000000000051";
  assert.equal(validateAuditEvent(event), false);
});

test("audit event schemas reject undeclared fields instead of persisting private payloads", () => {
  const event = structuredClone(fixture().events[0]);
  event.privateEvidenceBody = "synthetic private file content";
  assert.equal(validateAuditEvent(event), false);
});

test("server record time cannot precede the committed action time", () => {
  const event = structuredClone(fixture().events[0]);
  event.recordedAt = "2026-10-28T09:29:59Z";
  assert.equal(validateAuditEvent(event), false);
});

test("audit fixture rejects duplicate IDs and a disconnected record-version chain", () => {
  const duplicate = fixture();
  duplicate.events[1].eventId = duplicate.events[0].eventId;
  assert.ok(validateAuditEventFixture(duplicate).some((error) => error.includes("duplicate eventId")));

  const disconnected = fixture();
  disconnected.events[1].record.beforeVersion = 4;
  disconnected.events[1].record.afterVersion = 5;
  assert.ok(validateAuditEventFixture(disconnected).some((error) => error.includes("previous recorded version")));
});
