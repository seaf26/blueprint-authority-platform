import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx",
  import.meta.url,
);
const loading = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/loading.tsx",
  import.meta.url,
);
const contractorPanel = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx",
  import.meta.url,
);
const contractorClaimRoute = new URL(
  "../src/app/api/contracts/[contractId]/payment-ipc-claims/route.ts",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const penaltyCandidatesPage = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/page.tsx",
  import.meta.url,
);

function paymentCopyBlock(source, marker) {
  const markerIndex = source.indexOf(marker);
  assert.notEqual(markerIndex, -1, `missing payment copy marker: ${marker}`);
  const start = source.lastIndexOf("      payments: {", markerIndex);
  const end = source.indexOf("\n      handover: {", markerIndex);
  assert.ok(start !== -1 && end > markerIndex, `could not isolate payment copy for: ${marker}`);
  return source.slice(start, end);
}

test("Contractor payment dashboard provides bilingual copy for its interface and payment boundary", async () => {
  const source = await readFile(locale, "utf8");
  const english = paymentCopyBlock(source, 'title: "Contract quantity claims"');
  const arabic = paymentCopyBlock(source, 'title: "مطالبات كميات العقد"');

  for (const key of [
    "title",
    "description",
    "loading",
    "inaccessible",
    "unavailable",
    "empty",
    "invalid",
    "contractUnavailable",
    "subscriptionRequired",
    "billingLink",
    "conflict",
    "exceeds",
    "blocked",
    "unconfirmed",
    "submitted",
    "workItem",
    "chooseWorkItem",
    "oneClaimPerItem",
    "grade",
    "accepted",
    "alreadyClaimed",
    "available",
    "gradeBCondition",
    "conditionResponsibleCompany",
    "open",
    "claimQuantity",
    "leaveBlank",
    "submit",
    "submitting",
  ]) {
    assert.match(english, new RegExp(`contractor:[\\s\\S]*?${key}:`, "m"));
    assert.match(arabic, new RegExp(`contractor:[\\s\\S]*?${key}:`, "m"));
  }

  assert.match(source, /metadataTitle: "Contract Payments \| Blueprint Authority"/);
  assert.match(source, /metadataTitle: "مدفوعات العقد \| Blueprint Authority"/);
  assert.match(source, /metadataDescription: "Submit and review quantity-only claims against accepted Site inspection records\."/);
  assert.match(source, /metadataDescription: "قدّم وراجع المطالبات القائمة على الكميات فقط مقابل سجلات فحص الموقع المقبولة\."/);
  assert.match(source, /closeoutGateTitle: "Later-stage closeout actions are unavailable"/);
  assert.match(source, /closeoutGateDescription: "This workspace supports quantity claims, reviews, and a versioned variation proposal with separate RE and Owner CEO decisions\. Variation IPC inclusion, advance and retention calculations, completion and defect-liability actions, and final-account reconciliation remain unavailable until their Contract sources and consumption rules are defined\."/);
  assert.match(source, /closeoutGateTitle: "إجراءات الإقفال اللاحقة غير متاحة"/);
  assert.match(source, /closeoutGateDescription: "تدعم مساحة العمل مطالبات الكميات ومراجعتها ومقترح تغيير ذي إصدارات وقراري المهندس المقيم والرئيس التنفيذي للمالك بصورة منفصلة\. يظل إدراج أمر التغيير في مطالبة الدفع وحساب السلفة والاستقطاع وإجراءات الإنجاز وعيوب الضمان وتسوية الحساب الختامي غير متاح حتى تحديد مصادر العقد وقواعد الاستهلاك\."/);
  assert.match(source, /Claim accepted quantities from this Contract\.[^\n]*This does not certify or pay a claim\./);
  assert.match(source, /لا تعتمد هذه الخطوة المطالبة ولا تسددها\./);
  assert.match(source, /Quantity claim submitted\. It is not certified or paid\./);
  assert.match(source, /تم تقديم مطالبة الكمية\. لم يتم اعتمادها أو سدادها\./);
  assert.match(source, /conditionResponsibleCompany: "Responsible company ID"/);
  assert.match(source, /conditionResponsibleCompany: "معرّف الشركة المسؤولة"/);
  assert.match(source, /Eligible quantities appear after current Contract handover makes Site work available and the Consultant records an accepted Grade A or B inspection\./);
  assert.match(source, /تظهر الكميات المؤهلة بعد إتمام تسليم العقد الحالي وإتاحة أعمال الموقع، ثم تسجيل الاستشاري قبول فحص من الدرجة أ أو ب/);
  assert.match(source, /This step does not calculate money or mark anything paid\./);
  assert.match(source, /لا تحسب هذه الخطوة أموالًا ولا تسجل أي دفعة\./);
});

