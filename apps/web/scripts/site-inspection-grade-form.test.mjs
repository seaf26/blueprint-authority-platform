import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const gradeForm = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-inspection-grade-form.tsx",
  import.meta.url,
);
const inspectionPage = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const dashboardLocale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Site inspection grade form uses localized grade, quantity, evidence, validation, and submission copy", async () => {
  const [form, page, locale] = await Promise.all([
    readFile(gradeForm, "utf8"),
    readFile(inspectionPage, "utf8"),
    readFile(dashboardLocale, "utf8"),
  ]);

  assert.match(form, /copy: \(typeof dashboardMessages\)\[DashboardLocale\]\["siteInspection"\]/);
  assert.match(form, /locale: DashboardLocale/);
  assert.match(form, /copy\.gradeForm\.gradeLabel/);
  assert.match(form, /copy\.gradeForm\.options\.A/);
  assert.match(form, /copy\.gradeForm\.quantityGuidance/);
  assert.match(form, /copy\.gradeForm\.missingCsrf/);
  assert.match(form, /copy\.gradeForm\.invalidSubmission/);
  assert.match(form, /copy\.gradeForm\.uploadDenied/);
  assert.match(form, /copy\.gradeForm\.recorded/);
  assert.match(form, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(form, /lang=\{locale\}/);
  assert.match(page, /copy=\{copy\}/);
  assert.match(page, /locale=\{locale\}/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(locale, /gradeForm:\s*\{/);
  assert.match(locale, /gradeLabel: "Grade"/);
  assert.match(locale, /gradeLabel: "التقدير"/);
  assert.match(locale, /recorded: "Grade \{grade\} recorded\. Refreshing the current inspection\."/);
  assert.match(locale, /recorded: "تم تسجيل التقدير \{grade\}\. جارٍ تحديث الفحص الحالي\."/);
});
