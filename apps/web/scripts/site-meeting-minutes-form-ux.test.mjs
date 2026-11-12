import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const dashboard = new URL("../src/app/(main)/dashboard/site/site-meeting-minutes.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("meeting minutes group optional fields without dropping empty command arrays", async () => {
  const [source, localeSource] = await Promise.all([
    readFile(dashboard, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(source, /<details[^>]*>[\s\S]*?copy\.decisionActionsSummary[\s\S]*?copy\.decisions[\s\S]*?copy\.actions[\s\S]*?<\/details>/);
  assert.match(source, /<details[^>]*>[\s\S]*?copy\.filesSignaturesSummary[\s\S]*?copy\.issuedFiles[\s\S]*?copy\.requiredSignatures[\s\S]*?<\/details>/);
  assert.match(source, /<summary[^>]*>[\s\S]*?copy\.decisionActionsSummary/);
  assert.match(source, /<summary[^>]*>[\s\S]*?copy\.filesSignaturesSummary/);
  assert.match(source, /copy\.meetingType[\s\S]*?copy\.meetingDate[\s\S]*?copy\.attendees[\s\S]*?copy\.agenda[\s\S]*?<details/);
  assert.doesNotMatch(source, /<details[^>]*\bopen\b/);
  assert.match(source, /decisions: list\(decisions\)/);
  assert.match(source, /actions: nextActions/);
  assert.match(source, /issuedFileVersionIds: list\(issuedFiles\)/);
  assert.match(source, /requiredSignatureAccountIds: list\(requiredSignatures\)/);
  assert.match(source, /const sourceId = followUp \? minutes\?\.ref\.recordId : undefined/);

  const blocks = [...localeSource.matchAll(/siteMeetingMinutes: \{([\s\S]*?)\n\s{4}\},\n\s{4}siteNcrWorkflow/g)].map(([, block]) => block);
  assert.equal(blocks.length, 2, "English and Arabic copy blocks should both be present");
  for (const key of ["decisionActionsSummary", "decisionActionsDescription", "filesSignaturesSummary", "filesSignaturesDescription"]) {
    assert.ok(blocks.every((block) => new RegExp(`^      ${key}:`, "m").test(block)), `${key} should be localized`);
  }
});