test("Contract payment page resolves project-localized metadata and passes locale to each panel", async () => {
  const source = await readFile(page, "utf8");

  assert.match(source, /export async function generateMetadata\(\{ params \}: \{ params: Promise<\{ projectId: string; contractId: string \}> \}\): Promise<Metadata>/);
  assert.match(source, /const \[\{ projectId \}, cookieStore\] = await Promise\.all\(\[params, cookies\(\)\]\)/);
  assert.match(source, /projectDashboardLocale\(cookieStore\.get\(SESSION_COOKIE\)\?\.value, projectId, resolveDashboardLocale\(cookieStore\.get\("ba_locale"\)\?\.value\)\)/);
  assert.match(source, /return \{ title: copy\.metadataTitle, description: copy\.metadataDescription \}/);
  assert.match(source, /<ContractorIpcClaims contractId=\{contractId\} locale=\{locale\} projectId=\{projectId\}\s*\/>/);
  assert.match(source, /<QsIpcCertificationQueue contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\}\s*\/>/);
  assert.match(source, /<QsIpcDecisionHistory contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\}\s*\/>/);
  assert.match(source, /<ReIpcCertificationQueue contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\}\s*\/>/);
  assert.match(source, /<ReIpcCertificationHistory contractId=\{contractId\} locale=\{locale\} timeZone=\{timeZone\}\s*\/>/);
  assert.match(source, /<div lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /<Card lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /<Card>\s*<CardHeader>\s*<CardTitle>\{copy\.closeoutGateTitle\}<\/CardTitle>\s*<CardDescription>\{copy\.closeoutGateDescription\}<\/CardDescription>/);
});

test("Contract payment workspace has an account-locale bilingual loading state without record data", async () => {
  const [loadingSource, localeSource] = await Promise.all([readFile(loading, "utf8"), readFile(locale, "utf8")]);
  assert.match(loadingSource, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)\?\.value\)/);
  assert.match(loadingSource, /lang=\{locale\}[\s\S]*?dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(loadingSource, /role="status"[\s\S]*?aria-busy="true"/);
  assert.match(loadingSource, /copy\.workspaceLoadingTitle/);
  assert.match(localeSource, /workspaceLoadingTitle: "Loading Contract Payments"/);
  assert.match(localeSource, /workspaceLoadingTitle: "جارٍ تحميل مدفوعات العقد"/);
  assert.doesNotMatch(loadingSource, /claimId|payableAmount|paymentStatus|bankEvidence/i);
});

test("payment dispute and history sections expose their localized heading as an accessible name", async () => {
  const paymentDirectory = new URL(
    "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/",
    import.meta.url,
  );
  const sections = [
    ["contractor-ipc-quantity-disputes.tsx", "contractor-ipc-quantity-disputes-heading"],
    ["owner-ipc-dispute-history.tsx", "owner-ipc-dispute-history-heading"],
    ["owner-ipc-quantity-disputes.tsx", "owner-ipc-quantity-disputes-heading"],
    ["re-ipc-owner-dispute-queue.tsx", "re-ipc-owner-dispute-queue-heading"],
    ["re-ipc-quantity-disputes.tsx", "re-ipc-quantity-disputes-heading"],
  ];

  for (const [file, headingId] of sections) {
    const source = await readFile(new URL(file, paymentDirectory), "utf8");
    assert.match(source, new RegExp(`<section[^>]*lang=\\{locale\\}[^>]*dir=\\{locale === "ar" \\? "rtl" : "ltr"\\}[^>]*aria-labelledby="${headingId}"`));
    assert.match(source, new RegExp(`<h2 id="${headingId}"[^>]*>\\{copy\\.title\\}</h2>`));
  }
});

