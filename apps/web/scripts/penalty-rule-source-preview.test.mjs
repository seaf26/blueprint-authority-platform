import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);

test("penalty source preview uses its contract-scoped same-origin stream", async () => {
  const [route, page, adapter, bff] = await Promise.all([
    readFile(new URL("app/api/contracts/[contractId]/penalty-rules/[fileVersionId]/content/route.ts", root), "utf8"),
    readFile(new URL("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/penalty-candidates/page.tsx", root), "utf8"),
    readFile(new URL("server/auth/dashboard-data.mjs", root), "utf8"),
    readFile(new URL("server/auth/bff.ts", root), "utf8"),
  ]);

  assert.match(route, /downloadIssuedPenaltyRulesSource\(handle, contractId, fileVersionId\)/);
  assert.match(route, /Content-Length/);
  assert.match(route, /private, no-store/);
  assert.match(route, /nosniff/);
  assert.match(page, /penalty-rules\/\$\{encodeURIComponent\(item\.penalty_rules_ref\.fileVersionId\)\}\/content/);
  assert.match(page, /penalty-rules\/\$\{encodeURIComponent\(item\.issued_penalty_rules_ref\.fileVersionId\)\}\/content/);
  assert.doesNotMatch(page, /projectDocuments\(|documentsByFileVersion/);
  assert.match(adapter, /downloadIssuedPenaltyRulesSource/);
  assert.match(bff, /penalties\/rules\/\$\{encodeURIComponent\(version\)\}\/content/);
});
