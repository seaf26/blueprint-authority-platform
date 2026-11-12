import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const singleRoute = new URL("../src/app/api/projects/[projectId]/notifications/[notificationId]/commands:read/route.ts", import.meta.url);
const allRoute = new URL("../src/app/api/projects/[projectId]/notifications/commands:read-all/route.ts", import.meta.url);
const panel = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/project-notifications-panel.tsx", import.meta.url);
const programmePanel = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-notifications.tsx", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const programmeCopy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-copy.ts", import.meta.url);

test("project notification commands enforce same-origin CSRF and use exact project-scoped paths", async () => {
  const [single, all] = await Promise.all([readFile(singleRoute, "utf8"), readFile(allRoute, "utf8")]);
  for (const route of [single, all]) {
    assert.match(route, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
    assert.match(route, /Object\.keys\(body\)\.length !== 0/);
    assert.match(route, /Cache-Control.*private, no-store/);
  }
  assert.match(single, /markProjectNotificationRead\(handle, projectId, notificationId\)/);
  assert.match(all, /markAllProjectNotificationsRead\(handle, projectId\)/);
});

test("Design notification read actions wait for confirmed results and include English and Arabic labels", async () => {
  const [panelSource, bffSource, localeSource] = await Promise.all([readFile(panel, "utf8"), readFile(bff, "utf8"), readFile(locale, "utf8")]);
  assert.match(panelSource, /X-CSRF-Token/);
  assert.match(panelSource, /if \(!response\.ok[^]*setFailed\(true\)/);
  assert.match(panelSource, /router\.refresh\(\)/);
  assert.match(bffSource, /design-concept-approved/);
  assert.match(bffSource, /design-concept-returned-for-revision/);
  assert.match(bffSource, /design-comment-assigned/);
  assert.match(bffSource, /design-comment-ready-for-review/);
  assert.match(bffSource, /design-comment-returned/);
  assert.match(localeSource, /markAllNotificationsRead: "Mark all read"/);
  assert.match(localeSource, /markAllNotificationsRead: "تعليم الكل كمقروء"/);
  assert.match(localeSource, /conceptReturnedNotice: "Your Architectural concept was returned for revision\."/);
  assert.match(localeSource, /conceptReturnedNotice: "أُعيد المفهوم المعماري الذي قدمته للمراجعة والتعديل\."/);
  assert.match(localeSource, /commentAssignedNotice: "A Design comment was assigned to you\."/);
  assert.match(localeSource, /commentAssignedNotice: "تم إسناد تعليق تصميم إليك\."/);
  assert.match(localeSource, /commentReadyForReviewNotice: "A Consultant correction is ready for your review\."/);
  assert.match(localeSource, /commentReadyForReviewNotice: "تصحيح الاستشاري جاهز لمراجعتك\."/);
  assert.match(localeSource, /commentReturnedNotice: "The comment was returned to you for further response\."/);
  assert.match(localeSource, /commentReturnedNotice: "أُعيد التعليق إليك لاستكمال الرد\."/);
  assert.match(localeSource, /notificationReadFailed:/);
});

test("Contract programme notification inbox can mark all read in English and Arabic", async () => {
  const [panelSource, copySource] = await Promise.all([readFile(programmePanel, "utf8"), readFile(programmeCopy, "utf8")]);
  assert.match(panelSource, /notifications\/commands:read-all/);
  assert.match(panelSource, /X-CSRF-Token/);
  assert.match(panelSource, /if \(!response\.ok[^]*setFailed\(true\)/);
  assert.match(panelSource, /router\.refresh\(\)/);
  assert.match(panelSource, /items\.some\(\(item\) => item\.readAt === null\)/);
  assert.match(copySource, /markAllRead: "Mark all read"/);
  assert.match(copySource, /markAllRead: "تعليم الكل كمقروء"/);
});
