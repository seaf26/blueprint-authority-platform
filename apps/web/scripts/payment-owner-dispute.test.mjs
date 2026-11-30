import {
  loadOwnerIpcDisputeHistory,
  loadPendingOwnerIpcDisputes,
  recordPaymentIpcOwnerDispute,
  recordPaymentIpcOwnerDisputeReReview,
} from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ids = {
  contract: "33333333-3333-4333-8333-333333333333",
  claim: "11111111-1111-4111-8111-111111111111",
  dispute: "66666666-6666-4666-8666-666666666666",
  qs: "77777777-7777-4777-8777-777777777777",
  re: "88888888-8888-4888-8888-888888888888",
  response: "99999999-9999-4999-8999-999999999999",
  event: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  actor: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  command: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};
const session = {
  getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
  refreshTokens: async () => null,
  rotateSession: async () => false,
};
const ipcTarget = { recordType: "ipc-version", recordId: ids.claim, businessVersion: 3 };
const pending = {
  disputeId: ids.dispute,
  claimRef: ipcTarget,
  qsDecisionId: ids.qs,
  reCertificationId: ids.re,
  ownerReason: "Please review the certified quantity against the submitted records.",
  ownerActorId: ids.actor,
  disputedAt: "2026-11-09T11:00:00Z",
  certifiedQuantity: "8.000000000",
  reCertifiedAt: "2026-11-09T10:30:00Z",
};

test("RE dispute queue accepts exact-version records and rejects financial additions", async () => {
  const result = await loadPendingOwnerIpcDisputes("session", { ...session, requestPendingOwnerIpcDisputes: async () => Response.json({ data: [pending], nextCursor: null }) }, ids.contract);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].claimRef.businessVersion, 3);
  assert.equal(result.nextCursor, null);
  const malformed = await loadPendingOwnerIpcDisputes("session", { ...session, requestPendingOwnerIpcDisputes: async () => Response.json({ data: [{ ...pending, amount: "100.00" }], nextCursor: null }) }, ids.contract);
  assert.equal(malformed.status, "unavailable");
});

test("RE dispute queue validates and forwards its opaque continuation cursor", async () => {
  const cursor = "encrypted-continuation-token";
  let forwarded = null;
  const result = await loadPendingOwnerIpcDisputes("session", {
    ...session,
    requestPendingOwnerIpcDisputes: async (_token, _contractId, nextCursor) => {
      forwarded = nextCursor;
      return Response.json({ data: [pending], nextCursor: null });
    },
  }, ids.contract, cursor);
  assert.equal(forwarded, cursor);
  assert.equal(result.status, "ready");
  assert.equal(result.nextCursor, null);
  const malformed = await loadPendingOwnerIpcDisputes("session", {
    ...session,
    requestPendingOwnerIpcDisputes: async () => Response.json({ data: [pending], nextCursor: "x".repeat(2049) }),
  }, ids.contract);
  assert.equal(malformed.status, "unavailable");
});

test("Owner dispute history retains exact source and an optional RE response", async () => {
  const historyItem = Object.fromEntries(Object.entries(pending).filter(([key]) => !["certifiedQuantity", "reCertifiedAt"].includes(key)));
  const item = { ...historyItem, reResponse: { reason: "Reviewed the source records; certification rationale stands.", actorId: ids.actor, respondedAt: "2026-11-09T12:00:00Z" } };
  const result = await loadOwnerIpcDisputeHistory("session", { ...session, requestOwnerIpcDisputeHistory: async () => Response.json({ data: [item] }) }, ids.contract);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].reResponse.reason, item.reResponse.reason);
  const malformed = await loadOwnerIpcDisputeHistory("session", { ...session, requestOwnerIpcDisputeHistory: async () => Response.json({ data: [{ ...item, paymentAmount: "1.00" }] }) }, ids.contract);
  assert.equal(malformed.status, "unavailable");
});

