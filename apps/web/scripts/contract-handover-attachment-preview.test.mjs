import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { downloadContractSiteHandoverAttachment } from "../src/server/auth/dashboard-data.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("handover attachment preview uses the exact current handover tuple through authenticated same-origin streaming", () => {
  const panel = read("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx");
  const route = read("../src/app/api/contracts/[contractId]/site-handovers/[handoverId]/versions/[businessVersion]/attachments/[fileVersionId]/content/route.ts");
  const bff = read("../src/server/auth/bff.ts");
  const data = read("../src/server/auth/dashboard-data.mjs");
  const api = read("../../api/app/Modules/Contracts/Services/DownloadContractSiteHandoverAttachment.php");
  const locale = read("../src/lib/i18n/dashboard-locale.ts");

  assert.match(panel, /<SiteEvidencePreview/);
  assert.match(panel, /versions\/\$\{handover\.businessVersion\}\/attachments/);
  assert.match(route, /downloadContractSiteHandoverAttachment/);
  assert.match(route, /private, no-store/);
  assert.match(route, /nosniff/);
  assert.match(route, /Content-Disposition.*content-disposition/);
  assert.match(route, /headers\.set\("Content-Length", length\)/);
  assert.match(bff, /Authorization: `Bearer \$\{token\}`/);
  assert.match(data, /downloadContractSiteHandoverAttachment\s*\(\s*sessionHandle\s*,\s*dependencies\s*,\s*contractId\s*,\s*handoverId\s*,\s*businessVersion\s*,\s*fileVersionId/s);
  assert.match(api, /findOriginalVersionForExactOwnerScope/);
  assert.match(api, /currentAttachment\(/);
  assert.match(locale, /attachmentPreview:/);
  assert.match(locale, /معاينة الملف/);
});

test("handover attachment BFF adapter validates the exact tuple and private stream headers", async () => {
  const contractId = "00000000-0000-4000-8000-000000000201";
  const handoverId = "00000000-0000-4000-8000-000000000202";
  const fileVersionId = "00000000-0000-4000-8000-000000000203";
  const validDependencies = {
    getSessionCredentials: async () => ({
      access_token: "synthetic-server-token",
      refresh_token: "synthetic-refresh-token",
      access_token_expires_at: "2030-01-01T00:00:00.000Z",
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
  };
  let called = false;
  const result = await downloadContractSiteHandoverAttachment(
    "opaque-session-handle",
    {
      ...validDependencies,
      requestContractSiteHandoverAttachment: async (token, contract, handover, version, file) => {
        called = true;
        assert.equal(token, "synthetic-server-token");
        assert.deepEqual([contract, handover, version, file], [contractId, handoverId, 1, fileVersionId]);
        return new Response("synthetic private bytes", {
          status: 200,
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Disposition": 'attachment; filename="handover.pdf"',
            "Content-Length": "23",
            "Cache-Control": "private, no-store, max-age=0",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
    contractId,
    handoverId,
    1,
    fileVersionId,
  );
  assert.equal(result.status, "ready");
  assert.equal(await result.response.text(), "synthetic private bytes");

  const invalid = await downloadContractSiteHandoverAttachment(
    "opaque-session-handle",
    {
      ...validDependencies,
      requestContractSiteHandoverAttachment: async () => {
        throw new Error("invalid identifiers must not reach the API");
      },
    },
    contractId,
    handoverId,
    0,
    fileVersionId,
  );
  assert.equal(invalid.status, "inaccessible");
  assert.equal(called, true);

  const malformed = await downloadContractSiteHandoverAttachment(
    "opaque-session-handle",
    {
      ...validDependencies,
      requestContractSiteHandoverAttachment: async () => new Response("private bytes", {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": 'attachment; filename="unsafe.pdf"',
          "Cache-Control": "public, max-age=60",
          "X-Content-Type-Options": "nosniff",
        },
      }),
    },
    contractId,
    handoverId,
    1,
    fileVersionId,
  );
  assert.equal(malformed.status, "unavailable");
});
