import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const contextRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/dispute-context/route.ts",
  import.meta.url,
);
const receiptRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/dispute-receipts/route.ts",
  import.meta.url,
);
const disputeRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/dispute/route.ts",
  import.meta.url,
);
const page = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const form = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-dispute-form.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const actions = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-dispute-actions.tsx",
  import.meta.url,
);
const actionRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-grade-disputes/[disputeId]/commands/[action]/route.ts",
  import.meta.url,
);
const historyRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-grade-disputes/[disputeId]/history/route.ts",
  import.meta.url,
);
const disputeHistoryService = new URL(
  "../../api/app/Modules/Site/Services/ReadSiteGradeDisputeHistory.php",
  import.meta.url,
);
const siteContract = new URL("../../../contracts/openapi/phases/site.yaml", import.meta.url);

test("site grade dispute BFF exposes only the scoped dispute context and exact opaque command", async () => {
  const [bffSource, contextSource, receiptSource, disputeSource] = await Promise.all([
    readFile(bff, "utf8"),
    readFile(contextRoute, "utf8"),
    readFile(receiptRoute, "utf8"),
    readFile(disputeRoute, "utf8"),
  ]);

  assert.match(bffSource, /export async function siteGradeDisputeContext/);
  assert.match(
    bffSource,
    /inspection-requests\/\$\{encodeURIComponent\(value\.inspectionId\)\}\/dispute-context\?projectId=/,
  );
  assert.match(bffSource, /export async function disputeSiteInspectionGrade/);
  assert.match(bffSource, /commands:dispute-grade/);
  assert.match(bffSource, /"Idempotency-Key": value\.commandId/);
  assert.match(
    bffSource,
    /body: JSON\.stringify\(\{\s*target: value\.target,\s*contractId: value\.contractId,\s*originalDecisionRef: value\.originalDecisionRef,\s*reason: value\.reason,\s*evidenceFileVersionIds: value\.evidenceFileVersionIds,\s*\}\)/,
  );
  assert.match(contextSource, /siteGradeDisputeContext\(handle, \{ projectId, contractId, inspectionId \}\)/);
  assert.match(contextSource, /Cache-Control": "private, no-store"/);
  assert.match(bffSource, /export async function siteGradeDisputeReceipts/);
  assert.match(
    bffSource,
    /inspection-requests\/\$\{encodeURIComponent\(value\.inspectionId\)\}\/dispute-receipts\?projectId=/,
  );
  assert.match(receiptSource, /siteGradeDisputeReceipts\(handle, \{ projectId, contractId, inspectionId \}\)/);
  assert.match(receiptSource, /Cache-Control": "private, no-store"/);
  assert.match(disputeSource, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(disputeSource, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== keys\.join\(","\)/);
  assert.match(disputeSource, /target\.recordType !== "inspection-request"/);
  assert.match(disputeSource, /originalDecisionRef\.recordType !== "inspection-grade"/);
  const scopedBffOperations = ["siteGradeDisputeContext", "siteGradeDisputeReceipts", "disputeSiteInspectionGrade"]
    .map((name) => {
      const start = bffSource.indexOf(`export async function ${name}`);
      assert.notEqual(start, -1, `missing ${name} operation`);
      const nextExport = bffSource.indexOf("\nexport ", start + 1);
      return bffSource.slice(start, nextExport === -1 ? undefined : nextExport);
    })
    .join("\n");
  assert.doesNotMatch(
    `${scopedBffOperations}\n${contextSource}\n${receiptSource}\n${disputeSource}`,
    /storageKey|ownerVersion|uploader|companyId|actorId/,
  );
});

test("site grade dispute view accepts only Grade C or D contexts and requires selected eligible evidence", async () => {
  const [pageSource, formSource, localeSource] = await Promise.all([
    readFile(page, "utf8"),
    readFile(form, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(
    pageSource,
    /Promise\.all\(\[\s*permittedProjectDetails\([\s\S]*?siteInspection\([\s\S]*?siteGradeDisputeContext\([\s\S]*?siteGradeDisputeReceipts\(/,
  );
  assert.match(
    pageSource,
    /result\.status === "inaccessible" && \(disputeContext\.status === "ready" \|\| disputeHistory\.status === "ready"\)/,
  );
  assert.match(pageSource, /receiptOnly/);
  assert.match(pageSource, /copy\.dispute\.receiptOnly/);
  assert.match(formSource, /decision\.grade !== "C" && decision\.grade !== "D"/);
  assert.match(formSource, /selectedEvidenceFileVersionIds\.length === 0/);
  assert.match(formSource, /evidenceFileVersionIds: selectedEvidenceFileVersionIds/);
  assert.match(formSource, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(formSource, /lang=\{locale\}/);
  assert.match(formSource, /useUnsavedDashboardNavigation\(copy\.dispute\.leaveUnsavedConfirm\)/);
  assert.match(formSource, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(formSource, /setSubmitted\(true\);\s*setMessage\(copy\.dispute\.submitted\);\s*clearDirty\(draftKey\);/);
  assert.match(formSource, /role="status">\{copy\.dispute\.unsavedChanges\}/);
  for (const key of [
    "dispute",
    "restrictedDispute",
    "invalidGrade",
    "selectEvidence",
    "reason",
    "submit",
    "historyTitle",
    "receiptOnly",
    "historyUnavailable",
    "originalDecisionReference",
  ]) {
    assert.match(localeSource, new RegExp(`dispute:\\s*\\{[\\s\\S]*?${key}:`));
  }
});

test("site grade dispute receipt presents the persisted submitted status as pending review only", async () => {
  const [pageSource, localeSource] = await Promise.all([readFile(page, "utf8"), readFile(locale, "utf8")]);

  assert.match(pageSource, /\{copy\.dispute\.submittedStatus\} · \{copy\.dispute\.pendingReview\}/);
  assert.match(pageSource, /\{copy\.dispute\.receiptOnly\}/);
  assert.match(
    pageSource,
    /\{copy\.dispute\.receiptReference\}:\{" "\}[\s\S]*?\{item\.ref\.recordId\} · v\{item\.ref\.businessVersion\}/,
  );
  assert.match(localeSource, /pendingReview: "Pending review"/);
  assert.match(localeSource, /pendingReview: "بانتظار المراجعة"/);
  assert.match(localeSource, /receiptReference: "Dispute receipt reference"/);
  assert.match(localeSource, /receiptReference: "مرجع إيصال الاعتراض"/);
  assert.match(
    localeSource,
    /This submitted receipt is pending review only; it does not show or create an adjudication decision or work release\./,
  );
  assert.match(
    localeSource,
    /هذا إيصال إرسال بانتظار المراجعة فقط؛ ولا يعرض أو ينشئ قرار فصلٍ في الاعتراض أو إذنًا لاستئناف العمل\./,
  );
});

test("site grade dispute keeps its command stable after an uncertain submission and does not require drawing facts", async () => {
  const [pageSource, formSource] = await Promise.all([readFile(page, "utf8"), readFile(form, "utf8")]);

  assert.match(formSource, /const \[locked, setLocked\] = useState\(false\)/);
  assert.match(formSource, /setLocked\(true\)/);
  assert.match(formSource, /disabled=\{pending \|\| locked\}/);
  assert.match(
    formSource,
    /if \(\[400, 403, 404, 409, 422\]\.includes\(response\.status\)\) \{\s*commandId\.current = "";\s*setLocked\(false\);\s*\}/,
  );
  const restrictedViewSource = pageSource.slice(pageSource.indexOf("function RestrictedDisputeView"));
  assert.match(restrictedViewSource, /function RestrictedDisputeView/);
  assert.doesNotMatch(restrictedViewSource, /drawingRef/);
});

test("dispute history exposes and localizes the exact current operative decision reference", async () => {
  const [serviceSource, parserSource, pageSource, localeSource, contractSource] = await Promise.all([
    readFile(disputeHistoryService, "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(page, "utf8"),
    readFile(locale, "utf8"),
    readFile(siteContract, "utf8"),
  ]);

  assert.match(serviceSource, /operativeDecisionRef/);
  assert.match(serviceSource, /\$item->action_type === 'decision'.*\(bool\) \$item->is_final.*\$item->outcome === 'overturned'/);
  assert.match(parserSource, /const operativeDecisionType = isRecord\(value\.operativeDecisionRef\) \? value\.operativeDecisionRef\.recordType : null/);
  assert.match(parserSource, /operativeDecisionRef: \{ recordType: operativeDecisionType, \.\.\.operativeDecisionRef \}/);
  assert.match(parserSource, /operativeDecisionType !== expectedOperativeDecision\.recordType/);
  assert.match(parserSource, /operativeDecisionRef\.recordId !== expectedOperativeDecision\.recordId/);
  assert.match(pageSource, /copy\.dispute\.operativeDecisionReference/);
  assert.match(localeSource, /operativeDecisionReference: "Current operative decision reference"/);
  assert.match(localeSource, /operativeDecisionReference: "مرجع القرار الساري حاليًا"/);
  assert.match(contractSource, /required: \[disputeRef, inspectionRef, originalGrade, originalDecisionRef, operativeDecisionRef, items\]/);
});

test("unsaved dispute actions warn before browser exit and dashboard navigation in both locales", async () => {
  const [actionSource, localeSource] = await Promise.all([readFile(actions, "utf8"), readFile(locale, "utf8")]);

  assert.match(actionSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(actionSource, /markDirty\(guardKey\)/);
  assert.match(actionSource, /clearDirty\(guardKey\)/);
  assert.doesNotMatch(actionSource, /data-site-dispute-unsaved|addEventListener\("beforeunload"/);
  assert.match(localeSource, /unsavedChanges: "This dispute action has unsaved changes\."/);
  assert.match(localeSource, /unsavedChanges: "توجد تغييرات غير محفوظة في إجراء الاعتراض\."/);
  assert.match(localeSource, /leaveUnsavedConfirm: "Leave this page and discard the unsaved dispute action\?"/);
  assert.match(localeSource, /هل تريد مغادرة الصفحة وفقد التغييرات غير المحفوظة لإجراء الاعتراض؟/);
});

test("site grade dispute previews each eligible opaque evidence ID through the scoped inspection evidence route", async () => {
  const formSource = await readFile(form, "utf8");

  assert.match(formSource, /import \{ SiteEvidencePreview \} from "\.\.\/\.\.\/site-evidence-preview"/);
  assert.match(
    formSource,
    /evidenceFileVersionIds\.map\(\(fileVersionId, index\) =>[\s\S]*?<SiteEvidencePreview[\s\S]*?href=\{`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/site-inspections\/\$\{encodeURIComponent\(inspectionId\)\}\/evidence\/\$\{encodeURIComponent\(fileVersionId\)\}`\}/,
  );
});

test("adjudication and exact release forms stay grant-gated, authenticated, and localized in EN and AR", async () => {
  const [actionSource, actionRouteSource, historyRouteSource, bffSource, localeSource, pageSource] = await Promise.all([
    readFile(actions, "utf8"),
    readFile(actionRoute, "utf8"),
    readFile(historyRoute, "utf8"),
    readFile(bff, "utf8"),
    readFile(locale, "utf8"),
    readFile(page, "utf8"),
  ]);
  assert.match(actionSource, /allowed\.review && !latestReview/);
  assert.match(actionSource, /allowed\.escalate && latestReview\?\.outcome === "upheld" && !escalation/);
  assert.match(actionSource, /allowed\.decide && escalation && !final/);
  assert.match(actionSource, /allowed\.release && final/);
  assert.match(actionSource, /const final = actions\.find\(\(item\) => item\.action === "decision" && item\.isFinal\)/);
  assert.match(actionSource, /useState<"" \| "upheld" \| "overturned">\(""\)/);
  assert.match(actionSource, /required\s+value=\{outcome\}[\s\S]*?<option disabled value="">\{copy\.selectOutcome\}<\/option>/);
  assert.match(actionSource, /evidenceRequired && \(selectedEvidence\.length === 0 \|\| !outcome\)/);
  assert.match(
    actionSource,
    /dependentInspectionRef = \{[\s\S]*?recordType: "inspection-request"[\s\S]*?recordId: child\.recordId[\s\S]*?businessVersion: child\.businessVersion/,
  );
  assert.match(actionRouteSource, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(actionRouteSource, /Idempotency-Key/);
  assert.match(actionRouteSource, /recordSiteGradeDisputeAction\(handle/);
  assert.match(historyRouteSource, /siteGradeDisputeActionHistory\(handle/);
  assert.match(bffSource, /commands:\$\{value\.action\}/);
  assert.match(pageSource, /context\.allowedActions/);
  for (const text of [
    "Resident Engineer decision",
    "Contractor escalation",
    "Owner final decision",
    "Release dependent inspection",
  ])
    assert.ok(localeSource.includes(text));
  for (const text of ["قرار المهندس المقيم", "تصعيد المقاول", "القرار النهائي للمالك", "إذن استئناف الفحص التابع"])
    assert.ok(localeSource.includes(text));
  assert.ok(localeSource.includes('selectOutcome: "Choose an outcome"'));
  assert.ok(localeSource.includes('selectOutcome: "اختر نتيجة"'));
  assert.match(pageSource, /siteGradeDisputeActionHistory/);
  assert.match(actionSource, /setLocked\(true\)/);
  assert.match(actionSource, /disabled=\{pending\}[\s\S]*?locked \? copy\.retryAction/);
  const commandCenter = await readFile(
    new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    commandCenter,
    /"grade-dispute-decision-recorded": copy\.gradeDisputeNoticeTitle/,
  );
  assert.ok(localeSource.includes('gradeDisputeNoticeTitle: "Grade dispute decision recorded"'));
  assert.ok(localeSource.includes('gradeDisputeNoticeTitle: "تم تسجيل قرار الاعتراض على التقدير"'));
});
