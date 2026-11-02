import {
  deriveSiteAlerts,
  deriveSiteCommandCenter,
} from "../src/app/(main)/dashboard/site/site-command-center-model.mjs";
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

test("derives assigned, returned, approved, and overdue alerts from authorized workflow queues", () => {
  const alerts = deriveSiteAlerts(
    {
      responseRfis: ready([
        item("assigned-rfi", { subject: "Clarify concrete mix", submittedAt: "2026-11-01T10:00:00Z" }),
      ]),
      returnedDrawings: ready([
        item("returned-drawing", {
          parentReviewRef: { recordId: "returned-review" },
          title: "Foundation detail",
          decision: "revise-and-resubmit",
        }),
      ]),
      myInspections: ready([
        item("approved-inspection", {
          ref: { recordId: "approved-inspection" },
          activity: "Pour footing",
          gradeOutcome: { grade: "A" },
        }),
      ]),
      inspections: ready([
        item("overdue-inspection", {
          ref: { recordId: "overdue-inspection" },
          activity: "Rebar check",
          state: "open",
          due_at: "2026-10-31T10:00:00Z",
        }),
      ]),
      meetingDetails: ready([
        item("minutes", {
          openActions: [
            item("assigned-action", { ref: { recordId: "assigned-action" }, state: "open", dueDate: "2026-10-30" }),
          ],
        }),
      ]),
    },
    Date.parse("2026-11-01T12:00:00Z"),
  );
  assert.deepEqual(
    alerts.map(({ category }) => category),
    ["overdue", "overdue", "returned", "assigned", "assigned", "approved"],
  );
  assert.ok(alerts.every(({ href }) => href.startsWith("#site-")));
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
  assert.match(source, /site-notifications/);
  assert.doesNotMatch(source, /setInterval\(\(\) => void refreshInbox\(\), 30_000\)/);
  assert.match(source, /new EventSource\(/);
  assert.match(source, /site-notifications\/stream/);
  assert.match(source, /stream\.close\(\)/);
  assert.match(source, /notification-category-filter/);
  assert.match(source, /commands:read-all/);
  assert.match(source, /notification-preferences/);
  assert.match(source, /reconcileNotificationMutation/);
  assert.equal((source.match(/reconcileNotificationMutation\(/g) ?? []).length, 3);
  assert.match(source, /if \(notification\.readAt\) return;[\s\S]{0,250}if \(!csrf\) return;[\s\S]{0,100}setInbox/);
  assert.match(source, /X-CSRF-Token/);
  assert.match(source, /notification\.readAt/);
  assert.match(locale, /notificationsLoading: "Loading saved notifications/);
  assert.match(locale, /notificationsLoading: "جارٍ تحميل الإشعارات المحفوظة/);
  assert.match(locale, /markAllNotificationsRead:/);
  assert.match(locale, /notificationPreferences:/);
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

test("keeps the notification inbox scoped to the current contract after late reads and access loss", () => {
  const source = readFileSync(
    new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /const inboxRequestId = useRef\(0\);/);
  assert.match(source, /const inboxScopeRef = useRef\(contractId\);/);
  assert.match(source, /inboxScopeRef\.current = contractId;/);
  assert.match(
    source,
    /const inboxScope = contractId;[\s\S]{0,300}const currentInboxRequest = \+\+inboxRequestId\.current;/,
  );
  assert.match(
    source,
    /if \(currentInboxRequest !== inboxRequestId\.current \|\| inboxScope !== inboxScopeRef\.current\) return;/,
  );
  assert.match(source, /response\.status === 401 \|\| response\.status === 404/);
  assert.match(source, /status: "inaccessible",\s*items: \[\],\s*unreadCount: 0,[\s\S]{0,160}status: "unavailable"/);
});
