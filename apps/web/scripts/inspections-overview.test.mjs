import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { contractInspectionFigures, overviewPeriod } from "../src/app/(main)/dashboard/site/inspection-figures.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");
const CONTRACT = "4d26dc2b-5b2f-45b7-b41f-f6f7f385ed89";
const OTHER = "11111111-1111-4111-8111-111111111111";
const item = (contractId, grade, slaOutcome, submittedAt, state = grade ? "graded" : "open") => ({
  ref: { recordType: "inspection-request", recordId: `${submittedAt}-${contractId}`, businessVersion: 1 },
  contractId,
  contractorCompanyId: OTHER,
  state,
  grade,
  submittedAt,
  deadlineAt: null,
  respondedAt: null,
  slaOutcome,
});

test("the overview period is the last 366 dates up to today, inside the API's 367-date limit", () => {
  assert.deepEqual(overviewPeriod("2026-12-06"), { from: "2025-12-06", to: "2026-12-06" });
  assert.deepEqual(overviewPeriod("2028-03-01"), { from: "2027-03-02", to: "2028-03-01" }, "29 Feb 2028 counts as a date");
});

test("figures count only the open contract, newest first, with pass rate from A and B", () => {
  const figures = contractInspectionFigures(
    {
      inspections: [
        item(CONTRACT, "A", "on-time", "2026-12-01T10:00:00Z"),
        item(CONTRACT, "B", "overdue", "2026-12-03T10:00:00Z"),
        item(CONTRACT, "D", "on-time", "2026-12-02T10:00:00Z"),
        item(CONTRACT, null, "pending", "2026-12-04T10:00:00Z"),
        item(CONTRACT, "C", "unconfigured", "2026-11-30T10:00:00Z"),
        item(OTHER, "D", "overdue", "2026-12-05T10:00:00Z"),
      ],
      openNcrs: [
        { contractId: CONTRACT, source: "grade-d" },
        { contractId: CONTRACT, source: "manual" },
        { contractId: OTHER, source: "grade-d" },
      ],
    },
    CONTRACT,
  );
  assert.equal(figures.total, 5);
  assert.equal(figures.open, 1);
  assert.deepEqual(figures.grades, { A: 1, B: 1, C: 1, D: 1 });
  assert.equal(figures.passed, 2);
  assert.equal(figures.graded, 4);
  assert.equal(figures.passRate, 0.5);
  assert.deepEqual(figures.sla, { onTime: 2, pending: 1, overdue: 1, unconfigured: 1 });
  assert.equal(figures.openNcrs, 2);
  assert.equal(figures.openGradeDNcrs, 1);
  assert.deepEqual(
    figures.inspections.map((row) => row.submittedAt.slice(0, 10)),
    ["2026-12-04", "2026-12-03", "2026-12-02", "2026-12-01", "2026-11-30"],
  );
});

test("with nothing graded the pass rate is unknown, not zero", () => {
  const figures = contractInspectionFigures({ inspections: [item(CONTRACT, null, "pending", "2026-12-04T10:00:00Z")], openNcrs: [] }, CONTRACT);
  assert.equal(figures.passRate, null);
});

test("the Site page shows the Owner overview from the project quality report and the sidebar follows its query", async () => {
  const [page, overview, sidebar, switcher, locales] = await Promise.all([
    source("app/(main)/dashboard/site/page.tsx"),
    source("app/(main)/dashboard/site/inspections-overview.tsx"),
    source("navigation/sidebar/sidebar-items.ts"),
    source("app/(main)/dashboard/_components/header/place-bar.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  assert.match(page, /projectSiteQualityDashboard\(handle, projectId, period\.from, period\.to\)/);
  assert.match(page, /if \(quality\.status === "ready"\) overview = /);
  // Owner request 10 Dec 2026: the waiting inspections, RFIs and NCRs come first; the record sits under them.
  assert.match(page, /<SiteCommandCenter[^>]*>[\s\S]*<InspectionsOverview[\s\S]*<\/SiteCommandCenter>/);
  for (const marker of ["<WorkspaceHeader", "<StatCards", "GRADES.map", "copy.registerTitle"]) {
    assert.ok(overview.includes(marker), `${marker} is rendered`);
  }
  assert.doesNotMatch(overview, /Export|CSV|Print|Share Audit/);
  assert.match(sidebar, /const SITE_PATH = \/\^\\\/dashboard\\\/site\(\?:\\\/\|\$\)\//);
  assert.match(sidebar, /search\.get\("projectId"\)/);
  // The picker reads the shared work context, which follows the Site query (see project-picker-memory.test.mjs).
  assert.match(switcher, /const context = useWorkContext\(\);/);
  assert.match(locales, /letters: \{ A: "أ", B: "ب", C: "ج", D: "د" \}/);
  assert.match(locales, /The clock runs in continuous hours from submission; only a verified system outage extends it\./);
});
