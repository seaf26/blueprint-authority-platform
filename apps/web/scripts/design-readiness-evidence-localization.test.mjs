import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readinessPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/discipline-readiness.tsx", import.meta.url);
const uploadPath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-upload-form.tsx", import.meta.url);
const designPagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url);
const revisionsPagePath = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Design readiness and evidence upload use locale copy without changing commands", async () => {
  const [readiness, upload, designPage, revisionsPage, locale] = await Promise.all([
    readFile(readinessPath, "utf8"),
    readFile(uploadPath, "utf8"),
    readFile(designPagePath, "utf8"),
    readFile(revisionsPagePath, "utf8"),
    readFile(localePath, "utf8"),
  ]);

  assert.match(designPage, /copy=\{copy\.disciplineReadiness\}/);
  assert.match(designPage, /copy\.disciplines\[drawing\.discipline as keyof typeof copy\.disciplines\]/);
  assert.match(designPage, /copy\.drawingStatuses\[drawing\.status as keyof typeof copy\.drawingStatuses\]/);
  assert.match(revisionsPage, /copy=\{dashboardMessages\[locale\]\.workspace\.design\.revisionEvidenceUpload\}/);
  assert.match(readiness, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(upload, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  for (const key of [
    "confirmFreeze", "confirmUnfreeze", "unfreezeReasonLabel", "reasonCount", "confirmReopen", "cancel", "allReady", "missingOne", "missingOther", "blocked",
    "invalidFreeze", "changedFreeze", "deniedFreeze", "invalidUnfreeze", "deniedUnfreeze", "disciplines", "blockerStates", "drawingStatuses",
    "readinessDetails", "reasonPackageMissing", "reasonPackageNotFrozen", "reasonFreezeRecordMissing",
    "reasonFreezeConditionsBlocked", "reasonFreezeSnapshotStale", "drawingRecord", "currentRevision",
    "commentRecord", "frozenSnapshot", "currentSnapshot", "revisionRecord", "fileVersion", "businessVersion",
    "fileLabel", "chooseFile", "conflict", "uploaded", "partial", "attached", "networkUpload", "networkAttach",
  ]) {
    assert.match(locale, new RegExp(`${key}:`));
  }
  assert.match(locale, /reasonFreezeSnapshotStale: "The frozen snapshot no longer matches the current drawing register\."/);
  assert.match(locale, /reasonFreezeSnapshotStale: "لم تعد لقطة التجميد مطابقة لسجل الرسومات الحالي\."/);
  assert.match(readiness, /copy\.readinessDetails/);
  assert.match(readiness, /readinessReasonLabel\(reason\.type\)/);
  assert.match(readiness, /reason\.blockers\?\.length/);
  assert.match(readiness, /\["frozenSnapshot", "currentSnapshot"\] as const/);
  assert.match(readiness, /copy\.drawingRecord/);
  assert.match(readiness, /copy\.revisionRecord/);
  assert.match(readiness, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(readiness, /markDirty\(dirtyKey\)/);
  assert.match(readiness, /clearDirty\(dirtyKey\)/);
  assert.match(readiness, /window\.confirm\(copy\.leaveUnsavedConfirm\)/);
  assert.match(readiness, /copy\.unsavedChanges/);
  assert.match(locale, /unsavedChanges: "The discipline reopening reason has unsaved changes\."/);
  assert.match(locale, /unsavedChanges: "يوجد سبب غير محفوظ لإعادة فتح التخصص\."/);
  assert.match(locale, /تجميد الحزمة/);
  assert.match(locale, /ملف الإثبات/);
  assert.match(readiness, /record_id: recordId/);
  assert.match(readiness, /command_id: command\.commandId/);
  assert.match(readiness, /router\.refresh\(\)/);
  assert.match(upload, /upload_command_id/);
  assert.match(upload, /attach_command_id/);
  assert.match(upload, /file_version_id: partialUpload\.fileVersionId/);
  assert.doesNotMatch(readiness, /setMessage\(["`][A-Z]/);
  assert.doesNotMatch(upload, /setMessage\(["`][A-Z]/);
  assert.doesNotMatch(upload, />\s*(?:Evidence file|Uploading…|Upload and attach|Retry attachment)\s*</);
});
