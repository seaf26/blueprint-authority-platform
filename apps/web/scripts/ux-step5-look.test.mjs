import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 11 Dec 2026 (UX plan step 5): look and feel, checked on a phone.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the Site form list's filter fits a phone screen", async () => {
  const forms = await source("app/(main)/dashboard/site/forms/site-forms-workspace.tsx");
  assert.match(forms, /const selectClass = "[^"]*\bw-full max-w-full\b[^"]*sm:w-auto"/);
});

test("Home's day and summary are smaller on a phone so the task list shows on the first screen", async () => {
  const home = await source("app/(main)/dashboard/_home/role-home.tsx");
  assert.match(home, /<h1 className="text-2xl[^"]*sm:text-3xl" id="home-day">/);
  assert.match(home, /flex-col gap-2 text-base leading-relaxed text-pretty sm:text-xl/);
});

test("the Site page header shows no raw contract code", async () => {
  const site = await source("app/(main)/dashboard/site/site-command-center.tsx");
  assert.doesNotMatch(site, /contractId\.slice\(0, 8\)/);
});
