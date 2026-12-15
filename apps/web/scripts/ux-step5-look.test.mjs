import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 11 Dec 2026 (UX plan step 5): look and feel, checked on a phone.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the Site form list's filter fits a phone screen", async () => {
  const forms = await source("app/(main)/dashboard/site/forms/site-forms-workspace.tsx");
  assert.match(forms, /const selectClass = "[^"]*\bw-full max-w-full\b[^"]*sm:w-auto"/);
});

test("Home's day and summary are small so the number tiles and tasks show on the first screen", async () => {
  // Layout A (owner 16 Dec 2026) made the header smaller still than the 11 Dec phone fix.
  const home = await source("app/(main)/dashboard/_home/role-home.tsx");
  assert.match(home, /<h1 className="text-2xl[^"]*" id="home-day">/);
  assert.match(home, /flex-col gap-1 text-sm leading-relaxed text-pretty sm:text-base/);
});

test("Home is layout A: number tiles, then tasks and projects beside a side column", async () => {
  const home = await source("app/(main)/dashboard/_home/role-home.tsx");
  assert.match(home, /data-testid="home-tiles"/);
  for (const tile of ["waiting", "late", "soon", "projects"])
    assert.match(home, new RegExp(`copy\\.numberTiles\\.${tile}`));
  assert.match(home, /xl:grid-cols-\[minmax\(0,1fr\)_minmax\(16rem,22rem\)\]/);
  assert.ok(home.indexOf('data-testid="home-tiles"') < home.indexOf('aria-labelledby="home-waiting"'));
  assert.ok(home.indexOf('aria-labelledby="home-waiting"') < home.indexOf("<aside"));
  const copy = await source("lib/i18n/role-home-copy.ts");
  assert.equal([...copy.matchAll(/numberTiles: \{/g)].length, 2, "English and Arabic");
});

test("the Site page header shows no raw contract code", async () => {
  const site = await source("app/(main)/dashboard/site/site-command-center.tsx");
  assert.doesNotMatch(site, /contractId\.slice\(0, 8\)/);
});

test("the project Overview is layout A: number tiles, then the project beside a side column", async () => {
  const page = await source("app/(main)/dashboard/projects/[projectId]/page.tsx");
  assert.match(page, /data-testid="overview-tiles"/);
  assert.match(page, /<NumberTile/);
  assert.match(page, /xl:grid-cols-\[minmax\(0,1fr\)_minmax\(18rem,24rem\)\]/);
  assert.ok(page.indexOf('data-testid="overview-tiles"') < page.indexOf('id="overview-where"'));
  assert.ok(page.indexOf('id="contracts"') < page.indexOf("<aside"), "contracts stay in the main column");
  assert.ok(page.indexOf("<aside") < page.indexOf("<ProjectProfileCard"), "the profile sits in the side column");
});