test("Owner dispute and RE response adapters forward exact versions and reject amount-bearing results", async () => {
  const dispute = await recordPaymentIpcOwnerDispute("session", {
    ...session,
    requestPaymentIpcOwnerDispute: async (_token, input) => {
      assert.equal(input.expectedBusinessVersion, 3);
      assert.equal(input.expectedConcurrencyVersion, 3);
      return Response.json({ data: { disputeId: ids.dispute, target: ipcTarget, qsDecisionId: ids.qs, reCertificationId: ids.re, eventId: ids.event, status: "awaiting-re-review", outcome: "committed" } }, { status: 201 });
    },
  }, { contractId: ids.contract, claimId: ids.claim, commandId: ids.command, expectedBusinessVersion: 3, expectedConcurrencyVersion: 3, reason: "Review the source quantity again." });
  assert.equal(dispute.status, "disputed");

  const reviewed = await recordPaymentIpcOwnerDisputeReReview("session", {
    ...session,
    requestPaymentIpcOwnerDisputeReReview: async () => Response.json({ data: { responseId: ids.response, disputeId: ids.dispute, target: ipcTarget, qsDecisionId: ids.qs, reCertificationId: ids.re, eventId: ids.event, status: "re-reviewed", outcome: "committed" } }, { status: 201 }),
  }, { contractId: ids.contract, disputeId: ids.dispute, commandId: ids.command, expectedBusinessVersion: 3, expectedConcurrencyVersion: 3, responseReason: "Reviewed the exact source records again." });
  assert.equal(reviewed.status, "reviewed");
});

