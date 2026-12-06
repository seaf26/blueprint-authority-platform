import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const route = new URL("src/app/(main)/dashboard/projects/page.tsx", root);
const sidebar = new URL("src/navigation/sidebar/sidebar-items.ts", root);
const shell = new URL("src/app/(main)/dashboard/_components/sidebar/app-sidebar.tsx", root);
const dashboardRoot = new URL("src/app/(main)/dashboard/page.tsx", root);

test("Projects navigation resolves to the authenticated permitted-project list", async () => {
  const [routeSource, sidebarSource, shellSource, rootSource] = await Promise.all([
    readFile(route, "utf8"),
    readFile(sidebar, "utf8"),
    readFile(shell, "utf8"),
    readFile(dashboardRoot, "utf8"),
  ]);

  assert.match(routeSource, /export \{ default, generateMetadata \} from "\.\.\/default\/page"/);
  assert.match(sidebarSource, /id: "projects",[\s\S]*?url: "\/dashboard"/);
  assert.match(shellSource, /href="\/dashboard"/);
  // The role home sends accounts without one to the portfolio with a temporary redirect, never a cached 308.
  assert.match(rootSource, /redirect\("\/dashboard\/projects"\)/);
  assert.doesNotMatch(rootSource, /permanentRedirect/);
});
