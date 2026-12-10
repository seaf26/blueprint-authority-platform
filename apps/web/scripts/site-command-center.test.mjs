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
        item("adjusted-future", {
          state: "open",
          due_at: "2026-10-30T09:00:00.000Z",
          adjusted_due_at: "2026-11-01T10:00:00.000Z",
        }),
        item("adjusted-late", {
          state: "open",
          due_at: "2026-11-02T10:00:00.000Z",
          adjusted_due_at: "2026-10-30T09:00:00.000Z",
        }),
        item("future", { state: "open", due_at: "2026-11-02T10:00:00.000Z" }),
        item("no-deadline", { state: "open", due_at: null }),
      ]),
    },
    Date.parse("2026-10-31T10:00:00.000Z"),
  );
  assert.deepEqual(
    summary.overdueInspections.map(({ id }) => id),
    ["late", "adjusted-late"],
  );
});

test("does not infer overdue state without a trusted API clock anchor", () => {
  const summary = deriveSiteCommandCenter({
    inspections: ready([item("expired", { state: "open", due_at: "2020-01-01T00:00:00Z" })]),
  }, null);
  assert.deepEqual(summary.overdueInspections, []);
});

test("omitting the clock anchor never falls back to the browser wall clock", () => {
  const expired = ready([item("expired", { state: "open", due_at: "2020-01-01T00:00:00Z" })]);
  const summary = deriveSiteCommandCenter({ inspections: expired });
  const alerts = deriveSiteAlerts({ inspections: expired });
  assert.deepEqual(summary.overdueInspections, []);
  assert.equal(alerts.some((alert) => alert.category === "overdue"), false);
});

test("uses the server-time anchor and monotonic clock in the dashboard", () => {
  const source = readFileSync(new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url), "utf8");
  assert.match(source, /serverClock\.epochMilliseconds \+ Math\.max\(0, performance\.now\(\) - serverClock\.monotonicMilliseconds\)/);
  assert.match(source, /deriveSiteCommandCenter\(data, serverNow\)/);
  assert.match(source, /setServerClock\(Number\.isFinite\(timestamp\)/);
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
  assert.match(source, /async function readAllNcrPages\(path: string\)/);
  assert.match(source, /readAllNcrPages\(`\$\{base\}\/site-ncrs`\)/);
  assert.match(source, /const seenCursors = new Set<string>\(\);/);
  assert.match(source, /site-notifications/);
  assert.doesNotMatch(source, /setInterval\(\(\) => void refreshInbox\(\), 30_000\)/);
  assert.match(source, /new EventSource\(/);
  assert.match(source, /site-notifications\/stream/);
  assert.match(source, /stream\.onopen = \(\) => \{\s*if \(inboxScope === inboxScopeRef\.current\) setNotificationStream\("connected"\)/);
  assert.match(source, /stream\.onerror = \(\) => \{\s*if \(inboxScope === inboxScopeRef\.current\) setNotificationStream\("reconnecting"\)/);
  assert.match(source, /\{notificationStreamCopy\}/);
  assert.match(source, /setNotificationStream\("inaccessible"\)/);
  assert.match(source, /role="status" className="mt-1 flex items-center gap-1\.5 text-xs text-muted-foreground"/);
  assert.match(source, /stream\.close\(\)/);
  assert.match(source, /notification-category-filter/);
  assert.match(source, /\/site-notifications\/read-all`/);
  assert.doesNotMatch(source, /site-notifications\/commands:read-all/);
  assert.match(source, /notification-preferences/);
  assert.match(source, /variant=\{muted \? "secondary" : "outline"\}/);
  assert.match(source, /disabled=\{notificationPreferencesSaving\}/);
  assert.match(source, /await fetch\(`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/notification-preferences`[\s\S]{0,300}await refreshInbox\(\);/);
  assert.match(source, /aria-label=\{`\$\{categoryLabel\}: \$\{muted \? copy\.notificationMuted : copy\.notificationEnabled\}`\}/);
  assert.match(locale, /notificationPreferencesSaving: "Saving preferences/);
  assert.match(locale, /notificationPreferencesSaving: "جارٍ حفظ التفضيلات/);
  assert.match(locale, /notificationMuted: "Muted"/);
  assert.match(locale, /notificationEnabled: "On"/);
  assert.match(locale, /notificationMuted: "مكتومة"/);
  assert.match(locale, /notificationEnabled: "مفعّلة"/);
  assert.match(source, /reconcileNotificationMutation/);
  assert.equal((source.match(/reconcileNotificationMutation\(/g) ?? []).length, 2);
  assert.match(source, /if \(notification\.readAt\) return;[\s\S]{0,250}if \(!csrf\) return;[\s\S]{0,100}setInbox/);
  assert.match(source, /X-CSRF-Token/);
  assert.match(source, /notification\.readAt/);
  assert.match(locale, /notificationsLoading: "Loading saved notifications/);
  assert.match(locale, /notificationsLoading: "جارٍ تحميل الإشعارات المحفوظة/);
  assert.match(locale, /notificationStreamConnected: "Live updates connected"/);
  assert.match(locale, /notificationStreamConnected: "التحديثات المباشرة متصلة"/);
  assert.match(locale, /markAllNotificationsRead:/);
  assert.match(locale, /notificationPreferences:/);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /dashboardMessages\[locale\]\.siteCommandCenter/);
  assert.match(source, /"site-grade-outcome-recorded"\s*:\s*copy\.siteGradeOutcomeNoticeTitle/);
  assert.match(source, /"site-inspection-sla-breach-recorded"\s*:\s*copy\.siteInspectionSlaBreachNoticeTitle/);
  assert.match(page, /<SiteCommandCenter locale=\{locale\} timeZone=\{timeZone\}\s*>/);
  assert.match(source, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(card\.count\)/);
  assert.match(source, /const formatCount = \(count: number\) => new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(count\)/);
  assert.match(source, /formatCount\(inbox\.unreadCount\)/);
  assert.match(projectPage, /dashboard\/site\?contractId=.*projectId=/);
  assert.match(projectPage, /nav\.siteCommandCenter/);
  assert.match(page, /id="site-inspection-queue"/);
  assert.match(page, /id="site-rfi-routing"/);
  assert.match(page, /id="site-ncr-workflow"/);
  assert.match(page, /id="site-drawing-review"/);
  assert.match(page, /id(?:=|: )"site-daily-progress-report"/);
  assert.match(page, /id(?:=|: )"site-meeting-minutes"/);
  assert.match(locale, /siteCommandCenter:\s*\{[\s\S]*?title: "Site command center"/);
  assert.match(locale, /siteCommandCenter:\s*\{[\s\S]*?title: "مركز متابعة الموقع"/);
  assert.match(locale, /siteGradeOutcomeNoticeTitle: "A Site inspection outcome was recorded\."/);
  assert.match(locale, /siteGradeOutcomeNoticeTitle: "تم تسجيل نتيجة معاينة بالموقع\."/);
  assert.match(locale, /siteInspectionSlaBreachNoticeTitle: "A Site inspection response exceeded its four-hour window\."/);
  assert.match(locale, /siteInspectionSlaBreachNoticeTitle: "تجاوز الرد على معاينة الموقع المهلة المحددة بأربع ساعات\."/);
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
