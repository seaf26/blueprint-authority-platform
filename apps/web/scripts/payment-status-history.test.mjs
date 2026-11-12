import { confirmIpcPaymentReceipt, loadIpcPaymentPosition, loadPaymentIpcStatusHistory } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const route = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-status-history/route.ts",
  import.meta.url,
);
const panel = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-ipc-status-history.tsx",
  import.meta.url,
);
const positionPanel = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-position.tsx",
  import.meta.url,
);
const paymentCommand = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-command.ts",
  import.meta.url,
);
const positionRoute = new URL(
  "../src/app/api/contracts/[contractId]/ipc-versions/[ipcVersionId]/payment-position/route.ts",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const apiService = new URL("../../api/app/Modules/Payments/Services/ListIpcPaymentStatusHistory.php", import.meta.url);
const historyReader = new URL("../../api/app/Modules/Payments/Repositories/Contracts/IpcPaymentStatusHistoryReader.php", import.meta.url);
const eloquentHistoryReader = new URL("../../api/app/Modules/Payments/Repositories/Eloquent/EloquentIpcPaymentStatusHistoryReader.php", import.meta.url);

function paymentHistoryItem(number, paymentStatus, paymentAvailability) {
  const id = (prefix) => `${prefix}-0000-4000-8000-${String(number).padStart(12, "0")}`;
  return {
    instructionRef: { recordType: "ipc-owner-instruction", recordId: id("11111111"), businessVersion: 1 },
    ipcVersionRef: { recordType: "ipc-version", recordId: id("22222222"), businessVersion: 1 },
    qsDecisionRef: { recordType: "ipc-qs-decision", recordId: id("33333333"), businessVersion: 1 },
    reCertificationRef: { recordType: "ipc-re-certification", recordId: id("44444444"), businessVersion: 1 },
    issuedAt: "2026-11-09T12:00:00Z",
    status: "OwnerApproved",
    paymentStatus,
    paymentAvailability,
  };
}

test("payment-status history keeps an Owner instruction unpaid and unavailable without commercial fields", async () => {
  const result = await loadPaymentIpcStatusHistory(
    "session",
    {
      getSessionCredentials: async () => ({
        access_token: "token",
        access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPaymentIpcStatusHistory: async () =>
        Response.json({
          data: {
            items: [
              {
                instructionRef: {
                  recordType: "ipc-owner-instruction",
                  recordId: "11111111-1111-4111-8111-111111111111",
                  businessVersion: 1,
                },
                ipcVersionRef: {
                  recordType: "ipc-version",
                  recordId: "22222222-2222-4222-8222-222222222222",
                  businessVersion: 2,
                },
                qsDecisionRef: {
                  recordType: "ipc-qs-decision",
                  recordId: "33333333-3333-4333-8333-333333333333",
                  businessVersion: 1,
                },
                reCertificationRef: {
                  recordType: "ipc-re-certification",
                  recordId: "44444444-4444-4444-8444-444444444444",
                  businessVersion: 1,
                },
                issuedAt: "2026-11-09T12:00:00Z",
                status: "OwnerApproved",
                paymentStatus: "Unpaid",
                paymentAvailability: {
                  status: "Unavailable",
                  missingSource:
                    "Current contract payment terms, rate, deduction, due-date, bank-evidence, and transfer sources are required before payment can be available.",
                },
              },
            ],
          },
        }),
    },
    "55555555-5555-4555-8555-555555555555",
  );

  assert.deepEqual(result, {
    status: "ready",
    items: [
      {
        instructionRef: { recordId: "11111111-1111-4111-8111-111111111111", businessVersion: 1 },
        ipcVersionRef: { recordId: "22222222-2222-4222-8222-222222222222", businessVersion: 2 },
        qsDecisionRef: { recordId: "33333333-3333-4333-8333-333333333333", businessVersion: 1 },
        reCertificationRef: { recordId: "44444444-4444-4444-8444-444444444444", businessVersion: 1 },
        issuedAt: "2026-11-09T12:00:00Z",
        status: "OwnerApproved",
        paymentStatus: "Unpaid",
        paymentAvailability: {
          status: "Unavailable",
          missingSource:
            "Current contract payment terms, rate, deduction, due-date, bank-evidence, and transfer sources are required before payment can be available.",
        },
      },
    ],
  });
});

test("payment-status history accepts exact partial and paid status projections without exposing settlement values", async () => {
  const items = [
    paymentHistoryItem(1, "PartiallyPaid", { status: "Available" }),
    paymentHistoryItem(2, "Paid", { status: "Available" }),
    paymentHistoryItem(3, "Unavailable", { status: "Unavailable", missingSource: "The exact payable source is inconsistent." }),
  ];
  const result = await loadPaymentIpcStatusHistory("session", {
    getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPaymentIpcStatusHistory: async () => Response.json({ data: { items } }),
  }, "55555555-5555-4555-8555-555555555555");

  assert.equal(result.status, "ready");
  assert.deepEqual(result.items.map((item) => item.paymentStatus), ["PartiallyPaid", "Paid", "Unavailable"]);
  assert.deepEqual(result.items.map((item) => item.paymentAvailability.status), ["Available", "Available", "Unavailable"]);
  for (const item of result.items) {
    assert.equal("approvedPayableMinor" in item, false);
    assert.equal("verifiedPaidMinor" in item, false);
    assert.equal("balanceDueMinor" in item, false);
    assert.equal("currency" in item, false);
  }
});

test("payment-status history and exact IPC position are private, localized, and keep receipt confirmation separate", async () => {
  const [bffSource, routeSource, panelSource, positionPanelSource, paymentCommandSource, positionRouteSource, localeSource] = await Promise.all([
    readFile(bff, "utf8"),
    readFile(route, "utf8"),
    readFile(panel, "utf8"),
    readFile(positionPanel, "utf8"),
    readFile(paymentCommand, "utf8"),
    readFile(positionRoute, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(bffSource, /export async function paymentIpcStatusHistory/);
  assert.match(bffSource, /payment-ipc-status-history/);
  assert.match(routeSource, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(routeSource, /Cache-Control": "private, no-store"/);
  assert.doesNotMatch(routeSource, /access_token|companyId|roleId|actorId|storageLocator/);
  assert.match(panelSource, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(panelSource, /IpcPaymentPositionView/);
  assert.match(panelSource, /item\.paymentStatus === "PartiallyPaid"/);
  assert.match(positionPanelSource, /paymentAvailability\.status === "Unavailable"/);
  assert.match(positionPanelSource, /installment\.receiptReceivedAt/);
  assert.match(positionPanelSource, /installment\.eventId/);
  assert.match(positionPanelSource, /position\.recordVersion/);
  assert.match(positionPanelSource, /const commandId = await stablePaymentCommandId\(scope, fingerprint\)/);
  assert.match(positionPanelSource, /await clearPaymentCommandId\(scope, fingerprint\)/);
  assert.match(paymentCommandSource, /export async function stablePaymentCommandId\(scope: string, fingerprint: string\)/);
  assert.match(paymentCommandSource, /paymentStorageKey\(scope, fingerprint, "command"\)/);
  assert.match(paymentCommandSource, /window\.sessionStorage\.getItem\(storageKey\)/);
  assert.match(paymentCommandSource, /window\.sessionStorage\.setItem\(storageKey, created\)/);
  assert.match(positionPanelSource, /body: JSON\.stringify\(\{ \.\.\.commandFacts, commandId \}\)/);
  assert.match(positionPanelSource, /copy\.confirmReceipt/);
  assert.match(positionPanelSource, /formatProjectDateTime\(installment\.verifiedAt, locale, timeZone\)/);
  assert.match(positionRouteSource, /ipcPaymentPosition\(handle, contractId, ipcVersionId\)/);
  assert.match(positionRouteSource, /requestHasTrustedOrigin\(request\)/);
  assert.match(positionRouteSource, /requestHasValidCsrf\(request\)/);
  assert.match(positionRouteSource, /businessVersion,commandId,expectedConcurrencyVersion,paymentEventId/);
  assert.match(positionRouteSource, /commandId: value\.commandId/);
  assert.doesNotMatch(positionRouteSource, /randomUUID/);
  assert.match(positionRouteSource, /confirmIpcPaymentReceipt\(handle/);
  assert.match(positionRouteSource, /Cache-Control": "private, no-store"/);
  assert.match(panelSource, /<bdi dir="ltr">\{item\.instructionRef\.recordId\}<\/bdi>/);
  assert.match(localeSource, /positionTitle: "Verified payment position"/);
  assert.match(localeSource, /positionTitle: "مركز السداد المتحقق"/);
  assert.match(localeSource, /receiptConfirmed:/);
  assert.match(localeSource, /paymentHistory: \{/);
  assert.match(localeSource, /paymentStatusLabel: "Payment status"/);
  assert.match(localeSource, /paymentStatusLabel: "حالة السداد"/);
  assert.match(localeSource, /paymentUnavailable:/);
  assert.match(localeSource, /paymentUnavailableReason:/);
  assert.match(localeSource, /سجل حالة السداد/);
});

test("payment-status history uses a two-argument read-only repository contract", async () => {
  const [serviceSource, readerSource, eloquentReaderSource] = await Promise.all([
    readFile(apiService, "utf8"),
    readFile(historyReader, "utf8"),
    readFile(eloquentHistoryReader, "utf8"),
  ]);
  assert.match(serviceSource, /IpcPaymentStatusHistoryReader/);
  assert.doesNotMatch(serviceSource, /IpcClaimRepository/);
  assert.match(serviceSource, /ownerInstructionHistoryForContract\(\$contract->id, \$contract->projectId\)/);
  assert.match(readerSource, /interface IpcPaymentStatusHistoryReader/);
  assert.match(readerSource, /ownerInstructionHistoryForContract\(string \$contractId, string \$projectId\)/);
  assert.doesNotMatch(readerSource, /createOwnerInstruction|createOwnerCommand|ForUpdate/);
  assert.match(eloquentReaderSource, /where\('claim\.project_id', \$projectId\)/);
  assert.match(eloquentReaderSource, /whereColumn\('qs\.claim_id', 'claim\.id'\)/);
  assert.match(eloquentReaderSource, /whereColumn\('re\.qs_decision_id', 'qs\.id'\)/);
  assert.match(eloquentReaderSource, /whereColumn\('instruction\.target_business_version', 'claim\.business_version'\)/);
  assert.doesNotMatch(eloquentReaderSource, /contract_business_version', \$contractBusinessVersion/);
});

test("IPC payment position accepts only exact immutable installment and receipt references", async () => {
  const result = await loadIpcPaymentPosition("session", {
    getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestIpcPaymentPosition: async () => Response.json({ data: {
      ipcVersionRef: { recordType: "ipc-version", recordId: "22222222-2222-4222-8222-222222222222", businessVersion: 2 },
      recordVersion: 4,
      ownerInstructionRef: { recordType: "ipc-owner-instruction", recordId: "11111111-1111-4111-8111-111111111111", businessVersion: 1 },
      status: "PartiallyPaid", paymentStatus: "PartiallyPaid", paymentAvailability: { status: "Available" },
      approvedPayableMinor: 50000, approvedPayableEvidenceFileVersionId: null, currency: "USD", verifiedPaidMinor: 12000, balanceDueMinor: 38000,
      dueClockOrigin: "2026-11-10T12:00:00Z", dueDate: null, canVerifyInstallment: false,
      installments: [{
        installmentRef: { recordType: "ipc-payment-installment", recordId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", businessVersion: 1 },
        eventId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", verifiedTransferId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        transferReference: "bank-ref-01", amountMinor: 12000, currency: "USD", transferredAt: "2026-11-10T11:00:00Z",
        verifiedAt: "2026-11-10T12:00:00Z", evidenceFileVersionIds: ["dddddddd-dddd-4ddd-8ddd-dddddddddddd"], receiptReceivedAt: null,
        canConfirmReceipt: true,
      }],
    } }),
  }, "55555555-5555-4555-8555-555555555555", "22222222-2222-4222-8222-222222222222");
  assert.equal(result.status, "ready");
  assert.equal(result.position?.ipcVersionRef.businessVersion, 2);
  assert.equal(result.position?.installments[0]?.eventId, "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  assert.equal(result.position?.installments[0]?.receiptReceivedAt, null);
});

test("Contractor receipt confirmation keeps payment status unchanged and binds the exact payment event", async () => {
  const result = await confirmIpcPaymentReceipt("session", {
    getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestIpcPaymentReceipt: async (_token, input) => {
      assert.equal(input.paymentEventId, "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
      assert.equal(input.businessVersion, 2);
      assert.equal(input.expectedConcurrencyVersion, 4);
      return Response.json({ data: {
        reference: { recordType: "ipc-payment-receipt", recordId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", businessVersion: 1 },
        paymentEventId: input.paymentEventId, outcome: "committed", receivedAt: "2026-11-10T13:00:00Z", paymentStatusChanged: false,
      } }, { status: 202 });
    },
  }, {
    ipcVersionId: "22222222-2222-4222-8222-222222222222", commandId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    paymentEventId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", businessVersion: 2, expectedConcurrencyVersion: 4, retryKey: "receipt.test.001",
  });
  assert.equal(result.status, "confirmed");
  assert.equal(result.receipt?.paymentStatusChanged, false);
});
