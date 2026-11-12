import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const uploadFile = new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-upload-form.tsx", root);
const inboxFile = new URL("app/(main)/dashboard/projects/[projectId]/design/comments/page.tsx", root);
const localeFile = new URL("lib/i18n/dashboard-locale.ts", root);

test("revision evidence attach links to the same drawing's paginated comment threads", async () => {
  const [upload, inbox, locale] = await Promise.all([
    readFile(uploadFile, "utf8"),
    readFile(inboxFile, "utf8"),
    readFile(localeFile, "utf8"),
  ]);

  assert.match(upload, /result\?\.status === "attached"[\s\S]*?setAttached\(true\)/);
  assert.match(upload, /design\/comments\?drawingId=\$\{encodeURIComponent\(drawingId\)\}/);
  assert.match(inbox, /UUID\.test\(query\.drawingId\)/);
  assert.match(inbox, /comment\.drawingId === drawingId/);
  assert.match(inbox, /drawingId=\$\{encodeURIComponent\(drawingId\)\}&/);
  assert.match(inbox, /noDrawingMatchesOnPage/);
  assert.match(inbox, /noDrawingComments/);
  assert.match(locale, /reviewComments: "Review comment threads for this drawing"/);
  assert.match(locale, /reviewComments: "مراجعة سلاسل التعليقات الخاصة بهذا الرسم"/);
  assert.match(locale, /noDrawingMatchesOnPage:/);
});
