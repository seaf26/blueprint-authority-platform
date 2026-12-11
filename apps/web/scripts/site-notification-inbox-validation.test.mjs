import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { parseSiteNotificationInbox } from "../src/lib/site-notification-inbox.mjs";

const notification = {
  id: "a0000000-0000-4000-8000-000000000001",
  category: "assigned",
  title: "An inspection was assigned",
  systemNoticeCode: "rfi-response-issued",
  targetPath:
    "/dashboard/site/inspections/a0000000-0000-4000-8000-000000000002?projectId=a0000000-0000-4000-8000-000000000003&contractId=a0000000-0000-4000-8000-000000000004",
  readAt: null,
  occurredAt: "2026-11-09T10:00:00.000Z",
};

test("Site notification snapshots validate fields and project only approved data", () => {
  const parsed = parseSiteNotificationInbox({ items: [notification], unreadCount: 1, mutedCategories: ["overdue"] });
  assert.deepEqual(parsed, { items: [notification], unreadCount: 1, mutedCategories: ["overdue"] });
  const projected = parseSiteNotificationInbox({ items: [{ ...notification, storagePath: "/private/object" }], unreadCount: 1, mutedCategories: [] });
  assert.deepEqual(projected?.items[0], notification);
  assert.equal(parseSiteNotificationInbox({ items: [{ ...notification, targetPath: "javascript:alert(1)" }], unreadCount: 1, mutedCategories: [] }), null);
  assert.equal(parseSiteNotificationInbox({ items: [{ ...notification, systemNoticeCode: "unknown-code" }], unreadCount: 1, mutedCategories: [] }), null);
  assert.equal(parseSiteNotificationInbox({ items: [notification], unreadCount: 1, mutedCategories: ["overdue", "overdue"] }), null);
  assert.equal(parseSiteNotificationInbox({ items: [notification], unreadCount: Number.MAX_SAFE_INTEGER + 1, mutedCategories: [] }), null);
  assert.equal(
    parseSiteNotificationInbox({
      items: [{ ...notification, systemNoticeCode: "site-inspection-sla-breach-recorded" }],
      unreadCount: 1,
      mutedCategories: [],
    })?.items[0]?.systemNoticeCode,
    "site-inspection-sla-breach-recorded",
  );
  assert.equal(
    parseSiteNotificationInbox({
      items: [{ ...notification, systemNoticeCode: "shop-drawing-third-rejection-escalation" }],
      unreadCount: 1,
      mutedCategories: [],
    })?.items[0]?.systemNoticeCode,
    "shop-drawing-third-rejection-escalation",
  );
});

test("team change decisions accept only the exact internal team-card destination", async () => {
  const projectId = "a0000000-0000-4000-8000-000000000003";
  const contractId = "a0000000-0000-4000-8000-000000000004";
  const changeId = "a0000000-0000-4000-8000-000000000005";
  const workspace = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/team/site-team-workspace.tsx", import.meta.url), "utf8");
  const valid = {
    items: [{ ...notification, category: "approved", systemNoticeCode: "site-team-change-approved", targetPath: `/dashboard/projects/${projectId}/contracts/${contractId}/team#site-team-change-${changeId}` }],
    unreadCount: 1,
    mutedCategories: [],
  };

  assert.deepEqual(parseSiteNotificationInbox(valid)?.items[0]?.targetPath, valid.items[0].targetPath);
  assert.equal(parseSiteNotificationInbox({ ...valid, items: [{ ...valid.items[0], targetPath: `/dashboard/projects/${projectId}/contracts/${contractId}/team#other` }] }), null);
  assert.equal(parseSiteNotificationInbox({ ...valid, items: [{ ...valid.items[0], targetPath: `/dashboard/projects/${projectId}/contracts/${contractId}/team#site-team-change-${changeId}?next=https://example.test` }] }), null);
  assert.match(workspace, /id=\{`site-team-change-\$\{item\.id\}`\}/);
});

test("the ordinary inbox BFF and SSE client share the strict notification parser", async () => {
  const [client, bff, openapi] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/site.yaml", import.meta.url), "utf8"),
  ]);
  assert.match(client, /parseSiteNotificationInbox\(payload\)/);
  assert.match(client, /parseSiteNotificationInbox\(JSON\.parse\(event\.data\)\)/);
  assert.match(bff, /parseSiteNotificationInbox\(\(await result\.response\.json\(\)\)\?\.data\)/);
  assert.match(openapi, /site-inspection-sla-breach-recorded/);
  assert.match(openapi, /shop-drawing-third-rejection-escalation/);
  assert.match(openapi, /site-team-change-approved/);
  assert.match(openapi, /site-team-change-rejected/);
});

test("the monthly quality report notice is accepted, so it does not hide the rest of the inbox", async () => {
  const { parseSiteNotificationInbox } = await import("../src/lib/site-notification-inbox.mjs");
  const id = "a7d8a8f3-ba01-4339-8d7c-b959b7e941c6";
  const p = "ea58c72a-1f48-4d41-8c11-24e156fe1f99";
  const c = "bb89e6ae-66b1-4e53-9572-fd98b1b64896";
  const item = (targetPath) => ({ id, category: "assigned", title: "x", systemNoticeCode: null, targetPath, readAt: null, occurredAt: "2026-12-11 14:36:38" });
  assert.ok(parseSiteNotificationInbox({ items: [item(`/dashboard/site/quality-report?projectId=${p}&contractId=${c}&month=2026-12`)], unreadCount: 1, mutedCategories: [] }));
  assert.equal(parseSiteNotificationInbox({ items: [item(`/dashboard/site/quality-report?projectId=${p}&contractId=${c}&month=x`)], unreadCount: 1, mutedCategories: [] }), null);
});
