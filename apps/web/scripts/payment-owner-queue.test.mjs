import { approvePaymentIpcClaimAsOwner, loadPendingOwnerIpcClaims } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const uuid = {
  contract: "33333333-3333-4333-8333-333333333333",
  claim: "11111111-1111-4111-8111-111111111111",
  command: "44444444-4444-4444-8444-444444444444",
  accepted: "55555555-5555-4555-8555-555555555555",
  workItem: "22222222-2222-4222-8222-222222222222",
  evidence: "77777777-7777-4777-8777-777777777777",
};
const item = {
  claimId: uuid.claim,
  businessVersion: 2,
  concurrencyVersion: 2,
  submittedAt: "2026-10-28T10:00:00Z",
  submittedQuantity: "9.000000000",
  certifiedQuantity: "8.000000000",
  qsCertifiedAt: "2026-10-28T10:30:00Z",
  reCertifiedAt: "2026-10-28T11:00:00Z",
  lines: [{
    claimLineId: "66666666-6666-4666-8666-666666666666",
    workItemId: uuid.workItem,
    acceptedQuantityRef: { recordType: "accepted-quantity", recordId: uuid.accepted, businessVersion: 4 },
    acceptedQuantity: "9.000000000",
    unit: "m3",
    submittedQuantity: "9.000000000",
    remainingClaimableQuantity: "0.000000000",
    conditions: [],
    qsLineDecision: { certifiedQuantity: "8.000000000", measuredQuantity: "8.500000000", reductionReason: "Measured quantity is lower than claimed." },
    qsEvidenceFileVersionIds: [uuid.evidence],
  }],
};
const sessionDependencies = {
  getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
  refreshTokens: async () => null,
  rotateSession: async () => false,
};

test("Owner queue adapter projects exact review versions and rejects financial fields", async () => {
  const result = await loadPendingOwnerIpcClaims("session", {
    ...sessionDependencies,
    requestPendingOwnerIpcClaims: async () => Response.json({ data: [item] }),
  }, uuid.contract);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].reCertifiedAt, item.reCertifiedAt);
  assert.equal(result.items[0].lines[0].acceptedQuantityRef.recordId, uuid.accepted);
  assert.equal(result.items[0].lines[0].remainingClaimableQuantity, "0.000000000");
  assert.deepEqual(result.items[0].lines[0].qsLineDecision, item.lines[0].qsLineDecision);
  assert.deepEqual(result.items[0].lines[0].qsEvidenceFileVersionIds, [uuid.evidence]);
  assert.equal("amount" in result.items[0], false);

  const malformed = await loadPendingOwnerIpcClaims("session", {
    ...sessionDependencies,
    requestPendingOwnerIpcClaims: async () => Response.json({ data: [{ ...item, amount: "100.00" }] }),
  }, uuid.contract);
  assert.equal(malformed.status, "unavailable");

  const malformedEvidence = await loadPendingOwnerIpcClaims("session", {
    ...sessionDependencies,
    requestPendingOwnerIpcClaims: async () => Response.json({ data: [{
      ...item,
      lines: [{ ...item.lines[0], qsEvidenceFileVersionIds: ["not-a-version"] }],
    }] }),
  }, uuid.contract);
  assert.equal(malformedEvidence.status, "unavailable");

  const malformedDecision = await loadPendingOwnerIpcClaims("session", {
    ...sessionDependencies,
    requestPendingOwnerIpcClaims: async () => Response.json({ data: [{
      ...item,
      lines: [{ ...item.lines[0], qsLineDecision: { certifiedQuantity: "8", measuredQuantity: "not-a-quantity", reductionReason: null } }],
    }] }),
  }, uuid.contract);
  assert.equal(malformedDecision.status, "unavailable");

  const emptyReason = await loadPendingOwnerIpcClaims("session", {
    ...sessionDependencies,
    requestPendingOwnerIpcClaims: async () => Response.json({ data: [{
      ...item,
      lines: [{ ...item.lines[0], qsLineDecision: { certifiedQuantity: "8.000000000", measuredQuantity: null, reductionReason: "" } }],
    }] }),
  }, uuid.contract);
  assert.equal(emptyReason.status, "unavailable");
});

