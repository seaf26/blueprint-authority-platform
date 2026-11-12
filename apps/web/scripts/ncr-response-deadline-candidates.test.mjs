import assert from "node:assert/strict";
import test from "node:test";

import { loadNcrResponseDeadlineCandidates } from "../src/server/auth/dashboard-data.mjs";

const contractId = "50000000-0000-4000-8000-000000000001";
const ncrId = "51000000-0000-4000-8000-000000000001";
const responseId = "52000000-0000-4000-8000-000000000001";
const projectId = "53000000-0000-4000-8000-000000000001";
const companyId = "54000000-0000-4000-8000-000000000001";

function candidate(overrides = {}) {
  return {
    ncr_ref: { recordType: "ncr", recordId: ncrId, businessVersion: 2 },
    project_id: projectId,
    contract_id: contractId,
    contract_business_version: 3,
    responsible_company_id: companyId,
    state: "open",
    origin: "manual",
    severity: "major",
    deadline_at: "2026-11-08T10:00:00Z",
    current_deadline_at: "2026-11-08T10:00:00Z",
    first_response_effective_deadline_at: null,
    deadline_revisions: [],
    response_history: [],
    first_response_ref: null,
    first_response_submitted_at: null,
    response_was_timely: false,
    elapsed_seconds_after_deadline: 3600,
    event_status: "awaiting-active-contract-rule",
    issued_penalty_rules_ref: null,
    ...overrides,
  };
}

function dependencies(item) {
  return {
    getSessionCredentials: async () => ({
      access_token: "synthetic-token",
      refresh_token: "synthetic-refresh",
      access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestNcrResponseDeadlineCandidates: async () => new Response(JSON.stringify({
      data: { items: [item] },
      meta: { page: 1, has_more: false, correlation_id: "55000000-0000-4000-8000-000000000001", data_as_of: "2026-11-09T10:00:00Z" },
    }), { status: 200 }),
  };
}

test("NCR deadline candidate loader keeps source-only status and no financial values", async () => {
  const result = await loadNcrResponseDeadlineCandidates("session", dependencies(candidate()), contractId);

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].ncr_ref.recordId, ncrId);
  assert.equal(result.items[0].event_status, "awaiting-active-contract-rule");
  assert.equal(Object.hasOwn(result.items[0], "amount"), false);
  assert.equal(Object.hasOwn(result.items[0], "financial_amount"), false);
});

test("timely first response cannot become a missed-response candidate", async () => {
  const result = await loadNcrResponseDeadlineCandidates("session", dependencies(candidate({
    state: "closed",
    first_response_ref: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
    first_response_submitted_at: "2026-11-08T09:55:00Z",
    first_response_effective_deadline_at: "2026-11-08T10:00:00Z",
    response_history: [{
      response_ref: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
      submitted_at: "2026-11-08T09:55:00Z",
      effective_deadline_at: "2026-11-08T10:00:00Z",
      response_was_timely: true,
    }],
    response_was_timely: true,
    elapsed_seconds_after_deadline: 0,
    event_status: "no-missed-response",
  })), contractId);

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].event_status, "no-missed-response");
  assert.equal(result.items[0].first_response_ref.recordId, responseId);
});

test("NCR deadline candidate loader preserves append-only deadline history and response-time comparison", async () => {
  const revisionId = "56000000-0000-4000-8000-000000000001";
  const result = await loadNcrResponseDeadlineCandidates("session", dependencies(candidate({
    deadline_at: "2026-11-08T10:00:00Z",
    current_deadline_at: "2026-11-09T10:00:00Z",
    first_response_ref: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
    first_response_submitted_at: "2026-11-08T10:30:00Z",
    first_response_effective_deadline_at: "2026-11-08T10:00:00Z",
    response_was_timely: false,
    event_status: "awaiting-active-contract-rule",
    deadline_revisions: [{
      revision_ref: { recordType: "ncr-deadline-revision", recordId: revisionId, businessVersion: 2 },
      previous_deadline_at: "2026-11-08T10:00:00Z",
      revised_deadline_at: "2026-11-09T10:00:00Z",
      reason: "Synthetic authorised extension.",
      authority_role: "owner-administrator",
      decided_by_customer_account_id: "57000000-0000-4000-8000-000000000001",
      decided_by_company_id: companyId,
      decided_at: "2026-11-08T10:15:00Z",
    }],
    response_history: [{
      response_ref: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
      submitted_at: "2026-11-08T10:30:00Z",
      effective_deadline_at: "2026-11-08T10:00:00Z",
      response_was_timely: false,
    }],
  })), contractId);

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].deadline_revisions[0].revision_ref.recordId, revisionId);
  assert.equal(result.items[0].response_history[0].response_was_timely, false);
  assert.equal(result.items[0].current_deadline_at, "2026-11-09T10:00:00Z");
});

test("NCR deadline candidate loader rejects financial fields and inconsistent response status", async () => {
  for (const invalid of [
    candidate({ amount: "100.00" }),
    candidate({ financial_amount: "100.00" }),
    candidate({ response_was_timely: true }),
  ]) {
    const result = await loadNcrResponseDeadlineCandidates("session", dependencies(invalid), contractId);
    assert.equal(result.status, "unavailable");
  }
});

test("NCR deadline candidate loader rejects inconsistent first-response and immutable history facts", async () => {
  const firstResponse = {
    first_response_ref: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
    first_response_submitted_at: "2026-11-08T10:30:00Z",
    first_response_effective_deadline_at: "2026-11-08T10:00:00Z",
    response_was_timely: false,
    elapsed_seconds_after_deadline: 1800,
    event_status: "awaiting-active-contract-rule",
    response_history: [{
      response_ref: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
      submitted_at: "2026-11-08T10:30:00Z",
      effective_deadline_at: "2026-11-08T10:00:00Z",
      response_was_timely: false,
    }],
  };

  for (const invalid of [
    candidate({ ...firstResponse, first_response_ref: { ...firstResponse.first_response_ref, recordId: "58000000-0000-4000-8000-000000000001" } }),
    candidate({ ...firstResponse, response_history: [] }),
    candidate({ ...firstResponse, response_history: [{ ...firstResponse.response_history[0], response_was_timely: true }] }),
    candidate({ ...firstResponse, response_was_timely: true, event_status: "no-missed-response" }),
  ]) {
    const result = await loadNcrResponseDeadlineCandidates("session", dependencies(invalid), contractId);
    assert.equal(result.status, "unavailable");
  }
});
