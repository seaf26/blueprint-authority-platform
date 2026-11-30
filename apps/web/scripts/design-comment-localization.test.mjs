import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const localeSource = readFileSync(new URL("lib/i18n/dashboard-locale.ts", root), "utf8");
const inboxSource = readFileSync(
  new URL("app/(main)/dashboard/projects/[projectId]/design/comments/page.tsx", root),
  "utf8",
);
const detailSource = readFileSync(
  new URL("app/(main)/dashboard/projects/[projectId]/design/comments/[commentId]/page.tsx", root),
  "utf8",
);
const actionSource = readFileSync(
  new URL("app/(main)/dashboard/projects/[projectId]/design/comments/[commentId]/comment-actions.tsx", root),
  "utf8",
);

test("Design comment workspace has parallel English and Arabic copy", () => {
  assert.match(localeSource, /commentWorkspace:\s*\{[\s\S]*?inboxTitle:\s*"Design comment inbox"/);
  assert.match(localeSource, /commentWorkspace:\s*\{[\s\S]*?inboxTitle:\s*"صندوق ملاحظات التصميم"/);
  assert.match(localeSource, /"in-progress":\s*"In progress"/);
  assert.match(localeSource, /"in-progress":\s*"قيد التنفيذ"/);
  for (const key of ["inaccessible", "loadFailed", "empty", "responses", "history", "noActions", "denied", "networkFailed"]) {
    assert.match(localeSource, new RegExp(`${key}:`));
  }
});

test("inbox and detail pages use project language with account-cookie fallback", () => {
  assert.match(inboxSource, /projectDashboardLocale\(handle, projectId, locale\)/);
  assert.match(detailSource, /project\.project\.settings\.uiLocale \?\? locale/);
  for (const source of [inboxSource, detailSource]) {
    assert.match(source, /resolveDashboardLocale\(cookieStore\.get\("ba_locale"\)/);
    assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
    assert.match(source, /<bdi[^>]*dir="ltr"/);
  }
  assert.match(inboxSource, /role="status"/);
  assert.match(detailSource, /dir="auto"/);
  assert.match(actionSource, /dir="auto"/);
});

test("unknown server labels stay readable through the safe display fallback", () => {
  for (const source of [inboxSource, detailSource]) {
    assert.match(source, /function humanize\(value: string\)/);
    assert.match(source, /return value\.replaceAll\("-", " "\)\.replaceAll\("_", " "\)/);
    assert.match(source, /return map\[value\] \?\? humanize\(value\)/);
  }
  assert.match(localeSource, /classification: \{ major: "Major", minor: "Minor" \}/);
  assert.match(localeSource, /classification: \{ major: "رئيسية", minor: "ثانوية" \}/);
  assert.match(localeSource, /states:\s*\{\s*open: "Open",\s*"in-progress": "In progress",\s*resolved: "Resolved",\s*closed: "Closed",\s*disputed: "Disputed",\s*"on-hold": "On hold",?\s*\}/);
  assert.match(localeSource, /states:\s*\{\s*open: "مفتوحة",\s*"in-progress": "قيد التنفيذ",\s*resolved: "تمت المعالجة",\s*closed: "مغلقة",\s*disputed: "متنازع عليها",\s*"on-hold": "معلقة",?\s*\}/);
  assert.match(inboxSource, /localizedValue\(copy\.classification, comment\.classification\)/);
  assert.match(inboxSource, /localizedValue\(copy\.states, comment\.state\)/);
  assert.match(detailSource, /localizedValue\(copy\.classification, comment\.classification\)/);
  assert.match(detailSource, /localizedValue\(copy\.states, comment\.state\)/);
  assert.match(inboxSource, /localizedValue\(copy\.disciplines, comment\.discipline\)/);
  assert.match(inboxSource, /localizedValue\(copy\.viewerSides, comment\.viewerSide\)/);
  assert.match(localeSource, /viewerSides: \{ engineer: "Consultant engineer", reviewer: "Owner reviewer" \}/);
  assert.match(localeSource, /viewerSides: \{ engineer: "مهندس الاستشاري", reviewer: "مراجع المالك" \}/);
  assert.match(detailSource, /copy\.transitions\[transition as keyof typeof copy\.transitions\] \?\? humanize\(transition\)/);
  assert.match(detailSource, /localizedValue\(copy\.states, event\.toState\)/);
  assert.match(localeSource, /transitions:\s*\{[\s\S]*?raised: "Raised"[\s\S]*?respond: "Response submitted"[\s\S]*?resolve: "Resolved"[\s\S]*?close: "Closed"[\s\S]*?dispute: "Disputed"/);
  assert.match(localeSource, /transitions:\s*\{[\s\S]*?raised: "تم تسجيلها"[\s\S]*?respond: "تم إرسال الرد"[\s\S]*?resolve: "تمت المعالجة"[\s\S]*?close: "تم الإغلاق"[\s\S]*?dispute: "تم الاعتراض"/);
});

test("recorded Design comment times use explicit locale formatting", () => {
  assert.match(detailSource, /new Intl\.DateTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(detailSource, /dateStyle:\s*"medium"/);
  assert.match(detailSource, /timeStyle:\s*"short"/);
  assert.match(detailSource, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(detailSource, /const projectLabel = project\.status === "ready" \? project\.project\.label : "—"/);
  assert.match(detailSource, /\{copy\.project\} <bdi dir="auto">\{projectLabel\}<\/bdi>/);
  assert.doesNotMatch(detailSource, /\{copy\.project\} <bdi dir="ltr">\{projectId\}<\/bdi>/);
  assert.match(detailSource, /project\.project\.settings\.timezone/);
  assert.match(detailSource, /formatDateTime\(response\.recordedAt, locale, timeZone\)/);
  assert.match(detailSource, /formatDateTime\(event\.occurredAt, locale, timeZone\)/);
});

test("comment audit history displays the recorded account for each author and transition", () => {
  assert.match(detailSource, /\{copy\.raisedBy\} <bdi dir="ltr">\{comment\.authorCustomerAccountId\}<\/bdi>/);
  assert.match(detailSource, /\{copy\.responseBy\} <bdi dir="ltr">\{response\.authorCustomerAccountId\}<\/bdi>/);
  assert.match(detailSource, /\{copy\.historyActor\} <bdi dir="ltr">\{event\.actorCustomerAccountId\}<\/bdi>/);
  assert.match(localeSource, /raisedBy: "Raised by account"[\s\S]*?responseBy: "Response recorded by account"[\s\S]*?historyActor: "Change recorded by account"/);
  assert.match(localeSource, /raisedBy: "الحساب الذي سجل الملاحظة"[\s\S]*?responseBy: "حساب مسجل الرد"[\s\S]*?historyActor: "الحساب الذي سجل التغيير"/);
});

test("comment responses link to the exact correcting revision preview", () => {
  assert.match(detailSource, /copy\.openCorrectingRevisionPreview/);
  assert.match(detailSource, /href=\{`\/dashboard\/projects\/\$\{encodeURIComponent\(projectId\)\}\/design\/drawings\/\$\{encodeURIComponent\(comment\.drawingId\)\}\/revisions#revision-\$\{encodeURIComponent\(response\.correctingRevisionId\)\}`\}/);
  assert.match(detailSource, /target="_blank"/);
  assert.match(detailSource, /rel="noreferrer"/);
  assert.match(localeSource, /openCorrectingRevisionPreview: "Go to exact revision preview"/);
  assert.match(localeSource, /openCorrectingRevisionPreview: "الانتقال إلى معاينة المراجعة المحددة"/);
});

test("action localization leaves the scoped request contract and permission gate in place", () => {
  assert.match(detailSource, /copy=\{copy\}/);
  assert.match(actionSource, /props\.copy\.actionLabels\[action\]/);
  assert.match(actionSource, /props\.copy\.denied/);
  assert.match(actionSource, /credentials:\s*"same-origin"/);
  assert.match(actionSource, /"X-CSRF-Token":\s*csrf/);
  assert.match(actionSource, /actions\.has\(actionName\(action\)\)/);
  assert.match(actionSource, /return `design\.comment\.\$\{action\}` as DesignCommentAction/);
  assert.match(actionSource, /const expectedRecordVersion = reusableReceipt\?\.expectedRecordVersion \?\? props\.recordVersion/);
  assert.match(actionSource, /const expectedBusinessVersion = reusableReceipt\?\.expectedBusinessVersion \?\? props\.businessVersion/);
  assert.match(actionSource, /expected_record_version:\s*expectedRecordVersion/);
  assert.match(actionSource, /expected_business_version:\s*expectedBusinessVersion/);
  assert.match(actionSource, /body\.text = text/);
  assert.match(actionSource, /body\.correcting_revision_id = correctingRevisionId \|\| null/);
  assert.match(actionSource, /body\.file_version_ids = \[props\.resolveFileVersionId\]/);
  assert.match(actionSource, /body\.explanation = explanation/);
  assert.match(actionSource, /useUnsavedDashboardNavigation\(props\.copy\.leaveUnsavedConfirm\)/);
  assert.match(actionSource, /markDirty\(`design-comment-\$\{props\.commentId\}-\$\{action\}`\)/);
  assert.match(actionSource, /clearDirty\(`design-comment-\$\{props\.commentId\}-\$\{action\}`\)/);
  assert.match(actionSource, /props\.copy\.unsavedChanges/);
  assert.match(localeSource, /unsavedChanges: "This comment response or dispute has unsaved changes\."/);
  assert.match(localeSource, /unsavedChanges: "توجد تغييرات غير محفوظة في رد الملاحظة أو الاعتراض عليها\."/);
  assert.match(actionSource, /revision\.revisionCode\} \u00b7 v\{new Intl\.NumberFormat\(props\.locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(revision\.businessVersion\)\}/);
  assert.doesNotMatch(actionSource, /\{revision\.revisionCode\} · \{revision\.revisionId\}/);
});

test("uncertain comment actions preserve only hashed retry identity and exact versions for the tab", () => {
  assert.match(actionSource, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(actionSource, /sessionStorage\.setItem\(key, commandId\)/);
  assert.match(actionSource, /sessionStorage\.getItem\(key\)/);
  assert.match(actionSource, /return `\$\{prefix\}:\$\{recordVersion\}:\$\{businessVersion\}:\$\{fingerprint\}`/);
  assert.match(actionSource, /reusableReceipt\?\.expectedRecordVersion/);
  assert.match(actionSource, /reusableReceipt\?\.expectedBusinessVersion/);
  assert.match(actionSource, /expected_record_version:\s*expectedRecordVersion/);
  assert.match(actionSource, /expected_business_version:\s*expectedBusinessVersion/);
  assert.match(actionSource, /clearCommandReceipt\(retryKey\)/);
  assert.match(actionSource, /if \(result\?\.status === "submitted"\) \{[\s\S]*?clearCommandReceipt\(retryKey\)/);
  assert.doesNotMatch(actionSource, /sessionStorage\.setItem\([^\n]*(text|explanation|correctingRevisionId|JSON\.stringify)/);
});
