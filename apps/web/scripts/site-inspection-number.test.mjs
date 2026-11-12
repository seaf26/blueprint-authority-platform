import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Site inspection numbers are surfaced on submission, queue, history and detail in both locales", () => {
  const locale = read("../src/lib/i18n/dashboard-locale.ts");
  const queueLocale = read("../src/lib/dashboard-locale.ts");
  const form = read("../src/app/(main)/dashboard/site/site-inspection-request-form.tsx");
  const parser = read("../src/server/auth/dashboard-data.mjs");
  const history = read("../src/app/(main)/dashboard/site/site-inspection-history.tsx");
  const queue = read("../src/app/(main)/dashboard/site/site-inspection-queue.tsx");
  const detail = read("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx");

  assert.match(locale, /inspectionNumber: "Inspection number"/);
  assert.match(locale, /inspectionNumber: "رقم طلب الفحص"/);
  assert.match(queueLocale, /inspectionNumber: "Inspection number"/);
  assert.match(queueLocale, /inspectionNumber: "رقم طلب الفحص"/);
  assert.match(form, /requestedNumber\.replace/);
  assert.match(parser, /parseOptionalSiteInspectionNumber/);
  assert.match(parser, /data\.inspection_number < 1/);
  assert.match(history, /item\.inspectionNumber/);
  assert.match(queue, /item\.inspection_number/);
  assert.match(detail, /item\.inspectionNumber/);
  for (const source of [form, history, queue, detail]) assert.match(source, /new Intl\.NumberFormat/);
});
