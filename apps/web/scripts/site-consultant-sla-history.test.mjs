import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { loadConsultantSiteSlaBreaches } from "../src/server/auth/dashboard-data.mjs";

const contractId = "00000000-0000-4000-8000-000000000101";
const breachId = "00000000-0000-4000-8000-000000000102";
const inspectionId = "00000000-0000-4000-8000-000000000103";
const companyId = "00000000-0000-4000-8000-000000000104";
const accountId = "00000000-0000-4000-8000-000000000105";
const time = "2026-11-07T10:30:00Z";

function dependencies(body, status = 200) {
  return {
    getSessionCredentials: async () => ({
      access_token: "synthetic-access-token",
      refresh_token: "synthetic-refresh-token",
      access_token_id: "synthetic-token-id",
      access_token_expires_at: "2030-01-01T00:00:00.000Z",
      refresh_token_expires_at: null,
      expires_in: 300,
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestConsultantSiteSlaBreaches: async (token, requestedContract, page) => {
      assert.equal(token, "synthetic-access-token");
      assert.equal(requestedContract, contractId);
      assert.equal(page, 1);
      return new Response(JSON.stringify(body), { status });
    },
  };
}

function response(overrides = {}) {
  return {
    data: {
      items: [{
        breach_ref: { recordType: "consultant-sla-breach", recordId: breachId, businessVersion: 1 },
        inspection_ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 2 },
        inspection_number: 7,
        inspection_state: "accepted",
        responsible_company_id: companyId,
        responsible_customer_account_id: accountId,
        submitted_at: time,
        original_due_at: time,
        adjusted_due_at: time,
        escalation_due_at: time,
        recorded_at: time,
        grade_outcome: { grade: "A", graded_at: time },
      }],
    },
    meta: { page: 1, has_more: false, correlation_id: breachId, data_as_of: time },
    ...overrides,
  };
}

test("parses cumulative SLA history with exact source references and later grade", async () => {
  const result = await loadConsultantSiteSlaBreaches("opaque-session", dependencies(response()), contractId, 1);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].breach_ref.recordId, breachId);
  assert.equal(result.items[0].inspection_ref.recordId, inspectionId);
  assert.equal(result.items[0].grade_outcome.grade, "A");
  assert.equal(result.items[0].responsible_customer_account_id, accountId);
  assert.equal(result.hasMore, false);
});

test("keeps unconfigured penalty-candidate and financial data out of the Site breach projection", async () => {
  const upstream = response();
  upstream.data.items[0].penalty_candidate = { state: "pending-review", source: "unconfigured-penalty-source" };
  upstream.data.items[0].proposed_amount = "unconfigured-money";
  upstream.data.items[0].rule_formula = "unconfigured-formula";

  const result = await loadConsultantSiteSlaBreaches("opaque-session", dependencies(upstream), contractId, 1);

  assert.equal(result.status, "ready");
  assert.equal(JSON.stringify(result).includes("unconfigured-penalty-source"), false);
  assert.equal(JSON.stringify(result).includes("unconfigured-money"), false);
  assert.equal(JSON.stringify(result).includes("unconfigured-formula"), false);
});

test("conceals denied records and rejects malformed breach or grade references", async () => {
  const denied = await loadConsultantSiteSlaBreaches("opaque-session", dependencies(null, 404), contractId, 1);
  assert.deepEqual(denied, { status: "inaccessible" });

  const malformed = response();
  malformed.data.items[0].grade_outcome.grade = "Z";
  const rejected = await loadConsultantSiteSlaBreaches("opaque-session", dependencies(malformed), contractId, 1);
  assert.deepEqual(rejected, { status: "unavailable" });

  const malformedAccount = response();
  malformedAccount.data.items[0].responsible_customer_account_id = "not-a-uuid";
  const invalidAccount = await loadConsultantSiteSlaBreaches("opaque-session", dependencies(malformedAccount), contractId, 1);
  assert.deepEqual(invalidAccount, { status: "unavailable" });

  const malformedAuditState = response();
  malformedAuditState.meta.correlation_id = "not-a-correlation-id";
  const invalidAuditState = await loadConsultantSiteSlaBreaches("opaque-session", dependencies(malformedAuditState), contractId, 1);
  assert.deepEqual(invalidAuditState, { status: "unavailable" });
});

test("history workspace localizes UTC facts and keeps financial effects explicitly out of scope", async () => {
  const [page, panel, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/site-inspection-sla/history/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/site-inspection-sla/breach-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /consultantSiteSlaBreaches\(handle, contractId, page\)/);
  assert.match(page, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(panel, /timeZone: "UTC"/);
  assert.match(panel, /inspection_ref\.recordId/);
  assert.match(panel, /grade_outcome/);
  assert.match(panel, /responsible_customer_account_id/);
  assert.match(panel, /responsibleAccount} value=\{item\.responsible_customer_account_id\} dir="ltr"/);
  assert.match(locale, /لا يحسب غرامات أو رسومًا أو خصومات من المدفوعات/);
  assert.match(locale, /does not calculate penalties, fees, or payment deductions/);
});
