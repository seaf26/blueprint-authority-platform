import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateTenderContracts } from "./validate-tender.mjs";

function fixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/tender.fixture.json", import.meta.url), "utf8"));
}

test("accepted tender fixture validates", () => {
  assert.deepEqual(validateTenderContracts(), []);
});

test("publication derives denial for four, duplicate, mismatched, or stale freezes", () => {
  for (const mutate of [
    (data) => { data.facts.designFreezes.pop(); },
    (data) => { data.facts.designFreezes[4].discipline = "Architectural"; },
    (data) => { data.facts.designFreezes[4].scope.projectId = "20000000-0000-0000-0000-000000000099"; },
    (data) => { data.facts.designFreezes[4].current = false; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes("TN-PUBLISH-ALLOWED") && error.includes("derived outcome is denied")));
  }
});

test("current grant, package company, and acknowledgement facts govern sealed bid", () => {
  for (const mutate of [
    (data) => { data.facts.grants.find((grant) => grant.id === "grant-bidder").status = "revoked"; },
    (data) => { data.transitions.find((item) => item.id === "TN-BID-ALLOWED").command.companyId = "30000000-0000-0000-0000-000000000099"; },
    (data) => { data.facts.acknowledgements[0].acknowledged = false; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes("TN-BID-ALLOWED") && error.includes("derived outcome is denied")));
  }
});

test("deadline is strictly before and receipt/event payloads do not disclose price", () => {
  const data = fixture();
  data.transitions.find((item) => item.id === "TN-BID-ALLOWED").command.serverTime = "2026-10-23T10:00:00+03:00";
  assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes("TN-BID-ALLOWED") && error.includes("derived outcome is denied")));
  const privacy = fixture();
  privacy.events[0].payload.price = 1;
  assert.ok(validateTenderContracts({ overrideFixture: privacy }).some((error) => error.includes("event schema") || error.includes("financial")));
});

test("opening and recommendation fail closed for missing configuration, attendees, minutes, or committee decision", () => {
  for (const [id, mutate] of [
    ["TN-OPEN-ALLOWED", (data) => { data.facts.opening.configurationPresent = false; }],
    ["TN-OPEN-ALLOWED", (data) => { data.facts.opening.actualAttendeeActorIds = ["10000000-0000-0000-0000-000000000010"]; }],
    ["TN-RECOMMEND-ALLOWED", (data) => { data.facts.minutes.allActualAttendeesSigned = false; }],
    ["TN-RECOMMEND-ALLOWED", (data) => { data.facts.comparison.committeeDecisionRecorded = false; }]
  ]) {
    const data = fixture();
    mutate(data);
    assert.ok(validateTenderContracts({ overrideFixture: data }).some((error) => error.includes(id) && error.includes("derived outcome is denied")));
  }
});

test("CEO self-approval, stale LOA, duplicate retry, and conflicting retry have deterministic outcomes", () => {
  const selfApproval = fixture();
  selfApproval.transitions.find((item) => item.id === "TN-AWARD-SELF-APPROVAL-DENIED").expected.outcome = "committed";
  assert.ok(validateTenderContracts({ overrideFixture: selfApproval }).some((error) => error.includes("TN-AWARD-SELF-APPROVAL-DENIED") && error.includes("derived outcome is denied")));
  const stale = fixture();
  stale.transitions.find((item) => item.id === "TN-LOA-ACCEPT-ALLOWED").command.businessVersion = 3;
  assert.ok(validateTenderContracts({ overrideFixture: stale }).some((error) => error.includes("TN-LOA-ACCEPT-ALLOWED") && error.includes("derived outcome is denied")));
  const duplicate = fixture();
  duplicate.transitions.find((item) => item.id === "TN-IDEMPOTENT-RETRY").expected.outcome = "conflict";
  assert.ok(validateTenderContracts({ overrideFixture: duplicate }).some((error) => error.includes("TN-IDEMPOTENT-RETRY") && error.includes("derived outcome is historical-result")));
  const conflict = fixture();
  conflict.transitions.find((item) => item.id === "TN-IDEMPOTENCY-CONFLICT").expected.outcome = "historical-result";
  assert.ok(validateTenderContracts({ overrideFixture: conflict }).some((error) => error.includes("TN-IDEMPOTENCY-CONFLICT") && error.includes("derived outcome is conflict")));
});

test("derived events reject wrong producer, source type, transition, scope, and evidence", () => {
  for (const mutate of [
    (data) => { data.events[0].producer.name = "other"; },
    (data) => { data.events[0].source.recordType = "other.record"; },
    (data) => { data.events[0].payload.transition = "other.transition"; },
    (data) => { data.events[0].scope.tenderId = "40000000-0000-0000-0000-000000000099"; },
    (data) => { data.events[0].payload.evidenceRefs[0].fileId = "50000000-0000-0000-0000-000000000099"; }
  ]) {
    const data = fixture();
    mutate(data);
    assert.notDeepEqual(validateTenderContracts({ overrideFixture: data }), []);
  }
});
