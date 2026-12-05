import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const queueRoute = new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/qs-queue/route.ts", import.meta.url);
const commandRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/[claimId]/qs-certify/route.ts",
  import.meta.url,
);
const queue = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-certification-queue.tsx",
  import.meta.url,
);
const evidencePreview = new URL("../src/app/(main)/dashboard/site/site-evidence-preview.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const disputeService = new URL("../../api/app/Modules/Payments/Services/RecordIpcQuantityDispute.php", import.meta.url);
const disputeMigration = new URL("../../api/database/migrations/2026_11_09_160000_create_payment_ipc_quantity_disputes.php", import.meta.url);
const contractorDisputes = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-quantity-disputes.tsx", import.meta.url);
const reDisputes = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-quantity-disputes.tsx", import.meta.url);
const ownerDisputes = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-quantity-disputes.tsx", import.meta.url);
const ownerQueueService = new URL("../../api/app/Modules/Payments/Services/ListOwnerIpcQuantityDisputes.php", import.meta.url);

test("QS payment BFF keeps the queue session-bound and forwards only exact claim versions", async () => {
  const source = await readFile(bff, "utf8");
  assert.match(source, /export async function pendingQsIpcClaims/);
  assert.match(source, /export async function certifyPaymentIpcClaimQuantity/);
  assert.match(source, /payment-ipc-claims\/qs-queue/);
  assert.match(source, /commands:qs-certify/);
  assert.match(source, /"Idempotency-Key": value\.commandId/);
  assert.match(source, /expectedBusinessVersion: value\.expectedBusinessVersion/);
  assert.match(source, /expectedConcurrencyVersion: value\.expectedConcurrencyVersion/);
});

test("QS payment routes require an opaque session and reject untrusted mutation requests", async () => {
  const [read, command] = await Promise.all([readFile(queueRoute, "utf8"), readFile(commandRoute, "utf8")]);
  for (const source of [read, command]) {
    assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
    assert.match(source, /Cache-Control": "private, no-store/);
    assert.doesNotMatch(source, /access_token|companyId|roleId|actorId|storageLocator/);
  }
  assert.match(command, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(command, /request\.headers\.get\("idempotency-key"\) !== value\.commandId/);
  assert.match(command, /const allowed = \[\.\.\.expected, "lineDecisions"\]/);
  assert.match(command, /Object\.keys\(value\)\.some\(\(key\) => !allowed\.includes\(key\)\)/);
  assert.match(command, /expected\.some\(\(key\) => !Object\.hasOwn\(value, key\)\)/);
});

test("QS dashboard retains the idempotency key across ambiguous outcomes and only offers quantity certification", async () => {
  const [source, previewSource, localeSource] = await Promise.all([
    readFile(queue, "utf8"),
    readFile(evidencePreview, "utf8"),
    readFile(locale, "utf8"),
  ]);
  assert.match(source, /useRef<Record<string, Command>>/);
  assert.match(source, /<details[\s\S]*?onToggle=\{\(event\) =>/);
  assert.match(source, /expandedClaims\?\.\[item\.claimId\]/);
  assert.match(source, /focus-visible:ring-2/);
  assert.match(source, /copy\.reviewClaim/);
  assert.match(source, /credentials: "same-origin"/);
  assert.match(source, /"X-CSRF-Token": csrf\(\), "Idempotency-Key": commandId/);
  assert.match(source, /expectedBusinessVersion: item\.businessVersion/);
  assert.match(source, /expectedConcurrencyVersion: item\.concurrencyVersion/);
  assert.match(source, /claimLineId: line\.claimLineId/);
  assert.match(source, /lineDecisions/);
  assert.match(source, /measuredQuantity/);
  assert.match(source, /measurementComparison/);
  assert.match(source, /line\.previouslyQsCertifiedQuantity/);
  assert.match(source, /item\.revisionContext\.returnComments/);
  assert.match(source, /copy\.returnedRevision/);
  assert.match(source, /copy\.previouslyQsCertifiedNote/);
  assert.match(source, /line\.maximumSupportedQuantity/);
  assert.match(source, /copy\.unsupportedExcessNote/);
  assert.match(source, /quantity > maximum/);
  assert.match(source, /decimalAtomic\(measured\) - decimalAtomic\(line\.submittedQuantity\)/);
  assert.match(source, /changeQuantity\(item\.claimId, line\.claimLineId/);
  assert.match(source, /copy\.unconfirmed/);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.unsavedChangesConfirm\)/);
  assert.match(source, /const key = `qs-ipc-review:\$\{claimId\}`/);
  assert.match(source, /if \(dirty\) markDirty\(key\);\s*else clearDirty\(key\)/);
  assert.doesNotMatch(source, /addEventListener\("beforeunload"/);
  assert.match(source, /\{hasUnsavedChanges \? <Alert role="status">/);
  assert.match(source, /setReviewDirty\(item\.claimId, false\)/);
  assert.match(source, /changeMeasuredQuantity\(item\.claimId, line\.claimLineId/);
  assert.match(source, /evidenceUploadCommands = useRef<Record<string, \{ fingerprint: string; id: string \}>>/);
  assert.match(source, /previousCommand\?\.fingerprint === fingerprint \? previousCommand\.id : crypto\.randomUUID\(\)/);
  assert.match(source, /catch \{ setMessage\(copy\.evidenceUnavailable\); \}/);
  assert.match(source, /delete evidenceUploadCommands\.current\[key\]/);
  assert.match(source, /evidencePreviewFiles/);
  assert.match(source, /function selectEvidenceFile\(item: PendingQsIpcClaim, lineId: string, file: File\)/);
  assert.match(source, /evidencePreviewFiles\[item\.claimId\]\?\.\[line\.claimLineId\]\?\.map\(\(file, index\)/);
  assert.match(source, /file=\{file\}/);
  assert.match(previewSource, /file\?: File/);
  assert.match(previewSource, /file\.size > SITE_EVIDENCE_PREVIEW_MAX_BYTES/);
  assert.match(previewSource, /file\.arrayBuffer\(\)/);
  assert.match(previewSource, /URL\.revokeObjectURL/);
  assert.match(source, /copy\.selectedEvidenceFile\}: <bdi dir="auto">\{file\.name\}<\/bdi>/);
  assert.match(localeSource, /selectedEvidenceFile: "Selected evidence file"/);
  assert.match(localeSource, /selectedEvidenceFile: "ملف الدليل المحدد"/);
  assert.match(localeSource, /unsavedChangesConfirm: "This QS review has unsaved measurements, quantities, reasons, or evidence/);
  assert.match(localeSource, /unsavedChangesConfirm: "تحتوي هذه المراجعة على قياسات أو كميات أو أسباب أو أدلة غير محفوظة/);
  assert.match(source, /copy\.reductionReasonRequired/);
  assert.match(source, /<Textarea id=\{`qs-reason-\$\{line\.claimLineId\}`\} dir="auto"[\s\S]*?maxLength=\{4000\}/);
  assert.match(source, /copy\.gradeBCondition/);
  assert.match(source, /copy\.conditionDoesNotBlock/);
  assert.match(source, /copy\.conditionResponsibleCompany[\s\S]*?condition\.responsibleCompanyId/);
  assert.match(source, /line\.contractBaseline\.itemCode/);
  assert.match(source, /line\.contractBaseline\.termsFileVersionId/);
  assert.match(source, /copy\.contractBaselineUnavailable/);
  assert.match(source, /copy\.contractQuantityUnavailable/);
  assert.match(source, /href="#qs-decision-history-heading"/);
  assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /formatProjectDateTime\(item\.submittedAt, locale, timeZone\)/);
  assert.match(source, /<bdi dir="ltr">\{formatQuantity\(item\.submittedQuantity, locale\)\}<\/bdi>/);
  assert.match(source, /copy\.acceptedSource\} <ShortRef id=\{line\.acceptedQuantityRef\.recordId\} \/>/);
  assert.match(source, /<bdi dir="ltr">\{line\.acceptedQuantityRef\.businessVersion\}<\/bdi>/);
  assert.match(source, /<bdi dir="ltr">\{formatQuantity\(line\.acceptedQuantity, locale\)\} \{line\.unit\}<\/bdi>/);
  assert.match(localeSource, /acceptedSource: "Accepted Site quantity"/);
  assert.match(localeSource, /acceptedSource: "كمية الموقع المقبولة"/);
  assert.match(localeSource, /acceptedQuantity: "Accepted quantity"/);
  assert.match(localeSource, /acceptedQuantity: "الكمية المقبولة"/);
  assert.match(localeSource, /contractBaseline: "Current signed Contract item"/);
  assert.match(localeSource, /contractBaseline: "بند العقد الموقع الحالي"/);
  assert.match(localeSource, /reductionReasonRequired: "A reduced quantity requires a reason\."/);
  assert.match(localeSource, /reductionReasonRequired: "يلزم ذكر سبب خفض الكمية\."/);
  assert.match(localeSource, /conditionDoesNotBlock: "This condition remains open for review and does not block certification\."/);
  assert.match(localeSource, /conditionDoesNotBlock: "يظل هذا الشرط مفتوحًا للمراجعة ولا يمنع اعتماد الكمية\."/);
  assert.match(localeSource, /reviewClaim: "Review claim"/);
  assert.match(localeSource, /reviewClaim: "مراجعة المطالبة"/);
  assert.match(localeSource, /measuredQuantity: "Independently measured quantity \(optional\)"/);
  assert.match(localeSource, /measuredQuantity: "الكمية المقاسة بشكل مستقل \(اختياري\)"/);
  assert.match(localeSource, /previouslyQsCertified: "Previously QS-certified before this submission"/);
  assert.match(localeSource, /previouslyQsCertified: "المعتمد سابقًا من مسؤول الكميات قبل هذا التقديم"/);
  assert.match(localeSource, /unsupportedExcess: "Submitted quantity exceeds the remaining accepted quantity"/);
  assert.match(localeSource, /unsupportedExcess: "الكمية المقدمة تتجاوز الكمية المقبولة المتبقية"/);
});

test("quantity dispute commands persist immutable idempotent receipts and pin role-owned evidence", async () => {
  const [service, migration, api, qsQueue, qsRoute, disputeRoute, ownerQueue, actorQueue, openapi, dashboardData] = await Promise.all([
    readFile(disputeService, "utf8"),
    readFile(disputeMigration, "utf8"),
    readFile(bff, "utf8"),
    readFile(queue, "utf8"),
    readFile(commandRoute, "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/[disputeId]/[action]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Services/ListOwnerIpcQuantityDisputes.php", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Services/ListActorIpcQuantityDisputes.php", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/payments-closeout.yaml", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(migration, /payment_ipc_quantity_dispute_commands/);
  assert.match(migration, /command_fingerprint/);
  assert.match(migration, /payment_ipc_quantity_dispute_actions.*immutable_update/s);
  assert.match(service, /hash_equals\(.*command_fingerprint/s);
  assert.match(service, /quantityDisputeCommandForUpdate/);
  assert.match(service, /evidence_refs/);
  assert.match(service, /reviewEvidenceRefs/);
  assert.match(service, /quantityDisputeCommandForUpdate/);
  assert.match(qsQueue, /evidenceFileVersionIds/);
  assert.match(qsRoute, /evidenceFileVersionIds/);
  assert.match(disputeRoute, /evidenceFileVersionIds/);
  assert.match(api, /"Idempotency-Key": value\.commandId/);
  for (const source of [ownerQueue, actorQueue]) {
    assert.match(source, /contractorEvidenceFileVersionIds/);
    assert.match(source, /qsEvidenceFileVersionIds/);
    assert.doesNotMatch(source, /'contractorEvidenceRefs'\s*=>|'qsEvidenceRefs'\s*=>/);
  }
  assert.match(dashboardData, /item\.contractorEvidenceFileVersionIds/);
  assert.match(dashboardData, /item\.qsEvidenceFileVersionIds/);
  assert.doesNotMatch(dashboardData, /item\.contractorEvidenceRefs|item\.qsEvidenceRefs/);
  assert.match(dashboardData, /invalid-dispute-re-decision/);
  assert.match(dashboardData, /reDecision = \{ supportedQuantity: decision\.supportedQuantity, rationale: decision\.rationale/);
  assert.match(openapi, /IpcQuantityDisputeOption/);
  assert.match(openapi, /IpcQuantityDisputeActorItem/);
  assert.match(openapi, /reDecision:[\s\S]*?evidenceFileVersionIds:/);
});

test("Contractor and RE quantity dispute forms are localized, session-bound, and capability gated", async () => {
  const [contractor, re, localeSource, api] = await Promise.all([
    readFile(contractorDisputes, "utf8"),
    readFile(reDisputes, "utf8"),
    readFile(locale, "utf8"),
    readFile(bff, "utf8"),
  ]);
  for (const source of [contractor, re]) {
    assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
    assert.match(source, /"X-CSRF-Token": csrf\(\)/);
    assert.match(source, /"Idempotency-Key"/);
    assert.match(source, /evidenceFileVersionIds/);
    assert.match(source, /copy\.inaccessible/);
  }
  assert.match(api, /requestUploadPaymentIpcQuantityEvidence/);
  assert.match(api, /payment-ipc-claims\/\$\{encodeURIComponent\(value\.targetId\)\}\/lines/);
  assert.match(localeSource, /quantityDisputeContractor/);
  assert.match(localeSource, /quantityDisputeRe/);
  assert.match(localeSource, /quantityDisputeContractorGate: "يمكن للمقاول تقديم اعتراض عندما يسمح العقد بذلك/);
  assert.match(localeSource, /quantityDisputeReGate: "يمكن للمهندس المقيم المراجعة بعد تحديد مدة المراجعة/);
});

test("Owner determination form is localized, idempotent, and only active under current projected authority", async () => {
  const [form, service, parser, localeSource] = await Promise.all([
    readFile(ownerDisputes, "utf8"),
    readFile(ownerQueueService, "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(locale, "utf8"),
  ]);
  assert.match(service, /paymentQuantityDisputeOwnerResolutionAction === 'payments\.ipc\.quantity-dispute\.owner-resolve'/);
  assert.match(service, /payments\.ipc\.quantity-dispute\.owner-resolve/);
  assert.match(service, /'canResolve' => ! \$ownerResolved && \$canResolve/);
  assert.match(parser, /typeof item\.canResolve !== "boolean"/);
  assert.match(form, /item\.canResolve \? <div/);
  assert.match(form, /"Idempotency-Key": commandId/);
  assert.match(form, /expectedBusinessVersion: item\.claimRef\.businessVersion/);
  assert.match(form, /copy\.denied/);
  assert.match(form, /copy\.pending/);
  assert.match(form, /copy\.unavailable/);
  assert.match(form, /copy\.ownerRationale/);
  assert.match(form, /credentials: "same-origin"/);
  assert.match(localeSource, /ownerQuantity: "Owner supported quantity"/);
  assert.match(localeSource, /ownerQuantity: "الكمية التي يؤيدها المالك"/);
});
