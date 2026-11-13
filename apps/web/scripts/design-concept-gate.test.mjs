import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  configureProjectDesignConceptGate,
  loadProjectDesignConceptGate,
  loadProjectDesignConceptHistory,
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

const conceptId = "00000000-0000-4000-8000-000000000003";
const fileVersionId = "00000000-0000-4000-8000-000000000004";

test("concept history parser preserves exact decision version and current action capabilities", async () => {
  const result = await loadProjectDesignConceptHistory("session", {
    ...dependencies,
    requestConceptHistory: async () => Response.json({ data: {
      project_id: projectId,
      capabilities: { can_submit: true, can_decide: false },
      items: [{
        id: conceptId, sequence: 1, file_version_id: fileVersionId, business_version: 1,
        filename: "concept.pdf", media_type: "application/pdf",
        submitted_by_customer_account_id: "00000000-0000-4000-8000-000000000005",
        submitted_at: "2026-11-10T10:00:00.000Z", state: "approved",
        linked_drawing_count: 1,
        linked_drawings_truncated: false,
        linked_drawings: [{
          drawing_submission_id: "00000000-0000-4000-8000-000000000008",
          drawing_id: "00000000-0000-4000-8000-000000000009",
          revision_id: "00000000-0000-4000-8000-000000000010",
          file_version_id: "00000000-0000-4000-8000-000000000011",
          business_version: 2,
          submitted_at: "2026-11-10T12:00:00.000Z",
        }],
        decision: {
          id: "00000000-0000-4000-8000-000000000006", file_version_id: fileVersionId,
          business_version: 1, decision: "approved",
          decided_by_customer_account_id: "00000000-0000-4000-8000-000000000007",
          decided_at: "2026-11-10T11:00:00.000Z",
        },
      }],
    } }),
  }, projectId);
  assert.equal(result.status, "ready");
  assert.deepEqual(result.capabilities, { canSubmit: true, canDecide: false });
  assert.equal(result.items[0].decision.fileVersionId, fileVersionId);
  assert.equal(result.items[0].state, "approved");
  assert.equal(result.items[0].linkedDrawingCount, 1);
  assert.equal(result.items[0].linkedDrawingsTruncated, false);
  assert.deepEqual(result.items[0].linkedDrawings[0], {
    drawingSubmissionId: "00000000-0000-4000-8000-000000000008",
    drawingId: "00000000-0000-4000-8000-000000000009",
    revisionId: "00000000-0000-4000-8000-000000000010",
    fileVersionId: "00000000-0000-4000-8000-000000000011",
    businessVersion: 2,
    submittedAt: "2026-11-10T12:00:00.000Z",
  });
});

