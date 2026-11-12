import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("QS queue exposes only exact Contractor evidence pins with a protected inline preview", async () => {
  const [parser, bff, route, api, component, locale, openapi, routes] = await Promise.all([
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-claims/qs-queue/[claimId]/lines/[lineId]/source-evidence/[fileVersionId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Services/DownloadQsClaimSourceEvidence.php", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-certification-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/payments-closeout.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"),
  ]);
  assert.match(parser, /evidenceFileVersionIds\.some\([\s\S]*?UUID_PATTERN/);
  assert.match(parser, /evidenceFileVersionIds,\s*contractBaseline/);
  assert.match(bff, /payment-ipc-claims\/qs-queue\/\$\{encodeURIComponent\(claim\)\}\/lines/);
  assert.match(route, /downloadQsClaimSourceEvidence/);
  assert.match(route, /application\/octet-stream/);
  assert.match(api, /ListPendingQsIpcClaims[\s\S]*?findOriginalVersionForOwnerScope[\s\S]*?samePin/);
  assert.match(api, /payments\.ipc\.claim-source-evidence\.download\.started/);
  assert.match(api, /payments\.ipc\.claim-source-evidence\.download\.completed/);
  assert.match(component, /SiteEvidencePreview/);
  assert.match(component, /evidenceFileVersionIds\.map/);
  assert.match(locale, /contractorSourceEvidence: "Contractor source evidence"/);
  assert.match(locale, /contractorSourceEvidence: "أدلة مصدر المقاول"/);
  assert.match(openapi, /downloadQsClaimSourceEvidence/);
  assert.match(routes, /payments\.ipc-claims\.contractor-source-evidence\.download/);
});
