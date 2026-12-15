import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { knownProjectStage } from "../src/app/(main)/dashboard/projects/portfolio-overview.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

// Owner report 2026-12-10: "the main features do not appear right away and the home page is still weak".
test("Home puts each project's parts one click away, built from the same route as the sidebar", async () => {
  const [page, home, parts, tiles] = await Promise.all([
    source("app/(main)/dashboard/page.tsx"),
    source("app/(main)/dashboard/_home/role-home.tsx"),
    source("navigation/sidebar/project-parts.ts"),
    source("app/(main)/dashboard/_components/project-parts.tsx"),
  ]);
  assert.match(parts, /projectRouteFor\(locale, \{/, "the parts come from the project's sidebar route");
  assert.match(page, /return projectPartsFor\(locale, \{/);
  assert.match(page, /parts: partsOf\(project, detail\[index\]\?\.contracts\)/);
  assert.match(page, /if \(project\.query\) return \[\];/, "a design-view project offers only its own view");
  assert.match(home, /<PartTiles/);
  assert.match(home, /<PartLinks/);
  assert.match(tiles, /href=\{part\.url\}/);
  // The projects come before the side panels, and after the waiting list only when something is waiting.
  assert.ok(home.indexOf('id="home-waiting"') < home.indexOf('id="home-projects"'));
  assert.ok(home.indexOf('id="home-projects"') < home.indexOf("<LeftOffPanel"));
});

// The owner approved rebuilding the project Overview the same way on 2026-12-10.
test("the project Overview starts with where the project stands, using the same parts as Home", async () => {
  const page = await source("app/(main)/dashboard/projects/[projectId]/page.tsx");
  assert.match(page, /projectPartsFor\(locale, \{/);
  assert.match(page, /const stage = knownProjectStage\(/);
  assert.match(page, /<StageBar /);
  assert.match(page, /<PartTiles /);
  assert.ok(page.indexOf('id="overview-where"') < page.indexOf("<ProjectProfileCard"), "status comes first");
  assert.match(
    page,
    /result\.status === "ready" && !scopeQuery \? await currentCustomer\(handle\) : null/,
    "a design-view visit is offered only its own view",
  );
  // The many contract links are folded away under one main button.
  assert.match(page, /\{copy\.openContract\}/);
  // UX plan step 4 (owner request 11 Dec 2026): the contract's pages show at once, not behind a fold.
  assert.match(page, /<div>\s*<p[^>]*>\s*\{copy\.moreForContract\}/);
});

test("no stage is shown to someone who cannot see enough to know it", () => {
  const empty = { status: "ready", contracts: [] };
  const active = { status: "ready", contracts: [{ state: "Active", siteActivation: "Available" }] };
  // A company member without design or contract access gets "not found" and an empty list, not "Design".
  assert.equal(knownProjectStage({ status: "inaccessible" }, empty, true), null);
  assert.equal(knownProjectStage({ status: "ready", ready: false }, empty, true), "design");
  assert.equal(knownProjectStage({ status: "ready", ready: true }, empty, true), "tenderReady");
  assert.equal(knownProjectStage({ status: "ready", ready: true }, empty, false), null);
  assert.equal(knownProjectStage({ status: "inaccessible" }, active, false), "siteActive");
});

test("Home leaves out lists with nothing in them instead of drawing empty boxes", async () => {
  const [home, leftOff] = await Promise.all([
    source("app/(main)/dashboard/_home/role-home.tsx"),
    source("app/(main)/dashboard/_home/left-off.tsx"),
  ]);
  assert.match(home, /\{rows\.length > 0 \? \(\s*<section\s+aria-labelledby="home-waiting"/);
  assert.doesNotMatch(home, /copy\.needs\.emptyTitle/, "no 'nothing is waiting' box; the brief already says it");
  assert.match(home, /<LeftOffPanel accountId=\{accountId\} hideWhenEmpty locale=\{locale\} \/>/);
  assert.match(leftOff, /if \(hideWhenEmpty && \(drafts === null \|\| drafts\.length === 0\)\) return null;/);
  assert.match(home, /if \(!showMix && !showWeek && !showStages\) return null;/);
});

test("every project part has its wording in English and Arabic", async () => {
  const copy = await source("lib/i18n/role-home-copy.ts");
  const blocks = [...copy.matchAll(/parts: \{([\s\S]*?)\n {4}\},/g)].map((match) =>
    [...match[1].matchAll(/^\s+(\w+):/gm)].map((key) => key[1]),
  );
  assert.equal(blocks.length, 2, "one block per language");
  assert.deepEqual(blocks[0], ["overview", "design", "tender", "contract", "site", "payments", "records"]);
  assert.deepEqual(blocks[1], blocks[0]);
});
