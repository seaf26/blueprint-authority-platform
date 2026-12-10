import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner pick 9 Dec 2026 ("Place bar + project sidebar"): no sidebar entry is ever locked, so the old hover nudge on
// the project picker is gone. Outside a project the sidebar lists only the person's own work; inside, the project's
// stages, and a stage that needs a contract links to the contract list instead of being greyed out.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("no sidebar entry is shown locked; a stage that needs a contract points to the contract list", async () => {
  const [nav, items, route, stages, globals] = await Promise.all([
    source("app/(main)/dashboard/_components/sidebar/nav-main.tsx"),
    source("navigation/sidebar/sidebar-items.ts"),
    source("navigation/sidebar/project-route.ts"),
    source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx"),
    source("app/globals.css"),
  ]);
  assert.doesNotMatch(nav, /data-needs-project|PROJECT_FIRST_HINT_ID|<Lock/);
  assert.doesNotMatch(items, /disabled: true|PICK_A_PROJECT/);
  assert.match(route, /url: chooseContract, pages: \[\], needsContract: true/);
  assert.match(stages, /copy\.chooseContractFirst/);
  assert.doesNotMatch(globals, /project-picker-nudge/);
});

test("the place bar and project route are bilingual", async () => {
  const locale = await source("lib/i18n/dashboard-locale.ts");
  for (const text of ['allMyWork: "All my work"', 'allMyWork: "كل أعمالي"', 'chooseContractFirst: "Choose a contract"', 'chooseContractFirst: "اختر عقدًا"', 'placeLabel: "Where you are"', 'placeLabel: "موقعك الآن"']) {
    assert.ok(locale.includes(text), text);
  }
});
