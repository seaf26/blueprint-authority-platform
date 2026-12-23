import {
  createSiteMeetingFallback,
  deriveSitePeriodReport,
  formatSiteReportDate,
} from "../src/app/(main)/dashboard/site/site-period-report-model.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ready = (items) => ({ status: "ready", items });

test("date-only report dates stay on their recorded calendar day in any project timezone", () => {
  const reportDate = "2026-11-01";
  const expectedEnglish = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${reportDate}T00:00:00Z`),
  );
  const leapDate = "2024-02-29";
  const expectedLeapDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${leapDate}T00:00:00Z`),
  );
  const expectedArabic = new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${reportDate}T00:00:00Z`),
  );

  assert.equal(formatSiteReportDate(reportDate, "en", "America/Los_Angeles"), expectedEnglish);
  assert.equal(formatSiteReportDate(reportDate, "en", "Pacific/Kiritimati"), expectedEnglish);
  assert.equal(formatSiteReportDate(reportDate, "ar", "America/Los_Angeles"), expectedArabic);
  assert.equal(formatSiteReportDate(leapDate, "en", "America/Los_Angeles"), expectedLeapDate);
  assert.equal(formatSiteReportDate("2026-02-31", "en", "America/Los_Angeles"), "2026-02-31");
});

test("report timestamps continue using the configured project timezone", () => {
  const recordedAt = "2026-11-01T00:30:00Z";
  const expected = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "America/Los_Angeles" }).format(
    new Date(recordedAt),
  );

  assert.equal(formatSiteReportDate(recordedAt, "en", "America/Los_Angeles"), expected);
});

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
      inspections: ready([
        {
          id: "i1",
          activity: "Rebar inspection",
          submitted_at: "2026-11-01T09:00:00Z",
          evidenceFileVersionIds: ["inspection-evidence-1"],
        },
      ]),
      routingRfis: ready([
        {
          id: "route-1",
          businessVersion: 1,
          subject: "Route this RFI",
          submittedAt: "2026-11-01T10:00:00Z",
          questionAttachments: [{ fileVersionId: "rfi-question-file", filename: "question.pdf" }],
          answerAttachments: [],
        },
      ]),
      responseRfis: ready([
        {
          id: "response-1",
          businessVersion: 2,
          subject: "Answer this RFI",
          submittedAt: "2026-11-02T10:00:00Z",
          questionAttachments: [],
          answerAttachments: [{ fileVersionId: "rfi-answer-file", filename: "answer.pdf" }],
        },
      ]),
      ncrs: ready([
        {
          ref: { recordId: "n1", businessVersion: 1 },
          discipline: "Structural",
          location: "Grid A-4",
          description: "Honeycomb",
          correctiveAction: "Repair and submit evidence",
          severity: "Major",
          issuedAt: "2026-11-02T09:00:00Z",
          deadlineAt: "2026-11-04T09:00:00Z",
          state: "open",
          evidence: [{ kind: "ncr", fileVersionId: "evidence-1" }],
        },
        {
          ref: { recordId: "outside", businessVersion: 1 },
          discipline: "Structural",
          location: "Grid A-5",
          description: "Outside report range",
          correctiveAction: "Repair",
          severity: "Minor",
          issuedAt: "2026-10-30T09:00:00Z",
          deadlineAt: "2026-11-04T09:00:00Z",
          state: "open",
          evidence: [],
        },
      ]),
      meetingDetails: ready([
        {
          ref: { recordId: "m1", businessVersion: 1 },
          meetingDate: "2026-10-28",
          actions: [
            {
              ref: { recordId: "a1", businessVersion: 1 },
              title: "Submit test results",
              dueDate: "2026-11-03",
              state: "open",
              completionEvidenceFileVersionIds: [],
              completedAt: null,
            },
            {
              ref: { recordId: "a2", businessVersion: 2 },
              title: "Submit concrete test report",
              dueDate: "2026-10-30",
              state: "completed",
              completionEvidenceFileVersionIds: ["meeting-evidence-1"],
              completedAt: "2026-11-02T12:30:00Z",
            },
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
  assert.deepEqual(report.issues, ["Pump delay", "Route this RFI", "Answer this RFI"]);
  assert.deepEqual(
    report.ncrs.map(({ ref }) => ref.recordId),
    ["n1"],
  );
  assert.equal(report.ncrs[0].severity, "Major");
  assert.equal(report.ncrs[0].location, "Grid A-4");
  assert.equal(report.ncrs[0].correctiveAction, "Repair and submit evidence");
  assert.deepEqual(report.ncrs[0].evidence, [{ kind: "ncr", fileVersionId: "evidence-1" }]);
  assert.equal(report.inspections.length, 1);
  assert.deepEqual(report.inspections[0].evidenceFileVersionIds, ["inspection-evidence-1"]);
  assert.equal(report.actions.length, 2);
  assert.deepEqual(
    report.actions.map(({ ref }) => ref.recordId),
    ["a1", "a2"],
  );
  assert.deepEqual(report.actions[1].completionEvidenceFileVersionIds, ["meeting-evidence-1"]);
  assert.deepEqual(
    report.rfis.map(({ id, queue }) => ({ id, queue })),
    [
      { id: "route-1", queue: "routing" },
      { id: "response-1", queue: "response" },
    ],
  );
  assert.deepEqual(report.rfis[0].questionAttachments, [
    { fileVersionId: "rfi-question-file", filename: "question.pdf" },
  ]);
  assert.deepEqual(report.rfis[1].answerAttachments, [{ fileVersionId: "rfi-answer-file", filename: "answer.pdf" }]);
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
    { reports: { status: "unavailable" }, inspections: { status: "inaccessible" }, drawings: { status: "loading" } },
    "2026-11-01",
    "2026-11-01",
  );
  // A failed source marks its section incomplete; a source the person may not read is left out (owner request 20 Dec).
  assert.deepEqual(report.unavailableSections, ["reports"]);
  assert.deepEqual(report.refusedSections, ["inspections"]);
  assert.deepEqual(report.progressReports, []);
});

test("marks only affected empty report sections incomplete in English and Arabic", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );
  const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

  assert.match(
    page,
    /const sourceUnavailable = \(\.\.\.sources: string\[\]\) =>\s+sources\.some\(\(source\) => report\.unavailableSections\.includes\(source\)\)/,
  );
  assert.match(page, /sourceUnavailable\("reports", "routingRfis", "responseRfis", "ncrs"\)/);
  assert.match(page, /incomplete \? null : <p className="text-muted-foreground text-sm">\{copy\.noRecords\}<\/p>/);
  assert.match(page, /item\.content \? \(/);
  assert.match(page, /copy\.detailUnavailable/);
  assert.match(
    locale,
    /sourcesIncomplete: "This section is incomplete because one or more sources could not be read\."/,
  );
  assert.match(locale, /sourcesIncomplete: "هذا القسم غير مكتمل لتعذر قراءة مصدر أو أكثر\."/);
  assert.match(locale, /detailUnavailable: "A daily report detail could not be loaded\."/);
  assert.match(locale, /detailUnavailable: "تعذر تحميل تفاصيل أحد التقارير اليومية\."/);
});

test("models unread report and meeting summaries as incomplete while preserving fallback actions", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );
  const meetingSummary = {
    ref: { recordId: "meeting-1", businessVersion: 2 },
    meetingDate: "2026-11-01",
    meetingType: "Site coordination",
    openActions: [
      {
        ref: { recordId: "action-1", businessVersion: 4 },
        title: "Submit updated coordination drawing",
        ownerAccountId: "owner-account-1",
        state: "open",
        dueDate: "2026-11-02",
      },
    ],
  };
  const fallbackMeeting = createSiteMeetingFallback(meetingSummary);
  const emptyActionsSummary = { ...meetingSummary, openActions: [] };
  const emptyFallbackMeeting = createSiteMeetingFallback(emptyActionsSummary);
  const report = deriveSitePeriodReport(
    {
      reports: ready([
        {
          ref: { recordId: "report-1", businessVersion: 3 },
          reportDate: "2026-11-01",
          submittedAt: "2026-11-01T09:00:00Z",
          detail: null,
        },
      ]),
      inspections: ready([]),
      routingRfis: ready([]),
      responseRfis: ready([]),
      ncrs: ready([]),
      drawings: ready([]),
      meetingDetails: ready([fallbackMeeting]),
    },
    "2026-11-01",
    "2026-11-01",
    { reportDetails: true, meetingDetails: true },
  );

  assert.deepEqual(report.incompleteSections, ["progressReports", "issues", "actions"]);
  assert.deepEqual(
    report.progressReports.map(({ ref }) => ref.recordId),
    ["report-1"],
  );
  assert.equal(report.progressReports[0].content, null);
  assert.deepEqual(report.issues, []);
  assert.deepEqual(report.ncrs, []);
  assert.deepEqual(
    report.actions.map(({ ref, title }) => ({ id: ref.recordId, title })),
    [{ id: "action-1", title: "Submit updated coordination drawing" }],
  );
  assert.match(page, /failedReportDetail = true/);
  assert.match(page, /failedMeetingDetail = true/);
  assert.match(page, /createSiteMeetingFallback\(summary\)/);
  assert.match(page, /return fallback;/);
  assert.match(page, /report\.incompleteSections\.includes\("issues"\)/);
  assert.match(page, /report\.incompleteSections\.includes\("actions"\)/);
  assert.match(page, /report\.issues\.length === 0 && report\.ncrs\.length === 0 && !issuesIncomplete/);

  const emptyActionsReport = deriveSitePeriodReport(
    {
      reports: ready([]),
      inspections: ready([]),
      routingRfis: ready([]),
      responseRfis: ready([]),
      ncrs: ready([]),
      drawings: ready([]),
      meetingDetails: ready([emptyFallbackMeeting]),
    },
    "2026-11-01",
    "2026-11-01",
    { meetingDetails: true },
  );
  assert.deepEqual(emptyActionsReport.actions, []);
  assert.deepEqual(emptyActionsReport.incompleteSections, ["actions"]);

  const readableEmptyReport = deriveSitePeriodReport(
    {
      reports: ready([]),
      inspections: ready([]),
      routingRfis: ready([]),
      responseRfis: ready([]),
      ncrs: ready([]),
      drawings: ready([]),
      meetingDetails: ready([]),
    },
    "2026-11-01",
    "2026-11-01",
  );
  assert.deepEqual(readableEmptyReport.incompleteSections, []);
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
  assert.match(page, /async function readAllNcrPages\(path: string\)/);
  assert.match(page, /readAllNcrPages\(`\$\{base\}\/site-ncrs`\)/);
  assert.match(page, /const seenCursors = new Set<string>\(\);/);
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
  const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.match(page, /data-site-print-root/);
  assert.match(page, /window\.print\(\)/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /fileVersionId/);
  assert.match(page, /site-ncr-\$\{encodeURIComponent\(item\.ref\.recordId\)\}/);
  assert.match(page, /site-ncrs\/\$\{encodeURIComponent\(item\.ref\.recordId\)\}\/evidence/);
  assert.match(page, /site-contractor-drawings\/\$\{encodeURIComponent\(item\.ref\.recordId\)\}\/source/);
  assert.match(page, /item\.sourceFileVersionId/);
  assert.match(page, /ncrCopy\.raise\.severity/);
  assert.match(page, /ncrCopy\.history\.requiredAction/);
  assert.match(locale, /ncrs: "Non-conformance reports"/);
  assert.match(locale, /ncrs: "تقارير عدم المطابقة"/);
  assert.match(photoRoute, /downloadDailyProgressReportPhoto\(/);
  assert.match(photoRoute, /private, no-store/);
  assert.match(css, /data-site-print-root/);
});

test("inspection report previews use exact scoped inspection evidence and surface failed details as partial", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );

  assert.match(page, /site-inspections\/\$\{encodeURIComponent\(item\.id\)\}/);
  assert.match(page, /result\.inspection\?\.ref\?\.recordId !== item\.id/);
  assert.match(page, /new Set\(evidenceFileVersionIds\)\.size !== evidenceFileVersionIds\.length/);
  assert.match(
    page,
    /site-inspections\/\$\{encodeURIComponent\(item\.id\)\}\/evidence\/\$\{encodeURIComponent\(fileVersionId\)\}/,
  );
  assert.match(page, /failedDetail = true/);
  assert.match(page, /<SiteEvidencePreview/);
});

test("meeting action detail is version-bound and previews exact completion evidence", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );
  const model = readFileSync(
    new URL("../src/app/(main)/dashboard/site/site-period-report-model.mjs", import.meta.url),
    "utf8",
  );

  assert.match(page, /site-meeting-minutes\/\$\{encodeURIComponent\(summary\.ref\.recordId\)\}/);
  assert.match(page, /item\?\.ref\?\.businessVersion !== summary\.ref\.businessVersion/);
  assert.match(page, /item\?\.contractId !== contractId/);
  assert.match(page, /item\?\.meetingDate !== summary\.meetingDate/);
  assert.match(page, /item\?\.meetingType !== summary\.meetingType/);
  assert.match(page, /completionEvidenceFileVersionIds/);
  assert.match(
    page,
    /site-meeting-minutes\/\$\{encodeURIComponent\(item\.meeting\.ref\.recordId\)\}\/actions\/\$\{encodeURIComponent\(item\.ref\.recordId\)\}\/evidence/,
  );
  assert.match(model, /inRange\(action\.completedAt, startDate, endDate\)/);
});

test("RFI report attachments use the current scoped detail and private exact-file route", () => {
  const page = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );
  const route = readFileSync(
    new URL("../src/app/api/contracts/[contractId]/site-rfis/[rfiId]/route.ts", import.meta.url),
    "utf8",
  );

  assert.match(page, /site-rfis\/\$\{encodeURIComponent\(item\.id\)\}/);
  assert.match(page, /rfi\?\.businessVersion !== item\.businessVersion/);
  assert.match(page, /rfi\?\.scope\?\.projectId !== projectId/);
  assert.match(page, /rfi\?\.scope\?\.contractId !== contractId/);
  assert.match(page, /site-rfis\/\$\{encodeURIComponent\(item\.id\)\}\/attachments\/\$\{attachment\.kind\}/);
  assert.match(route, /readScopedSiteRfi\(handle, \{ projectId, contractId, rfiId \}\)/);
});

test("uses the permitted project locale and timezone for report dates and date-range defaults", () => {
  const page = readFileSync(new URL("../src/app/(main)/dashboard/site/report/page.tsx", import.meta.url), "utf8");
  const report = readFileSync(
    new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url),
    "utf8",
  );

  assert.match(page, /permittedProjectDetails\(handle, query\.projectId\)/);
  assert.match(page, /project\.project\.settings\.uiLocale/);
  assert.match(page, /project\.project\.settings\.timezone/);
  assert.match(page, /generateMetadata\(\{ searchParams \}: Props\)/);
  assert.match(report, /function dateInputValue\(date: Date, timeZone: string\)/);
  assert.match(report, /daysAgo\(6, timeZone\)/);
  assert.match(report, /setEndDate\(today\(timeZone\)\)/);
  assert.match(report, /formatSiteReportDate\(value, locale, timeZone\)/);
});
