import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const projectPage = new URL("src/app/(main)/dashboard/projects/[projectId]/page.tsx", root);
const dashboardData = new URL("src/server/auth/dashboard-data.mjs", root);
const locale = new URL("src/lib/i18n/dashboard-locale.ts", root);
const control = new URL("src/app/(main)/dashboard/projects/[projectId]/project-regional-settings-control.tsx", root);
const regionalRoute = new URL("src/app/api/projects/[projectId]/settings/regional/route.ts", root);
const projectPages = new URL("src/app/(main)/dashboard/projects/[projectId]/", root);
const tenderPublicationPage = new URL("src/app/(main)/dashboard/projects/[projectId]/tenders/new/page.tsx", root);

test("project overview uses the authorized recorded regional settings with localized presentation", async () => {
  const [page, data, dictionary] = await Promise.all([
    readFile(projectPage, "utf8"),
    readFile(dashboardData, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(data, /item\.settings\.settings_version/);
  assert.match(data, /item\.settings\.timezone/);
  assert.match(data, /item\.settings\.country/);
  assert.match(data, /country: item\.settings\.country/);
  assert.match(data, /\^\[A-Z\]\{3\}\$/);
  assert.match(data, /settingsVersion: item\.settings\.settings_version/);
  assert.match(data, /uiLocale: item\.settings\.ui_locale/);
  assert.match(data, /canManage: item\.settings\.can_manage/);
  assert.match(page, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /result\.project\.settings\.uiLocale \?\? userLocale/);
  assert.match(page, /result\.project\.settings\.canManage/);
  assert.match(page, /result\.project\.settings\.timezone/);
  assert.match(page, /result\.project\.settings\.currency/);
  assert.match(page, /result\.project\.settings\.country/);
  assert.match(page, /dir="ltr"/);
  for (const copy of [
    "Regional presentation",
    "Owners can record or clear project country, timezone, and currency without changing canonical project data.",
    "Country is presentation context only; it does not set contract terms.",
    "Enter a three-letter ISO 4217 currency code, such as EGP.",
    "Country/region (display)",
    "العرض الإقليمي",
    "يمكن للمالك تسجيل الدولة والمنطقة الزمنية والعملة للمشروع أو مسحها دون تغيير بيانات المشروع الأساسية.",
    "الدولة سياق عرض فقط ولا تحدد شروط العقد.",
    "أدخل رمز عملة ISO 4217 مكوّنًا من ثلاثة أحرف، مثل EGP.",
    "الدولة/المنطقة (للعرض)",
  ]) {
    assert.ok(dictionary.includes(copy), `Missing localized copy: ${copy}`);
  }

  const controlSource = await readFile(control, "utf8");
  assert.match(controlSource, /expectedSettingsVersion: settingsVersion/);
  assert.match(controlSource, /timezone: normalizedTimezone/);
  assert.match(controlSource, /currency: normalizedCurrency/);
  assert.match(controlSource, /country: normalizedCountry/);
  assert.match(controlSource, /currencyValid = normalizedCurrency === null \|\| \/\^\[A-Z\]\{3\}\$\/.test/);
  assert.match(controlSource, /aria-describedby=\{!currencyValid \? "project-currency-error" : undefined\}/);
  assert.match(controlSource, /disabled=\{saving \|\| !timezoneValid \|\| !countryValid \|\| !currencyValid/);
  assert.match(controlSource, /settings\/regional/);
  assert.match(controlSource, /response\.status === 409 \|\| result\.status === "conflict"/);
  assert.match(controlSource, /response\.status === 422 \|\| result\.status === "invalid"/);
  assert.match(controlSource, /router\.refresh\(\)/);
  assert.match(controlSource, /useState\(timezone \?\? ""\)/);
  assert.match(controlSource, /X-CSRF-Token/);
  assert.match(controlSource, /router\.refresh\(\)/);
  assert.match(controlSource, /dir="ltr"/);
  assert.match(controlSource, /copy\.regionalCurrencyInvalid/);
  assert.match(controlSource, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedRegionalSettings\)/);
  assert.match(controlSource, /if \(isSavedValue\) clearDirty\(draftKey\)/);
  assert.match(controlSource, /else markDirty\(draftKey\)/);
  assert.match(controlSource, /copy\.regionalSettingsUnsavedChanges/);
  assert.match(controlSource, /clearDirty\(draftKey\)/);
  assert.match(dictionary, /leaveUnsavedRegionalSettings: "Leave this page/);
  assert.match(dictionary, /leaveUnsavedRegionalSettings: "هل تريد مغادرة الصفحة/);

  const regionalRouteSource = await readFile(regionalRoute, "utf8");
  assert.match(regionalRouteSource, /Object\.hasOwn\(value, "expectedSettingsVersion"\)/);
  assert.match(regionalRouteSource, /Object\.hasOwn\(value, "timezone"\)/);
  assert.match(regionalRouteSource, /Object\.hasOwn\(value, "currency"\)/);
  assert.match(regionalRouteSource, /Object\.hasOwn\(value, "country"\)/);
  assert.match(regionalRouteSource, /Number\.isSafeInteger\(value\.expectedSettingsVersion\)/);
  assert.match(regionalRouteSource, /setProjectRegionalSettings\(/);

  const tenderPageSource = await readFile(tenderPublicationPage, "utf8");
  assert.match(tenderPageSource, /<div lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);

  async function pageFiles(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(entries.filter((entry) => entry.isDirectory()).map((entry) => pageFiles(new URL(`${entry.name}/`, directory))));
    return [...entries.filter((entry) => entry.isFile() && entry.name === "page.tsx").map((entry) => new URL(entry.name, directory)), ...nested.flat()];
  }
  const sources = await Promise.all((await pageFiles(projectPages)).map((path) => readFile(path, "utf8")));
  for (const source of sources) {
    if (source.includes("resolveDashboardLocale")) {
      assert.ok(source.includes("projectDashboardLocale") || source.includes("settings.uiLocale"), "A project page must apply its project locale or the authorized overview projection");
    }
  }
});
