import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  configureProjectDesignDrawingPrefix,
  loadProjectDesignDrawingPrefix,
} from "../src/server/auth/dashboard-data.mjs";

const projectId = "00000000-0000-4000-8000-000000000001";
const commandId = "00000000-0000-4000-8000-000000000002";
const session = {
  access_token: "server-token",
  refresh_token: "refresh-token",
  access_token_id: "access-id",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
  refresh_token_expires_at: null,
  expires_in: 300,
};
const dependencies = {
  getSessionCredentials: async () => session,
  refreshTokens: async () => null,
  rotateSession: async () => false,
  now: () => Date.parse("2029-01-01T00:00:00.000Z"),
};

test("Design drawing prefix parser keeps unset separate and rejects contradictory state", async () => {
  const result = await loadProjectDesignDrawingPrefix("session", {
    ...dependencies,
    requestDrawingPrefix: async () => Response.json({ data: {
      project_id: projectId, prefix: null, state: "unset", settings_version: null, business_revision: null,
    } }),
  }, projectId);
  assert.deepEqual(result, {
    status: "ready", projectId, prefix: null, state: "unset", settingsVersion: null, businessRevision: null,
  });

  const malformed = await loadProjectDesignDrawingPrefix("session", {
    ...dependencies,
    requestDrawingPrefix: async () => Response.json({ data: {
      project_id: projectId, prefix: "BLD-", state: "unset", settings_version: 1, business_revision: 1,
    } }),
  }, projectId);
  assert.deepEqual(malformed, { status: "unavailable" });
});

test("Design drawing prefix command accepts only the exact saved setting and receipt", async () => {
  let posted;
  const result = await configureProjectDesignDrawingPrefix("session", {
    ...dependencies,
    requestDrawingPrefixUpdate: async (token, input) => {
      posted = { token, input };
      return Response.json({ data: {
        project_id: projectId, prefix: "BLD-", state: "configured", settings_version: 1,
        business_revision: 1, command_id: commandId, replayed: false,
      } });
    },
  }, { projectId, prefix: "BLD-", expectedSettingsVersion: 0, commandId });
  assert.deepEqual(posted, {
    token: "server-token",
    input: { projectId, prefix: "BLD-", expectedSettingsVersion: 0, commandId },
  });
  assert.equal(result.status, "saved");
  assert.equal(result.prefix, "BLD-");
});

test("drawing prefix warning is bilingual and does not disable registration", async () => {
  const [page, form, settings, route, locales] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawing-registration-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawing-prefix-settings.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/design/projects/[projectId]/drawing-prefix/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /DrawingPrefixSettings/);
  assert.match(form, /copy\.prefixWarning/);
  assert.match(form, /<Button type="submit" disabled=\{pending\}/);
  assert.match(settings, /expected_settings_version: result\.status === "ready" \? result\.settingsVersion \?\? 0 : 0/);
  assert.match(settings, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(settings, /markDirty\("design-drawing-prefix"\)/);
  assert.match(settings, /clearDirty\("design-drawing-prefix"\)/);
  assert.match(settings, /disabled=\{pending\}/);
  assert.match(settings, /copy\.unsavedChanges/);
  assert.match(route, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(locales, /preferred drawing-number prefix/);
  assert.match(locales, /بادئة أرقام الرسومات/);
  assert.match(locales, /unsavedChanges: "You have an unsaved drawing-prefix change\."/);
  assert.match(locales, /unsavedChanges: "لديك تغيير غير محفوظ في بادئة أرقام الرسومات\."/);
});
