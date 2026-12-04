import { loadPaymentIpcReCertificationHistory } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const route = new URL("../src/app/api/contracts/[contractId]/payment-ipc-re-certification-history/route.ts", import.meta.url);
const panel = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-certification-history.tsx", import.meta.url);
const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const apiService = new URL("../../api/app/Modules/Payments/Services/ListIpcReCertificationHistory.php", import.meta.url);
const apiReader = new URL("../../api/app/Modules/Payments/Repositories/Eloquent/EloquentIpcReCertificationHistoryReader.php", import.meta.url);
const apiRoute = new URL("../../api/routes/api.php", import.meta.url);
const contractId = "55555555-5555-4555-8555-555555555555";

function dependencies(response) {
  return {
    getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPaymentIpcReCertificationHistory: async (_token, requestedContract, requestedPage) => {
      assert.equal(requestedContract, contractId);
      assert.equal(requestedPage, 1);
      return response;
    },
  };
}

test("RE certification history parser keeps immutable result refs and clock origin", async () => {
  const result = await loadPaymentIpcReCertificationHistory("session", dependencies(Response.json({ data: {
    page: 1, pageSize: 100, hasNext: false, hasPrevious: false, items: [{
      certificationRef: { recordType: "ipc-re-certification", recordId: "11111111-1111-4111-8111-111111111111", businessVersion: 1 },
      claimRef: { recordType: "ipc-version", recordId: "22222222-2222-4222-8222-222222222222", businessVersion: 3 },
      claimBusinessVersion: 3,
      contractRef: { recordType: "contract", recordId: contractId, businessVersion: 1 },
      projectId: "66666666-6666-4666-8666-666666666666",
      qsDecisionRef: { recordType: "ipc-qs-decision", recordId: "33333333-3333-4333-8333-333333333333", businessVersion: 1 },
      state: "re-certified", certifiedQuantity: "8.000000000", clockStartedAt: "2026-11-09T12:00:00Z",
      paymentAvailability: { status: "Unavailable", missingSource: "Current contract payment-period and due-date terms are unavailable." },
    }],
  } })), contractId, 1);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].claimRef.businessVersion, 3);
  assert.equal(result.items[0].claimBusinessVersion, 3);
  assert.equal(result.items[0].contractRef.businessVersion, 1);
  assert.equal(result.items[0].qsDecisionRef.recordId, "33333333-3333-4333-8333-333333333333");
  assert.equal(result.items[0].clockStartedAt, "2026-11-09T12:00:00Z");
  assert.equal(result.items[0].paymentAvailability.status, "Unavailable");
});

test("RE certification history parser rejects a dead next link at the page ceiling", async () => {
  const ceiling = 1_000_000;
  const result = await loadPaymentIpcReCertificationHistory("session", {
    ...dependencies(Response.json({ data: { items: [], page: ceiling, pageSize: 100, hasNext: true, hasPrevious: true } })),
    requestPaymentIpcReCertificationHistory: async () => Response.json({ data: { items: [], page: ceiling, pageSize: 100, hasNext: true, hasPrevious: true } }),
  }, contractId, ceiling);
  assert.equal(result.status, "unavailable");
});

test("RE certification history source remains read-only, scoped, localized, and bounded", async () => {
  const [bffSource, routeSource, panelSource, pageSource, localeSource, serviceSource, readerSource, apiRoutes] = await Promise.all([
    readFile(bff, "utf8"), readFile(route, "utf8"), readFile(panel, "utf8"), readFile(page, "utf8"),
    readFile(locale, "utf8"), readFile(apiService, "utf8"), readFile(apiReader, "utf8"), readFile(apiRoute, "utf8"),
  ]);
  assert.match(bffSource, /export async function paymentIpcReCertificationHistory/);
  assert.match(bffSource, /payment-ipc-re-certification-history\?page=/);
  assert.match(routeSource, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(routeSource, /Cache-Control": "private, no-store"/);
  assert.match(serviceSource, /'contract\.read'/);
  assert.match(serviceSource, /PAGE_SIZE = 100/);
  assert.match(serviceSource, /MAX_PAGE = 1_000_000/);
  assert.match(serviceSource, /clockStartedAt/);
  assert.match(readerSource, /orderByDesc\('certification\.clock_started_at'\)/);
  assert.match(readerSource, /where\('certification\.contract_id', \$contractId\)/);
  assert.match(panelSource, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(panelSource, /item\.clockStartedAt/);
  assert.match(panelSource, /item\.qsDecisionRef/);
  // The contract's payment period is set during drafting, so the history shows the real due date instead of a stale "not configured" line.
  assert.doesNotMatch(panelSource, /paymentHistory\.paymentUnavailableReason/);
  assert.match(panelSource, /ipc-versions\/\$\{encodeURIComponent\(ipcVersionId\)\}\/payment-due-date/);
  assert.match(panelSource, /<ReCertificationDueDate contractId=\{contractId\} ipcVersionId=\{item\.claimRef\.recordId\} locale=\{locale\} \/>/);
  assert.doesNotMatch(panelSource, /item\.paymentAvailability\.missingSource/);
  assert.match(panelSource, /page >= MAX_HISTORY_PAGE/);
  assert.match(pageSource, /<ReIpcCertificationHistory contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\} \/>/);
  assert.match(localeSource, /title: "RE certification history"/);
  assert.match(localeSource, /title: "سجل اعتماد المهندس المقيم"/);
  assert.match(apiRoutes, /payment-ipc-re-certification-history/);
});
