import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const accountPage = new URL("src/app/(main)/dashboard/account/page.tsx", root);
const logoutButton = new URL("src/app/(main)/dashboard/account/_components/logout-button.tsx", root);
const passwordForm = new URL("src/app/(main)/dashboard/account/_components/password-change-form.tsx", root);
const dictionary = new URL("src/lib/i18n/dashboard-locale.ts", root);

test("account settings exposes identity, preferences, password change, and sign-out", async () => {
  const [page, logout, password, locale] = await Promise.all([
    readFile(accountPage, "utf8"),
    readFile(logoutButton, "utf8"),
    readFile(passwordForm, "utf8"),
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
  assert.match(page, /<PasswordChangeForm copy=\{copy\} \/>/);
  assert.match(page, /currentAccessGrants\(handle\)/);
  assert.match(page, /accessResult\.grants\.map/);
  assert.match(page, /grant\.permissionIds\.map/);
  assert.match(page, /scopeValues = Object\.entries\(grant\.scope\)/);
  assert.match(page, /copy\.accessCaveat/);
  assert.match(page, /timeZone: "UTC"/);
  assert.match(page, /copy\.accessTimeZone/);
  assert.match(password, /fetch\("\/api\/auth\/password",/);
  assert.match(password, /currentPassword/);
  assert.match(password, /newPassword/);
  assert.match(password, /confirmPassword/);
  assert.match(password, /X-CSRF-Token/);
  assert.match(password, /role="alert"/);

  assert.match(logout, /fetch\("\/api\/auth\/logout",/);
  assert.match(logout, /method: "POST"/);
  assert.match(logout, /X-CSRF-Token/);

  assert.match(locale, /newPassword: "New password"/);
  assert.match(locale, /newPassword: "كلمة المرور الجديدة"/);
  assert.match(locale, /passwordChanged: "Password updated\. All sessions were signed out\./);
  assert.match(locale, /passwordChanged: "تم تحديث كلمة المرور وتسجيل الخروج من جميع الجلسات\./);
  assert.match(locale, /accessTitle: "Current access"/);
  assert.match(locale, /accessTitle: "الصلاحيات الحالية"/);
  assert.match(locale, /accessCaveat: "A grant record alone does not guarantee access\./);
  assert.match(locale, /accessCaveat: "وجود سجل تفويض وحده لا يضمن الوصول\./);
  assert.match(locale, /accessTimeZone: "UTC"/);
});
