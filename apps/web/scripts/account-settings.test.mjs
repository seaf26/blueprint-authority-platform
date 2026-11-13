import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const accountPage = new URL("src/app/(main)/dashboard/account/page.tsx", root);
const dashboardLayout = new URL("src/app/(main)/dashboard/layout.tsx", root);
const sidebarUser = new URL("src/app/(main)/dashboard/_components/sidebar/nav-user.tsx", root);
const logoutButton = new URL("src/app/(main)/dashboard/account/_components/logout-button.tsx", root);
const passwordRoute = new URL("src/app/api/auth/password/route.ts", root);
const dictionary = new URL("src/lib/i18n/dashboard-locale.ts", root);

test("account settings exposes localized account data, navigation, preferences, and only supported sign-out", async () => {
  const [page, layout, sidebar, logout, locale] = await Promise.all([
    readFile(accountPage, "utf8"),
    readFile(dashboardLayout, "utf8"),
    readFile(sidebarUser, "utf8"),
    readFile(logoutButton, "utf8"),
    readFile(dictionary, "utf8"),
  ]);

  assert.match(page, /currentCustomer\(handle\)/);
  assert.match(page, /customer\.label/);
  assert.match(page, /customer\.companyId/);
  assert.match(page, /dir="ltr"/);
  assert.match(page, /lang=\{locale\}/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /<LocaleSwitcher locale=\{locale\} \/>/);
  assert.match(page, /<LayoutControls locale=\{locale\} showLabel \/>/);
  assert.match(page, /<LogoutButton/);
  assert.match(page, /copy\.passwordUnavailableDescription/);
  assert.match(page, /copy\.unavailableLabel/);
  assert.doesNotMatch(page, /PasswordChangeForm|currentPassword|newPassword|confirmPassword|api\/auth\/password/);
  assert.match(page, /currentAccessGrants\(handle\)/);
  assert.match(page, /accessResult\.grants\.map/);
  assert.match(page, /grant\.permissionIds\.map/);
  assert.match(page, /scopeValues = Object\.entries\(grant\.scope\)/);
  assert.match(page, /copy\.accessCaveat/);
  assert.match(page, /timeZone: "UTC"/);
  assert.match(page, /copy\.accessTimeZone/);
  assert.match(logout, /fetch\("\/api\/auth\/logout",/);
  assert.match(logout, /method: "POST"/);
  assert.match(logout, /X-CSRF-Token/);
  assert.match(layout, /href="\/dashboard\/account"/);
  assert.match(layout, /nav\.accountSettings/);
  assert.match(sidebar, /href="\/dashboard\/account"/);
  assert.match(sidebar, /user\.accountSettingsLabel/);

  assert.match(locale, /passwordUnavailable: "Password changes are not available in Blueprint Authority yet\./);
  assert.match(locale, /passwordUnavailable: "تغيير كلمة المرور غير متاح في بلوبرنت أوثوريتي حتى الآن\./);
  assert.match(locale, /passwordUnavailableDescription: "An approved identity password-update contract is not available to this dashboard account\./);
  assert.match(locale, /passwordUnavailableDescription: "لا يتوفر عقد معتمد لتحديث كلمة المرور في خدمة الهوية لهذا الحساب على لوحة التحكم\./);
  assert.match(locale, /accessTitle: "Current access"/);
  assert.match(locale, /accessTitle: "الصلاحيات الحالية"/);
  assert.match(locale, /accessCaveat: "A grant record alone does not guarantee access\./);
  assert.match(locale, /accessCaveat: "وجود سجل تفويض وحده لا يضمن الوصول\./);
  assert.match(locale, /accessTimeZone: "UTC"/);

  await assert.rejects(access(passwordRoute), { code: "ENOENT" });
});
