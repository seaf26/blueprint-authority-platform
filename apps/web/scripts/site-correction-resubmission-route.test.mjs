import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/correction-resubmission/route.ts",
  import.meta.url,
);

test("correction resubmission BFF requires the exact documented opaque body and CSRF session", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== keys\.join\(","\)/);
  assert.match(source, /resubmitSiteCorrection\(handle, \{[\s\S]*contractId,[\s\S]*inspectionId,[\s\S]*commandId,[\s\S]*businessVersion,[\s\S]*evidenceFileVersionIds,[\s\S]*\}\)/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader|target:/);
});

test("correction resubmission BFF maps revoked sessions and stale or duplicate commands safely", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /!handle\) return NextResponse\.json\(\{ status: "unauthenticated" \}, \{ status: 401 \}\)/);
  assert.match(source, /denied:\s*403,[\s\S]*inaccessible:\s*404,[\s\S]*conflict:\s*409,[\s\S]*invalid:\s*422/);
});
