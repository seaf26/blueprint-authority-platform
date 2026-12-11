import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 11 Dec 2026 (UX plan step 3): a menu and search that show every page and action the person may use.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the Tenders lists start open", async () => {
  const nav = await source("app/(main)/dashboard/_components/sidebar/nav-main.tsx");
  assert.match(nav, /if \(item\.id === "tender"\) return true;/);
});

test("every stage's pages can be opened from the menu, not only the current stage", async () => {
  const route = await source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx");
  assert.match(route, /<SidebarMenuAction/);
  assert.match(route, /const showPages = \(current \|\| openStages\.includes\(stage\.id\)\)/);
});

test("each tender page in the menu is one that exists, proved by the read the page itself makes", async () => {
  const pages = await source("navigation/sidebar/tender-pages.ts");
  const paths = [...pages.matchAll(/path: "([^"]+)"/g)].map((match) => match[1]);
  assert.equal(paths.length, 12);
  for (const path of paths) {
    const files = await readdir(new URL(`../src/app/(main)/dashboard/tenders/[tenderId]/${path}`, import.meta.url));
    assert.ok(files.includes("page.tsx"), `${path} has a page`);
  }
  const route = await source("app/api/tenders/[tenderId]/menu/route.ts");
  assert.match(route, /onboardingSessionRequest\(handle, "GET", `\/api\/v1\/tenders\/\$\{tenderId\}\/\$\{read\}`\)/);
  assert.match(route, /status === "ok"/, "a page shows only when its read succeeds");
  assert.match(route, /id !== "letterOfAward" \|\| bidder/, "the letter of award page is the bidder's");
});

test("search finds the project's pages and things to do, in both languages, with Ctrl+K", async () => {
  const search = await source("app/(main)/dashboard/_components/header/search-dialog.tsx");
  assert.match(search, /useProjectRoute\(\)/);
  assert.match(search, /e\.key === "j" \|\| e\.key === "k"/);
  assert.match(search, /dashboardMessages\.en\.search\.actions\[action\.id\], dashboardMessages\.ar\.search\.actions\[action\.id\]/);
  assert.match(search, /action\.pages\.every\(\(page\) => urls\.has\(page\)\)/, "an action shows only with its page");
  const locale = await source("lib/i18n/dashboard-locale.ts");
  const ids = [...search.matchAll(/\{ id: "([a-zA-Z]+)", pages:/g)].map((match) => match[1]);
  assert.ok(ids.length >= 20);
  const blocks = [...locale.matchAll(/\n      actionsGroup: "[^"]+",\n      actions: \{\n([\s\S]*?)\n      \},/g)].map((match) => match[1]);
  assert.equal(blocks.length, 2, "one list of actions in English, one in Arabic");
  for (const block of blocks) for (const id of ids) assert.match(block, new RegExp(`\\n?        ${id}: "`), id);
});

test("gaps found 11 Dec: contract-only staff get their projects, accepted letters get a neutral label, owner staff no site jobs", async () => {
  const home = await source("app/(main)/dashboard/page.tsx");
  assert.match(home, /projects=\{\[\.\.\.projectRows, \.\.\.reachedProjects\]\}/);
  const letter = await source("app/(main)/dashboard/tenders/[tenderId]/letter-of-award/letter-of-award-response.tsx");
  assert.match(letter, /letter\.state === "declined" \? text\.declineReason : text\.responseNote/);
  const search = await source("app/(main)/dashboard/_components/header/search-dialog.tsx");
  assert.match(search, /if \(action\.id\.startsWith\("site"\) && !siteTeam\) return \[\];/);
});

test("step 4: each site form starts in one click, and New change request marks the change form", async () => {
  const forms = await source("app/(main)/dashboard/site/forms/site-forms-workspace.tsx");
  assert.match(forms, /onClick=\{\(\) => start\(definition\.type\)\}/);
  assert.doesNotMatch(forms, /setNewType/, "no drop-down plus Start step");
  const changes = await source("app/(main)/dashboard/site/changes/page.tsx");
  assert.match(changes, /&start=scope-change-request/);
});

test("step 4: claiming an inspection opens it at the grade form", async () => {
  const queue = await source("app/(main)/dashboard/site/site-inspection-queue.tsx");
  assert.match(queue, /router\.push\(`\/dashboard\/site\/inspections\/\$\{inspectionId\}\?contractId=\$\{contractId\}&projectId=\$\{projectId\}#grade`\)/);
  const detail = await source("app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx");
  assert.match(detail, /<div id="grade" className="scroll-mt-24">/);
});

test("step 4: the designer sees the new-revision form open; a transmittal draft needs no extra confirm, issuing still does", async () => {
  const drawing = await source("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/drawing-workspace.tsx");
  assert.match(drawing, /\{canSubmit \? \(\s*\/\/ The form carries its own heading\.\s*<section id="new-revision"/);
  const composer = await source("app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx");
  assert.match(composer, /onClick=\{\(\) => void createDraft\(true\)\}/);
  assert.match(composer, /onClick=\{\(\) => void issueTransmittal\(\)\}/, "issuing still asks first");
});

test("search offers contract changes only to people holding the matching permission", async () => {
  const search = await source("app/(main)/dashboard/_components/header/search-dialog.tsx");
  assert.match(search, /id: "boq", pages: \["contract-draft"\], needs: \["contract\.draft\.manage", "contract\.draft\.create"\]/);
  assert.match(search, /id: "appointments", pages: \["contract-appointments"\], needs: \["contract\.execution-appointment\.manage"\]/);
  assert.match(search, /action\.needs && held\.length > 0 && !action\.needs\.some/);
});

test("the Site page shows its history at once, where the contractor disputes, resubmits and answers NCRs", async () => {
  const page = await source("app/(main)/dashboard/site/page.tsx");
  assert.match(page, /<section aria-labelledby="site-history-title"/);
  assert.match(page, /<h2 id="site-history-title"[^>]*>\s*\{groups\.history\}/);
  assert.doesNotMatch(page, /<details/);
});
