import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("handover previews only the exact field drawing FileVersion in the project register", async () => {
  const page = await readFile(
    new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx", import.meta.url),
    "utf8",
  );

  assert.match(page, /contractFieldDocuments\(handle, contractId\)/);
  assert.match(page, /fieldDocuments\.status === "ready"[\s\S]*?fieldDocuments\.documents\.map\(\(document\) =>/);
  assert.match(page, /document\.shopDrawingBusinessVersion/);
  assert.match(page, /document\.designRevisionBusinessVersion/);
  assert.match(page, /SiteEvidencePreview/);
  assert.match(page, /field-documents\/\$\{encodeURIComponent\(document\.shopDrawingId\)\}\/content/);
  assert.match(page, /fieldDocuments\.status === "unauthenticated"/);
});
