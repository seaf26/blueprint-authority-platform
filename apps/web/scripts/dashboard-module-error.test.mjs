import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("active project, site, and tender routes share a localized retry boundary", async () => {
  const [projects, site, tenders, component, locale] = await Promise.all([
    source("app/(main)/dashboard/projects/error.tsx"),
    source("app/(main)/dashboard/site/error.tsx"),
    source("app/(main)/dashboard/tenders/error.tsx"),
    source("components/dashboard-module-error.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);

  for (const route of [projects, site, tenders]) {
    assert.match(route, /DashboardModuleError as default/);
    assert.match(route, /"use client"/);
  }
  // The locale cookie is httpOnly, so the boundary must read <html lang> rather than document.cookie.
  assert.match(component, /useDocumentLocale\(\)/);
  assert.doesNotMatch(component, /document\.cookie/);
  assert.match(component, /lang=\{locale\}/);
  assert.match(component, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(component, /role="alert"/);
  assert.match(component, /DashboardModuleError\(\{ reset \}: \{ error: unknown; reset: \(\) => void \}\)/);
  assert.match(component, /onClick=\{reset\}/);
  assert.doesNotMatch(component, /\bretry\b/);
  assert.match(component, /copy\.workspaceErrorTitle/);
  assert.match(component, /copy\.workspaceErrorDescription/);
  assert.match(component, /copy\.retryWorkspace/);
  assert.doesNotMatch(component, /error\.message|error\.digest|console\.(log|error)/);
  assert.match(locale, /workspaceErrorTitle: "This workspace could not load"/);
  assert.match(locale, /workspaceErrorTitle: "تعذر تحميل مساحة العمل"/);
  assert.match(locale, /retryWorkspace: "Try again"/);
  assert.match(locale, /retryWorkspace: "أعد المحاولة"/);
});

test("client error boundaries take the locale from <html lang>, not the httpOnly cookie", async () => {
  const hook = await source("lib/i18n/use-document-locale.ts");
  assert.match(hook, /document\.documentElement\.lang === "ar"/);
  for (const path of [
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/error.tsx",
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/error.tsx",
  ]) {
    const boundary = await source(path);
    assert.match(boundary, /useDocumentLocale\(\)/);
    assert.doesNotMatch(boundary, /document\.cookie/);
  }
});
