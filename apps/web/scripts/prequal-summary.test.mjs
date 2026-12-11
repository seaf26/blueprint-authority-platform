import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const summary = read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/prequal-summary.tsx");
const review = read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/prequal-answers-review.tsx");
const page = read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/page.tsx");
const route = read("../src/app/api/tenders/[tenderId]/prequalification/summary/route.ts");
const server = read("../src/server/auth/site-assistant.ts");

test("the evaluator page offers a summary per contractor with answers, hidden unless the API says it is on", () => {
  assert.match(page, /<PrequalAnswersReview locale=\{projectLocale\} data=\{answers\} tenderId=\{tenderId\} \/>/);
  assert.match(review, /tenderId && Object\.keys\(contractor\.answers\)\.length > 0 \?/);
  assert.match(
    summary,
    /result\?\.status === "ready" && result\.available === true \? result\.remainingThisMonth : null/,
  );
  assert.match(summary, /if \(remaining === null\) return null;/);
});

test("the summary is said to be AI, unsaved and deciding nothing, in both languages", () => {
  assert.match(summary, /It can be wrong and decides nothing[^"]*Not saved\./);
  assert.match(summary, /قد يخطئ ولا يقرر شيئًا[^"]*لا يُحفظ\./);
  assert.doesNotMatch(summary, /localStorage|sessionStorage/);
});

test("the web route only forwards a registration and a language, with origin and CSRF checks", () => {
  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(route, /\["registrationId", "locale"\]\.includes\(key\)/);
  assert.match(server, /\/api\/v1\/tenders\/\$\{encodeURIComponent\(tenderId\)\}\/prequalification\/summary/);
});

test("English and Arabic words match", () => {
  const block = (from, to) => summary.slice(summary.indexOf(from) + from.length, summary.indexOf(to));
  const names = (text) => [...text.matchAll(/^\s+"?([\w-]+)"?: /gm)].map((match) => match[1]).sort();
  assert.deepEqual(names(block("  en: {", "  ar: {")), names(block("  ar: {", "} as const;")));
});

test("the review queue accepts contractor documents that have an expiry date", () => {
  const data = read("../src/server/auth/dashboard-data.mjs");
  // A doubled backslash made every dated document fail the check, so the whole review page showed "Tender unavailable".
  assert.doesNotMatch(data, /\/\^\\\\\\\\d\{4\}/);
  assert.equal(data.match(/\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(version\.expires_at\)/g)?.length, 2);
});
