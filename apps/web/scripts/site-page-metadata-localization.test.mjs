import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workspacePage = readFileSync(new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url), "utf8");
const reportPage = readFileSync(new URL("../src/app/(main)/dashboard/site/report/page.tsx", import.meta.url), "utf8");
const reportComponent = readFileSync(new URL("../src/app/(main)/dashboard/site/report/site-period-report.tsx", import.meta.url), "utf8");
const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

test("Site workspace and report metadata follow the selected EN/AR locale", () => {
  for (const page of [workspacePage, reportPage]) {
    assert.match(page, /export async function generateMetadata\([\s\S]*?\): Promise<Metadata>/);
    assert.match(page, /resolveDashboardLocale\(cookieStore\.get\("ba_locale"\)\?\.value\)/);
  }

  assert.match(workspacePage, /sitePageMetadata\.workspaceTitle/);
  assert.match(reportPage, /sitePageMetadata\.reportTitle/);
  assert.match(reportPage, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(reportComponent, /<article data-print-paper lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(reportComponent, /<li key=\{`\$\{value\}-\$\{occurrence\}`\} dir="auto">/);
  assert.match(reportComponent, /<span className="font-medium" dir="auto">\{title\}<\/span>/);
  assert.match(locale, /workspaceTitle: "Site workspace \| Blueprint Authority"/);
  assert.match(locale, /reportTitle: "Daily \/ weekly Site report \| Blueprint Authority"/);
  assert.match(locale, /workspaceTitle: "مساحة عمل الموقع \| Blueprint Authority"/);
  assert.match(locale, /reportTitle: "تقرير الموقع اليومي \/ الأسبوعي \| Blueprint Authority"/);
});
