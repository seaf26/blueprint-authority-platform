import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../src/app/(main)/auth/v2/login/page.tsx", import.meta.url), "utf8");
const form = readFileSync(new URL("../src/app/(main)/auth/_components/login-form.tsx", import.meta.url), "utf8");
const messages = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

test("login page and regular sign-in form use English/Arabic locale copy and direction", () => {
  assert.match(page, /generateMetadata\(\): Promise<Metadata>/);
  assert.match(page, /dashboardMessages\[locale\]\.loginPage/);
  assert.match(page, /<main\s+lang=\{locale\}\s+dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(page, /<LoginForm copy=\{copy\}/);
  for (const key of ["title", "description", "metadataDescription", "email", "password", "submitting", "submit", "sessionNotice", "credentialsRejected", "unavailable"]) {
    assert.ok(messages.split(`${key}:`).length >= 3, `Expected English and Arabic ${key} copy`);
  }
  assert.match(form, /copy\.credentialsRejected/);
  assert.match(form, /copy\.unavailable/);
  assert.match(form, /<Label htmlFor="email">\{copy\.email\}<\/Label>/);
  assert.match(form, /<Label htmlFor="password">\{copy\.password\}<\/Label>/);
  assert.doesNotMatch(form, /Check your email and password|Sign-in is temporarily unavailable|Your session is stored securely/);
});
