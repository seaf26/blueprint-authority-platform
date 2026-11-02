import {
  detectSiteEvidenceFormat,
  SITE_EVIDENCE_PREVIEW_MAX_BYTES,
} from "../src/app/(main)/dashboard/site/site-evidence-preview-model.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bytes = (...values) => Uint8Array.from(values);

test("recognizes the supported Site evidence file signatures", () => {
  assert.equal(detectSiteEvidenceFormat(new TextEncoder().encode("%PDF-1.7")), "pdf");
  assert.equal(detectSiteEvidenceFormat(bytes(0xff, 0xd8, 0xff, 0xdb)), "jpeg");
  assert.equal(detectSiteEvidenceFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "png");
  assert.equal(
    detectSiteEvidenceFormat(bytes(0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50)),
    "webp",
  );
});

test("rejects extensions, declared MIME types, and malformed signatures as evidence", () => {
  assert.equal(detectSiteEvidenceFormat(new TextEncoder().encode("image/jpeg")), null);
  assert.equal(detectSiteEvidenceFormat(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x58)), null);
  assert.equal(detectSiteEvidenceFormat(bytes(0x89, 0x50, 0x4e, 0x47)), null);
  assert.equal(detectSiteEvidenceFormat("%PDF-1.7"), null);
});

test("keeps the preview payload bounded", () => {
  assert.equal(SITE_EVIDENCE_PREVIEW_MAX_BYTES, 20 * 1024 * 1024);
});

test("Site inspection and NCR evidence use the reusable localized preview through private routes", async () => {
  const [preview, inspection, ncr, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-evidence-preview.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(preview, /cache:\s*"no-store"/);
  assert.match(preview, /credentials:\s*"same-origin"/);
  assert.match(preview, /previewUrl\.origin !== window\.location\.origin/);
  assert.match(preview, /requestController\.current\?\.abort/);
  assert.match(preview, /X-Content-Type-Options|x-content-type-options/);
  assert.match(preview, /URL\.revokeObjectURL/);
  assert.match(inspection, /SiteEvidencePreview/);
  assert.match(inspection, /correction-follow-ups/);
  assert.match(ncr, /SiteEvidencePreview/);
  assert.match(ncr, /site-ncrs/);
  assert.match(locale, /siteInspection:/);
  assert.match(locale, /previewFile: "Preview file"/);
  assert.match(locale, /previewFile: "معاينة الملف"/);
});
