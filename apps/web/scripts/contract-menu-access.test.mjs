import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

// Owner decisions 9 Dec 2026 ("show links only if the viewer can open the page") and 16 Dec 2026 ("hide the links").
test("every contract page in the menu is checked against its own server route", async () => {
  const route = await read("navigation/sidebar/project-route.ts");
  const pages = [...route.matchAll(/\{ id: "(contract-[a-z-]+)", title: copy\.contract/g)].map((match) => match[1]);
  assert.ok(pages.length >= 7, "the contract stage lists its pages");
  const table = route.slice(route.indexOf("CONTRACT_PAGE_ACCESS_ROUTES"), route.indexOf("} as const;"));
  for (const page of pages) assert.match(table, new RegExp(`"${page}": "[a-z-]+"`), `${page} has an access route`);
  for (const [, api] of table.matchAll(/: "([a-z-]+)"/g)) {
    await readFile(new URL(`app/api/contracts/[contractId]/${api}/route.ts`, root), "utf8");
  }
  assert.match(route, /\.filter\(\(page\) => !refused\.has\(page\.id\)\)/, "refused contract pages are left out");
});

test("the side menu passes the refused contract pages to the route", async () => {
  const nav = await read("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx");
  assert.match(nav, /useRefusedContractPages\(context\.contractId, CONTRACT_PAGE_ACCESS_ROUTES\)/);
  assert.match(nav, /refusedContractPages,\n\s+\}\)/);
  const hook = await read("app/(main)/dashboard/_components/sidebar/use-contract-access.ts");
  assert.match(hook, /response\.status === 403 \|\| response\.status === 404/, "only a refusal hides a link");
  assert.match(hook, /=== false\)/, "a page stays listed while its answer is unknown");
});

test("the CEO sees the Execution Consultant list without the appoint form or end buttons", async () => {
  const panel = await read("app/(main)/dashboard/_components/consultant-appointments-panel.tsx");
  assert.match(panel, /canManage && appointment\.status === "active"/);
  assert.match(panel, /canManage && companies\.length > 0/);
  const page = await read("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/appointments/page.tsx");
  assert.match(page, /can_manage/);
});
