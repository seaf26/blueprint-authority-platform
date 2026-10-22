import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateWorkflowCommon } from "./validate-workflow-common.mjs";

function readFixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/workflow-foundation.fixture.json", import.meta.url), "utf8"));
}

test("accepted workflow foundation fixture validates", () => {
  assert.deepEqual(validateWorkflowCommon(), []);
});

test("workflow foundation derives later-upload denial instead of trusting its expected label", () => {
  const fixture = readFixture();
  fixture.transitions.find((item) => item.id === "WF-WRONG-EVIDENCE-REVISION-DENIED").expected.outcome = "committed";
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is denied")));
});

test("workflow foundation rejects a forged file identity with a known checksum", () => {
  const fixture = readFixture();
  const command = fixture.transitions.find((item) => item.id === "WF-ISSUE-COMMITTED").inputs.command;
  command.evidenceRefs[0].fileId = "42000000-0000-0000-0000-000000000099";
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is denied")));
});

test("workflow foundation rejects grant, evidence, and event scope mismatches", () => {
  for (const change of [
    (fixture) => { fixture.facts.grants[0].scope.projectId = "46000000-0000-0000-0000-000000000099"; },
    (fixture) => { fixture.facts.grants[0].scope.companyId = "47000000-0000-0000-0000-000000000099"; },
    (fixture) => { fixture.transitions[0].inputs.command.evidenceRefs[0].scope.projectId = "46000000-0000-0000-0000-000000000099"; },
    (fixture) => { fixture.events[0].scope.projectId = "46000000-0000-0000-0000-000000000099"; }
  ]) {
    const fixture = readFixture();
    change(fixture);
    assert.notDeepEqual(validateWorkflowCommon({ overrideFixture: fixture }), []);
  }
});

test("workflow foundation denies private historical retry after current grant revocation", () => {
  const fixture = readFixture();
  const revoked = fixture.transitions.find((item) => item.id === "WF-REVOKED-PRIVATE-RESULT-DENIED");
  revoked.expected.outcome = "historical-result";
  revoked.expected.eventIds = [fixture.completedCommands[1].result.eventId];
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is denied")));
});

test("workflow foundation rejects a completed retry carrying a different business revision", () => {
  const fixture = readFixture();
  const retry = fixture.transitions.find((item) => item.id === "WF-IDENTICAL-COMPLETED-RETRY");
  retry.inputs.command.businessVersion.businessVersion = 3;
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is denied")));
});

test("workflow foundation returns the stored result identity on a completed retry", () => {
  const fixture = readFixture();
  const retry = fixture.transitions.find((item) => item.id === "WF-IDENTICAL-COMPLETED-RETRY");
  retry.expected.result.resultId = "49000000-0000-0000-0000-000000000099";
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("original result and event identity")));
});

test("workflow foundation binds committed event to action, actor, and evidence", () => {
  for (const change of [
    (fixture) => { fixture.events[0].causationId = "50000000-0000-0000-0000-000000000099"; },
    (fixture) => { fixture.events[0].attribution.actorId = "44000000-0000-0000-0000-000000000099"; },
    (fixture) => { fixture.events[0].payload.evidenceRefs[0].fileId = "42000000-0000-0000-0000-000000000099"; }
  ]) {
    const fixture = readFixture();
    change(fixture);
    assert.notDeepEqual(validateWorkflowCommon({ overrideFixture: fixture }), []);
  }
});

test("workflow foundation rejects redelivery to a consumer without failed progress", () => {
  const fixture = readFixture();
  const redelivery = fixture.transitions.find((item) => item.id === "WF-REDELIVERY-RETAINS-EVENT-IDENTITY");
  redelivery.inputs.consumerId = "in-app";
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is denied")));
});

test("workflow foundation rejects an event with mismatched type or reversed server times", () => {
  for (const change of [
    (fixture) => { fixture.events[0].eventType = "workflow.notification.requested"; },
    (fixture) => { fixture.events[0].recordedAt = "2026-10-23T10:00:00+03:00"; }
  ]) {
    const fixture = readFixture();
    change(fixture);
    assert.notDeepEqual(validateWorkflowCommon({ overrideFixture: fixture }), []);
  }
});

test("workflow foundation rejects an open event payload", () => {
  const fixture = readFixture();
  fixture.events[0].payload = { transition: "issued", arbitrary: "disclosure" };
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("event-envelope-v2")));
});

test("workflow foundation rejects a completed retry with different command facts", () => {
  const fixture = readFixture();
  fixture.transitions.find((item) => item.id === "WF-IDEMPOTENCY-KEY-CONFLICT").expected.outcome = "historical-result";
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is conflict")));
});

test("workflow foundation rejects secrets, sealed financial fields, and broad recipients in general events", () => {
  for (const [field, value] of [
    ["accessToken", "not-allowed"],
    ["sealedFinancialAmount", 1000],
    ["recipients", ["private-recipient-a", "private-recipient-b"]]
  ]) {
    const fixture = readFixture();
    fixture.events[0].payload[field] = value;
    assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("event-envelope-v2")), field);
  }
});
