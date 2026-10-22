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

test("workflow foundation derives orphaned evidence denial instead of trusting its expected label", () => {
  const fixture = readFixture();
  fixture.transitions.find((item) => item.id === "WF-WRONG-EVIDENCE-REVISION-DENIED").expected.outcome = "committed";
  assert.ok(validateWorkflowCommon({ overrideFixture: fixture }).some((error) => error.includes("derived outcome is denied")));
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
