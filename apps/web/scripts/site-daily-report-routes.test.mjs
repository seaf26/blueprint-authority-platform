import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const submitRoute = new URL("../src/app/api/contracts/[contractId]/daily-reports/submit/route.ts", import.meta.url);
const photoRoute = new URL(
  "../src/app/api/contracts/[contractId]/daily-reports/[reportId]/photos/route.ts",
  import.meta.url,
);
const readRoute = new URL("../src/app/api/contracts/[contractId]/daily-reports/[reportId]/route.ts", import.meta.url);
const draftsRoute = new URL("../src/app/api/contracts/[contractId]/daily-reports/drafts/route.ts", import.meta.url);
const reviseRoute = new URL(
  "../src/app/api/contracts/[contractId]/daily-reports/[reportId]/revise/route.ts",
  import.meta.url,
);
const form = new URL("../src/app/(main)/dashboard/site/daily-progress-report-form.tsx", import.meta.url);
const page = new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("daily-report submission BFF requires CSRF, exact report facts, and no browser authority fields", async () => {
  const source = await readFile(submitRoute, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /submitDailyProgressReport\(handle, \{/);
  assert.match(source, /photoFileVersionIds/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("daily-report photo upload admits one file and a business version only with a session-bound contract and report ID", async () => {
  const source = await readFile(photoRoute, "utf8");
  assert.match(source, /businessVersion/);
  assert.match(
    source,
    /uploadDailyProgressReportPhoto\(handle, \{\s+contractId,\s+reportId,\s+commandId,\s+businessVersion,\s+file,\s+\}\)/,
  );
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
});

test("daily-report read conceals malformed or out-of-scope report requests and is private", async () => {
  const source = await readFile(readRoute, "utf8");
  assert.match(source, /\[contractId, reportId, projectId\]\.every\(\(value\) => UUID\.test\(value\)\)/);
  assert.match(source, /status: "inaccessible" }, \{ status: 404 \}/);
  assert.match(source, /Cache-Control.*private, no-store/);
});

test("daily-report draft listing is session-bound, concealed and no-store", async () => {
  const [route, bff, loader, apiRoutes, apiRead] = await Promise.all([
    readFile(draftsRoute, "utf8"),
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(new URL("../../api/routes/api.php", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Site/Services/ReadScopedDailyProgressReport.php", import.meta.url), "utf8"),
  ]);
  assert.match(route, /myDailyProgressReportDrafts\(handle, contractId\)/);
  assert.match(route, /denied: 404,[\s\S]*inaccessible: 404/);
  assert.match(route, /result\.status === "denied" \? \{ status: "inaccessible" \}/);
  assert.match(route, /Cache-Control.*private, no-store/);
  assert.match(bff, /site\/daily-report-drafts/);
  assert.match(loader, /loadMyDailyProgressReportDrafts/);
  assert.match(loader, /item\.state !== "draft"/);
  assert.match(apiRoutes, /site\/daily-report-drafts', ListMyDailyProgressReportDraftsController::class/);
  assert.match(apiRead, /report->state === 'issued' && \$account->company_id === \$contract->ownerCompanyId/);
  assert.match(apiRead, /report->state === 'issued' && \$account->company_id !== \$contract->ownerCompanyId/);
  assert.match(apiRead, /author_customer_account_id === \$account->id/);
  assert.match(apiRead, /contractor-site-engineer/);
});

test("daily-report dashboard form sends only report facts and keeps the issued result as local history", async () => {
  const source = await readFile(form, "utf8");
  assert.match(source, /siteDailyProgressReport/);
  assert.match(source, /completedActivities/);
  assert.match(source, /ongoingActivities/);
  assert.match(source, /photoFileVersionIds/);
  assert.match(source, /daily-reports\/drafts/);
  assert.match(source, /draftLoadStatus === "loading"/);
  assert.match(source, /draftLoadStatus === "unavailable"/);
  assert.match(source, /draftLoadStatus === "ready" && drafts\.length === 0/);
  assert.match(source, /<section[^>]+aria-labelledby=\{draftsHeadingId\}/);
  assert.match(source, /if \(!active\) return;/);
  assert.match(source, /if \(active\) setDraftLoadStatus\("unavailable"\)/);
  assert.match(source, /setDraftLoadAttempt\(\(attempt\) => attempt \+ 1\)/);
  assert.match(source, /async function reopenDraft/);
  assert.match(source, /setWeather\(typeof content\.weather === "string"/);
  assert.match(source, /setPhotoFileVersionIds\(content\.photoFileVersionIds\)/);
  assert.match(source, /photoFileVersionIds\.length && !window\.confirm\(copy\.replaceDraftPhotographConfirm\)/);
  assert.match(source, /disabled=\{busy \|\| Boolean\(history\.length\) \|\| navigation\.hasUnsavedChanges\}/);
  assert.match(source, /<SiteEvidencePreview/);
  assert.match(source, /href=\{photoUrl\}/);
  assert.doesNotMatch(source, /<img[^>]+src=\{photoUrl\}/);
  assert.match(source, /copy\.draftPhotographPreview/);
  assert.match(source, /DAILY_REPORT_INCOMPLETE|missing/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("daily-report correction BFF is session and CSRF bound, with an exact reasoned opaque payload", async () => {
  const source = await readFile(reviseRoute, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /reviseDailyProgressReport\(handle, \{/);
  assert.match(source, /correctionReason/);
  assert.match(source, /denied:\s*403,[\s\S]*inaccessible:\s*404,[\s\S]*conflict:\s*409,[\s\S]*invalid:\s*422/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("daily-report dashboard uploads correction images before a stable retryable revision command", async () => {
  const source = await readFile(form, "utf8");
  assert.match(source, /correctionReason/);
  assert.match(source, /correctionPhoto/);
  assert.match(source, /correctionReportId/);
  assert.match(source, /correctionUploadCommandId/);
  assert.match(source, /correctionCommandId/);
  assert.match(source, /copy\.revise/);
  assert.match(source, /daily-reports.*revise/);
  assert.match(source, /!correctionReason\.trim\(\)/);
});

test("daily-report dashboard localizes system copy and recovers from rejected requests", async () => {
  const [formSource, pageSource, localeSource] = await Promise.all([
    readFile(form, "utf8"),
    readFile(page, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(localeSource, /siteDailyProgressReport:/);
  assert.match(localeSource, /Daily progress report/);
  assert.match(localeSource, /تقرير التقدم اليومي/);
  assert.match(localeSource, /draftsTitle: "Your saved drafts"/);
  assert.match(localeSource, /draftsTitle: "مسوداتك المحفوظة"/);
  assert.match(localeSource, /draftsLoading: "Loading saved drafts…"/);
  assert.match(localeSource, /draftsLoading: "جارٍ تحميل المسودات المحفوظة…"/);
  assert.match(localeSource, /draftsUnavailable: "Saved drafts are unavailable right now\."/);
  assert.match(localeSource, /draftsUnavailable: "المسودات المحفوظة غير متاحة الآن\."/);
  assert.match(localeSource, /noDrafts: "No saved daily report drafts\."/);
  assert.match(localeSource, /noDrafts: "لا توجد مسودات محفوظة للتقرير اليومي\."/);
  assert.match(localeSource, /replaceDraftPhotographConfirm: "Replace the saved draft photograph with this new file\?"/);
  assert.match(localeSource, /replaceDraftPhotographConfirm: "هل تريد استبدال صورة المسودة المحفوظة بهذا الملف الجديد؟"/);
  assert.match(formSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(formSource, /onChange=\{\(\) => navigation\.markDirty\("site-daily-report-draft"\)\}/);
  assert.match(formSource, /onChange=\{\(\) => navigation\.markDirty\("site-daily-report-correction"\)\}/);
  assert.match(formSource, /navigation\.clearDirty\("site-daily-report-draft"\)/);
  assert.match(formSource, /navigation\.clearDirty\("site-daily-report-correction"\)/);
  assert.match(formSource, /navigation\.hasUnsavedChanges \? \(/);
  assert.match(localeSource, /unsavedChanges: "Your daily report or correction has unsaved details or evidence\."/);
  assert.match(localeSource, /unsavedChanges: "لديك تفاصيل أو أدلة غير محفوظة في التقرير اليومي أو تصحيحه\."/);
  assert.match(localeSource, /leaveUnsavedConfirm: "Leave this page and discard the unsaved daily report or correction\?"/);
  assert.match(localeSource, /leaveUnsavedConfirm: "هل تريد مغادرة الصفحة والتخلص من التقرير اليومي أو التصحيح غير المحفوظ؟"/);
  assert.match(formSource, /\{ locale, timeZone, initialReportDate \}: \{ locale: DashboardLocale; timeZone: string; initialReportDate: string \}/);
  assert.match(formSource, /dashboardMessages\[locale\]\.siteDailyProgressReport/);
  assert.match(pageSource, /<DailyProgressReportForm locale=\{locale\} timeZone=\{timeZone\} initialReportDate=\{projectDateInputValue\(timeZone\)\} \/>/);
  assert.match(formSource, /catch \(error\) \{\s*if \(isOfflineError\(error, navigator\.onLine\)\) \{\s*await keepOnPhone\(\);\s*return;\s*\}\s*setBusy\(false\);\s*setMessage\(copy\.messages\.submitInterrupted\);/);
  assert.match(formSource, /catch \{\s*setBusy\(false\);\s*setMessage\(copy\.messages\.correctionInterrupted\);/);
  assert.match(formSource, /disabled=\{Boolean\(history\.length\) \|\| Boolean\(submitCommandId\)\}/);
  assert.match(formSource, /setSubmitCommandId\(""\);\s*const missing/);
  assert.match(
    formSource,
    /setPhoto\(event\.target\.files\?\.\[0\] \?\? null\);\s*setUploadCommandId\(""\);\s*setPhotoFileVersionIds\(\[\]\);/,
  );
  assert.match(formSource, /disabled=\{busy \|\| Boolean\(correctionCommandId\)\}/);
});
