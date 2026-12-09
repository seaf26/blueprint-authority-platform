import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 2026-12-09: the Subscription page stayed in Arabic while the dashboard frame was English.
// Cause: the language was changed in another tab (opening /ar sets it), and the kept sidebar/header did not redraw.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("the dashboard redraws in one language when the language was changed elsewhere", async () => {
  const [layout, sync, actions] = await Promise.all([
    source("app/(main)/dashboard/layout.tsx"),
    source("app/(main)/dashboard/_components/header/locale-sync.tsx"),
    source("app/(main)/dashboard/_components/header/locale-actions.ts"),
  ]);
  assert.match(layout, /<DashboardLocaleSync locale=\{locale\} \/>/);
  assert.match(actions, /export async function currentDashboardLocale\(\)[\s\S]*resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)\?\.value\)/);
  assert.match(sync, /if \(!cancelled && current !== locale\) router\.refresh\(\);/);
  assert.match(sync, /window\.addEventListener\("focus", check\)/);
  assert.match(sync, /document\.addEventListener\("visibilitychange", check\)/);
  assert.match(sync, /\[locale, pathname, router\]/);
  // No refresh loop: once the frame matches the saved language, nothing more happens.
  assert.doesNotMatch(sync, /setInterval/);
});
