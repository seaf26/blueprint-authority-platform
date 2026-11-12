import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componentPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/decision-controls.tsx", import.meta.url);
const pagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", import.meta.url);
const registerPagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url);
const reviewPagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/page.tsx", import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Design revision decisions use localized copy and keep the existing command contract", async () => {
  const [component, page, registerPage, reviewPage, locale] = await Promise.all([
    readFile(componentPath, "utf8"),
    readFile(pagePath, "utf8"),
    readFile(registerPagePath, "utf8"),
    readFile(reviewPagePath, "utf8"),
    readFile(localePath, "utf8"),
  ]);

  assert.match(page, /copy=\{copy\.decisionControls\}/);
  assert.match(component, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(component, /markDirty\(dirtyKey\)/);
  assert.match(component, /clearDirty\(dirtyKey\)/);
  assert.match(component, /copy\.unsavedChanges/);
  assert.match(locale, /unsavedChanges: "The rejection reason has unsaved changes\."/);
  assert.match(locale, /unsavedChanges: "يوجد سبب رفض غير محفوظ\."/);
  assert.match(page, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(page, /project\.project\.settings\.timezone/);
  assert.match(page, /function RevisionListContent\([\s\S]*?timeZone,[\s\S]*?formatDateTime/);
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /title: `\$\{copy\.title\} \| Blueprint Authority`/);
  assert.match(registerPage, /workspace\.design;/);
  assert.match(reviewPage, /workspace\.design\.transmittalReviewPage/);
  assert.match(registerPage, /export async function generateMetadata/);
  assert.match(reviewPage, /export async function generateMetadata/);
  for (const key of [
    "confirmSignoff",
    "confirmApprove",
    "confirmReject",
    "signoffButton",
    "signoffHelper",
    "ownerHelper",
    "rejectionReason",
    "rejectionPlaceholder",
    "unavailable",
    "networkError",
    "noAction",
  ]) {
    assert.match(component, new RegExp(`copy\\.${key}`));
    assert.match(locale, new RegExp(`${key}:`));
  }
  assert.match(locale, /تسجيل الاعتماد الفني/);
  assert.match(locale, /تم تسجيل موافقة الرئيس التنفيذي/);
  assert.match(component, /dir="auto"/);
  assert.match(component, /command_id: commandId/);
  assert.match(component, /concurrency_version: revision\.recordVersion/);
  assert.match(component, /encodeURIComponent\(projectId\)/);
  assert.doesNotMatch(component, /Record technical sign-off|CEO approval recorded|Rejection reason/);
});
