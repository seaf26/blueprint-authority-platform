import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/app/(main)/dashboard/site/", import.meta.url);
const pagePath = new URL("page.tsx", root);
const targets = [
  "site-command-center.tsx",
  "site-inspection-queue.tsx",
  "site-inspection-history.tsx",
  "site-ncr-workflow.tsx",
  "site-meeting-minutes.tsx",
  "site-rfi-routing-queue.tsx",
  "site-rfi-history.tsx",
  "site-contractor-drawing-history.tsx",
  "daily-progress-report-form.tsx",
  "site-inspection-request-form.tsx",
];

test("Site workspace selects only the permitted project locale and timezone from explicit URL context", async () => {
  const source = await readFile(pagePath, "utf8");
  assert.match(source, /permittedProjectDetails\(handle, projectId\)/);
  assert.match(source, /project\.project\.settings\.uiLocale/);
  assert.match(source, /project\.project\.settings\.timezone/);
  assert.match(source, /const params = await searchParams;[\s\S]*const projectIdValue = params\.projectId/);
  assert.match(source, /let timeZone = "UTC"/);
  for (const component of ["SiteCommandCenter", "SiteMeetingMinutes", "SiteNcrWorkflow", "SiteInspectionQueue"]) {
    assert.match(source, new RegExp(`<${component} locale=\{locale\} timeZone=\{timeZone\}`));
  }
});

test("Site activity timestamps use project-region formatters", async () => {
  for (const filename of targets) {
    const source = await readFile(new URL(filename, root), "utf8");
    assert.match(source, /formatProjectDate(Time)?\(/, filename);
    assert.match(source, /timeZone/, filename);
  }
  const dailyReport = await readFile(new URL("daily-progress-report-form.tsx", root), "utf8");
  assert.match(dailyReport, /projectDateInputValue\(timeZone\)/);
});
