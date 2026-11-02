import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflow = new URL("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx", import.meta.url);
const dashboardLocale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Site NCR workflow uses localized form, history, response, and decision copy in both dashboard locales", async () => {
  const [source, locale] = await Promise.all([readFile(workflow, "utf8"), readFile(dashboardLocale, "utf8")]);

  assert.match(source, /const copy = dashboardMessages\[locale\]\.siteNcrWorkflow/);
  assert.match(source, /lang=\{locale\}/);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /copy\.raise\.title/);
  assert.match(source, /copy\.response\.title/);
  assert.match(source, /copy\.review\.title/);
  assert.match(source, /copy\.messages\.raiseSucceeded/);
  assert.match(source, /copy\.history\.empty/);
  assert.match(source, /toLocaleString\(locale\)/);

  assert.match(locale, /siteNcrWorkflow:\s*\{/);
  assert.match(locale, /title: "Non-conformance reports"/);
  assert.match(locale, /title: "تقارير عدم المطابقة"/);
  assert.match(
    locale,
    /raiseSucceeded: "NCR issued and saved\. It is now visible to authorised Contract participants\."/,
  );
  assert.match(
    locale,
    /raiseSucceeded: "تم إصدار حالة عدم المطابقة وحفظها\. وهي الآن ظاهرة للمشاركين المخوّلين في العقد\."/,
  );
});
