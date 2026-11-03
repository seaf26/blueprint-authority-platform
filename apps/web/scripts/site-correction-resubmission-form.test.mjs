import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const form = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-correction-resubmission-form.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("shows Contractor correction resubmission only from the server-derived follow-up capability", async () => {
  const [pageSource, formSource] = await Promise.all([readFile(page, "utf8"), readFile(form, "utf8")]);
  assert.match(
    pageSource,
    /\{(?:item\.correctionFollowUp|correctionFollowUp)\?\.canResubmit \?\s*\(\s*<SiteCorrectionResubmissionForm/,
  );
  assert.doesNotMatch(formSource, /companyId|actorId|roleId|ownerVersion|storageKey|uploader/);
});

test("shows the exact linked issued RFI answer on the inspection detail", async () => {
  const [source, localeSource] = await Promise.all([readFile(page, "utf8"), readFile(locale, "utf8")]);
  assert.match(source, /item\.linkedRfiAnswerRef/);
  assert.match(source, /copy\.linkedRfiAnswer/);
  assert.match(source, /linkedRfiAnswerRef\.recordId/);
  assert.match(source, /linkedRfiAnswerRef\.businessVersion/);
  assert.match(localeSource, /linkedRfiAnswer: "Linked RFI answer"/);
  assert.match(localeSource, /linkedRfiAnswer: "إجابة طلب المعلومات المرتبط"/);
});

test("uploads opaque correction evidence before resubmission and gives safe retry guidance", async () => {
  const source = await readFile(form, "utf8");
  assert.match(source, /correction-evidence/);
  assert.match(source, /correction-resubmission/);
  assert.match(source, /fileVersionId/);
  assert.match(source, /businessVersion/);
  assert.match(source, /copy\.resubmissionStale/);
  assert.match(source, /copy\.resubmissionMissingCsrf/);
});

test("localizes correction resubmission labels and feedback for the active dashboard locale", async () => {
  const [pageSource, formSource, localeSource] = await Promise.all([
    readFile(page, "utf8"),
    readFile(form, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(pageSource, /<SiteCorrectionResubmissionForm[\s\S]*?copy=\{copy\}[\s\S]*?locale=\{locale\}/);
  assert.match(formSource, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(formSource, /lang=\{locale\}/);
  for (const key of [
    "resubmissionEvidenceLabel",
    "resubmissionAction",
    "resubmitting",
    "resubmissionMissingCsrf",
    "resubmissionMissingEvidence",
    "resubmissionUploadDenied",
    "resubmissionUploadFailed",
    "resubmissionStale",
    "resubmissionAccessExpired",
    "resubmissionFailed",
    "resubmissionSucceeded",
    "resubmissionUnconfirmed",
  ]) {
    assert.match(formSource, new RegExp(`copy\\.${key}`));
    assert.match(localeSource, new RegExp(`${key}:`));
  }
  assert.match(localeSource, /resubmissionAction: "Upload and resubmit correction"/);
  assert.match(localeSource, /resubmissionAction: "رفع وإعادة تقديم التصحيح"/);
});
