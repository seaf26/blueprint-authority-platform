import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner report 2026-12-10: Home must keep the chosen project in the header picker; a project is un-chosen only on
// purpose from the picker, and someone with one project always has it. The same day the owner picked "one menu":
// the side menu is the same on every page, so the "All my work" switch between two menus is gone.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("one menu on every page: own work on top, the chosen project's stages under its name, company at the bottom", async () => {
  const [context, sidebar, routeNav, navMain, items] = await Promise.all([
    source("app/(main)/dashboard/_components/work-context.tsx"),
    source("app/(main)/dashboard/_components/sidebar/app-sidebar.tsx"),
    source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx"),
    source("app/(main)/dashboard/_components/sidebar/nav-main.tsx"),
    source("navigation/sidebar/sidebar-items.ts"),
  ]);
  // The menu no longer switches: the chosen project's block is shown whenever a project is chosen, on any page.
  assert.match(sidebar, /const project = context\.projectId \? projects\.find\(\(\{ id \}\) => id === context\.projectId\) : undefined;/);
  assert.match(sidebar, /const items = sidebarItemsFor\(locale, companyTypes, accessGrants, context\)\.map\(/);
  assert.match(sidebar, /project \? <ProjectRouteNav locale=\{locale\} companyTypes=\{companyTypes\} project=\{project\} \/> : undefined/);
  // The project block is drawn after the first group (Home, Projects) and before the company pages.
  assert.match(navMain, /\{index === 0 \? project : null\}/);
  assert.match(navMain, /\{index > 0 \? <SidebarSeparator \/> : null\}/);
  // No second menu to switch to, so nothing leaves the project or hides its stages.
  assert.doesNotMatch(routeNav, /allMyWork|leaveProject|useLeaveProject/);
  assert.doesNotMatch(context, /LeaveProject|ShowingAllWork|allWork/);
  assert.doesNotMatch(sidebar, /showingAllWork/);
  // The project block names itself and its project.
  assert.match(routeNav, /\{copy\.projectContext\}/);
  assert.match(routeNav, /<bdi dir="auto">\{project\.label\}<\/bdi>/);
  // The person's own tender lists are named in the plural so they are not taken for the project's Tender stage.
  assert.match(items, /tender: messages\.tendersList,/);
});

test("the menu's own entries and the project stages never share an icon, and Home tiles use the stage icons", async () => {
  const [items, icons, routeNav, tiles, locale] = await Promise.all([
    source("navigation/sidebar/sidebar-items.ts"),
    source("navigation/sidebar/project-stage-icons.ts"),
    source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx"),
    source("app/(main)/dashboard/_components/project-parts.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  const used = (text) => [...text.matchAll(/(?:icon|\w+): ([A-Z]\w+),/g)].map((match) => match[1]);
  const stageIcons = new Set(used(icons.slice(icons.indexOf("PROJECT_STAGE_ICONS"))));
  assert.equal(stageIcons.size, 7, "one icon per stage");
  for (const icon of used(items.slice(items.indexOf("export const sidebarItems")))) {
    assert.ok(!stageIcons.has(icon), `${icon} is used by a menu entry and a project stage`);
  }
  assert.match(routeNav, /PROJECT_STAGE_ICONS\[stage\.id\]/);
  assert.equal((tiles.match(/PROJECT_STAGE_ICONS\[part\.id\]/g) ?? []).length, 2);
  assert.match(locale, /tendersList: "Tenders",/);
  assert.match(locale, /tendersList: "المناقصات",/);
});

test("the picker has a visible Clear project choice in EN and AR, hidden for a sole project", async () => {
  const [placeBar, context, locale] = await Promise.all([
    source("app/(main)/dashboard/_components/header/place-bar.tsx"),
    source("app/(main)/dashboard/_components/work-context.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  assert.match(placeBar, /const canClear = current !== undefined && \(projects\.length > 1 \|\| hasMore\);/);
  assert.match(placeBar, /clearProject\(\);\s*go\("\/dashboard"\);/);
  assert.match(placeBar, /\{copy\.clearProjectChoice\}/);
  assert.match(locale, /clearProjectChoice: "Clear project choice",/);
  assert.match(locale, /clearProjectChoice: "إلغاء اختيار المشروع",/);
  // While still on the project's page, the cleared choice is not re-chosen from the address.
  assert.match(context, /const current: RememberedWorkContext = clearingFrom !== null \? \{\} : rememberWorkContext\(remembered, fromAddress\);/);
});

test("a sole project is chosen by default on the server", async () => {
  const layout = await source("app/(main)/dashboard/layout.tsx");
  assert.match(layout, /const soleProjectId = projectListComplete && pickerProjects\.length === 1 \? pickerProjects\[0\]\?\.id : undefined;/);
});
