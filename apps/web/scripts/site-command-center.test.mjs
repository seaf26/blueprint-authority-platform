import { deriveSiteCommandCenter } from "../src/app/(main)/dashboard/site/site-command-center-model.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const item = (id, extra = {}) => ({ id, ...extra });
const ready = (items) => ({ status: "ready", items });

test("derives overdue inspections and leaves missing deadlines out of overdue count", () => {
  const summary = deriveSiteCommandCenter(
    {
      inspections: ready([
        item("late", { state: "open", due_at: "2026-10-30T10:00:00.000Z" }),
        item("future", { state: "open", due_at: "2026-11-02T10:00:00.000Z" }),
        item("no-deadline", { state: "open", due_at: null }),
      ]),
    },
    Date.parse("2026-10-31T10:00:00.000Z"),
  );
  assert.deepEqual(
    summary.overdueInspections.map(({ id }) => id),
    ["late"],
  );
});

test("combines submitted and routed RFIs and includes only open NCRs and meeting actions", () => {
  const summary = deriveSiteCommandCenter({
    routingRfis: ready([item("route-me")]),
    responseRfis: ready([item("answer-me")]),
    ncrs: ready([item("open", { state: "open" }), item("closed", { state: "closed" })]),
    meetingDetails: ready([
      item("meeting", { actions: [item("pending", { state: "open" }), item("done", { state: "completed" })] }),
    ]),
  });
  assert.deepEqual(
    summary.rfis.map(({ id, queue }) => [id, queue]),
    [
      ["route-me", "routing"],
      ["answer-me", "response"],
    ],
  );
  assert.deepEqual(
    summary.ncrs.map(({ id }) => id),
    ["open"],
  );
  assert.deepEqual(
    summary.pendingActions.map(({ id }) => id),
    ["pending"],
  );
});

test("shows the five latest reports and tolerates partially unavailable sections", () => {
  const summary = deriveSiteCommandCenter({
    reports: ready(
      Array.from({ length: 6 }, (_, index) =>
        item(`r${index}`, { reportDate: `2026-10-${String(26 + index).padStart(2, "0")}` }),
      ),
    ),
    drawings: { status: "unavailable" },
  });
  assert.deepEqual(
    summary.reports.map(({ id }) => id),
    ["r5", "r4", "r3", "r2", "r1"],
  );
  assert.deepEqual(summary.drawings, []);
});

test("mounts a localized contract-scoped command center above the existing linked workflows", () => {
  const source = readFileSync(
    new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
    "utf8",
  );
  const page = readFileSync(new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url), "utf8");
  const projectPage = readFileSync(
    new URL("../src/app/(main)/dashboard/projects/[projectId]/page.tsx", import.meta.url),
    "utf8",
  );
  const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  for (const path of [
    "site-inspections",
    "site-rfi-routing-options",
    "site-rfi-response-options",
    "site-ncrs",
    "site-contractor-drawings/review-queue",
    "daily-reports",
    "site-meeting-minutes/history",
  ])
    assert.ok(source.includes(path), `expected the command center to read ${path}`);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /dashboardMessages\[locale\]\.siteCommandCenter/);
  assert.match(page, /<SiteCommandCenter locale=\{locale\}\s*\/>/);
  assert.match(projectPage, /dashboard\/site\?contractId=.*projectId=/);
  assert.match(projectPage, /nav\.siteCommandCenter/);
  assert.match(page, /id="site-inspection-queue"/);
  assert.match(page, /id="site-rfi-routing"/);
  assert.match(page, /id="site-ncr-workflow"/);
  assert.match(page, /id="site-drawing-review"/);
  assert.match(page, /id="site-daily-progress-report"/);
  assert.match(page, /id="site-meeting-minutes"/);
  assert.match(locale, /siteCommandCenter:\s*\{[\s\S]*?title: "Site command center"/);
  assert.match(locale, /siteCommandCenter:\s*\{[\s\S]*?title: "مركز متابعة الموقع"/);
});
