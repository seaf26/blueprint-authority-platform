import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);

test("consultant penalty candidate page is localized, read-only, and linked from active contracts", async () => {
  const [page, loading, locale, overview, programme] = await Promise.all([
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/page.tsx", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/loading.tsx", root), "utf8"),
    readFile(new URL("lib/i18n/dashboard-locale.ts", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/page.tsx", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-workspace.tsx", root), "utf8"),
  ]);

  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /timeZone,/);
  assert.match(page, /Intl\.DateTimeFormat/);
  assert.match(loading, /role="status"/);
  assert.match(loading, /motion-reduce:animate-none/);
  assert.match(page, /pending-review/);
  assert.match(page, /awaitingRules/);
  assert.match(page, /elapsed_hours_at_breach/);
  assert.match(page, /verified_outage_hours/);
  assert.match(page, /response_grade/);
  assert.match(locale, /responseGrade: "Recorded grade"/);
  assert.match(locale, /responseGrade: "الدرجة المسجلة"/);
  assert.match(page, /response_at/);
  assert.match(page, /elapsed_hours_until_response/);
  assert.match(page, /consultantSlaPenaltyCandidates\(handle, contractId, page\)/);
  assert.match(page, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(result\.page\)/);
  assert.match(page, /ncrResponseDeadlineCandidates\(handle, contractId, ncrPage\)/);
  assert.match(page, /copy\.ncrElapsed\} value=\{formatNumber\(item\.elapsed_seconds_after_deadline, locale\)\}/);
  assert.match(locale, /ncrElapsed: "Seconds after deadline"/);
  assert.match(locale, /ncrElapsed: "الثواني بعد الموعد النهائي"/);
  assert.match(locale, /elapsedAtBreach: "Elapsed at breach \(hours\)"/);
  assert.match(locale, /elapsedAtBreach: "المدة المنقضية عند المخالفة \(ساعات\)"/);
  assert.match(locale, /outageExtension: "Verified outage extension \(hours\)"/);
  assert.match(locale, /outageExtension: "تمديد التوقف المعتمد \(ساعات\)"/);
  assert.match(page, /SiteEvidencePreview/);
  assert.match(page, /\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/penalty-rules\/\$\{encodeURIComponent\(item\.penalty_rules_ref\.fileVersionId\)\}\/content/);
  assert.match(page, /\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/penalty-rules\/\$\{encodeURIComponent\(item\.issued_penalty_rules_ref\.fileVersionId\)\}\/content/);
  assert.doesNotMatch(page, /projectDocuments\(|documentsByFileVersion/);
  assert.match(page, /first_response_submitted_at/);
  assert.match(page, /ncrTitle/);
  assert.match(page, /copy\.ncrLabel/);
  assert.match(locale, /ncrLabel: "NCR"/);
  assert.match(locale, /ncrLabel: "حالة عدم مطابقة"/);
  assert.match(page, /deadline_revisions/);
  assert.match(page, /response_history/);
  assert.match(page, /ncrDeadlineHistory/);
  assert.match(page, /ncrEffectiveDeadline/);
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /dashboardMessages\[locale\]\.workspace\.penaltyCandidates/);
  assert.match(page, /projectDashboardLocale\(/);
  assert.match(page, /projectDashboardLocale\(\s*cookieStore\.get\(SESSION_COOKIE\)/);
  assert.doesNotMatch(page, /formAction|<form|amount|currency|deduction|approve|settle/i);
  assert.match(locale, /title: "Penalty source candidates"/);
  assert.match(locale, /title: "مصادر الجزاءات المرشحة"/);
  assert.match(locale, /ncrDeadlineHistory: "تغييرات الموعد المعتمدة"/);
  assert.match(locale, /Elapsed after adjusted deadline \(hours\)/);
  assert.match(locale, /الوقت المنقضي بعد الموعد المعدل/);
  assert.match(page, /milestoneDateVarianceSources\(handle, contractId, milestonePage\)/);
  assert.match(page, /item\.planned_end/);
  assert.match(page, /item\.reported_actual_end/);
  assert.match(page, /item\.week_ending/);
  assert.match(page, /copy\.milestoneNoLiability/);
  assert.match(page, /copy\.openSourceReport/);
  assert.match(page, /programme#weekly-report-/);
  assert.match(page, /copy\.openNcrRecord/);
  assert.match(page, /dashboard\/site\?projectId=.*section=review#site-ncr-/);
  assert.match(programme, /id=\{`weekly-report-\$\{report\.report_id\}`\}/);
  assert.match(locale, /a later correction may supersede it/);
  assert.match(locale, /قد يحل تقرير تصحيحي لاحق محله/);
  assert.match(locale, /openSourceReport: "Open source report"/);
  assert.match(locale, /openSourceReport: "فتح التقرير المصدر"/);
  assert.match(locale, /openNcrRecord: "Open NCR in Site workspace"/);
  assert.match(locale, /openNcrRecord: "فتح حالة عدم المطابقة في الموقع"/);
  assert.match(locale, /milestoneTitle: "Reported milestone date variances"/);
  assert.match(locale, /milestoneTitle: "فروقات تواريخ إنجاز المعالم المبلّغ عنها"/);
  assert.match(overview, /\/penalty-candidates/);
});
