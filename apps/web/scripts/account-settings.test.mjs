import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const accountPage = new URL("src/app/(main)/dashboard/account/page.tsx", root);
const dashboardLayout = new URL("src/app/(main)/dashboard/layout.tsx", root);
const sidebarUser = new URL("src/app/(main)/dashboard/_components/sidebar/nav-user.tsx", root);
const logoutButton = new URL("src/app/(main)/dashboard/account/_components/logout-button.tsx", root);
const passwordForm = new URL("src/app/(main)/dashboard/account/_components/password-change-form.tsx", root);
const passwordRoute = new URL("src/app/api/auth/password/route.ts", root);
const dictionary = new URL("src/lib/i18n/dashboard-locale.ts", root);
const bff = new URL("src/server/auth/bff.ts", root);

test("account settings exposes localized account data, preferences, password change, and sign-out", async () => {
  const [page, layout, sidebar, logout, form, route, locale, bffSource] = await Promise.all([
    readFile(accountPage, "utf8"),
    readFile(dashboardLayout, "utf8"),
    readFile(sidebarUser, "utf8"),
    readFile(logoutButton, "utf8"),
    readFile(passwordForm, "utf8"),
    readFile(passwordRoute, "utf8"),
    readFile(dictionary, "utf8"),
    readFile(bff, "utf8"),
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
  assert.match(page, /<PasswordChangeForm locale=\{locale\} \/>/);
  assert.match(page, /copy\.passwordDescription/);
  assert.doesNotMatch(page, /passwordUnavailable|unavailableLabel/);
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

  assert.match(locale, /currentPassword: "Current password"/);
  assert.match(locale, /passwordDescription: "Change your password\./);
  assert.match(locale, /newPassword: "New password"/);
  assert.match(locale, /confirmPassword: "Confirm new password"/);
  assert.match(locale, /passwordSignInAgain: "Sign in again"/);
  assert.match(locale, /currentPassword: "كلمة المرور الحالية"/);
  assert.match(locale, /passwordDescription: "غيّر كلمة المرور\./);
  assert.match(locale, /newPassword: "كلمة المرور الجديدة"/);
  assert.match(locale, /confirmPassword: "تأكيد كلمة المرور الجديدة"/);
  assert.match(locale, /passwordSignInAgain: "سجّل الدخول مجددًا"/);
  assert.match(locale, /accessTitle: "Current access"/);
  assert.match(locale, /accessTitle: "الصلاحيات الحالية"/);
  assert.match(locale, /accessCaveat: "A grant record alone does not guarantee access\./);
  assert.match(locale, /accessCaveat: "وجود سجل تفويض وحده لا يضمن الوصول\./);
  assert.match(locale, /accessTimeZone: "UTC"/);

  assert.match(route, /requestHasTrustedOrigin\(request\)/);
  assert.match(route, /requestHasValidCsrf\(request\)/);
  assert.match(route, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(route, /Object\.keys\(value\)\.length !== 3/);
  assert.match(route, /current_password/);
  assert.match(route, /password_confirmation/);
  assert.match(route, /clearedSessionCookies\(\)/);
  assert.match(route, /status: 204/);
  assert.match(route, /unauthenticated: 401, invalid: 422, rate_limited: 429, unavailable: 502/);
  assert.doesNotMatch(route, /console\.(log|error|warn)/);

  assert.match(bffSource, /new URL\("\/api\/v1\/me\/password"/);
  assert.match(bffSource, /Authorization: `Bearer \$\{credentials\.access_token\}`/);
  assert.match(bffSource, /body: JSON\.stringify\(input\)/);
  assert.match(bffSource, /response\.status === 204/);
  assert.match(bffSource, /await deleteSession\(handle\)/);
  assert.doesNotMatch(bffSource, /console\.(log|error|warn).*password/i);

  assert.match(form, /name="current_password"/);
  assert.match(form, /name="password"/);
  assert.match(form, /name="password_confirmation"/);
  assert.match(form, /minLength=\{12\}/);
  assert.match(form, /newPassword !== confirmation/);
  assert.match(form, /setPending\(true\)/);
  assert.match(form, /role="alert"/);
  assert.match(form, /role="status"/);
  assert.match(form, /href="\/auth\/v2\/login"/);
  assert.match(form, /passwordSignInAgain/);
});
