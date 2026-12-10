import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { localizeSystemNoticeTitle } from "../src/app/(main)/dashboard/site/site-notification-title-model.mjs";

const source = new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url);
const sitePage = new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url);
const escalationView = new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-escalations.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Site notification titles localize only coded system notices and preserve authored text direction", async () => {
  const [page, messages, workspacePage, escalationPage] = await Promise.all([
    readFile(source, "utf8"), readFile(locale, "utf8"), readFile(sitePage, "utf8"), readFile(escalationView, "utf8"),
  ]);

  assert.match(page, /const systemNoticeTitles: Record<string, string> = \{/);
  assert.match(page, /"grade-dispute-decision-recorded": copy\.gradeDisputeNoticeTitle/);
  assert.match(page, /"grade-d-ncr-recorded": copy\.gradeDNcrNoticeTitle/);
  assert.match(page, /"grade-d-ncr-response-submitted": copy\.gradeDNcrResponseNoticeTitle/);
  assert.match(page, /"grade-d-ncr-closed": copy\.gradeDNcrClosedNoticeTitle/);
  assert.match(page, /"grade-d-ncr-instructions-ready": copy\.gradeDNcrInstructionsNoticeTitle/);
  assert.match(page, /"manual-ncr-response-submitted": copy\.manualNcrResponseNoticeTitle/);
  assert.match(page, /"manual-ncr-response-reviewed": copy\.manualNcrResponseReviewedNoticeTitle/);
  assert.match(page, /"rfi-response-issued": copy\.rfiResponseNoticeTitle/);
  assert.match(page, /"meeting-action-completed": copy\.meetingActionCompletedNoticeTitle/);
  assert.match(page, /"shop-drawing-third-rejection-escalation": copy\.shopDrawingThirdRejectionEscalationTitle/);
  assert.match(page, /localizeSystemNoticeTitle\(notification\.title, notification\.systemNoticeCode, systemNoticeTitles\)/);
  assert.match(page, /<bdi dir="auto">/);
  assert.match(messages, /gradeDNcrNoticeTitle: "A Grade D NCR was recorded\."/);
  assert.match(messages, /gradeDNcrNoticeTitle: "تم تسجيل حالة عدم مطابقة بدرجة د\."/);
  assert.match(messages, /rfiResponseNoticeTitle: "A response was issued for your Site RFI\."/);
  assert.match(messages, /rfiResponseNoticeTitle: "تم إصدار رد على طلب المعلومات الخاص بالموقع\."/);
  assert.match(messages, /meetingActionCompletedNoticeTitle: "A meeting action was completed\."/);
  assert.match(messages, /meetingActionCompletedNoticeTitle: "تم إكمال إجراء اجتماع\."/);
  assert.match(messages, /manualNcrResponseReviewedNoticeTitle: "The Consultant reviewed your NCR response\."/);
  assert.match(messages, /manualNcrResponseReviewedNoticeTitle: "راجع الاستشاري ردك على حالة عدم المطابقة\."/);
  assert.match(messages, /shopDrawingThirdRejectionEscalationTitle: "Third shop-drawing rejection needs review"/);
  assert.match(messages, /shopDrawingThirdRejectionEscalationTitle: "الرفض الثالث لرسمة المقاول يحتاج إلى مراجعة"/);
  assert.match(page, /notification\.category/);
  assert.match(page, /formatProjectDateTime\(notification\.occurredAt, locale, timeZone\)/);
  assert.match(page, /notification\.readAt \? copy\.notificationRead : copy\.notificationUnread/);
  assert.match(page, /href=\{notification\.targetPath\}/);
  // 10 Dec 2026 owner decision: the review queues always show, so a notification link lands on them without `section`.
  assert.match(workspacePage, /aria-labelledby="site-review-title"/);
  assert.doesNotMatch(workspacePage, /<details open=\{openReview\}/);
  assert.match(escalationPage, /site-contractor-drawing-escalations/);
  assert.match(escalationPage, /copy\.fullHistory/);
  assert.match(escalationPage, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);

  const titles = { "rfi-response-issued": "تم إصدار رد على طلب المعلومات الخاص بالموقع." };
  assert.equal(
    localizeSystemNoticeTitle("A response was issued for your Site RFI.", "rfi-response-issued", titles),
    titles["rfi-response-issued"],
  );
  assert.equal(
    localizeSystemNoticeTitle("A response was issued for your Site RFI.", null, titles),
    "A response was issued for your Site RFI.",
  );
});
