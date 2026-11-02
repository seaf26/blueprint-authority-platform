import { deriveSitePeriodReport } from "../src/app/(main)/dashboard/site/site-period-report-model.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ready = (items) => ({ status: "ready", items });

test("includes both endpoints in the period and groups progress, issues, inspections, and actions", () => {
  const report = deriveSitePeriodReport(
    {
      reports: ready([
        {
          ref: { recordId: "r1", businessVersion: 1 },
          reportDate: "2026-11-01",
          detail: {
            content: { completedActivities: ["Pouring"], issues: ["Pump delay"], photoFileVersionIds: ["file-1"] },
          },
        },
        {
          ref: { recordId: "old", businessVersion: 1 },
          reportDate: "2026-10-31",
          detail: { content: { completedActivities: ["Old"] } },
        },
      ]),
      inspections: ready([{ id: "i1", activity: "Rebar inspection", submitted_at: "2026-11-01T09:00:00Z" }]),
      routingRfis: ready([{ id: "route-1", subject: "Route this RFI", submittedAt: "2026-11-01T10:00:00Z" }]),
      responseRfis: ready([{ id: "response-1", subject: "Answer this RFI", submittedAt: "2026-11-02T10:00:00Z" }]),
      ncrs: ready([{ ref: { recordId: "n1" }, description: "Honeycomb", issuedAt: "2026-11-02T09:00:00Z" }]),
      meetingDetails: ready([
        {
          ref: { recordId: "m1" },
          meetingDate: "2026-10-28",
          openActions: [
            { ref: { recordId: "a1" }, title: "Submit test results", dueDate: "2026-11-03", state: "open" },
          ],
        },
      ]),
    },
    "2026-11-01",
    "2026-11-03",
  );
  assert.deepEqual(
    report.progressReports.map(({ ref }) => ref.recordId),
    ["r1"],
  );
  assert.deepEqual(report.completedActivities, ["Pouring"]);
  assert.deepEqual(report.issues, ["Pump delay", "Honeycomb", "Route this RFI", "Answer this RFI"]);
  assert.equal(report.inspections.length, 1);
  assert.equal(report.actions.length, 1);
  assert.deepEqual(
    report.rfis.map(({ id, queue }) => ({ id, queue })),
    [
      { id: "route-1", queue: "routing" },
      { id: "response-1", queue: "response" },
    ],
  );
  assert.deepEqual(report.supportingFiles, [{ reportId: "r1", fileVersionId: "file-1" }]);
});

test("links routing and response period-report RFIs to their matching queue items", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );

  assert.match(page, /site-rfi-\$\{item\.queue\}-\$\{encodeURIComponent\(item\.id\)\}/);
});

test("retains unavailable-source information instead of reporting a false zero", () => {
  const report = deriveSitePeriodReport(
    { reports: { status: "unavailable" }, inspections: { status: "inaccessible" } },
    "2026-11-01",
    "2026-11-01",
  );
  assert.deepEqual(report.unavailableSections, ["reports", "inspections"]);
  assert.deepEqual(report.progressReports, []);
});

test("clears report data and rejects an old Contract request that resolves last", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );

  assert.match(page, /const requestRef = useRef\(0\);/);
  assert.match(page, /const requestId = \+\+requestRef\.current;/);
  assert.match(page, /setData\(emptyReportData\(\)\);/);
  assert.match(page, /if \(requestId !== requestRef\.current\) return;/);
});

test("print view is localized and links back to protected source workflows", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );
  const photoRoute = readFileSync(
    new URL(
      "../src/app/api/contracts/[contractId]/daily-reports/[reportId]/photos/[fileVersionId]/route.ts",
      import.meta.url,
    ),
    "utf8",
  );
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(page, /data-site-print-root/);
  assert.match(page, /window\.print\(\)/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /fileVersionId/);
  assert.match(photoRoute, /downloadDailyProgressReportPhoto\(/);
  assert.match(photoRoute, /private, no-store/);
  assert.match(css, /data-site-print-root/);
});
