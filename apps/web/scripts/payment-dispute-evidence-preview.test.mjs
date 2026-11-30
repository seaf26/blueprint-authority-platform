import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("quantity dispute evidence preview stays exact, same-origin, bilingual, and private", async () => {
  const [data, bff, route, ownerRoute, api, re, owner, apiRoute, openapi, inventory] = await Promise.all([
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/re/[disputeId]/evidence/[source]/[fileVersionId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/owner/[disputeId]/evidence/[source]/[fileVersionId]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Services/DownloadIpcQuantityDisputeEvidence.php", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-quantity-disputes.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-quantity-disputes.tsx", import.meta.url), "utf8"),
    readFile(new URL("../../api/routes/api.php", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/payments-closeout.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"),
  ]);

  assert.match(data, /downloadIpcQuantityDisputeEvidence[\s\S]*?application\/octet-stream[\s\S]*?no-store/);
  assert.match(bff, /payment-ipc-quantity-disputes\/\$\{encodeURIComponent\(role\)\}\/\$\{encodeURIComponent\(dispute\)\}\/evidence/);
  assert.match(route, /downloadIpcQuantityDisputeEvidence\(handle, contractId, "re", disputeId/);
  assert.match(route, /application\/octet-stream/);
  assert.match(ownerRoute, /downloadIpcQuantityDisputeEvidence\(handle, contractId, "owner", disputeId/);
  assert.match(ownerRoute, /application\/octet-stream/);
  for (const audienceRoute of [route, ownerRoute]) {
    assert.match(audienceRoute, /\["contractor", "qs", "re"\]\.includes\(source\)/);
    assert.match(audienceRoute, /"Cache-Control": "private, no-store, max-age=0"/);
    assert.match(audienceRoute, /"X-Content-Type-Options": "nosniff"/);
  }
  assert.match(api, /ListActorIpcQuantityDisputes[\s\S]*?ListOwnerIpcQuantityDisputes[\s\S]*?samePin/);
  assert.match(api, /findOriginalVersionForOwnerScope/);
  assert.match(api, /payments\.ipc\.quantity-dispute\.evidence\.download\.started/);
  assert.match(api, /payments\.ipc\.quantity-dispute\.evidence\.download\.completed/);
  assert.match(apiRoute, /whereIn\('audience', \['re', 'owner'\]\)/);
  assert.match(apiRoute, /whereIn\('source', \['contractor', 'qs', 're'\]\)/);
  assert.match(openapi, /downloadIpcQuantityDisputeEvidence/);
  assert.match(inventory, /payments\.ipc-quantity-disputes\.evidence\.download/);
  assert.match(re, /SiteEvidencePreview/);
  assert.match(owner, /SiteEvidencePreview/);
  assert.match(re, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(owner, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
});
