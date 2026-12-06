import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createProject } from "../src/server/auth/dashboard-data.mjs";

const project = {
  id: "00000000-0000-0000-0000-000000000001",
  label: "Synthetic clinic",
  owner_company_id: "00000000-0000-0000-0000-000000000002",
  creator_customer_user_id: 42,
  status: "draft",
  record_version: 1,
  business_revision: 1,
  settings_version: 1,
  settings: { ui_locale: "ar", timezone: "Africa/Cairo", currency: "EGP", country: "EG", source_refs: [] },
};

function dependencies(requestCreateProject) {
  return {
    getSessionCredentials: async () => ({ access_token: "server-token", refresh_token: "refresh-token", access_token_expires_at: "2030-01-01T00:00:00.000Z" }),
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestCreateProject,
  };
}

test("project creation BFF sends only the normalized label with the idempotency key and returns a strict draft reference", async () => {
  let captured;
  const input = { label: "  Synthetic clinic  ", uiLocale: "ar", timezone: "Africa/Cairo", currency: "EGP", country: "EG" };
  const result = await createProject("opaque-session", dependencies(async (token, value, idempotencyKey) => {
    captured = { token, input: value, idempotencyKey };
    return Response.json({ data: project, meta: { correlation_id: "00000000-0000-0000-0000-000000000003", data_as_of: "2026-11-10T00:00:00Z", source_version: 1 } }, { status: 201 });
  }), input, "project-create-001");

  assert.deepEqual(captured, { token: "server-token", input, idempotencyKey: "project-create-001" });
  assert.deepEqual(result, { status: "created", projectId: project.id, label: project.label });
});

test("project creation BFF fails closed on malformed response and invalid command input", async () => {
  const invalid = await createProject("opaque-session", dependencies(async () => Response.json({ data: project }, { status: 201 })), { label: " ", uiLocale: null, timezone: null, currency: null, country: null }, "bad");
  assert.deepEqual(invalid, { status: "invalid" });

  const malformed = await createProject("opaque-session", dependencies(async () => Response.json({ data: { ...project, status: "active" } }, { status: 201 })), { label: project.label, uiLocale: "ar", timezone: "Africa/Cairo", currency: "EGP", country: "EG" }, "project-create-002");
  assert.deepEqual(malformed, { status: "unavailable" });

  const unsupportedCountry = await createProject("opaque-session", dependencies(async () => Response.json({ error: { code: "INVALID_COUNTRY", message: "Unsupported country.", retryable: false } }, { status: 422 })), { label: "Synthetic clinic", uiLocale: null, timezone: null, currency: null, country: "ZZ" }, "project-create-country-001");
  assert.deepEqual(unsupportedCountry, { status: "invalid-country" });
});

test("project creation page is bilingual and submits optional regional settings through the protected same-origin route", async () => {
  const root = new URL("../src/app/", import.meta.url);
  const [route, form, page, locales] = await Promise.all([
    readFile(new URL("api/projects/route.ts", root), "utf8"),
    readFile(new URL("(main)/dashboard/projects/new-project-form.tsx", root), "utf8"),
    readFile(new URL("(main)/dashboard/projects/new/page.tsx", root), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(route, /requestHasTrustedOrigin\(request\)/);
  assert.match(route, /requestHasValidCsrf\(request\)/);
  assert.match(route, /"invalid-country": 422/);
  assert.match(route, /const allowed = \["label", "uiLocale", "timezone", "currency", "country"\]/);
  assert.match(form, /"Idempotency-Key": command\.current\.key/);
  assert.match(form, /body: JSON\.stringify\(input\)/);
  assert.match(form, /projectCreateRegionalSettings/);
  assert.match(form, /uiLocale: uiLocale \|\| null/);
  assert.match(form, /timezone: timezone\.trim\(\) \|\| null/);
  assert.match(form, /currency: currency\.trim\(\)\.toUpperCase\(\) \|\| null/);
  assert.match(form, /country: country\.trim\(\)\.toUpperCase\(\) \|\| null/);
  assert.match(form, /regionalCountryInvalid/);
  assert.match(form, /result\?\.status === "invalid-country" \? copy\.regionalCountryInvalid/);
  assert.match(form, /const countryHasError = !countryShapeIsValid \|\| error === copy\.regionalCountryInvalid/);
  assert.match(form, /error && error !== copy\.regionalCountryInvalid/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveProjectCreateConfirm\)/);
  assert.match(form, /onChange=\{\(\) => markDirty\(draftKey\)\}/);
  assert.match(form, /clearDirty\(draftKey\);\s*setCreated\(/);
  assert.match(form, /role="status">\{copy\.unsavedProjectCreate\}/);
  assert.match(form, /disabled=\{pending\} \/>/);
  assert.match(form, /new-project-country-error/);
  assert.match(form, /currencyShapeIsValid/);
  assert.match(form, /new-project-currency-error/);
  assert.match(form, /copy\.regionalCurrencyInvalid/);
  assert.match(page, /<PageFrame locale={locale}>/);
  assert.match(page, /<PageHeader/);
  assert.match(locales, /createProjectTitle: "Start a project record"/);
  assert.match(locales, /createProjectTitle: "إنشاء سجل مشروع"/);
  assert.match(locales, /projectCreateRegionalSettings: "Regional settings \(optional\)"/);
  assert.match(locales, /projectCreateRegionalSettings: "الإعدادات الإقليمية \(اختيارية\)"/);
  assert.match(locales, /projectCreateInvalid: "Check the project name and optional language, country, timezone, and currency values\."/);
  assert.match(locales, /projectCreateInvalid: "تحقق من اسم المشروع وقيم اللغة والدولة والمنطقة الزمنية والعملة الاختيارية\."/);
  assert.match(locales, /leaveProjectCreateConfirm: "Leave this page and discard the unsubmitted project details\?"/);
  assert.match(locales, /leaveProjectCreateConfirm: "هل تريد مغادرة الصفحة والتخلص من تفاصيل المشروع غير المرسلة؟"/);
});
