import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Site history evidence uses the reusable preview through its existing protected download routes", async () => {
  const [rfi, report, meeting] = await Promise.all([
    source("../src/app/(main)/dashboard/site/site-rfi-history.tsx"),
    source("../src/app/(main)/dashboard/site/report/site-period-report.tsx"),
    source("../src/app/(main)/dashboard/site/site-meeting-minutes.tsx"),
  ]);

  assert.match(rfi, /SiteEvidencePreview/);
  assert.match(rfi, /site-rfis.*attachments.*question/);
  assert.match(rfi, /site-rfis.*attachments.*answer/);
  assert.match(report, /SiteEvidencePreview/);
  assert.match(report, /daily-reports.*photos/);
  assert.match(meeting, /SiteEvidencePreview/);
  assert.match(meeting, /site-meeting-minutes.*actions.*evidence/);
});
