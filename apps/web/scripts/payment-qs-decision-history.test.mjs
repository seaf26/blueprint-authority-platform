import { loadPaymentIpcQsDecisionHistory } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const route = new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/qs-history/route.ts", import.meta.url);
const panel = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-decision-history.tsx",
  import.meta.url,
);
const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const service = new URL("../../api/app/Modules/Payments/Services/ListIpcQsDecisionHistory.php", import.meta.url);
const reader = new URL("../../api/app/Modules/Payments/Repositories/Contracts/IpcQsDecisionHistoryReader.php", import.meta.url);
const eloquentReader = new URL("../../api/app/Modules/Payments/Repositories/Eloquent/EloquentIpcQsDecisionHistoryReader.php", import.meta.url);
const apiRegression = new URL("../../api/tests/Feature/Payments/CertifyIpcQuantityTest.php", import.meta.url);
const dashboardData = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);

const contractId = "55555555-5555-4555-8555-555555555555";

function dependencies(response, expectedPage = 1) {
  return {
    getSessionCredentials: async () => ({
      access_token: "token",
      access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPaymentIpcQsDecisionHistory: async (_token, _contractId, requestedPage) => {
      assert.equal(requestedPage, expectedPage);
      return response;
    },
  };
}

test("QS decision history parser retains exact historical refs and quantities", async () => {
  const result = await loadPaymentIpcQsDecisionHistory(
    "session",
    dependencies(
      Response.json({
        data: {
          page: 1,
          pageSize: 100,
          hasNext: false,
          hasPrevious: false,
          items: [
            {
              decisionRef: { recordType: "ipc-qs-decision", recordId: "11111111-1111-4111-8111-111111111111", businessVersion: 1 },
              claimRef: { recordType: "ipc-version", recordId: "22222222-2222-4222-8222-222222222222", businessVersion: 2 },
              contractRef: { recordType: "contract", recordId: contractId, businessVersion: 1 },
              projectId: "66666666-6666-4666-8666-666666666666",
              claimBusinessVersion: 2,
              status: "qs-certified",
              certifiedQuantity: "8.000000000",
              reductionReason: "Measured reduction.",
              recordedAt: "2026-11-09T12:00:00Z",
              lines: [
                {
                  claimLineId: "33333333-3333-4333-8333-333333333333",
                  workItemId: "44444444-4444-4444-8444-444444444444",
                  acceptedQuantityRef: { recordType: "accepted-quantity", recordId: "77777777-7777-4777-8777-777777777777", businessVersion: 4 },
                  acceptedQuantity: "9.000000000",
                  submittedQuantity: "8.500000000",
                  measuredQuantity: "8.250000000",
                  certifiedQuantity: "8.000000000",
                  reductionReason: "Measured line reduction.",
                  unit: "m3",
                },
              ],
            },
          ],
        },
      }),
    ),
    contractId,
    1,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.items[0].claimRef.businessVersion, 2);
  assert.equal(result.items[0].claimBusinessVersion, 2);
  assert.equal(result.items[0].contractRef.businessVersion, 1);
  assert.equal(result.items[0].lines[0].acceptedQuantityRef.businessVersion, 4);
  assert.equal(result.items[0].lines[0].certifiedQuantity, "8.000000000");
  assert.equal(result.items[0].lines[0].measuredQuantity, "8.250000000");
  assert.equal(result.items[0].lines[0].reductionReason, "Measured line reduction.");
  assert.equal(result.items[0].certifiedQuantity, "8.000000000");
  assert.deepEqual({ page: result.page, pageSize: result.pageSize, hasNext: result.hasNext, hasPrevious: result.hasPrevious }, {
    page: 1,
    pageSize: 100,
    hasNext: false,
    hasPrevious: false,
  });
});

test("QS decision history parser accepts a populated second page with previous-page metadata", async () => {
  const result = await loadPaymentIpcQsDecisionHistory(
    "session",
    dependencies(
      Response.json({
        data: {
          page: 2,
          pageSize: 100,
          hasNext: false,
          hasPrevious: true,
          items: [
            {
              decisionRef: { recordType: "ipc-qs-decision", recordId: "88888888-8888-4888-8888-888888888888", businessVersion: 1 },
              claimRef: { recordType: "ipc-version", recordId: "99999999-9999-4999-8999-999999999999", businessVersion: 3 },
              contractRef: { recordType: "contract", recordId: contractId, businessVersion: 1 },
              projectId: "66666666-6666-4666-8666-666666666666",
              claimBusinessVersion: 4,
              status: "qs-certified",
              certifiedQuantity: "7.000000000",
              reductionReason: null,
              recordedAt: "2026-11-08T12:00:00Z",
              lines: [
                {
                  claimLineId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                  workItemId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
                  acceptedQuantityRef: { recordType: "accepted-quantity", recordId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", businessVersion: 5 },
                  acceptedQuantity: "9.000000000",
                  submittedQuantity: "7.000000000",
                  measuredQuantity: null,
                  certifiedQuantity: null,
                  reductionReason: null,
                  unit: "m3",
                },
              ],
            },
          ],
        },
      }),
      2,
    ),
    contractId,
    2,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].claimRef.businessVersion, 3);
  assert.equal(result.items[0].claimBusinessVersion, 4);
  assert.deepEqual({ page: result.page, pageSize: result.pageSize, hasNext: result.hasNext, hasPrevious: result.hasPrevious }, {
    page: 2,
    pageSize: 100,
    hasNext: false,
    hasPrevious: true,
  });
});

test("QS decision history parser rejects a dead next-page link at the page ceiling", async () => {
  const page = 1_000_000;
  const result = await loadPaymentIpcQsDecisionHistory(
    "session",
    dependencies(Response.json({ data: { items: [], page, pageSize: 100, hasNext: true, hasPrevious: true } }), page),
    contractId,
    page,
  );
  assert.equal(result.status, "unavailable");
});

test("QS decision history BFF and dashboard are read-only, private, and localized", async () => {
  const [bffSource, routeSource, panelSource, pageSource, localeSource] = await Promise.all([
    readFile(bff, "utf8"),
    readFile(route, "utf8"),
    readFile(panel, "utf8"),
    readFile(page, "utf8"),
    readFile(locale, "utf8"),
  ]);
  assert.match(bffSource, /export async function paymentIpcQsDecisionHistory/);
  assert.match(bffSource, /payment-ipc-claims\/qs-history/);
  assert.match(routeSource, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(routeSource, /Cache-Control": "private, no-store"/);
  assert.doesNotMatch(routeSource, /access_token|companyId|roleId|actorId|storageLocator/);
  assert.match(panelSource, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(panelSource, /copy\.recorded/);
  assert.match(panelSource, /item\.claimRef\.businessVersion/);
  assert.match(panelSource, /item\.claimBusinessVersion/);
  assert.match(panelSource, /line\.acceptedQuantityRef\.businessVersion/);
  assert.match(panelSource, /line\.certifiedQuantity === null/);
  assert.match(panelSource, /line\.measuredQuantity !== null/);
  assert.match(panelSource, /line\.reductionReason/);
  assert.match(panelSource, /copy\.previous/);
  assert.match(panelSource, /copy\.next/);
  assert.match(panelSource, /page >= MAX_HISTORY_PAGE/);
  assert.match(panelSource, /Math\.min\(MAX_HISTORY_PAGE, current \+ 1\)/);
  assert.match(pageSource, /<QsIpcDecisionHistory contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\} \/>/);
  assert.match(localeSource, /title: "QS decision history"/);
  assert.match(localeSource, /title: "سجل قرارات مسؤول الكميات"/);
  assert.match(localeSource, /lineCertifiedQuantity: "Line certified quantity"/);
  assert.match(localeSource, /lineCertifiedQuantity: "الكمية المعتمدة للبند"/);
});

test("QS decision history service and regressions cover scoped historical pagination", async () => {
  const [serviceSource, readerSource, eloquentSource, apiRegressionSource, dashboardDataSource] = await Promise.all([
    readFile(service, "utf8"),
    readFile(reader, "utf8"),
    readFile(eloquentReader, "utf8"),
    readFile(apiRegression, "utf8"),
    readFile(dashboardData, "utf8"),
  ]);
  assert.match(serviceSource, /'contract\.read'/);
  assert.match(serviceSource, /'payments\.ipc\.qs-certify'/);
  assert.match(serviceSource, /\['execution-quantity-surveyor'\]/);
  assert.match(serviceSource, /ScopedGrantScope::contract\(\$contract->projectId, \$contract->id\)/);
  assert.match(serviceSource, /public const MAX_PAGE = 1_000_000/);
  assert.match(serviceSource, /\$page < self::MAX_PAGE && count\(\$rows\) > self::PAGE_SIZE/);
  assert.match(serviceSource, /public const PAGE_SIZE = 100/);
  assert.match(serviceSource, /'claimBusinessVersion' => \(int\) \$decision->claim_business_version/);
  assert.match(serviceSource, /'measuredQuantity' => \$line->measured_quantity/);
  assert.match(readerSource, /interface IpcQsDecisionHistoryReader/);
  assert.doesNotMatch(readerSource, /create|ForUpdate/);
  assert.match(eloquentSource, /where\('decision\.contract_id', \$contractId\)/);
  assert.match(eloquentSource, /where\('claim\.project_id', \$projectId\)/);
  assert.match(eloquentSource, /whereColumn\('decision\.claim_id', 'claim\.id'\)/);
  assert.match(eloquentSource, /target_business_version.*claimed_quantity.*certified_quantity/s);
  assert.match(eloquentSource, /lineDecision->claimed_quantity === \(string\) \$line->submitted_quantity/);
  assert.match(eloquentSource, /'measured_quantity'/);
  assert.match(eloquentSource, /orderByDesc\('decision\.decided_at'\)/);
  assert.match(eloquentSource, /orderBy\('decision\.id'\)/);
  assert.match(eloquentSource, /->offset\(\$offset\)/);
  assert.match(eloquentSource, /->limit\(\$limit\)/);
  assert.doesNotMatch(eloquentSource, /contract_business_version', \$contractBusinessVersion|qs_customer_account_id|storageLocator|payment_amount|due_at/i);
  assert.match(apiRegressionSource, /for \(\$index = 1; \$index <= 100; \$index\+\+\)/);
  assert.match(apiRegressionSource, /assertJsonCount\(100, 'data\.items'\)/);
  assert.match(apiRegressionSource, /\?page=2'[\s\S]*?assertJsonCount\(1, 'data\.items'\)/);
  assert.match(dashboardDataSource, /page === MAX_PAYMENT_HISTORY_PAGE && data\.hasNext/);
});