test("Owner queue preserves legacy absence of exact QS line decisions", async () => {
  const legacy = { ...item, lines: [{ ...item.lines[0], qsLineDecision: null }] };
  const result = await loadPendingOwnerIpcClaims("session", {
    ...sessionDependencies,
    requestPendingOwnerIpcClaims: async () => Response.json({ data: [legacy] }),
  }, uuid.contract);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].lines[0].qsLineDecision, null);
});

test("Owner instruction adapter forwards exact versions and accepts only unpaid unavailable state", async () => {
  let requested;
  const result = await approvePaymentIpcClaimAsOwner("session", {
    ...sessionDependencies,
    requestPaymentIpcOwnerApproval: async (_token, input) => {
      requested = input;
      return Response.json({ data: {
        reference: { resultId: uuid.command, eventId: uuid.accepted },
        outcome: "committed",
        status: "OwnerApproved",
        paymentStatus: "Unpaid",
        approvedPayableMinor: null,
        approvedPayableCurrency: null,
        paymentAvailability: { status: "Unavailable", missingSource: "Contract payment terms are not configured." },
      } }, { status: 202 });
    },
  }, {
    contractId: uuid.contract,
    claimId: uuid.claim,
    commandId: uuid.command,
    expectedBusinessVersion: 2,
    expectedConcurrencyVersion: 2,
    retryKey: "owner-approve:retry-01",
  });
  assert.equal(result.status, "instructed");
  assert.equal(requested.expectedBusinessVersion, 2);
  assert.equal(requested.expectedConcurrencyVersion, 2);
  assert.equal("amount" in result.instruction, false);

  const unsafe = await approvePaymentIpcClaimAsOwner("session", {
    ...sessionDependencies,
    requestPaymentIpcOwnerApproval: async () => Response.json({ data: {
      reference: { resultId: uuid.command, eventId: uuid.accepted }, outcome: "committed", status: "OwnerApproved",
      paymentStatus: "Paid", approvedPayableMinor: null, approvedPayableCurrency: null, paymentAvailability: { status: "Unavailable", missingSource: "terms" },
    } }, { status: 202 }),
  }, {
    contractId: uuid.contract, claimId: uuid.claim, commandId: uuid.command,
    expectedBusinessVersion: 2, expectedConcurrencyVersion: 2, retryKey: "owner-approve:retry-02",
  });
  assert.equal(unsafe.status, "unavailable");
});

