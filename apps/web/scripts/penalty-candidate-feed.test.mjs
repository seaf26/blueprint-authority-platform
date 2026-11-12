import assert from "node:assert/strict";
import test from "node:test";

import { loadConsultantSlaPenaltyCandidates, loadMilestoneDateVarianceSources } from "../src/server/auth/dashboard-data.mjs";

const contractId = "50000000-0000-4000-8000-000000000001";
const breachId = "51000000-0000-4000-8000-000000000001";
const inspectionId = "52000000-0000-4000-8000-000000000001";
const rulesId = "53000000-0000-4000-8000-000000000001";
const fileVersionId = "54000000-0000-4000-8000-000000000001";

function dependencies(item) {
  return {
    getSessionCredentials: async () => ({
      access_token: "synthetic-token",
      refresh_token: "synthetic-refresh",
      access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestConsultantSlaPenaltyCandidates: async () => new Response(JSON.stringify({
      data: { items: [item] },
      meta: { page: 1, has_more: false, correlation_id: "55000000-0000-4000-8000-000000000001", data_as_of: "2026-11-09T10:00:00Z" },
    }), { status: 200 }),
  };
}

function candidate(overrides = {}) {
  return {
    source_ref: { recordType: "consultant-sla-breach", recordId: breachId, businessVersion: 1 },
    inspection_ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 3 },
    inspection_number: 28,
    recorded_at: "2026-11-08T10:00:00Z",
    original_due_at: "2026-11-08T06:00:00Z",
    adjusted_due_at: "2026-11-08T06:00:00Z",
    escalation_due_at: "2026-11-08T10:00:00Z",
    elapsed_hours_at_breach: 4,
    verified_outage_hours: 0,
    response_grade: null,
    response_at: null,
    elapsed_hours_until_response: null,
    status: "pending-review",
    penalty_rules_ref: { recordType: "penalty-rules", recordId: rulesId, businessVersion: 2, fileVersionId },
    ...overrides,
  };
}

test("consultant SLA candidate loader preserves exact source and rules refs without financial state", async () => {
  const result = await loadConsultantSlaPenaltyCandidates("session", dependencies(candidate()), contractId);

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].source_ref.recordId, breachId);
  assert.equal(result.items[0].penalty_rules_ref.recordId, rulesId);
  assert.equal(result.items[0].status, "pending-review");
  assert.equal(result.items[0].elapsed_hours_at_breach, 4);
  assert.equal(result.items[0].verified_outage_hours, 0);
  assert.equal(result.items[0].response_grade, null);
  assert.equal(result.items[0].response_at, null);
  assert.equal(Object.hasOwn(result.items[0], "amount"), false);
  assert.equal(Object.hasOwn(result.items[0], "formula"), false);
});

function milestoneDependencies(item, status = 200) {
  return {
    getSessionCredentials: async () => ({
      access_token: "synthetic-token",
      refresh_token: "synthetic-refresh",
      access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestMilestoneDateVarianceSources: async () => new Response(JSON.stringify({
      data: { items: [item] },
      meta: { page: 1, has_more: false, correlation_id: "55000000-0000-4000-8000-000000000002", data_as_of: "2026-11-11T10:00:00Z" },
    }), { status }),
  };
}

function milestoneSource(overrides = {}) {
  return {
    source_event_id: "56000000-0000-4000-8000-000000000001",
    programme_ref: { recordType: "contract-programme", recordId: "57000000-0000-4000-8000-000000000001", businessVersion: 2 },
    report_ref: { recordType: "contract-weekly-progress-report", recordId: "58000000-0000-4000-8000-000000000001", businessVersion: 1 },
    activity_id: "A-1",
    milestone_ref: "Synthetic milestone A-1",
    planned_end: "2026-11-02",
    reported_actual_end: "2026-11-05",
    week_ending: "2026-11-08",
    correction_of_report_id: null,
    recorded_at: "2026-11-09T10:00:00Z",
    status: "source-only-no-penalty-event",
    ...overrides,
  };
}

test("milestone source loader preserves exact report dates and rejects financial or inconsistent source fields", async () => {
  const valid = await loadMilestoneDateVarianceSources("session", milestoneDependencies(milestoneSource()), contractId);

  assert.equal(valid.status, "ready");
  assert.equal(valid.items[0].report_ref.recordId, "58000000-0000-4000-8000-000000000001");
  assert.equal(valid.items[0].status, "source-only-no-penalty-event");
  assert.equal(Object.hasOwn(valid.items[0], "amount"), false);

  for (const candidate of [
    milestoneSource({ reported_actual_end: "2026-11-02" }),
    milestoneSource({ reported_actual_end: "2026-11-09" }),
    milestoneSource({ amount: 100 }),
    milestoneSource({ report_ref: { recordType: "contract-programme", recordId: "57000000-0000-4000-8000-000000000001", businessVersion: 2 } }),
  ]) {
    const result = await loadMilestoneDateVarianceSources("session", milestoneDependencies(candidate), contractId);
    assert.equal(result.status, "unavailable");
  }
});

test("consultant SLA candidate loader rejects any uncontracted financial field", async () => {
  const result = await loadConsultantSlaPenaltyCandidates(
    "session",
    dependencies(candidate({ amount: "1200.00" })),
    contractId,
  );

  assert.equal(result.status, "unavailable");
});

test("consultant SLA candidate loader rejects missing or negative clock evidence", async () => {
  for (const invalid of [
    candidate({ elapsed_hours_at_breach: undefined }),
    candidate({ verified_outage_hours: -1 }),
    candidate({ response_at: "not-a-date" }),
    candidate({ elapsed_hours_until_response: -0.1 }),
  ]) {
    const result = await loadConsultantSlaPenaltyCandidates("session", dependencies(invalid), contractId);
    assert.equal(result.status, "unavailable");
  }
});

test("consultant SLA candidate loader preserves A/B/C/D response facts only as a complete tuple", async () => {
  for (const grade of ["A", "B", "C", "D"]) {
    const result = await loadConsultantSlaPenaltyCandidates(
      "session",
      dependencies(candidate({
        response_grade: grade,
        response_at: "2026-11-08T13:30:00Z",
        elapsed_hours_until_response: 7.5,
      })),
      contractId,
    );

    assert.equal(result.status, "ready");
    assert.equal(result.items[0].response_grade, grade);
  }

  for (const inconsistent of [
    candidate({ response_grade: "E", response_at: "2026-11-08T13:30:00Z", elapsed_hours_until_response: 7.5 }),
    candidate({ response_grade: "B", response_at: null, elapsed_hours_until_response: 7.5 }),
    candidate({ response_grade: "B", response_at: "2026-11-08T13:30:00Z", elapsed_hours_until_response: null }),
  ]) {
    const result = await loadConsultantSlaPenaltyCandidates("session", dependencies(inconsistent), contractId);
    assert.equal(result.status, "unavailable");
  }
});
