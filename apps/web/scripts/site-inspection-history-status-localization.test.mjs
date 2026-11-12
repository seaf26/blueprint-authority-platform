import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const history = new URL("../src/app/(main)/dashboard/site/site-inspection-history.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Contractor inspection history localizes known states and isolates unknown values", async () => {
  const [historySource, localeSource] = await Promise.all([readFile(history, "utf8"), readFile(locale, "utf8")]);

  assert.match(historySource, /dashboardMessages\[locale\]\.siteInspection\.states/);
  assert.match(historySource, /Object\.hasOwn\(labels, state\) \? labels\[state\] : state/);
  assert.match(historySource, /<bdi dir="auto">\{localizedState\(item\.state, locale\)\}<\/bdi>/);
  assert.match(historySource, /<bdi dir="auto">\{disciplineLabels\[item\.discipline as keyof typeof disciplineLabels\] \?\? item\.discipline\}<\/bdi>/);
  assert.match(historySource, /<bdi dir="auto">\{item\.locationGrid\}<\/bdi>/);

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
  assert.match(historySource, /item\.discipline/);
  assert.match(historySource, /item\.locationGrid/);
});
