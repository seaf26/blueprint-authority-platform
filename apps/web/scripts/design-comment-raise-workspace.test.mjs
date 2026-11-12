import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { raiseDesignComment } from "../src/server/auth/dashboard-data.mjs";

const projectId = "00000000-0000-4000-8000-000000000236";
const revisionId = "00000000-0000-4000-8000-000000000237";
const drawingId = "00000000-0000-4000-8000-000000000238";
const commentId = "00000000-0000-4000-8000-000000000239";
const authorId = "00000000-0000-4000-8000-000000000240";
const commandId = "00000000-0000-4000-8000-000000000241";

function raiseDependencies(status, overrides = {}) {
  const comment = {
    id: commentId,
    projectId,
    drawingId,
    revisionId,
    classification: "major",
    text: "Clarify the structural connection detail.",
    state: "open",
    authorCustomerAccountId: authorId,
    recordVersion: 1,
    businessVersion: 1,
    recordedAt: "2026-11-11T08:30:00Z",
    ...overrides,
  };
  return {
    getSessionCredentials: async () => ({ access_token: "synthetic-access", access_token_expires_at: "2099-01-01T00:00:00Z" }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestRaise: async () => new Response(JSON.stringify({ data: { comment } }), { status }),
  };
}

const raiseInput = {
  projectId,
  revisionId,
  commandId,
  classification: "major",
  text: "Clarify the structural connection detail.",
};

const root = new URL("../src/", import.meta.url);
const routeFile = new URL("app/api/design/projects/[projectId]/revisions/[revisionId]/comments/route.ts", root);
const formFile = new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/raise-comment-form.tsx", root);
const pageFile = new URL("app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", root);
const bffFile = new URL("server/auth/bff.ts", root);
const coreFile = new URL("server/auth/dashboard-data.mjs", root);
const declarationFile = new URL("server/auth/dashboard-data.d.mts", root);
const localeFile = new URL("lib/i18n/dashboard-locale.ts", root);
const openapiFile = new URL("../../../contracts/openapi/phases/design.yaml", import.meta.url);

test("revision comment raise uses the exact revision, closed request shape, and server receipt", async () => {
  const [route, form, page, bff, core, declaration, locale, openapi] = await Promise.all([
    readFile(routeFile, "utf8"), readFile(formFile, "utf8"), readFile(pageFile, "utf8"),
    readFile(bffFile, "utf8"), readFile(coreFile, "utf8"), readFile(declarationFile, "utf8"),
    readFile(localeFile, "utf8"), readFile(openapiFile, "utf8"),
  ]);

  assert.match(page, /<RaiseDesignCommentForm[\s\S]*?revisionId=\{revision\.revisionId\}/);
  assert.match(page, /revision\.canRaiseComment \? \([\s\S]*?<RaiseDesignCommentForm/);
  assert.match(route, /requestHasTrustedOrigin\(request\)/);
  assert.match(route, /requestHasValidCsrf\(request\)/);
  assert.match(route, /\["command_id", "classification", "text"\]/);
  assert.match(route, /text\.trim\(\)\.length === 0[\s\S]*?text\.length > 10000/);
  assert.match(bff, /fetch\(projectDesignPath\(command\.projectId, `revisions\/\$\{encodeURIComponent\(command\.revisionId\)\}\/comments`\)/);
  assert.match(core, /comment\.projectId !== input\.projectId[\s\S]*?comment\.revisionId !== input\.revisionId/);
  assert.match(core, /response\.status !== 200 && response\.status !== 201/);
  assert.match(core, /comment\.recordedAt/);
  assert.match(core, /typeof item\.can_raise_comment !== "boolean"/);
  assert.match(core, /canRaiseComment: item\.can_raise_comment/);
  assert.match(declaration, /DesignCommentRaiseResult/);
  assert.match(form, /retryPayload\.current/);
  assert.match(form, /formatProjectDateTime\(receipt\.recordedAt, locale, timeZone\)/);
  assert.match(form, /command_id: commandId\.current/);
  assert.match(form, /href=\{`\/dashboard\/projects\/\$\{encodeURIComponent\(projectId\)\}\/design\/comments/);
  assert.match(openapi, /operationId: raiseDesignComment/);
  assert.match(locale, /open: "Raise a comment on this revision"/);
  assert.match(locale, /open: "إضافة ملاحظة على هذه المراجعة"/);
  assert.match(locale, /server recorded by the server at|Comment recorded by the server at/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /markDirty\(dirtyKey\)/);
  assert.match(form, /clearDirty\(dirtyKey\)/);
  assert.match(form, /window\.confirm\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /copy\.unsavedChanges/);
  assert.match(locale, /unsavedChanges: "This review comment has unsaved changes\."/);
  assert.match(locale, /unsavedChanges: "توجد تغييرات غير محفوظة في ملاحظة المراجعة\."/);
});

test("comment raise accepts only documented create/replay responses and exact targets", async () => {
  const created = await raiseDesignComment("session", raiseDependencies(201), raiseInput);
  const replayed = await raiseDesignComment("session", raiseDependencies(200), raiseInput);
  const unexpectedStatus = await raiseDesignComment("session", raiseDependencies(204), raiseInput);
  const mismatchedRevision = await raiseDesignComment(
    "session",
    raiseDependencies(201, { revisionId: "00000000-0000-4000-8000-000000000242" }),
    raiseInput,
  );

  assert.equal(created.status, "raised");
  assert.equal(replayed.status, "replayed");
  assert.equal(unexpectedStatus.status, "unavailable");
  assert.equal(mismatchedRevision.status, "unavailable");
});
