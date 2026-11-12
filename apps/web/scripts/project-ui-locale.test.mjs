import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { loadProjectDetails, setProjectRegionalSettings, setProjectUiLocale } from "../src/server/auth/dashboard-data.mjs";

const projectId = "70000000-0000-4000-8000-000000000001";
const dependencies = (requestProject, requestProjectSettings = async () => new Response(null, { status: 200 })) => ({
  getSessionCredentials: async () => ({
    access_token: "synthetic-access-token",
    refresh_token: "synthetic-refresh-token",
    access_token_expires_at: "2030-01-01T00:00:00.000Z",
  }),
  refreshTokens: async () => null,
  rotateSession: async () => false,
  now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  requestProject,
  requestProjectSettings,
});

test("project detail preserves nullable regional and locale settings with current capability", async () => {
  const result = await loadProjectDetails("synthetic-session", dependencies(async () => Response.json({
    data: {
      id: projectId,
      label: "Synthetic project",
      record_version: 3,
      settings: { settings_version: 7, timezone: null, currency: null, country: null, ui_locale: null, can_manage: true },
    },
  })), projectId);

  assert.deepEqual(result, {
    status: "ready",
    project: {
      id: projectId,
      label: "Synthetic project",
      recordVersion: 3,
      settings: { settingsVersion: 7, timezone: null, currency: null, country: null, uiLocale: null, canManage: true },
    },
  });
});

test("same-origin settings mutation only accepts en, ar, or null and rejects unsupported locales", async () => {
  let request;
  const api = dependencies(async () => Response.json({}), async (_token, _id, input) => {
    request = input;
    return new Response(null, { status: 200 });
  });
  const updated = await setProjectUiLocale("synthetic-session", api, projectId, { expectedSettingsVersion: 4, uiLocale: "ar" });
  assert.deepEqual(updated, { status: "updated" });
  assert.deepEqual(request, { expectedSettingsVersion: 4, uiLocale: "ar" });
  assert.deepEqual(await setProjectUiLocale("synthetic-session", api, projectId, { expectedSettingsVersion: 4, uiLocale: "fr" }), { status: "invalid" });
});

test("regional settings preserve nullable values and reject malformed client input", async () => {
  let request;
  const api = dependencies(async () => Response.json({}));
  api.requestProjectRegionalSettings = async (_token, _id, input) => {
    request = input;
    return new Response(null, { status: 200 });
  };
  const updated = await setProjectRegionalSettings("synthetic-session", api, projectId, {
    expectedSettingsVersion: 4,
    timezone: null,
    currency: null,
    country: null,
  });
  assert.deepEqual(updated, { status: "updated" });
  assert.deepEqual(request, { expectedSettingsVersion: 4, timezone: null, currency: null, country: null });
  assert.deepEqual(await setProjectRegionalSettings("synthetic-session", api, projectId, {
    expectedSettingsVersion: 4,
    timezone: "Not/AZone",
    currency: "egp",
    country: "ZZ",
  }), { status: "invalid" });
});

test("regional settings control keeps technical values LTR and provides EN/AR copy through the same locale dictionary", () => {
  const control = readFileSync(new URL("../src/app/(main)/dashboard/projects/[projectId]/project-regional-settings-control.tsx", import.meta.url), "utf8");
  const route = readFileSync(new URL("../src/app/api/projects/[projectId]/settings/regional/route.ts", import.meta.url), "utf8");
  const dictionary = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.match(control, /dir="ltr"/);
  assert.match(control, /settings\/regional/);
  assert.match(route, /requestHasTrustedOrigin/);
  assert.match(route, /requestHasValidCsrf/);
  assert.match(dictionary, /regionalTimezoneHint: "IANA timezone/);
  assert.match(dictionary, /regionalTimezoneHint: "منطقة IANA الزمنية/);
  assert.match(control, /regionalCountryInvalid/);
  assert.match(dictionary, /regionalCountryInvalid: "Enter a valid two-letter ISO 3166-1 country code/);
  assert.match(dictionary, /regionalCountryInvalid: "أدخل رمز دولة صحيحًا من حرفين/);
});

test("project locale control refreshes stale settings and restores the latest language in EN and AR", () => {
  const control = readFileSync(new URL("../src/app/(main)/dashboard/projects/[projectId]/project-locale-control.tsx", import.meta.url), "utf8");
  const dictionary = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.match(control, /response\.status === 409 \|\| result\.status === "conflict"/);
  assert.match(control, /setMessage\(copy\.projectLocaleConflict\)/);
  assert.match(control, /router\.refresh\(\)/);
  assert.match(control, /useState\(locale \?\? ""\)/);
  assert.match(control, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedProjectLocale\)/);
  assert.match(control, /if \(nextValue === \(locale \?\? ""\)\) clearDirty\(draftKey\)/);
  assert.match(control, /else markDirty\(draftKey\)/);
  assert.match(control, /clearDirty\(draftKey\)/);
  assert.match(control, /copy\.projectLocaleUnsavedChanges/);
  assert.match(dictionary, /projectLocaleConflict: "Project settings changed since you opened this form/);
  assert.match(dictionary, /projectLocaleConflict: "تغيرت إعدادات المشروع منذ فتح النموذج/);
  assert.match(dictionary, /leaveUnsavedProjectLocale: "Leave this page/);
  assert.match(dictionary, /leaveUnsavedProjectLocale: "هل تريد مغادرة الصفحة/);
});

test("project overview localizes contract workflow labels and isolates project-authored names", () => {
  const page = readFileSync(new URL("../src/app/(main)/dashboard/projects/[projectId]/page.tsx", import.meta.url), "utf8");
  const dictionary = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.match(page, /<bdi dir="auto">\{result\.project\.label\}<\/bdi>/);
  assert.match(page, /dir="auto">\s*\{interpolate\(copy\.contract/);
  assert.match(page, /state: copy\.contractStates\[contract\.state\]/);
  assert.match(page, /status: copy\.programmeStatuses\[contract\.programmeStatus\]/);
  assert.match(dictionary, /contractStates: \{\s*Draft: "Draft",\s*Active: "Active"/);
  assert.match(dictionary, /contractStates: \{\s*Draft: "مسودة",\s*Active: "ساري"/);
  assert.match(dictionary, /programmeStatuses: \{\s*PendingApproval: "Pending approval",\s*BaselineLocked: "Baseline locked"/);
  assert.match(dictionary, /programmeStatuses: \{\s*PendingApproval: "بانتظار الاعتماد",\s*BaselineLocked: "البرنامج الأساسي معتمد ومقفل"/);
});

test("active Site inspection and project-document metadata follows the project's EN/AR locale", () => {
  const pages = [
    "../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx",
    "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/site-inspection-sla/page.tsx",
    "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/site-inspection-sla/history/page.tsx",
    "../src/app/(main)/dashboard/projects/[projectId]/documents/page.tsx",
  ].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));
  const dictionary = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

  for (const page of pages) {
    assert.match(page, /generateMetadata/);
    assert.match(page, /projectDashboardLocale/);
  }
  assert.match(dictionary, /metadataDescription: "Review a Site inspection request/);
  assert.match(dictionary, /metadataDescription: "راجع طلب فحص الموقع/);
  assert.match(dictionary, /metadataDescription: "Manage the project's registered documents/);
  assert.match(dictionary, /metadataDescription: "إدارة مستندات المشروع المسجلة/);
});
