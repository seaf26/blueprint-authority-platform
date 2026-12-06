import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("role home lands after sign-in, uses the work queue, and degrades per group", async () => {
  const [login, page, queue, copy, sidebar, nextConfig] = await Promise.all([
    source("app/(main)/auth/_components/login-form.tsx"),
    source("app/(main)/dashboard/page.tsx"),
    source("components/app/work-queue.tsx"),
    source("lib/i18n/role-home-copy.ts"),
    source("app/(main)/dashboard/_components/sidebar/app-sidebar.tsx"),
    readFile(new URL("../next.config.mjs", import.meta.url), "utf8"),
  ]);
  assert.match(login, /window\.location\.assign\("\/dashboard"\)/);
  assert.match(sidebar, /href="\/dashboard"/);
  assert.doesNotMatch(nextConfig, /redirects/, "a config redirect would hide the role home");
  assert.match(page, /homeKindFor\(account\.customer\.companyTypes\)/);
  assert.match(page, /redirect\("\/dashboard\/projects"\)/);
  assert.match(queue, /group\.unavailable/);
  assert.match(queue, /<EmptyState/);
  assert.match(copy, /ar: DashboardLocaleCopy<typeof en>/);
});
