import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { downloadCurrentSiteFieldDrawing } from "../src/server/auth/dashboard-data.mjs";

const contractId = "00000000-0000-4000-8000-000000000901";
const drawingId = "00000000-0000-4000-8000-000000000902";

function session() {
  return {
    access_token: "server-access-token",
    refresh_token: "refresh-token",
    access_token_id: "token-id",
    access_token_expires_at: "2030-01-01T00:00:00.000Z",
    refresh_token_expires_at: null,
    expires_in: 300,
  };
}

function response(status, headers = {}) {
  return new Response("%PDF-1.7 synthetic", {
    status,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=field-drawing.pdf",
      "Content-Length": "18",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

test("current field-drawing BFF validates UUIDs and requires a bounded private stream response", async () => {
  let requested = 0;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestCurrentSiteFieldDrawing: async (token, contract, drawing) => {
      requested += 1;
      assert.equal(token, "server-access-token");
      assert.equal(contract, contractId);
      assert.equal(drawing, drawingId);
      return response(200);
    },
  };
  const result = await downloadCurrentSiteFieldDrawing("opaque-session", dependencies, contractId, drawingId);
  assert.equal(result.status, "ready");
  assert.equal(requested, 1);

  const invalid = await downloadCurrentSiteFieldDrawing("opaque-session", dependencies, "bad-id", drawingId);
  assert.deepEqual(invalid, { status: "inaccessible" });
  assert.equal(requested, 1);

  const unsafe = await downloadCurrentSiteFieldDrawing("opaque-session", {
    ...dependencies,
    requestCurrentSiteFieldDrawing: async () => response(200, { "Content-Length": "invalid" }),
  }, contractId, drawingId);
  assert.deepEqual(unsafe, { status: "unavailable" });

  const missingLength = await downloadCurrentSiteFieldDrawing("opaque-session", {
    ...dependencies,
    requestCurrentSiteFieldDrawing: async () => {
      const headers = new Headers(response(200).headers);
      headers.delete("content-length");
      return new Response("%PDF-1.7 synthetic", { status: 200, headers });
    },
  }, contractId, drawingId);
  assert.deepEqual(missingLength, { status: "unavailable" });
});

test("Contract handover preview uses the Site-scoped exact approved shop drawing stream", async () => {
  const page = await readFile(
    new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx", import.meta.url),
    "utf8",
  );
  const bff = await readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8");
  const adapter = await readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8");
  const locale = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  const route = await readFile(
    new URL("../src/app/api/contracts/[contractId]/field-documents/[shopDrawingId]/content/route.ts", import.meta.url),
    "utf8",
  );

  assert.match(page, /\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/field-documents\/\$\{encodeURIComponent\(document\.shopDrawingId\)\}\/content/);
  assert.match(bff, /api\/v1\/contracts\/\$\{encodeURIComponent\(contract\)\}\/field-documents\/\$\{encodeURIComponent\(drawing\)\}\/content/);
  assert.match(adapter, /downloadCurrentSiteFieldDrawing/);
  assert.match(adapter, /requestCurrentSiteFieldDrawing/);
  assert.match(adapter, /content-length/);
  assert.match(adapter, /nosniff/);
  assert.match(route, /SESSION_COOKIE/);
  assert.match(route, /private, no-store/);
  assert.match(locale, /Shop file · Design revision v\{version\} · File \{file\}/);
  assert.match(locale, /ملف رسم الورشة · مراجعة التصميم إصدار \{version\} · الملف \{file\}/);
});
