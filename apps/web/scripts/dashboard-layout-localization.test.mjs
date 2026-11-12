import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const layout = new URL("../src/app/(main)/dashboard/layout.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("dashboard account-unavailable state uses localized dictionary copy", async () => {
  const [layoutSource, localeSource] = await Promise.all([readFile(layout, "utf8"), readFile(locale, "utf8")]);
  assert.match(layoutSource, /const copy = dashboardMessages\[locale\]\.nav/);
  assert.match(layoutSource, /copy\.accountUnavailableTitle/);
  assert.match(layoutSource, /copy\.accountUnavailableDescription/);
  assert.match(localeSource, /accountUnavailableTitle: "Account details unavailable"/);
  assert.match(localeSource, /accountUnavailableTitle: "بيانات الحساب غير متاحة"/);
  assert.match(localeSource, /accountUnavailableDescription: "The dashboard could not verify the current company account/);
  assert.match(localeSource, /accountUnavailableDescription: "تعذر التحقق من حساب الشركة الحالي/);
});
