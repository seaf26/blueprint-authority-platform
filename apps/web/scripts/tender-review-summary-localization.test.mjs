import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const workspaceFile = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/tender-review-workspace.tsx",
  import.meta.url,
);

function reviewCopy(source, language) {
  const localeStart = source.indexOf(`  ${language}: {`);
  assert.notEqual(localeStart, -1);
  const start = source.indexOf("    prequalificationReview: {", localeStart);
  const end = source.indexOf("    sealedBid: {", start);
  assert.ok(start >= 0 && end > start, `expected ${language} prequalification review copy`);
  return source.slice(start, end);
}

test("Tender review summary accessible label is localized", async () => {
  const [locale, workspace] = await Promise.all([
    readFile(localeFile, "utf8"),
    readFile(workspaceFile, "utf8"),
  ]);

  assert.match(reviewCopy(locale, "en"), /reviewSummaryRegion: "Review summary"/);
  assert.match(reviewCopy(locale, "ar"), /reviewSummaryRegion: "ملخص المراجعة"/);
  assert.match(workspace, /dashboardMessages\[locale\]\.prequalificationReview/);
  assert.match(workspace, /aria-label=\{copy\.reviewSummaryRegion\}/);
  assert.doesNotMatch(workspace, /aria-label="Review summary"/);
});
