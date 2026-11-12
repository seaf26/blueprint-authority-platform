import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url), "utf8");
const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

test("Grade D history renders every response with its exact protected evidence owner", () => {
  assert.match(page, /gradeDNcr\.responseHistory\.map\(\(response\)/);
  assert.match(page, /gradeDNcr\.decisionHistory\.map\(\(decision\)/);
  assert.match(page, /<p dir="auto">\{response\.actionTaken\}<\/p>/);
  assert.match(page, /id=\{`site-grade-d-ncr-response-\$\{response\.ref\.recordId\}`\}/);
  assert.match(page, /href=\{`#site-grade-d-ncr-response-\$\{decision\.responseRef\.recordId\}`\}/);
  assert.match(page, /site-grade-d-ncrs\/\$\{encodeURIComponent\(gradeDNcr\.ref\.recordId\)\}\/responses\/\$\{encodeURIComponent\(response\.ref\.recordId\)\}\/evidence/);
  assert.match(page, /formatDateTime\(response\.submittedAt, locale, timeZone\)/);
  assert.match(page, /formatDateTime\(decision\.decidedAt, locale, timeZone\)/);
});

test("Grade D history headings and date labels have English and Arabic copy", () => {
  for (const copy of [
    'responseHistoryTitle: "Contractor response history"',
    'decisionHistoryTitle: "Consultant decision history"',
    'responseHistoryTitle: "سجل ردود المقاول"',
    'decisionHistoryTitle: "سجل قرارات الاستشاري"',
    'submittedAt: "Submitted"',
    'submittedAt: "تاريخ الإرسال"',
    'decidedAt: "Decided"',
    'decidedAt: "تاريخ القرار"',
  ]) {
    assert.ok(locale.includes(copy), `Expected localized copy: ${copy}`);
  }
});
