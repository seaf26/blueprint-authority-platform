import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { isDashboardNavRouteActive, isPathWithinHref } from "../src/navigation/sidebar/path-match.mjs";
import {
  disciplineFreezeState,
  openFreezeBlockers,
  portfolioTotals,
  projectStage,
} from "../src/app/(main)/dashboard/projects/portfolio-overview.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

const readiness = {
  ready: false,
  packages: [
    { discipline: "architectural", state: "frozen" },
    { discipline: "structural", state: "frozen" },
    { discipline: "mep", state: "draft" },
    { discipline: "low-current", state: "draft" },
    { discipline: "civil", state: null },
  ],
  blockers: [
    { discipline: "structural", reasons: [{ type: "freeze-snapshot-stale" }] },
    {
      discipline: "mep",
      reasons: [
        {
          type: "freeze-conditions-blocked",
          blockers: [
            { type: "drawing-not-approved", drawingId: "d1", drawingNumber: "M-101", currentRevisionId: null, currentRevisionStatus: "draft" },
            { type: "major-comment-not-closed", drawingId: "d1", drawingNumber: "M-101", commentId: "c1", commentState: "open" },
          ],
        },
      ],
    },
    { discipline: "civil", reasons: [{ type: "package-missing" }] },
  ],
};

test("discipline freeze state reads the readiness record without inventing states", () => {
  assert.equal(disciplineFreezeState(readiness, "architectural"), "frozen");
  assert.equal(disciplineFreezeState(readiness, "structural"), "stale");
  assert.equal(disciplineFreezeState(readiness, "mep"), "blocked");
  assert.equal(disciplineFreezeState(readiness, "low-current"), "draft");
  assert.equal(disciplineFreezeState(readiness, "civil"), "none");
  assert.equal(openFreezeBlockers(readiness), 2);
});

test("project stage is the furthest point the records show", () => {
  assert.equal(projectStage(null, null), "design");
  assert.equal(projectStage({ ready: true }, []), "tenderReady");
  assert.equal(projectStage({ ready: true }, [{ state: "Draft", siteActivation: "Locked" }]), "contractDraft");
  assert.equal(projectStage(null, [{ state: "Active", siteActivation: "Locked" }]), "contractActive");
  assert.equal(
    projectStage(null, [
      { state: "Draft", siteActivation: "Locked" },
      { state: "Active", siteActivation: "Available" },
    ]),
    "siteActive",
  );
});

test("portfolio totals only count design for projects whose design the viewer can see", () => {
  assert.deepEqual(
    portfolioTotals([
      { readiness, contracts: [{ state: "Active", siteActivation: "Available" }, { state: "Draft", siteActivation: "Locked" }] },
      { readiness: null, contracts: null },
    ]),
    { frozen: 1, disciplines: 5, activeContracts: 1, sitesActive: 1 },
  );
});

test("the side menu lists the person's own work and company pages; the project's stages are in lifecycle order", async () => {
  // Owner picks 9 Dec 2026 ("Place bar + project sidebar": nothing is shown locked) and 10 Dec 2026 ("one menu").
  const items = await source("navigation/sidebar/sidebar-items.ts");
  const order = ['label: "Work"', 'id: "projects"', 'id: "projects-list"', 'id: "tender"', 'label: "Company"'];
  let last = -1;
  for (const marker of order) {
    const at = items.indexOf(marker);
    assert.ok(at > last, `${marker} is in order`);
    last = at;
  }
  assert.doesNotMatch(items, /disabled: true/);
  for (const projectOnly of ['id: "drawings"', 'id: "payments"', 'id: "contract"', 'id: "site-forms"']) {
    assert.ok(!items.includes(projectOnly), `${projectOnly} lives in the project route`);
  }
  // Tender keeps every role filter on its sub-entries and disappears when none apply.
  assert.match(items, /return subItems\.length > 0 \? \[\{ \.\.\.item, title, subItems \}\] : \[\]/);
  assert.doesNotMatch(items, /dashboard\/analytics/);

  const route = await source("navigation/sidebar/project-route.ts");
  assert.match(route, /return \[overview, design, tender, contractStage, \.\.\.\(isBusiness \? \[site\] : \[\]\), payments, records\];/);
  assert.match(route, /if \(reach\.kind === "tender"\) return \[tender\];/);
  assert.match(route, /needsContract: true/);
  const navMain = await source("app/(main)/dashboard/_components/sidebar/nav-main.tsx");
  assert.doesNotMatch(navMain, /Lock/);
});


test("each page marks one menu entry: Home, Projects or a project stage; section shortcuts never are", () => {
  // One menu (owner pick 10 Dec 2026): Home and Projects are separate entries and never both current.
  assert.equal(isDashboardNavRouteActive("projects", "/dashboard"), true);
  assert.equal(isDashboardNavRouteActive("projects", "/dashboard/projects"), false);
  assert.equal(isDashboardNavRouteActive("projects-list", "/dashboard/projects"), true);
  assert.equal(isDashboardNavRouteActive("projects-list", "/dashboard/projects/new"), true);
  assert.equal(isDashboardNavRouteActive("projects-list", "/dashboard"), false);
  // A project's own pages light up that project's stage, not Home or Projects.
  assert.equal(isDashboardNavRouteActive("projects", "/dashboard/projects/abc"), false);
  assert.equal(isDashboardNavRouteActive("projects-list", "/dashboard/projects/abc"), false);
  assert.equal(isDashboardNavRouteActive("projects", "/dashboard/projects/abc/design"), false);
  assert.equal(isDashboardNavRouteActive("drawings", "/dashboard/projects/abc/design/review"), true);
  assert.equal(isDashboardNavRouteActive("payments", "/dashboard/projects/abc/contracts/def/payments"), true);
  assert.equal(isPathWithinHref("/dashboard/projects/abc", "/dashboard/projects/abc#tender"), false);
});

test("overview and project pages use the shared header, banner and status blocks in EN and AR", async () => {
  const [overview, project, locales] = await Promise.all([
    source("app/(main)/dashboard/default/page.tsx"),
    source("app/(main)/dashboard/projects/[projectId]/page.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  assert.match(overview, /<RuleBanner title=\{copy\.ruleTitle\}>/);
  assert.match(overview, /<PageHeader/);
  assert.match(overview, /<StatStrip/);
  assert.match(overview, /projectDesignTenderReadiness\(handle, project\.id\)/);
  assert.match(project, /<PageHeader/);
  assert.match(project, /<PartTiles /);
  for (const anchor of ["drawings", "tender", "contracts", "settings"]) {
    assert.match(project, new RegExp(`<Card id="${anchor}"`));
  }
  assert.ok(project.indexOf('id="contracts"') < project.indexOf('id="settings"'), "settings come after the workflow sections");
  assert.match(locales, /overviewTitle: "Portfolio overview"/);
  assert.match(locales, /overviewTitle: "نظرة عامة على المحفظة"/);
  assert.match(locales, /activeHierarchy: "Active hierarchy"/);
  assert.match(locales, /activeHierarchy: "النطاق الحالي"/);
});