test("Owner queue and action stay scoped, CSRF-protected, localized, and use exact payable evidence", async () => {
  const [bff, readRoute, commandRoute, evidenceRoute, payableUploadRoute, component, history, disputeComponent, page, locale, navigationGuard] = await Promise.all([
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/owner-queue/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/owner-approve/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/owner-queue/[claimId]/lines/[lineId]/evidence/[fileVersionId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/ipc-versions/[ipcVersionId]/evidence/[evidenceKind]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-instruction-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-ipc-status-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-quantity-disputes.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/hooks/use-unsaved-dashboard-navigation.ts", import.meta.url), "utf8"),
  ]);
  assert.match(bff, /payment-ipc-claims\/owner-queue/);
  assert.match(bff, /downloadOwnerQsDecisionEvidence/);
  assert.match(bff, /commands\/owner-approve/);
  assert.match(readRoute, /Cache-Control": "private, no-store/);
  assert.match(evidenceRoute, /downloadOwnerQsDecisionEvidence/);
  assert.match(evidenceRoute, /application\/octet-stream/);
  assert.match(commandRoute, /requestHasTrustedOrigin\(request\)/);
  assert.match(commandRoute, /requestHasValidCsrf\(request\)/);
  assert.match(commandRoute, /request\.headers\.get\("idempotency-key"\) !== value\.commandId/);
  assert.match(commandRoute, /approvedPayableMinor/);
  assert.match(commandRoute, /approvedPayableEvidenceFileVersionId/);
  assert.match(payableUploadRoute, /expectedConcurrencyVersion/);
  assert.match(payableUploadRoute, /requestHasTrustedOrigin\(request\)/);
  assert.match(payableUploadRoute, /requestHasValidCsrf\(request\)/);
  assert.match(payableUploadRoute, /Cache-Control": "private, no-store"/);
  assert.match(component, /copy\.recorded/);
  assert.match(component, /copy\.conditionResponsibleCompany[\s\S]*?condition\.responsibleCompanyId/);
  assert.match(component, /line\.qsLineDecision\.measuredQuantity/);
  assert.match(component, /line\.qsLineDecision\.reductionReason/);
  assert.match(component, /function formatQuantity\(value: string, locale: DashboardLocale\)/);
  assert.match(component, /if \(locale !== "ar"\) return value/);
  assert.match(component, /new Intl\.NumberFormat\("ar-EG"/);
  assert.match(component, /BigInt\(match\[2\]\)/);
  assert.match(component, /match\[3\]\?\.replace\(\/\\d\/g/);
  assert.match(component, /formatQuantity\(item\.certifiedQuantity, locale\)/);
  assert.match(component, /formatQuantity\(line\.submittedQuantity, locale\)/);
  assert.match(component, /formatQuantity\(line\.acceptedQuantity, locale\)/);
  assert.match(component, /formatQuantity\(line\.remainingClaimableQuantity, locale\)/);
  assert.match(component, /formatQuantity\(line\.qsLineDecision\.certifiedQuantity, locale\)/);
  assert.match(component, /formatQuantity\(line\.qsLineDecision\.measuredQuantity, locale\)/);
  assert.match(component, /<bdi dir="ltr">\{formatQuantity\(line\.(?:submittedQuantity|acceptedQuantity|remainingClaimableQuantity), locale\)/);
  assert.match(component, /copy\.legacyQsLineDecision/);
  assert.match(component, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(component, /formatProjectDateTime\(item\.submittedAt, locale, timeZone\)/);
  assert.match(component, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(component, /commands\.current/);
  assert.match(component, /markDirty\(`\$\{item\.claimId\}:payable`\)/);
  assert.match(component, /markDirty\(`\$\{item\.claimId\}:dispute`\)/);
  assert.match(component, /clearDirty\(`\$\{item\.claimId\}:payable`\)/);
  assert.match(component, /clearDirty\(`\$\{item\.claimId\}:dispute`\)/);
  assert.match(component, /disabled=\{busy !== null\} value=\{payableAmounts/);
  assert.match(component, /disabled=\{busy !== null\} value=\{reasons/);
  assert.match(component, /copy\.payableAmountMinor/);
  assert.match(component, /copy\.payableEvidence/);
  assert.match(component, /stablePaymentCommandId/);
  assert.match(component, /approvedPayableMinor: amountMinor/);
  assert.match(component, /SiteEvidencePreview/);
  assert.match(component, /payment-ipc-claims\/owner-queue/);
  assert.match(component, /payment-ipc-status-history:refresh/);
  assert.match(history, /payment-ipc-status-history:refresh/);
  assert.match(disputeComponent, /import \{ formatProjectDateTime \} from "@\/lib\/i18n\/project-date"/);
  assert.match(disputeComponent, /formatProjectDateTime\(item\.reDecision\.recordedAt, locale, timeZone\)/);
  assert.match(disputeComponent, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)/);
  assert.match(page, /<OwnerIpcInstructionQueue/);
  assert.match(locale, /لا يبدأ هذا الإجراء أي تحويل/);
  assert.match(locale, /conditionResponsibleCompany: "Responsible company ID"/);
  assert.match(locale, /conditionResponsibleCompany: "معرّف الشركة المسؤولة"/);
  assert.match(locale, /unsavedChanges: "You have unsaved Owner payment review changes\."/);
  assert.match(locale, /unsavedChanges: "لديك تغييرات غير محفوظة في مراجعة دفعة المالك\."/);
  assert.match(locale, /qsMeasuredQuantity: "Measured quantity"/);
  assert.match(locale, /qsMeasuredQuantity: "الكمية المقاسة"/);
  assert.match(navigationGuard, /const registrations = new Map<symbol, GuardRegistration>\(\)/);
  assert.match(navigationGuard, /clearAllDrafts\(\)/);
  assert.match(navigationGuard, /window\.addEventListener\("beforeunload", warnBeforeUnload\)/);
  assert.match(navigationGuard, /document\.addEventListener\("click", confirmDashboardNavigation, true\)/);
  assert.match(navigationGuard, /window\.addEventListener\("popstate", protectHistoryNavigation, true\)/);
  assert.equal([...navigationGuard.matchAll(/window\.addEventListener\("popstate"/g)].length, 1);
  assert.equal([...navigationGuard.matchAll(/document\.addEventListener\("click"/g)].length, 1);
});
