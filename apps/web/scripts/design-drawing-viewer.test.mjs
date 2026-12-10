import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { openDesignDrawingRevisionViewer } from "../src/server/auth/dashboard-data.mjs";
import { readDrawingRevisionPage } from "./drawing-revision-page-source.mjs";

// Spec 300: Autodesk viewer for Design CAD drawings.

const projectId = "00000000-0000-4000-8000-000000000001";
const drawingId = "00000000-0000-4000-8000-000000000002";
const revisionId = "00000000-0000-4000-8000-000000000003";
const session = {
  access_token: "server-token",
  refresh_token: "refresh-token",
  access_token_id: "access-id",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
  refresh_token_expires_at: null,
  expires_in: 300,
};

function dependenciesFor(response, calls = []) {
  return {
    getSessionCredentials: async () => session,
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    requestDesignDrawingRevisionViewer: async (...args) => {
      calls.push(args);
      return response;
    },
  };
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const readyViewer = { document_urn: "dXJuLXRlc3Q", access_token: "viewer-token", expires_in: 3599, region: "EMEA" };

test("viewer states pass through and a ready response is mapped for the browser", async () => {
  for (const status of ["not-configured", "unsupported", "preparing", "failed"]) {
    const result = await openDesignDrawingRevisionViewer(
      "handle",
      dependenciesFor(jsonResponse(200, { data: { status } })),
      projectId,
      drawingId,
      revisionId,
    );
    assert.deepEqual(result, { status });
  }

  const ready = await openDesignDrawingRevisionViewer(
    "handle",
    dependenciesFor(jsonResponse(200, { data: { status: "ready", viewer: readyViewer } })),
    projectId,
    drawingId,
    revisionId,
  );
  assert.deepEqual(ready, {
    status: "ready",
    viewer: { documentUrn: "dXJuLXRlc3Q", accessToken: "viewer-token", expiresIn: 3599, region: "EMEA" },
  });
});

test("only the UUID tuple and an explicit retry flag reach the Design API", async () => {
  const calls = [];
  const dependencies = dependenciesFor(jsonResponse(200, { data: { status: "preparing" } }), calls);

  await openDesignDrawingRevisionViewer("handle", dependencies, projectId, drawingId, revisionId);
  await openDesignDrawingRevisionViewer("handle", dependencies, projectId, drawingId, revisionId, true);
  await openDesignDrawingRevisionViewer("handle", dependencies, projectId, drawingId, revisionId, "1");

  assert.deepEqual(
    calls.map((call) => call.slice(1)),
    [
      [projectId, drawingId, revisionId, false],
      [projectId, drawingId, revisionId, true],
      [projectId, drawingId, revisionId, false],
    ],
  );

  const calledBefore = calls.length;
  assert.deepEqual(
    await openDesignDrawingRevisionViewer("handle", dependencies, "../x", drawingId, revisionId),
    { status: "inaccessible" },
  );
  assert.equal(calls.length, calledBefore, "an invalid tuple must never reach the API");
});

test("access, session and provider failures are classified without leaking a token", async () => {
  const cases = [
    [401, "unauthenticated"],
    [403, "denied"],
    [404, "inaccessible"],
    [503, "unavailable"],
    [500, "unavailable"],
  ];
  for (const [httpStatus, expected] of cases) {
    const result = await openDesignDrawingRevisionViewer(
      "handle",
      dependenciesFor(jsonResponse(httpStatus, { error: { code: "X" } })),
      projectId,
      drawingId,
      revisionId,
    );
    // A 401 is retried once after a refresh; with no refresh available the session is treated as ended.
    assert.equal(result.status, expected);
  }
  assert.deepEqual(
    await openDesignDrawingRevisionViewer("", dependenciesFor(jsonResponse(200, {})), projectId, drawingId, revisionId),
    { status: "unauthenticated" },
  );
});

test("malformed or unknown viewer payloads are rejected as unavailable", async () => {
  const bad = [
    { data: { status: "surprise" } },
    { data: { status: "ready" } },
    { data: { status: "ready", viewer: { ...readyViewer, access_token: "" } } },
    { data: { status: "ready", viewer: { ...readyViewer, region: "MARS" } } },
    { data: { status: "ready", viewer: { ...readyViewer, expires_in: 0 } } },
    { data: { status: "ready", viewer: { ...readyViewer, document_urn: 7 } } },
    { nope: true },
  ];
  for (const body of bad) {
    const result = await openDesignDrawingRevisionViewer(
      "handle",
      dependenciesFor(jsonResponse(200, body)),
      projectId,
      drawingId,
      revisionId,
    );
    assert.deepEqual(result, { status: "unavailable" }, JSON.stringify(body));
  }
  const notJson = await openDesignDrawingRevisionViewer(
    "handle",
    dependenciesFor(new Response("<html>", { status: 200 })),
    projectId,
    drawingId,
    revisionId,
  );
  assert.deepEqual(notJson, { status: "unavailable" });
});

test("same-origin route, page and component keep the viewer private, exact and localized", async () => {
  const root = new URL("../src/", import.meta.url);
  const revisions = "app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/";
  const [route, page, component, bff, locale] = await Promise.all([
    readFile(new URL("app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/[revisionId]/viewer/route.ts", root), "utf8"),
    readDrawingRevisionPage(),
    readFile(new URL(`${revisions}drawing-viewer.tsx`, root), "utf8"),
    readFile(new URL("server/auth/bff.ts", root), "utf8"),
    readFile(new URL("lib/i18n/dashboard-locale.ts", root), "utf8"),
  ]);

  // Route: session cookie, UUID-only tuple, private no-store, optional retry=1 only.
  assert.match(route, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(route, /\[projectId, drawingId, revisionId\]\.every\(\(value\) => UUID\.test\(value\)\)/);
  assert.match(route, /Cache-Control": "private, no-store, max-age=0"/);
  assert.match(route, /searchParams\.get\("retry"\) === "1"/);
  assert.doesNotMatch(route, /fileVersionId|objectVersion|checksum/i);

  // BFF forwards to the exact Design viewer endpoint and nothing else.
  assert.match(bff, /\/design\/drawings\/\$\{encodeURIComponent\(drawing\)\}\/revisions\/\$\{encodeURIComponent\(revision\)\}\/viewer/);
  assert.match(bff, /searchParams\.set\("retry", "1"\)/);

  // Page: the action exists only when the API reports the viewer is available for that revision.
  assert.match(page, /viewerAvailable=\{revision\.viewerAvailable === true\}/);
  assert.match(page, /viewerCopy=\{copy\.viewer\}/);

  // Component: Autodesk script loaded on demand only, token kept in memory, cleaned up on close.
  assert.doesNotMatch(component, /localStorage|sessionStorage|document\.cookie/);
  assert.match(component, /developer\.api\.autodesk\.com\/modelderivative\/v2\/viewers/);
  assert.match(component, /viewer\?\.finish\(\)/);
  assert.match(component, /pendingRequest\.current\?\.abort\(\)/);
  assert.match(component, /streamingV2_EU/);
  assert.match(component, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);

  // Every viewer message exists in both locales.
  const blocks = [...locale.matchAll(/\n {10}viewer: \{\n([\s\S]*?)\n {10}\},/g)].map((match) => match[1]);
  assert.equal(blocks.length, 2, "the viewer copy block must exist once per locale");
  for (const key of [
    "open", "close", "loading", "preparing", "preparingSlow", "failed", "retry",
    "notConfigured", "unsupported", "unavailable", "accessChanged", "loadFailed", "title", "placeHint", "placeFailed",
  ]) {
    for (const block of blocks) {
      assert.match(block, new RegExp(`(^|\\n) {12}${key}:\\s`), `viewer copy key ${key} must exist in English and Arabic`);
    }
  }
});
