import {
  ACTIVITY_ACTION_KEYS,
  activityActionKey,
  activityApiPath,
  activityLogHref,
  activityQuery,
  activityRecordHref,
  groupActivityByDay,
  parseActivityLog,
} from "../src/app/(main)/dashboard/projects/[projectId]/activity/activity-log.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const P = "11111111-1111-4111-8111-111111111111";
const E = "22222222-2222-4222-8222-222222222222";
const R = "33333333-3333-4333-8333-333333333333";
const C = "44444444-4444-4444-8444-444444444444";
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

const item = (extra = {}) => ({
  eventId: E,
  phase: "design",
  action: "design.transmittal.issue",
  occurredAt: "2026-12-05T21:30:00.000Z",
  actorLabel: "Delta Engineer",
  companyLabel: "Delta Design",
  side: "other",
  recordId: R,
  contractId: null,
  ...extra,
});
const page = (extra = {}) => ({ projectId: P, viewerSide: "owner", items: [item()], nextCursor: null, ...extra });

test("parses a page and refuses anything outside the documented shape", () => {
  const log = parseActivityLog(page({ nextCursor: "MjAyNi0xMi0wNQ" }));
  assert.equal(log.viewerSide, "owner");
  assert.equal(log.items[0].id, E);
  assert.equal(log.nextCursor, "MjAyNi0xMi0wNQ");
  assert.equal("metadata" in log.items[0], false);

  assert.equal(parseActivityLog(page({ viewerSide: "admin" })), null);
  assert.equal(parseActivityLog(page({ nextCursor: "bad cursor!" })), null);
  assert.equal(parseActivityLog(page({ items: [item({ phase: "bids" })] })), null);
  assert.equal(parseActivityLog(page({ items: [item({ side: "consultant" })] })), null);
  assert.equal(parseActivityLog(page({ items: [item({ occurredAt: "yesterday" })] })), null);
  assert.equal(parseActivityLog(page({ items: [item({ recordId: "not-a-uuid" })] })), null);
  assert.equal(parseActivityLog(page({ items: [item({ action: "" })] })), null);
});

test("reads only known filters from the address and builds matching links and API paths", () => {
  assert.deepEqual(activityQuery({ phase: "tender", before: "abc_-1" }), { phase: "tender", before: "abc_-1" });
  assert.deepEqual(activityQuery({ phase: "bids", before: "x y" }), { phase: null, before: null });
  assert.deepEqual(activityQuery({ phase: ["site", "design"] }), { phase: "site", before: null });

  assert.equal(activityLogHref(P), `/dashboard/projects/${P}/activity`);
  assert.equal(
    activityLogHref(P, { phase: "site", before: "abc" }),
    `/dashboard/projects/${P}/activity?phase=site&before=abc`,
  );
  assert.equal(activityApiPath(P, { phase: null, before: null }), `/api/v1/projects/${P}/activity`);
  assert.equal(
    activityApiPath(P, { phase: "payments", before: "abc" }),
    `/api/v1/projects/${P}/activity?phase=payments&before=abc`,
  );
});

test("names actions in plain words, with a phase fallback for codes without their own label", () => {
  assert.equal(activityActionKey("design.transmittal.issue"), "design.transmittal.issue");
  assert.equal(activityActionKey("site.ir.evidence.download.completed"), "file-downloaded");
  assert.equal(activityActionKey("design.drawing-revision.viewer.opened"), "file-opened");
  assert.equal(activityActionKey("site.drawing.evidence.preview.completed"), "file-opened");
  assert.equal(activityActionKey("contracts.programme.decision"), null);
});

test("links transmittal actions to the transmittal and contract actions to the contract", () => {
  assert.equal(
    activityRecordHref(P, parseActivityLog(page()).items[0]),
    `/dashboard/projects/${P}/design/transmittals/${R}`,
  );
  const contract = { phase: "contract", action: "contracts.site-handover.sign", recordId: R, contractId: C };
  assert.equal(activityRecordHref(P, contract), `/dashboard/projects/${P}/contracts/${C}`);
  assert.equal(
    activityRecordHref(P, { ...contract, phase: "payments" }),
    `/dashboard/projects/${P}/contracts/${C}/payments`,
  );
  assert.equal(
    activityRecordHref(P, { phase: "design", action: "design.drawing.register", recordId: R, contractId: null }),
    null,
  );
});

test("groups by calendar day in the project time zone, keeping newest first", () => {
  const items = parseActivityLog(
    page({
      items: [
        item({ eventId: "55555555-5555-4555-8555-555555555551", occurredAt: "2026-12-05T22:30:00Z" }),
        item({ eventId: "55555555-5555-4555-8555-555555555552", occurredAt: "2026-12-05T21:00:00Z" }),
        item({ eventId: "55555555-5555-4555-8555-555555555553", occurredAt: "2026-12-04T09:00:00Z" }),
      ],
    }),
  ).items;
  const cairo = groupActivityByDay(items, "Africa/Cairo");
  assert.deepEqual(
    cairo.map((group) => [group.day, group.items.length]),
    [
      ["2026-12-06", 1],
      ["2026-12-05", 1],
      ["2026-12-04", 1],
    ],
  );
  const utc = groupActivityByDay(items, "Not/AZone");
  assert.deepEqual(
    utc.map((group) => [group.day, group.items.length]),
    [
      ["2026-12-05", 2],
      ["2026-12-04", 1],
    ],
  );
});

test("every labelled action and phase has English and Arabic copy", async () => {
  const locale = await source("lib/i18n/dashboard-locale.ts");
  const blocks = locale.split("    activityLog: {\n").slice(1);
  assert.equal(blocks.length, 2, "one activity log block per language");
  for (const block of blocks) {
    const actions = block.slice(block.indexOf("      actions: {"), block.indexOf("\n      },\n    },"));
    for (const key of [...ACTIVITY_ACTION_KEYS, "fallback", "file-downloaded", "file-opened"]) {
      const quoted = /^[a-z]+$/.test(key) ? `        ${key}: ` : `        "${key}": `;
      assert.ok(actions.includes(quoted), `missing copy for ${key}`);
    }
    for (const phase of ["project", "design", "tender", "contract", "site", "payments"]) {
      assert.ok(block.includes(`        ${phase}: "`), `missing phase ${phase}`);
    }
  }
});

test("the page reads the log through the session, never shows audit details, and the sidebar opens it per project", async () => {
  const pageSource = await source("app/(main)/dashboard/projects/[projectId]/activity/page.tsx");
  assert.match(pageSource, /onboardingSessionRequest\(handle, "GET", activityApiPath\(projectId, query\)\)/);
  assert.match(pageSource, /httpStatus === 404\) return <Unavailable/);
  assert.doesNotMatch(pageSource, /\.metadata\b/);
  assert.match(pageSource, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(pageSource, /<code className="text-muted-foreground text-xs" dir="ltr">/);

  const nav = await source("navigation/sidebar/sidebar-items.ts");
  assert.match(nav, /id: "activity-log"/);
  assert.match(
    nav,
    /case "activity-log":\s*\n\s*return project \? \{ \.\.\.link, url: `\$\{project\}\/activity` \} : \{ \.\.\.link, disabled: true \};/,
  );
  assert.match(nav, /"activity-log": messages\.activityLog/);
});
