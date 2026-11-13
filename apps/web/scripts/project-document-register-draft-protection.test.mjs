import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uploadProjectDocument } from "../src/server/auth/dashboard-data.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Project Document Register upload and revision details use the shared navigation guard", () => {
  const register = read("../src/app/(main)/dashboard/projects/[projectId]/documents/project-document-register.tsx");
  const locale = read("../src/lib/i18n/dashboard-locale.ts");

  assert.match(register, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(register, /onChange=\{\(\) => markDirty\(uploadDraftKey\)\}/);
  assert.match(register, /hasUnsavedChanges \? \([\s\S]*?copy\.unsavedStatus/);
  assert.match(register, /uncertainUpload \? <p role="alert"/);
  assert.match(locale, /Leave this page and discard the unsubmitted document upload or revision details\?/);
  assert.match(locale, /هل تريد مغادرة الصفحة والتخلص من رفع المستند أو تفاصيل الإصدار غير المرسلة؟/);
});

test("Document drafts clear only after the existing upload command confirms an exact version", () => {
  const register = read("../src/app/(main)/dashboard/projects/[projectId]/documents/project-document-register.tsx");
  const submit = register.slice(register.indexOf("async function submit("), register.indexOf("async function openFile("));

  const uploaded = submit.indexOf('result.status === "uploaded"');
  const clearDraft = submit.indexOf("clearDirty(uploadDraftKey)");
  assert.ok(uploaded >= 0 && clearDraft > uploaded);
  assert.match(submit, /body\.set\("expectedVersion", String\(previous\?\.version \?\? 0\)\)/);
  assert.match(submit, /body\.set\("file", file, file\.name\)/);
  assert.match(submit, /uploadAttempt\.current\.commandId/);
  assert.match(submit, /uploadAttempt\.current\.documentId/);
  assert.match(submit, /uploadAttempt\.current\.fingerprint !== fingerprint/);
  assert.match(register, /onChange=\{\(\) => \{ uploadAttempt\.current = null; \}\}/);
  assert.match(submit, /response\.status >= 500 \|\| response\.ok\) setUncertainUpload\(true\)/);
  assert.match(register, /<fieldset disabled=\{busy \|\| uncertainUpload\} className="contents">/);
  assert.match(register, /\/versions\/\$\{document\.version\}\/files\/\$\{encodeURIComponent\(document\.fileVersionId\)\}\/content/);
});

test("Project Document Register BFF accepts and forwards penalty rules documents", () => {
  const route = read("../src/app/api/projects/[projectId]/documents/route.ts");

  assert.match(route, /\["boq", "conditions", "specifications", "penaltyRules"\]\.includes\(kind\)/);
  assert.match(route, /uploadProjectDocument\(handle, projectId, \{[\s\S]*?kind,[\s\S]*?\}\)/);
});

test("project document upload helper accepts and forwards penalty rules documents", async () => {
  const projectId = "00000000-0000-4000-8000-000000000081";
  const input = {
    commandId: "00000000-0000-4000-8000-000000000084",
    documentId: "00000000-0000-4000-8000-000000000082",
    kind: "penaltyRules",
    title: "Penalty rules",
    expectedVersion: 0,
    file: { name: "penalty-rules.pdf" },
  };
  let forwardedPayload;
  const result = await uploadProjectDocument(
    "opaque-session",
    {
      getSessionCredentials: async () => ({
        access_token: "server-access-token",
        refresh_token: "server-refresh-token",
        access_token_id: "token-id",
        access_token_expires_at: "2030-01-01T00:00:00.000Z",
        refresh_token_expires_at: null,
        expires_in: 300,
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestProjectDocumentUpload: async (token, id, payload) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, projectId);
        forwardedPayload = payload;
        return new Response(
          JSON.stringify({
            data: {
              id: input.documentId,
              version: 1,
              file_version: { file_version_id: "00000000-0000-4000-8000-000000000085" },
            },
          }),
          { status: 201 },
        );
      },
    },
    projectId,
    input,
  );

  assert.equal(forwardedPayload, input);
  assert.equal(forwardedPayload.kind, "penaltyRules");
  assert.deepEqual(result, {
    status: "uploaded",
    documentId: input.documentId,
    version: 1,
    fileVersionId: "00000000-0000-4000-8000-000000000085",
  });
});