test("Contractor claim panel keeps localized render boundaries and the existing request and retry contract", async () => {
  const source = await readFile(contractorPanel, "utf8");

  assert.match(source, /export function ContractorIpcClaims\(\{ contractId, locale, projectId \}: \{ contractId: string; locale: DashboardLocale; projectId: string \}\)/);
  assert.match(source, /dashboardMessages\[locale\]\.workspace\.payments\.contractor/);
  assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /dir="auto" role="status"/);
  assert.match(source, /copy\.conditionResponsibleCompany[\s\S]*?condition\.responsibleCompanyId/);
  assert.match(source, /body\?\.status === "quantity-exceeded" \? copy\.exceeds : body\?\.status === "work-item-mismatch" \? copy\.oneClaimPerItem : body\?\.status === "grade-not-claimable" \? copy\.gradeNotClaimable : copy\.blocked/);

  assert.match(source, /fetch\(`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/payment-ipc-claim-options`, \{ cache: "no-store" \}\)/);
  assert.match(source, /fetch\(`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/payment-ipc-claims`/);
  assert.match(source, /method: "POST"/);
  assert.match(source, /credentials: "same-origin"/);
  assert.match(source, /"X-CSRF-Token": csrf\(\)/);
  assert.match(source, /"Idempotency-Key": command\.current\.id/);
  assert.match(source, /body: JSON\.stringify\(\{ commandId: command\.current\.id, draftId: activeSavedDraft!\.draftId, draftBusinessVersion: activeSavedDraft!\.businessVersion,[\s\S]*?lines \}\)/);
  assert.match(source, /function csrf\(\)/);
  assert.match(source, /command = useRef<\{ fingerprint: string; id: string \} \| null>\(null\)/);
  assert.match(source, /if \(!command\.current \|\| command\.current\.fingerprint !== fingerprint\) command\.current = \{ fingerprint, id: crypto\.randomUUID\(\) \}/);
  assert.match(source, /acceptedQuantityId: item\.acceptedQuantityRef\.recordId, acceptedQuantityBusinessVersion: item\.acceptedQuantityRef\.businessVersion, claimedQuantity/);
  assert.match(source, /body: JSON\.stringify\(\{\s*commandId: command\.current\.id,[\s\S]*?draftId: activeSavedDraft!\.draftId,[\s\S]*?draftBusinessVersion: activeSavedDraft!\.businessVersion,[\s\S]*?lines\s*\}\)/);
  assert.match(source, /\["submitted", "replayed"\]/);

  assert.match(source, /setMessage\(copy\.conflict\)/);
  assert.match(source, /setMessage\(copy\.exceeds\)/);
  assert.match(source, /setMessage\(copy\.unconfirmed\)/);
  assert.match(source, /setMessage\(copy\.submitted\)/);
  assert.match(source, /body\?\.status === "subscription-required"/);
  assert.match(source, /href="\/dashboard\/billing"/);
  assert.doesNotMatch(source, /amount due|paid amount|payment approved|bank evidence|mark as paid/i);
});

test("subscription denial survives the authenticated payment BFF as a distinct recovery state", async () => {
  const [routeSource, bffSource] = await Promise.all([
    readFile(contractorClaimRoute, "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
  ]);

  assert.match(routeSource, /"subscription-required": 403/);
  assert.match(routeSource, /"quantity-exceeded": 422, "work-item-mismatch": 422, "grade-not-claimable": 422/);
  assert.match(bffSource, /async function companySubscriptionRequired\(response\)[\s\S]*?problem\?\.error\?\.code === "COMPANY_SUBSCRIPTION_REQUIRED"/);
  assert.match(bffSource, /await companySubscriptionRequired\(result\.response\) \? "subscription-required" : "denied"/);
  assert.match(bffSource, /code === "CLAIM_QUANTITY_EXCEEDED"[\s\S]*?code === "IPC_LINES_MUST_SHARE_WORK_ITEM"[\s\S]*?return \{ status: "blocked" \}/);
});

test("shop drawing penalty candidates remain source-only and localized", async () => {
  const [pageSource, localeSource, bffSource] = await Promise.all([
    readFile(penaltyCandidatesPage, "utf8"),
    readFile(locale, "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
  ]);
  for (const key of ["shopTitle", "shopDescription", "shopEmpty", "shopAwaitingOwner", "shopHistory", "shopRejected", "shopReviseAndResubmit", "shopDrawingRef"]) {
    assert.match(localeSource, new RegExp(`${key}:`));
  }
  assert.match(pageSource, /shopDrawingRejectionCandidates\(handle, contractId\)/);
  assert.match(pageSource, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(pageSource, /shopResult\.items\.map/);
  assert.match(localeSource, /shopTitle: "Shop drawing rejection candidates"/);
  assert.match(localeSource, /shopTitle: "مرشحو مراجعة رفض الرسومات التنفيذية"/);
  assert.match(pageSource, /item\.issued_penalty_rules_ref/);
  assert.match(pageSource, /item\.history\.map/);
  assert.match(pageSource, /entry\.drawing_ref\.recordId/);
  assert.match(pageSource, /entry\.decision === "rejected" \? copy\.shopRejected : copy\.shopReviseAndResubmit/);
  assert.match(bffSource, /item\.status !== "source-only-no-penalty-event"/);
  assert.match(bffSource, /amount\|currency\|payment\|deduction/i);
});
