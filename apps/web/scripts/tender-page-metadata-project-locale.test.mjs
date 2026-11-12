import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/app/(main)/dashboard/tenders/", import.meta.url);

const readPage = (path) => readFile(new URL(path, root), "utf8");

test("Tender status metadata follows its authorized project's locale and falls back when unavailable", async () => {
  const page = await readPage("[tenderId]/status/page.tsx");

  assert.match(page, /generateMetadata\(\{ params \}: \{ params: Promise<\{ tenderId: string \}> \}\)/);
  assert.match(page, /tenderStatus\(handle, tenderId\)/);
  assert.match(page, /if \(result\.status === "ready"\)[\s\S]*?permittedProjectDetails\(handle, result\.workspace\.projectId\)/);
  assert.match(page, /resolveDashboardLocale\(project\.project\.settings\.uiLocale \?\? locale\)/);
  assert.match(page, /dashboardMessages\[locale\]\.tenderStatus\.metadataTitle/);
  assert.match(page, /if \(result\.status !== "ready"\)/);
});

test("Tender prequalification metadata uses its authorized workspace project and keeps denied routes available", async () => {
  const page = await readPage("[tenderId]/prequalification/page.tsx");

  assert.match(page, /generateMetadata\(\{ params \}: \{ params: Promise<\{ tenderId: string \}> \}\)/);
  assert.match(page, /tenderPrequalification\(handle, tenderId\)/);
  assert.match(page, /if \(result\.status === "ready"\)[\s\S]*?permittedProjectDetails\(handle, result\.workspace\.projectId\)/);
  assert.match(page, /resolveDashboardLocale\(project\.project\.settings\.uiLocale \?\? locale\)/);
  assert.match(page, /description: copy\.intro/);
  assert.match(page, /let locale = resolveDashboardLocale/);
});

test("Tender technical-review metadata follows the authorized review project and preserves account-locale fallback", async () => {
  const page = await readPage("[tenderId]/evaluation/technical/page.tsx");

  assert.match(page, /generateMetadata\(\{ params \}: \{ params: Promise<\{ tenderId: string \}> \}\)/);
  assert.match(page, /tenderTechnicalReview\(handle, tenderId\)/);
  assert.match(page, /if \(result\.status === "ready"\)[\s\S]*?permittedProjectDetails\(handle, result\.workspace\.projectId\)/);
  assert.match(page, /resolveDashboardLocale\(project\.project\.settings\.uiLocale \?\? locale\)/);
  assert.match(page, /title: copy\.technicalPageTitle/);
  assert.match(page, /description: copy\.technicalPageDescription/);
});
