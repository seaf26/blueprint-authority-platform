import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Project document preview uses an exact same-origin tuple and a bounded, signature-checked buffer", () => {
  const register = read("../src/app/(main)/dashboard/projects/[projectId]/documents/project-document-register.tsx");
  const route = read("../src/app/api/projects/[projectId]/documents/[documentId]/versions/[businessVersion]/files/[fileVersionId]/content/route.ts");
  const locale = read("../src/lib/i18n/dashboard-locale.ts");

  assert.match(register, /const PREVIEW_MAX_BYTES = 20 \* 1024 \* 1024/);
  assert.match(register, /size > PREVIEW_MAX_BYTES/);
  assert.match(register, /detectedPreviewMediaType\(bytes\)/);
  assert.match(register, /actualMediaType !== expectedMediaType/);
  assert.match(register, /URL\.revokeObjectURL\(preview\.url\)/);
  assert.match(register, /\/documents\/\$\{encodeURIComponent\(document\.id\)\}\/versions\/\$\{document\.version\}\/files\/\$\{encodeURIComponent\(document\.fileVersionId\)\}\/content/);
  assert.match(route, /downloadProjectDocumentContent/);
  assert.match(route, /private, no-store/);
  assert.match(route, /nosniff/);
  assert.match(locale, /previewTitle:/);
  assert.match(locale, /closePreview:/);
  assert.match(locale, /معاينة/);
});
