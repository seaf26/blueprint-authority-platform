import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("active project, site, and tender route groups share the bilingual loading state", async () => {
  const [projects, site, tenders, component, locale] = await Promise.all([
    source("app/(main)/dashboard/projects/loading.tsx"),
    source("app/(main)/dashboard/site/loading.tsx"),
    source("app/(main)/dashboard/tenders/loading.tsx"),
    source("components/dashboard-loading-state.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);

  for (const route of [projects, site, tenders]) {
    assert.match(route, /DashboardLoadingState as default/);
  }
  assert.match(component, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)\?\.value\)/);
  assert.match(component, /lang=\{locale\}/);
  assert.match(component, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(component, /role="status"/);
  assert.match(component, /aria-busy="true"/);
  assert.match(component, /copy\.loadingWorkspaceTitle/);
  assert.match(component, /copy\.loadingWorkspaceDescription/);
  // The grey page outline is decorative and must stay still for people who turn off motion.
  assert.match(component, /<PageLoadingSkeleton \/>/);
  assert.match(component, /aria-hidden="true"/);
  assert.match(component, /motion-reduce:animate-none/);
  assert.doesNotMatch(component, /projectId|contractId|tenderId|companyId|fileVersion|price|amount|storageKey/);
  assert.match(locale, /loadingWorkspaceTitle: "Loading workspace"/);
  assert.match(locale, /loadingWorkspaceDescription: "Preparing the current project records and authorized actions…"/);
  assert.match(locale, /loadingWorkspaceTitle: "جارٍ تحميل مساحة العمل"/);
  assert.match(locale, /loadingWorkspaceDescription: "جارٍ تجهيز سجلات المشروع والإجراءات المصرح بها…"/);
});
