import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner report 2026-12-10: "All my work" (and Home) must keep the chosen project in the header picker; a project is
// un-chosen only on purpose from the picker, and someone with one project always has it.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("All my work shows the company menu but keeps the chosen project", async () => {
  const [context, sidebar, routeNav] = await Promise.all([
    source("app/(main)/dashboard/_components/work-context.tsx"),
    source("app/(main)/dashboard/_components/sidebar/app-sidebar.tsx"),
    source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx"),
  ]);
  // The leave action only records where "All my work" was pressed; it never clears the remembered project.
  assert.match(context, /<LeaveProject\.Provider value=\{\(\) => setAllWork\(\{ from: pathname, left: false \}\)\}>/);
  assert.doesNotMatch(context, /setLeaving|current = fromAddress\.projectId \? remembered : \{\}/);
  // It ends at the next project page once the page where it was pressed is left, even the same project page.
  assert.match(context, /const showingAllWork = allWork !== null && \(!allWork\.left \|\| !fromAddress\.projectId\);/);
  assert.match(context, /if \(allWork !== null && !allWork\.left && pathname !== allWork\.from\) setAllWork\(\{ \.\.\.allWork, left: true \}\);/);
  // The sidebar switches menus; the place bar still reads the chosen project from the unchanged work context.
  assert.match(sidebar, /const project = showingAllWork \? undefined : chosen;/);
  assert.match(sidebar, /sidebarItemsFor\(locale, companyTypes, accessGrants, context\)/);
  assert.match(routeNav, /leaveProject\(\);[\s\S]*router\.push\("\/dashboard"\);/);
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
