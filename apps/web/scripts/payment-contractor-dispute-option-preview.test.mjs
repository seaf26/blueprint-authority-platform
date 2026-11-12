import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-quantity-disputes.tsx", import.meta.url);
const route = new URL("../src/app/api/contracts/[contractId]/payment-ipc-quantity-disputes/contractor-options/[claimId]/lines/[lineId]/evidence/[source]/[fileVersionId]/route.ts", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const result = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const api = new URL("../../api/app/Modules/Payments/Services/DownloadContractorIpcDisputeOptionEvidence.php", import.meta.url);

test("Contractor dispute options preview only exact session-scoped evidence versions", async () => {
  const [pageSource, routeSource, bffSource, resultSource, apiSource] = await Promise.all([
    readFile(page, "utf8"), readFile(route, "utf8"), readFile(bff, "utf8"), readFile(result, "utf8"), readFile(api, "utf8"),
  ]);
  assert.match(pageSource, /SiteEvidencePreview/);
  assert.match(pageSource, /contractor-options\/\$\{encodeURIComponent\(item\.claimId\)\}/);
  assert.match(pageSource, /\['contractor', copy\.contractorEvidence/);
  assert.match(pageSource, /\['qs', copy\.qsEvidence/);
  assert.match(routeSource, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(routeSource, /!\["contractor", "qs"\]\.includes\(source\)/);
  assert.match(routeSource, /new Headers\(\{[^}]*"Content-Type": "application\/octet-stream"/);
  assert.match(routeSource, /new Headers\(\{[^}]*"X-Content-Type-Options": "nosniff"/);
  assert.match(bffSource, /payment-ipc-quantity-disputes\/contractor-options/);
  assert.match(resultSource, /!\["contractor", "qs"\]\.includes\(source\)/);
  assert.match(resultSource, /private\/i\.test\(cache\)[\s\S]*?no-store\/i\.test\(cache\)/);
  assert.match(apiSource, /ListActorIpcQuantityDisputes/);
  assert.match(apiSource, /samePin\(\$metadata->evidenceRef, \$pinned\)/);
  assert.match(apiSource, /ipc-qs-decision/);
  assert.match(apiSource, /dispute-option-evidence\.download\.started/);
});
