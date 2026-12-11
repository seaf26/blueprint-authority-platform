import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { submitDesignDrawingSheetDetails } from "../src/server/auth/dashboard-data.mjs";

// Owner, 10 Dec 2026: sheet details are optional, entered by the designer, and hidden when empty.

const root = new URL("../src/", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

const projectId = "11111111-1111-4111-8111-111111111111";
const drawingId = "22222222-2222-4222-8222-222222222222";

function dependencies(response, seen = []) {
  return {
    getSessionCredentials: async () => ({
      access_token: "token",
      refresh_token: "refresh",
      access_token_expires_at: new Date(Date.now() + 600_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => true,
    requestSave: async (_token, input) => {
      seen.push(input);
      return response;
    },
  };
}

const input = {
  projectId,
  drawingId,
  expectedRecordVersion: 3,
  scale: "1:100",
  sheetSize: "A1",
  projection: "first-angle",
  cadReference: "ARC-101.dwg",
};

test("sheet details save returns the stored values", async () => {
  const body = {
    data: {
      id: drawingId,
      project_id: projectId,
      discipline: "architectural",
      drawing_number: "ARC-101",
      scale: "1:100",
      sheet_size: "A1",
      projection: "first-angle",
      cad_reference: "ARC-101.dwg",
      record_version: 4,
    },
  };
  const seen = [];
  const result = await submitDesignDrawingSheetDetails("handle", dependencies(Response.json(body), seen), input);
  assert.equal(seen.length, 1);
  assert.deepEqual(result, {
    status: "saved",
    recordVersion: 4,
    scale: "1:100",
    sheetSize: "A1",
    projection: "first-angle",
    cadReference: "ARC-101.dwg",
  });
});

test("sheet details refuse bad input before calling the API and map API refusals", async () => {
  const seen = [];
  const deps = dependencies(Response.json({}), seen);
  assert.equal((await submitDesignDrawingSheetDetails("handle", deps, { ...input, projection: "isometric" })).status, "invalid");
  assert.equal((await submitDesignDrawingSheetDetails("handle", deps, { ...input, sheetSize: "x".repeat(33) })).status, "invalid");
  assert.equal((await submitDesignDrawingSheetDetails("handle", deps, { ...input, expectedRecordVersion: 0 })).status, "invalid");
  assert.equal(seen.length, 0);

  const refusal = (status, code) =>
    submitDesignDrawingSheetDetails("handle", dependencies(Response.json({ error: { code } }, { status })), input);
  assert.equal((await refusal(409, "STALE_RECORD_VERSION")).status, "stale");
  assert.equal((await refusal(409, "DISCIPLINE_FROZEN")).status, "frozen");
  assert.equal((await refusal(403, "DISCIPLINE_ASSIGNMENT_REQUIRED")).status, "forbidden");
  assert.equal((await refusal(404, "DRAWING_NOT_FOUND")).status, "inaccessible");
  assert.equal((await refusal(422, "INVALID_REQUEST")).status, "invalid");
});

test("the drawing page shows sheet details only when filled, and only the designer can edit", async () => {
  const [component, workspace, page, route, copy, registerForm, contract] = await Promise.all([
    read("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/sheet-details.tsx"),
    read("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/drawing-workspace.tsx"),
    read("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx"),
    read("app/api/design/projects/[projectId]/drawings/[drawingId]/sheet-details/route.ts"),
    read("lib/i18n/drawing-workspace-copy.ts"),
    read("app/(main)/dashboard/projects/[projectId]/design/drawing-registration-form.tsx"),
    readFile(new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url), "utf8"),
  ]);
  assert.match(component, /if \(rows\.length === 0 && !canEdit\) return null;/);
  assert.match(component, /expected_record_version: recordVersion/);
  assert.match(workspace, /<DrawingSheetDetails[\s\S]*?canEdit=\{canSubmit\}/);
  assert.match(page, /sheetSize: drawing\.sheetSize/);
  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(route, /export async function PUT/);
  for (const name of ["sheet_size", "projection", "cad_reference"]) assert.match(registerForm, new RegExp(`name="${name}"`));
  assert.equal((copy.match(/sheetDetails: \{/g) ?? []).length, 2, "English and Arabic copy");
  assert.match(copy, /بيانات اللوحة/);
  assert.match(contract, /\/api\/v1\/projects\/\{projectId\}\/design\/drawings\/\{drawingId\}\/sheet-details:/);
  assert.match(contract, /operationId: updateDesignDrawingSheetDetails/);
});
