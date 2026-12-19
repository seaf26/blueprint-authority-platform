import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx", import.meta.url);

test("issued drawing source displays the Design package identity only when both fields exist", async () => {
  const page = await readFile(pageFile, "utf8");
  const locale = await readFile(localeFile, "utf8");

  assert.match(
    page,
    /document\.kind === "drawings" &&\s*typeof document\.source\?\.designPackageId === "string" &&\s*document\.source\.designPackageId\.length > 0 &&\s*typeof document\.source\.designPackageVersion === "number" \? \(/,
  );
  assert.match(page, /copy\.revision\}:\s*<bdi dir="ltr">\{document\.source\.revisionCode\}<\/bdi>[\s\S]*?<bdi className="break-all" dir="ltr">\s*\{document\.source\.revisionId\}\s*<\/bdi>/);
  assert.match(page, /copy\.designPackageId\}:[\s\S]*?<bdi className="break-all" dir="ltr">\s*\{document\.source\.designPackageId\}\s*<\/bdi>/);
  assert.match(page, /copy\.designPackageVersion\}:[\s\S]*?<bdi dir="ltr">\{document\.source\.designPackageVersion\}<\/bdi>/);
  assert.match(locale, /designPackageId: "Design package ID"/);
  assert.match(locale, /designPackageVersion: "Design package version"/);
  assert.match(locale, /designPackageId: "معرّف حزمة التصميم"/);
  assert.match(locale, /designPackageVersion: "إصدار حزمة التصميم"/);
});