test("Owner dispute routes enforce same-origin CSRF and expose English and Arabic UI", async () => {
  const [ownerRoute, reRoute, reQueueRoute, ownerUi, reUi, page, locale, openapi, aggregate, inventory, navigationGuard, apiQueue, apiService, apiRepository] = await Promise.all([
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/owner-dispute/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-owner-disputes/[disputeId]/re-review/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-owner-disputes/re-queue/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-instruction-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-owner-dispute-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/payments-closeout.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/v1.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/hooks/use-unsaved-dashboard-navigation.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Http/Controllers/ListPendingOwnerIpcDisputesController.php", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Services/ListPendingOwnerIpcDisputes.php", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Repositories/Eloquent/EloquentIpcClaimRepository.php", import.meta.url), "utf8"),
  ]);
  assert.match(ownerRoute, /requestHasTrustedOrigin\(request\)/);
  assert.match(ownerRoute, /requestHasValidCsrf\(request\)/);
  assert.match(reRoute, /requestHasValidCsrf\(request\)/);
  assert.match(ownerUi, /copy\.disputeForReview/);
  assert.match(ownerUi, /<details[\s\S]*?onToggle=\{\(event\) =>/);
  assert.match(ownerUi, /expandedClaims\?\.\[item\.claimId\]/);
  assert.match(ownerUi, /copy\.reviewClaim/);
  assert.match(ownerUi, /focus-visible:ring-2/);
  assert.match(ownerUi, /motion-reduce:transition-none/);
  assert.match(ownerUi, /<Textarea id=\{`owner-dispute-reason-\$\{item\.claimId\}`\} dir="auto" maxLength=\{4000\}/);
  assert.match(reUi, /copy\.submit/);
  assert.match(reUi, /<Textarea id=\{`re-owner-dispute-response-\$\{item\.disputeId\}`\} dir="auto" maxLength=\{4000\}/);
  assert.match(reUi, /<details[\s\S]*?onToggle=\{\(event\) =>/);
  assert.match(reUi, /expandedDisputes\?\.\[item\.disputeId\]/);
  assert.match(reUi, /copy\.reviewDispute/);
  assert.match(reUi, /focus-visible:ring-2/);
  assert.match(reUi, /motion-reduce:transition-none/);
  assert.match(reUi, /markDirty\(item\.disputeId\)/);
  assert.match(reUi, /clearDirty\(item\.disputeId\)/);
  assert.match(reUi, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(reUi, /disabled=\{busy !== null \|\| loadingMore\} value=\{responses/);
  assert.match(reUi, /async function readDisputePage\(contractId: string, cursor: string \| null\)/);
  assert.match(reUi, /const query = cursor \? `\?\$\{new URLSearchParams\(\{ cursor \}\)\}` : ""/);
  assert.match(reUi, /setItems\(\(current\) =>/);
  assert.match(reUi, /copy\.loadMore/);
  assert.match(reUi, /copy\.loadingMore/);
  assert.match(reUi, /copy\.loadMoreFailed/);
  assert.match(reUi, /async function refreshLoadedPages\(\)/);
  assert.match(reUi, /while \(loadedPages < loadedPageCount\)/);
  assert.match(reUi, /await refreshLoadedPages\(\)/);
  assert.match(reUi, /setItems\(\(current\) => current\.filter\(\(row\) => row\.disputeId !== item\.disputeId\)\)/);
  assert.match(reUi, /queueActionLock\.current/);
  assert.match(reUi, /items\.length === 0 && nextCursor === null/);
  assert.match(reUi, /disabled=\{busy !== null \|\| loadingMore\}/);
  assert.match(reUi, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /<ReIpcOwnerDisputeQueue/);
  assert.match(page, /<OwnerIpcDisputeHistory/);
  assert.match(locale, /إحالته/);
  assert.match(locale, /reviewClaim: "Review claim"/);
  assert.match(locale, /reviewClaim: "مراجعة المطالبة"/);
  assert.match(locale, /reviewDispute: "Review dispute"/);
  assert.match(locale, /reviewDispute: "مراجعة الاعتراض"/);
  assert.match(locale, /unsavedChanges: "Your RE dispute response has unsaved changes\."/);
  assert.match(locale, /unsavedChanges: "لديك تغييرات غير محفوظة في رد المهندس المقيم على الاعتراض\."/);
  assert.match(locale, /loadMore: "Load more disputes"/);
  assert.match(locale, /loadMore: "تحميل مزيد من الاعتراضات"/);
  assert.match(reQueueRoute, /searchParams\.get\("cursor"\)/);
  assert.match(reQueueRoute, /pendingOwnerIpcDisputes\(handle, contractId, cursor\)/);
  assert.match(apiQueue, /\$list->execute\(\$user, \$contractId, \$cursor\)/);
  assert.match(apiService, /Crypt::encryptString/);
  assert.match(apiService, /self::PAGE_SIZE \+ 1/);
  assert.match(apiRepository, /dispute\.disputed_at', '>'/);
  assert.match(apiRepository, /dispute\.id', '>'/);
  // Only the RE pending queue is paginated; the Owner dispute history query is a separate, still-capped read.
  const pendingQueueStart = apiRepository.indexOf("public function pendingOwnerDisputesForContract(");
  assert.ok(pendingQueueStart >= 0, "pendingOwnerDisputesForContract must exist");
  const pendingQueueEnd = apiRepository.indexOf("public function ", pendingQueueStart + 1);
  const pendingQueue = apiRepository.slice(pendingQueueStart, pendingQueueEnd === -1 ? undefined : pendingQueueEnd);
  assert.match(pendingQueue, /->limit\(\$limit\)/);
  assert.doesNotMatch(pendingQueue, /->limit\(100\)/);
  assert.match(openapi, /name: cursor, in: query, required: false/);
  assert.match(openapi, /PendingOwnerIpcDisputeQueueEnvelope:[\s\S]*?nextCursor:/);
  assert.match(openapi, /operationId: recordOwnerIpcDispute/);
  assert.match(aggregate, /payment-ipc-owner-disputes\/re-queue/);
  assert.match(aggregate, /payment-ipc-claims\/\{claimId\}\/owner-dispute/);
  assert.match(inventory, /payments\.ipc-owner-disputes\.re-review/);
  assert.match(navigationGuard, /installGlobalListeners\(\)/);
  assert.match(navigationGuard, /dirtyRegistrations\(\)/);
});