test("concept workspace renders localized role actions and previews the exact immutable FileVersion", async () => {
  const [page, workspace, locale, apiRoute, previewRoute] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/concept-approval-workspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/design/projects/[projectId]/concepts/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/design/projects/[projectId]/concepts/[conceptId]/files/[fileVersionId]/content/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /projectDesignConceptHistory\(handle, projectId\)/);
  assert.match(page, /ConceptApprovalWorkspace[^>]*locale=\{locale\}[^>]*timeZone=\{timeZone\}/);
  assert.match(workspace, /result\.capabilities\.canSubmit/);
  assert.match(workspace, /result\.capabilities\.canDecide/);
  assert.match(workspace, /item\.fileVersionId/);
  assert.match(workspace, /item\.linkedDrawings\.length > 0/);
  assert.match(workspace, /item\.linkedDrawingCount/);
  assert.match(workspace, /item\.linkedDrawingsTruncated/);
  assert.match(workspace, /drawing\.drawingSubmissionId/);
  assert.match(workspace, /sandbox="" src=\{`\/api\/design\/projects/);
  assert.match(workspace, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(workspace, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(workspace, /markDirty\("design:concept-submission"\)/);
  assert.match(workspace, /clearDirty\("design:concept-submission"\)/);
  assert.match(workspace, /submitCommand\.current = selected \? crypto\.randomUUID\(\) : null/);
  assert.match(workspace, /hasUnsavedChanges/);
  assert.match(locale, /title: "Architectural concept submissions"/);
  assert.match(locale, /title: "تقديمات الفكرة المعمارية"/);
  assert.match(locale, /linkedDrawingsTruncated: "Showing the \{shown\} most recent/);
  assert.match(locale, /linkedDrawingsTruncated: "يتم عرض أحدث \{shown\}/);
  assert.match(locale, /leaveUnsavedConfirm: "Leave this page and discard the selected concept file/);
  assert.match(locale, /leaveUnsavedConfirm: "هل تريد مغادرة الصفحة وإهمال ملف الفكرة المحدد/);
  assert.match(apiRoute, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf/s);
  assert.match(previewRoute, /Content-Security-Policy/);
  assert.match(previewRoute, /private, no-store/);
});

test("concept runtime routes and immutable event transitions are represented by shared contracts", async () => {
  const [phase, aggregate, routeInventory, schema] = await Promise.all([
    readFile(new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/v1.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/schemas/design-contracts.schema.json", import.meta.url), "utf8"),
  ]);
  const routes = JSON.parse(routeInventory).routes;
  assert.match(phase, /DesignConceptHistoryEnvelope/);
  assert.match(phase, /DesignConceptDecisionWire/);
  assert.match(phase, /linked_drawings/);
  assert.match(phase, /linked_drawing_count/);
  assert.match(phase, /linked_drawings_truncated/);
  assert.match(phase, /drawing_submission_id/);
  assert.match(phase, /previewDesignConceptFile/);
  assert.match(aggregate, /design\/concepts\/\{conceptId\}\/files\/\{fileVersionId\}\/content/);
  for (const [method, uri, name] of [
    ["GET", "api/v1/projects/{projectId}/design/concepts", "design.concepts.index"],
    ["POST", "api/v1/projects/{projectId}/design/concepts", "design.concepts.submit"],
    ["POST", "api/v1/projects/{projectId}/design/concepts/{conceptId}/decisions", "design.concepts.decide"],
    ["GET", "api/v1/projects/{projectId}/design/concepts/{conceptId}/files/{fileVersionId}/content", "design.concepts.files.content"],
  ]) assert.ok(routes.some((route) => route.method === method && route.uri === uri && route.name === name));
  for (const transition of ["design.concept.submitted", "design.concept.approved", "design.concept.returned-for-revision"])
    assert.ok(schema.includes(transition));
});

test("Design concept gate parser preserves unset as a distinct fail-closed state", async () => {
  const result = await loadProjectDesignConceptGate("session", {
    ...dependencies,
    requestConceptGate: async () => Response.json({
      data: {
        project_id: projectId,
        enabled: null,
        state: "unset",
        settings_version: null,
        business_revision: null,
      },
    }),
  }, projectId);

  assert.deepEqual(result, {
    status: "ready",
    projectId,
    enabled: null,
    state: "unset",
    settingsVersion: null,
    businessRevision: null,
  });
});

test("Design concept gate parser rejects contradictory state and version projections", async () => {
  const malformed = await loadProjectDesignConceptGate("session", {
    ...dependencies,
    requestConceptGate: async () => Response.json({
      data: {
        project_id: projectId,
        enabled: false,
        state: "enabled",
        settings_version: 2,
        business_revision: 1,
      },
    }),
  }, projectId);
  assert.deepEqual(malformed, { status: "unavailable" });

  const missingConfiguredVersions = await loadProjectDesignConceptGate("session", {
    ...dependencies,
    requestConceptGate: async () => Response.json({
      data: {
        project_id: projectId,
        enabled: false,
        state: "disabled",
        settings_version: null,
        business_revision: null,
      },
    }),
  }, projectId);
  assert.deepEqual(missingConfiguredVersions, { status: "unavailable" });
});

test("Design concept gate command accepts only the exact saved setting and command receipt", async () => {
  let posted;
  const result = await configureProjectDesignConceptGate("session", {
    ...dependencies,
    requestConceptGateUpdate: async (token, input) => {
      posted = { token, input };
      return Response.json({ data: {
        project_id: projectId,
        enabled: true,
        state: "enabled",
        settings_version: 1,
        business_revision: 1,
        command_id: commandId,
        replayed: false,
      } });
    },
  }, {
    projectId,
    enabled: true,
    expectedSettingsVersion: 0,
    commandId,
  });

  assert.deepEqual(posted, {
    token: "server-token",
    input: { projectId, enabled: true, expectedSettingsVersion: 0, commandId },
  });
  assert.equal(result.status, "saved");
  assert.equal(result.enabled, true);
  assert.equal(result.replayed, false);
});

test("Design concept gate page and route expose bilingual scoped configuration without treating approval as complete", async () => {
  const [page, component, route, locales] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/concept-gate-settings.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/design/projects/[projectId]/concept-gate/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);

  assert.match(page, /<ConceptGateSettings projectId=\{projectId\} locale=\{locale\} result=\{conceptGate\} copy=\{copy\.conceptGate\}/);
  assert.match(component, /expected_settings_version: result\.settingsVersion \?\? 0/);
  assert.match(component, /command_id: command/);
  assert.match(component, /copy\.enabledUnavailable/);
  assert.match(route, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(route, /"Cache-Control": "private, no-store, max-age=0"/);
  assert.match(route, /allowedKeys = new Set\(\["enabled", "expected_settings_version", "command_id"\]\)/);
  assert.match(locales, /بوابة اعتماد الفكرة المعمارية/);
  assert.match(locales, /Architectural concept gate/);
  assert.match(component, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(component, /markDirty\("design-concept-gate"\)/);
  assert.match(component, /clearDirty\("design-concept-gate"\)/);
  assert.match(component, /copy\.unsavedChanges/);
  assert.match(locales, /unsavedChanges: "You have an unsaved project rule change\."/);
  assert.match(locales, /unsavedChanges: "لديك تغيير غير محفوظ في إعداد المشروع\."/);
});
