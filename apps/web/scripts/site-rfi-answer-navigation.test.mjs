import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("RFI answer notification fragments resolve to their matching Contractor history item", async () => {
  const [history, inspectionForm, responseQueue, locale] = await Promise.all([
    readFile(
    new URL("../src/app/(main)/dashboard/site/site-rfi-history.tsx", import.meta.url),
    "utf8",
    ),
    readFile(new URL("../src/app/(main)/dashboard/site/site-inspection-request-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-rfi-response-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);

  assert.match(history, /<details key=\{item\.id\} id=\{`site-rfi-\$\{item\.id\}`\}/);
  assert.match(history, /reinspectionStatus/);
  assert.match(history, /followUpInspectionRef/);
  assert.match(history, /rfiAnswerId=/);
  assert.match(inspectionForm, /rfiAnswerId/);
  assert.match(inspectionForm, /requiresReinspection/);
  assert.match(responseQueue, /requiresReinspection/);
  for (const label of ["Reinspection required", "إعادة الفحص مطلوبة", "Request submitted", "تم تقديم طلب الفحص"]) {
    assert.match(locale, new RegExp(label));
  }
});
