import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const composerFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx",
  import.meta.url,
);
const reviewFile = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/page.tsx", import.meta.url);
const receiptFile = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/review/receipt-form.tsx", import.meta.url);
const revisionsFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx",
  import.meta.url,
);
const uploadFile = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-upload-form.tsx",
  import.meta.url,
);
const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const readinessFile = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/discipline-readiness.tsx", import.meta.url);

test("Design file references are collapsed without removing exact file previews", async () => {
  const [composer, review, receipt, revisions, upload, readiness, locale] = await Promise.all([
    readFile(composerFile, "utf8"),
    readFile(reviewFile, "utf8"),
    readFile(receiptFile, "utf8"),
    readFile(revisionsFile, "utf8"),
    readFile(uploadFile, "utf8"),
    readFile(readinessFile, "utf8"),
    readFile(localeFile, "utf8"),
  ]);

  assert.match(composer, /<details className="text-muted-foreground mt-2 text-xs">[\s\S]*?copy\.fileReference[\s\S]*?revision\.fileVersionId[\s\S]*?<\/details>/);
  assert.match(composer, /<details className="text-muted-foreground text-xs">[\s\S]*?copy\.fileReference[\s\S]*?draft\.coverLetterFileVersionId[\s\S]*?<\/details>/);
  assert.match(composer, /<DesignRevisionEvidencePreview/);
  assert.match(review, /<details className="text-muted-foreground text-xs">[\s\S]*?copy\.fileReference[\s\S]*?revision\.fileVersionId[\s\S]*?<\/details>/);
  assert.match(review, /<TransmittalFilePreview/);
  assert.match(receipt, /<details className="text-muted-foreground text-xs">[\s\S]*?copy\.fileReference[\s\S]*?revision\.fileVersionId[\s\S]*?<\/details>/);
  assert.match(receipt, /<details className="text-muted-foreground text-xs">[\s\S]*?copy\.fileReference[\s\S]*?item\.coverLetterFileVersionId[\s\S]*?<\/details>/);
  assert.match(receipt, /<TransmittalFilePreview/);
  assert.match(revisions, /<summary className="cursor-pointer">\{copy\.evidenceVersion\}<\/summary>[\s\S]*?revision\.fileVersionId/);
  assert.match(revisions, /<summary className="cursor-pointer">\{copy\.uploader\}<\/summary>[\s\S]*?revision\.evidenceUploaderActorId/);
  assert.match(upload, /<summary className="cursor-pointer">\{copy\.fileReference\}<\/summary>[\s\S]*?partialUpload\.fileVersionId/);
  assert.match(locale, /uploaded: "The file version is stored, but it is not attached to the revision yet\.",\s*fileReference: "File reference"/);
  assert.match(locale, /uploaded: "تم حفظ إصدار الملف، لكنه لم يُرفق بالمراجعة بعد\.",\s*fileReference: "مرجع الملف"/);
  assert.match(readiness, /<summary className="cursor-pointer">\{copy\.fileReference\}<\/summary>[\s\S]*?revision\.fileVersionId/);
  assert.match(readiness, /<details className="ms-2 inline-block text-xs text-muted-foreground">[\s\S]*?copy\.fileReference[\s\S]*?blocker\.drawingId/);

  for (const value of ['fileReference: "File reference"', 'fileReference: "مرجع الملف"']) {
    assert.ok(locale.includes(value), `missing localized copy: ${value}`);
  }
});
