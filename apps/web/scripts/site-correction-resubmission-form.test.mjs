import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const form = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-correction-resubmission-form.tsx",
  import.meta.url,
);

test("shows Contractor correction resubmission only from the server-derived follow-up capability", async () => {
  const [pageSource, formSource] = await Promise.all([readFile(page, "utf8"), readFile(form, "utf8")]);
  assert.match(
    pageSource,
    /\{(?:item\.correctionFollowUp|correctionFollowUp)\?\.canResubmit \?\s*\(\s*<SiteCorrectionResubmissionForm/,
  );
  assert.doesNotMatch(formSource, /companyId|actorId|roleId|ownerVersion|storageKey|uploader/);
});

test("shows the exact linked issued RFI answer on the inspection detail", async () => {
  const source = await readFile(page, "utf8");
  assert.match(source, /item\.linkedRfiAnswerRef/);
  assert.match(source, /Linked RFI answer/);
  assert.match(source, /linkedRfiAnswerRef\.recordId/);
  assert.match(source, /linkedRfiAnswerRef\.businessVersion/);
});

test("uploads opaque correction evidence before resubmission and gives safe retry guidance", async () => {
  const source = await readFile(form, "utf8");
  assert.match(source, /correction-evidence/);
  assert.match(source, /correction-resubmission/);
  assert.match(source, /fileVersionId/);
  assert.match(source, /businessVersion/);
  assert.match(source, /This correction follow-up changed\. Refresh and review the current version\./);
  assert.match(source, /Refresh the page to restore the secure session\./);
});
