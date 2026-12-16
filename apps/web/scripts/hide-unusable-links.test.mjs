import { canOpenSiteInspections } from "../src/navigation/access/site-inspection-access.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner decision 2026-12-09 ("Hide the links"): people should not see links to pages they cannot open.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("only contractor and consultant companies get links to a single inspection request", () => {
  assert.equal(canOpenSiteInspections(["Owner"]), false);
  assert.equal(canOpenSiteInspections(["Client"]), false);
  assert.equal(canOpenSiteInspections(["Contractor"]), true);
  assert.equal(canOpenSiteInspections(["Consultant"]), true);
  assert.equal(canOpenSiteInspections(["Owner", "Consultant"]), true);
  // Not known: keep the link; the inspection page itself still refuses people who may not open it.
  assert.equal(canOpenSiteInspections(null), true);
});

test("every list that links to a single inspection asks first", async () => {
  const lists = [
    "app/(main)/dashboard/site/site-inspection-history.tsx",
    "app/(main)/dashboard/site/site-inspection-queue.tsx",
    "app/(main)/dashboard/site/site-command-center.tsx",
    "app/(main)/dashboard/site/report/site-period-report.tsx",
    "app/(main)/dashboard/projects/[projectId]/site-quality/project-site-quality-workspace.tsx",
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx",
  ];
  for (const path of lists) {
    assert.match(await source(path), /const canOpenInspections = useCanOpenSiteInspections\(\);/, path);
  }
  for (const path of [
    "app/(main)/dashboard/site/inspections-overview.tsx",
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/site-inspection-sla/breach-history.tsx",
  ]) {
    assert.match(await source(path), /<WhenCanOpenSiteInspections/, path);
  }
  const layout = await source("app/(main)/dashboard/layout.tsx");
  assert.match(layout, /<ViewerAccessProvider companyTypes=\{account\.customer\.companyTypes\}>/);
});

test("the Drawings page shows register links only when the register can be read", async () => {
  const page = await source("app/(main)/dashboard/projects/[projectId]/design/page.tsx");
  assert.match(page, /const canOpenComments = comments\.status === "ready";/);
  // Owner pick 9 Dec 2026: the register links are the Design tabs, each shown only when the API lets the person open it.
  const tabs = await source("app/(main)/dashboard/projects/[projectId]/design/layout.tsx");
  assert.match(tabs, /transmittals\?\.status === "ok"/);
  assert.match(tabs, /approvalLog\?\.status === "ok"/);
  assert.match(tabs, /comments\?\.status === "ready"/);
  assert.doesNotMatch(page, /design\/transmittals`\}>/);
  const comments = await source("app/(main)/dashboard/projects/[projectId]/design/comments/page.tsx");
  assert.match(comments, /\{result\.status === "ready" \? \(\s*<>\s*<ExportCsvButton/);
});

test("Team chat leaves the sidebar once the chosen contract's chat refuses this person", async () => {
  const hook = await source("app/(main)/dashboard/_components/sidebar/use-team-chat-access.ts");
  assert.match(hook, /fetch\(`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/team-chat`/);
  assert.match(hook, /const refused = response\.status === 403 \|\| response\.status === 404;/);
  const sidebar = await source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx");
  assert.match(sidebar, /hideTeamChat: canReadTeamChat === false/);
  const route = await source("navigation/sidebar/project-route.ts");
  assert.match(route, /if \(!contractId \|\| hideTeamChat \|\|/);
});

test("Activity log rows link to a transmittal only for people who can open transmittals", async () => {
  const { activityRecordHref } = await import(
    "../src/app/(main)/dashboard/projects/[projectId]/activity/activity-log.mjs"
  );
  const projectId = "1c9ada8a-f4f2-41ac-8493-3906c6f88e1c";
  const item = {
    action: "design.transmittal.issued",
    recordId: "14b187f8-4f94-4b01-be65-b92992b76972",
    phase: "design",
  };
  assert.match(activityRecordHref(projectId, item), /\/design\/transmittals\/14b187f8/);
  assert.equal(activityRecordHref(projectId, item, { canOpenTransmittals: false }), null);
  const page = await source("app/(main)/dashboard/projects/[projectId]/activity/page.tsx");
  assert.match(page, /const links = \{ canOpenTransmittals: transmittalsProbe\.status === "ok" \};/);
});
