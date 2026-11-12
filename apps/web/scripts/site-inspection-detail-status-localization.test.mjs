import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Site inspection detail localizes inspection, follow-up, and dispute-context states", async () => {
  const [pageSource, localeSource] = await Promise.all([readFile(page, "utf8"), readFile(locale, "utf8")]);

  assert.match(pageSource, /dashboardMessages\[locale\]\.siteInspection\.states/);
  assert.match(pageSource, /Object\.hasOwn\(labels, state\) \? labels\[state\] : state/);
  assert.match(pageSource, /localizedInspectionState\(item\.state, locale\)/);
  assert.match(pageSource, /localizedInspectionState\(correctionFollowUp\.state, locale\)/);
  assert.match(pageSource, /localizedInspectionState\(context\.state, locale\)/);
  assert.match(pageSource, /<bdi dir="auto">\{localizedInspectionState\(item\.state, locale\)\}<\/bdi>/);
  assert.match(pageSource, /<bdi dir="auto">\{localizedInspectionState\(correctionFollowUp\.state, locale\)\}<\/bdi>/);
  assert.match(pageSource, /<bdi dir="auto">\{localizedInspectionState\(context\.state, locale\)\}<\/bdi>/);

  for (const [state, english, arabic] of [
    ["submitted", "Submitted", "مُقدّم"],
    ["claimed", "Claimed", "قيد الفحص"],
    ["accepted", "Accepted", "مقبول"],
    ["correction-required", "Correction required", "يتطلب تصحيحًا"],
    ["rejected", "Rejected", "مرفوض"],
  ]) {
    const key = state === "correction-required" ? `"${state}"` : state;
    assert.ok(localeSource.includes(`${key}: "${english}"`));
    assert.ok(localeSource.includes(`${key}: "${arabic}"`));
  }

  assert.match(pageSource, /item\.activity/);
  assert.match(pageSource, /context\.decision\.reason/);
});
