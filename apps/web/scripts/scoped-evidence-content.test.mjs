import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { downloadScopedEvidenceFileVersion } from "../src/server/auth/dashboard-data.mjs";

const projectId = "20000000-0000-4000-8000-000000000001";
const fileVersionId = "19000000-0000-4000-8000-000000000010";
const recordId = "19000000-0000-4000-8000-000000000201";
const contentResponse = () => new Response("private bytes", {
  status: 200,
  headers: {
    "content-type": "application/octet-stream",
    "content-disposition": 'attachment; filename="drawing.pdf"',
    "cache-control": "private, no-store, max-age=0",
    "x-content-type-options": "nosniff",
  },
});

function dependencies(response) {
  const requests = [];
  return {
    requests,
    getSessionCredentials: async () => ({
      access_token: "synthetic-token",
      refresh_token: "synthetic-refresh",
      access_token_expires_at: "2099-01-01T00:00:00.000Z",
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestScopedEvidenceContent: async (...args) => { requests.push(args); return response; },
    now: () => Date.parse("2026-11-10T00:00:00.000Z"),
  };
}

test("scoped evidence BFF requests one exact owning record/version and preserves safe stream headers", async () => {
  const deps = dependencies(contentResponse());
  const result = await downloadScopedEvidenceFileVersion("synthetic-session", deps, projectId, fileVersionId, "design-drawing-revision", recordId, 2, null);

  assert.equal(result.status, "ready");
  assert.equal(deps.requests.length, 1);
  assert.deepEqual(deps.requests[0].slice(1), [projectId, fileVersionId, "design-drawing-revision", recordId, 2, null]);
  assert.equal(result.response.headers.get("cache-control"), "private, no-store, max-age=0");
});

test("scoped evidence BFF rejects malformed source tuples before making an API request", async () => {
  const deps = dependencies(contentResponse());
  const result = await downloadScopedEvidenceFileVersion("synthetic-session", deps, projectId, fileVersionId, "../secret", recordId, 2, null);

  assert.equal(result.status, "inaccessible");
  assert.equal(deps.requests.length, 0);
});

test("scoped evidence BFF rejects versions outside the API's signed integer range", async () => {
  const deps = dependencies(contentResponse());
  const result = await downloadScopedEvidenceFileVersion("synthetic-session", deps, projectId, fileVersionId, "design-drawing-revision", recordId, 2147483648, null);
  assert.equal(result.status, "inaccessible");
  assert.equal(deps.requests.length, 0);
});

test("same-origin exact-file route pins session, source tuple, no-store and non-sniffable response", () => {
  const route = readFileSync(new URL("../src/app/api/projects/[projectId]/evidence/[fileVersionId]/content/route.ts", import.meta.url), "utf8");
  assert.match(route, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(route, /owningRecordType/);
  assert.match(route, /businessVersion/);
  assert.match(route, /downloadScopedEvidenceContent/);
  assert.match(route, /private, no-store/);
  assert.match(route, /nosniff/);
});
