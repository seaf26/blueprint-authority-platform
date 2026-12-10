import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { formatReviewDuration } from "../src/lib/i18n/review-duration.mjs";
import { submitDesignTransmittalDraft } from "../src/server/auth/dashboard-data.mjs";
import { readDrawingRevisionPage } from "./drawing-revision-page-source.mjs";

const composerPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx", import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url);
const routePath = new URL("../src/app/api/design/projects/[projectId]/transmittals/route.ts", import.meta.url);
const reviewPagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/page.tsx", import.meta.url);
const receiptFormPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/receipt-form.tsx", import.meta.url);
const transmittalPreviewPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/transmittal-file-preview.tsx", import.meta.url);

test("Design transmittal review displays sent and received times in project locale and timezone", async () => {
  const [source, receiptForm, revisionHistoryPage, locale] = await Promise.all([
    readFile(reviewPagePath, "utf8"),
    readFile(receiptFormPath, "utf8"),
    readDrawingRevisionPage(),
    readFile(localePath, "utf8"),
  ]);
  assert.match(source, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(source, /project\.project\.settings\.timezone/);
  assert.match(source, /formatDate\(item\.sentAt, locale, timeZone\)/);
  assert.match(source, /formatDate\(item\.receivedAt, locale, timeZone\)/);
  assert.match(source, /href=\{`\/dashboard\/projects\/\$\{encodeURIComponent\(projectId\)\}\/design\/drawings\/\$\{encodeURIComponent\(revision\.drawingId\)\}\/revisions#revision-\$\{encodeURIComponent\(revision\.revisionId\)\}`\}/);
  // Links end in "#revision-<id>": the workspace opens that revision and its drawing card carries the anchor.
  assert.match(revisionHistoryPage, /<Card id=\{`revision-\$\{revision\.revisionId\}`\}/);
  assert.match(revisionHistoryPage, /\/\^#revision-\(\.\+\)\$\/\.exec\(window\.location\.hash\)/);
  assert.match(source, /\{copy\.openRevisionHistory\}/);
  assert.match(source, /formatRelativeAge\(item\.receivedAt, locale\)/);
  assert.match(source, /Intl\.RelativeTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(source, /independently from the configured review SLA/);
  assert.match(source, /item\.reviewSlaStatus === "overdue"/);
  assert.match(source, /copy\.reviewDue/);
  assert.match(source, /formatReviewDuration\(item\.reviewDueAt, locale, Date\.now\(\)\)/);
  assert.match(source, /reviewDuration \? \(/);
  assert.match(source, /reviewDuration\.dueNow\s*\? copy\.reviewDueNow/);
  assert.match(source, /reviewDuration\.lessThanMinute[\s\S]*?copy\.reviewLessThanMinuteOverdue[\s\S]*?copy\.reviewLessThanMinuteRemaining/);
  assert.match(source, /reviewDuration\.overdue \? copy\.reviewOverdueDuration : copy\.reviewTimeRemaining/);
  assert.match(source, /import \{ formatReviewDuration \} from "@\/lib\/i18n\/review-duration\.mjs"/);
  assert.match(source, /formatReviewDuration\(item\.reviewDueAt, locale, Date\.now\(\)\)/);
  assert.match(source, /reviewDuration \? \(/);
  assert.match(source, /<bdi dir="auto">/);
  assert.match(source, /<p className="text-muted-foreground mt-1 text-sm" dir="auto">\s*\{interpolate\(copy\.reviewDue/);
  assert.match(locale, /reviewSlaNotConfigured: "Review SLA not configured"/);
  assert.match(locale, /reviewWithinSla: "Within review SLA"/);
  assert.match(locale, /reviewOverdue: "Review overdue"/);
  assert.match(locale, /reviewTimeRemaining: "\{duration\} remaining"/);
  assert.match(locale, /reviewOverdueDuration: "Overdue by \{duration\}"/);
  assert.match(locale, /reviewDueNow: "Due now"/);
  assert.match(locale, /reviewLessThanMinuteRemaining: "Less than a minute remaining"/);
  assert.match(locale, /reviewLessThanMinuteOverdue: "Overdue by less than a minute"/);
  assert.match(locale, /openRevisionHistory: "Open exact revision history and review actions"/);
  assert.match(locale, /reviewSlaNotConfigured: "لم تُضبط مهلة المراجعة"/);
  assert.match(locale, /reviewWithinSla: "ضمن مهلة المراجعة"/);
  assert.match(locale, /reviewOverdue: "تجاوزت المراجعة المهلة"/);
  assert.match(locale, /reviewTimeRemaining: "متبقٍ \{duration\}"/);
  assert.match(locale, /reviewOverdueDuration: "المهلة متأخرة منذ \{duration\}"/);
  assert.match(locale, /reviewDueNow: "مستحقة الآن"/);
  assert.match(locale, /reviewLessThanMinuteRemaining: "متبقٍ أقل من دقيقة"/);
  assert.match(locale, /reviewLessThanMinuteOverdue: "متأخرة بأقل من دقيقة"/);
  assert.match(locale, /openRevisionHistory: "فتح سجل الإصدار المحدد وإجراءات مراجعته"/);
  const now = Date.parse("2026-11-12T12:00:00.000Z");
  assert.deepEqual(formatReviewDuration(new Date(now + 60_000).toISOString(), "en", now), {
    value: "1 minute", overdue: false, dueNow: false, lessThanMinute: false,
  });
  assert.deepEqual(formatReviewDuration(new Date(now - 60_000).toISOString(), "en", now), {
    value: "1 minute", overdue: true, dueNow: false, lessThanMinute: false,
  });
  assert.equal(formatReviewDuration(new Date(now + 3_599_000).toISOString(), "en", now)?.value, "59 minutes");
  assert.equal(formatReviewDuration(new Date(now + 3_600_000).toISOString(), "en", now)?.value, "1 hour");
  assert.equal(formatReviewDuration(new Date(now + 3_601_000).toISOString(), "en", now)?.value, "1 hour");
  assert.equal(formatReviewDuration(new Date(now + 86_399_000).toISOString(), "en", now)?.value, "23 hours");
  assert.equal(formatReviewDuration(new Date(now + 86_400_000).toISOString(), "en", now)?.value, "1 day");
  assert.equal(formatReviewDuration(new Date(now + 86_401_000).toISOString(), "en", now)?.value, "1 day");
  assert.equal(formatReviewDuration("2026-11-12T13:00:01.000Z", "en", now)?.value, "1 hour");
  assert.equal(formatReviewDuration("2026-11-13T12:00:01.000Z", "en", now)?.value, "1 day");
  assert.deepEqual(formatReviewDuration("2026-11-12T12:00:00.000Z", "en", now), {
    value: "", overdue: false, dueNow: true, lessThanMinute: false,
  });
  for (const seconds of [1, 59]) {
    assert.deepEqual(formatReviewDuration(new Date(now + seconds * 1000).toISOString(), "en", now), {
      value: "", overdue: false, dueNow: false, lessThanMinute: true,
    });
  }
  for (const seconds of [1, 59]) {
    assert.deepEqual(formatReviewDuration(new Date(now - seconds * 1000).toISOString(), "en", now), {
      value: "", overdue: true, dueNow: false, lessThanMinute: true,
    });
  }
  assert.equal(formatReviewDuration(null, "en", now), null);
  assert.match(source, /copy\.disciplines\[revision\.discipline as keyof typeof copy\.disciplines\] \?\? revision\.discipline/);
  assert.match(source, /ReceiptForm[^>]*timeZone=\{timeZone\}/);
  assert.match(receiptForm, /copy\.disciplines\[revision\.discipline as DesignDiscipline\] \?\? revision\.discipline/);
  assert.doesNotMatch(source, /revision\.discipline\.replaceAll/);
  assert.doesNotMatch(receiptForm, /revision\.discipline\.replaceAll/);
  assert.match(receiptForm, /formatDate\(item\.sentAt, locale, timeZone\)/);
  assert.match(receiptForm, /<TransmittalFilePreview[^>]*transmittalId=\{item\.transmittalId\}[^>]*fileVersionId=\{revision\.fileVersionId\}/);
  assert.match(receiptForm, /item\.coverLetterFileVersionId \? \([\s\S]*?<TransmittalFilePreview[^>]*fileVersionId=\{item\.coverLetterFileVersionId\}/);
});

test("exact transmittal preview distinguishes current access denial from a temporary failure", async () => {
  const [preview, locale] = await Promise.all([
    readFile(transmittalPreviewPath, "utf8"),
    readFile(localePath, "utf8"),
  ]);
  assert.match(preview, /\[401, 403, 404\]\.includes\(response\.status\)[\s\S]*?status: "access-changed"/);
  assert.match(preview, /preview\.status === "access-changed"[\s\S]*?copy\.previewAccessChanged/);
  assert.match(preview, /status: "error"[\s\S]*?copy\.previewFailed/);
  assert.match(locale, /previewAccessChanged: "This exact package file is no longer available to your current access\./);
  assert.match(locale, /previewAccessChanged: "لم يعد ملف هذه الحزمة المحددة متاحًا ضمن صلاحيتك الحالية\./);
  assert.match(preview, /const url = `\/api\/design\/projects\/\$\{encodeURIComponent\(projectId\)\}\/transmittals\/\$\{encodeURIComponent\(transmittalId\)\}\/files\/\$\{encodeURIComponent\(fileVersionId\)\}\/content`/);
});

test("Owner transmittal receipt reviewer assignments remain guarded until receipt is confirmed", async () => {
  const [receiptForm, locale] = await Promise.all([readFile(receiptFormPath, "utf8"), readFile(localePath, "utf8")]);
  assert.match(receiptForm, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedReceiptAssignment\)/);
  assert.match(receiptForm, /markDirty\(`design-transmittal-receipt:\$\{transmittalId\}`\)/);
  assert.match(receiptForm, /clearDirty\(`design-transmittal-receipt:\$\{item\.transmittalId\}`\)/);
  assert.match(receiptForm, /hasUnsavedChanges[\s\S]*?copy\.unsavedReceiptAssignment/);
  assert.match(receiptForm, /commandIds\.current\[transmittalId\] = ""/);
  assert.match(locale, /Leave this page and discard unsubmitted transmittal reviewer assignments\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة والتخلص من تعيينات مراجعي الإرسال المستندي غير المسجلة؟/);
});

test("transmittal revision choices localize Design enum labels and preserve revision-code direction", async () => {
  const [composer, locale, page] = await Promise.all([
    readFile(composerPath, "utf8"),
    readFile(localePath, "utf8"),
    readFile(pagePath, "utf8"),
  ]);

  assert.match(composer, /copy\.revisionStatuses\[revision\.status as keyof typeof copy\.revisionStatuses\] \?\? revision\.status/);
  assert.match(composer, /copy\.disciplines\[revision\.discipline as keyof typeof copy\.disciplines\] \?\? revision\.discipline/);
  assert.match(composer, /<span dir="auto">\{revision\.drawingNumber\}<\/span>/);
  assert.match(composer, /<span dir="auto">\{revision\.drawingTitle\}<\/span>/);
  assert.match(composer, /<bdi dir="ltr">\{revision\.revisionCode\}<\/bdi>/);
  assert.match(composer, /<DesignRevisionEvidencePreview[\s\S]*?drawingId=\{revision\.drawingId\}[\s\S]*?revisionId=\{revision\.revisionId\}/);
  assert.match(composer, /previewCopy: \(typeof dashboardMessages\)\[DashboardLocale\]\["workspace"\]\["design"\]\["revisionHistory"\]/);
  assert.match(page, /drawingId: drawing\.id/);
  assert.match(page, /previewCopy=\{dashboardMessages\[locale\]\.workspace\.design\.revisionHistory\}/);
  assert.match(page, /<PageFrame locale={locale}>/);
  assert.match(page, /const copy = dashboardMessages\[locale\]\.workspace\.design\.transmittalComposer;/);
  assert.match(page, /<TransmittalComposer[^>]*locale=\{locale\}[^>]*copy=\{copy\}/);
  assert.match(composer, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(composer, /markDirty\(guardKey\)/);
  assert.match(composer, /clearDirty\(guardKey\)/);
  assert.match(composer, /copy\.unsavedChanges/);
  assert.match(locale, /unsavedChanges: "You have unsaved transmittal selections or an unattached cover letter\."/);
  assert.match(locale, /unsavedChanges: "لديك اختيارات إرسال مستندي غير محفوظة أو خطاب تغطية لم يُرفق بعد\."/);

  const composerCopies = locale.match(/transmittalComposer: \{[\s\S]*?revisionStatuses: \{[\s\S]*?\n\s+\},\n\s+\},/g) ?? [];
  assert.equal(composerCopies.length, 2);
  assert.match(composerCopies[0], /disciplines:\s*\{\s*architectural: "Architectural",\s*structural: "Structural",\s*mep: "MEP",\s*"low-current": "Low Current",\s*civil: "Civil",\s*\}/);
  assert.match(composerCopies[1], /disciplines:\s*\{\s*architectural: "معماري",\s*structural: "إنشائي",\s*mep: "كهروميكانيكي",\s*"low-current": "تيار خفيف",\s*civil: "مدني",\s*\}/);
  for (const [english, arabic] of [
    [/awaiting_evidence: "Awaiting evidence"/, /awaiting_evidence: "بانتظار الإثبات"/],
    [/draft: "Draft"/, /draft: "مسودة"/],
    [/submitted: "Submitted for review"/, /submitted: "مرسلة للمراجعة"/],
    [/"pending-ceo-approval": "Pending CEO approval"/, /"pending-ceo-approval": "بانتظار قرار الرئيس التنفيذي"/],
    [/approved: "Approved"/, /approved: "معتمدة"/],
    [/rejected: "Rejected"/, /rejected: "مرفوضة"/],
    [/frozen: "Frozen"/, /frozen: "مجمّدة"/],
  ]) {
    assert.match(composerCopies[0], english);
    assert.match(composerCopies[1], arabic);
  }
});

test("transmittal confirmations use localized in-app controls without changing the submitted revision set", async () => {
  const [composer, locale] = await Promise.all([readFile(composerPath, "utf8"), readFile(localePath, "utf8")]);

  assert.match(composer, /<DialogContent lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\} showCloseButton=\{false\}>/);
  assert.match(composer, /confirmationAction === "issue" \? copy\.issueConfirm : copy\.createConfirm/);
  assert.match(composer, /createDraft\(true\)/);
  assert.match(composer, /issueTransmittal\(true\)/);
  assert.match(composer, /included_revision_ids: selectedRevisionIds/);
  assert.doesNotMatch(composer, /window\.confirm/);
  assert.match(locale, /confirmationTitle: "Confirm transmittal action"/);
  assert.match(locale, /confirmationTitle: "تأكيد إجراء الإرسال المستندي"/);
});

test("transmittal draft replay restores the already-created draft", async () => {
  const projectId = "00000000-0000-4000-8000-000000000101";
  const commandId = "00000000-0000-4000-8000-000000000102";
  const revisionId = "00000000-0000-4000-8000-000000000103";
  const transmittalId = "00000000-0000-4000-8000-000000000104";
  let requestCount = 0;

  const result = await submitDesignTransmittalDraft(
    "opaque-session",
    {
      getSessionCredentials: async () => ({
        access_token: "server-access-token",
        refresh_token: "server-refresh-token",
        access_token_id: "token-id",
        access_token_expires_at: "2030-01-01T00:00:00.000Z",
        refresh_token_expires_at: null,
        expires_in: 300,
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestCreate: async (accessToken, input) => {
        requestCount += 1;
        assert.equal(accessToken, "server-access-token");
        assert.deepEqual(input, { projectId, commandId, includedRevisionIds: [revisionId] });
        return new Response(JSON.stringify({
          data: {
            id: transmittalId,
            project_id: projectId,
            status: "draft",
            included_revision_ids: [revisionId],
            cover_letter_file_version_id: null,
            record_version: 1,
          },
        }), { status: 200 });
      },
    },
    { projectId, commandId, includedRevisionIds: [revisionId] },
  );

  assert.deepEqual(result, {
    status: "replayed",
    transmittalId,
    revisionIds: [revisionId],
    coverLetterFileVersionId: null,
    recordVersion: 1,
  });
  assert.equal(requestCount, 1);

  const [composer, route] = await Promise.all([readFile(composerPath, "utf8"), readFile(routePath, "utf8")]);
  assert.match(composer, /result\?\.status === "created" \|\| result\?\.status === "replayed"/);
  assert.match(composer, /copy\.draftRestored/);
  assert.match(route, /replayed: 200/);
});
