import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const catalog = new URL("../src/app/api/tender-setup/work-fields/route.ts", import.meta.url);
const catalogItem = new URL("../src/app/api/tender-setup/work-fields/[workFieldId]/route.ts", import.meta.url);
const criteria = new URL(
  "../src/app/api/tender-setup/projects/[projectId]/work-fields/[workFieldId]/criteria-versions/route.ts",
  import.meta.url,
);
const activeCriteria = new URL(
  "../src/app/api/tender-setup/projects/[projectId]/work-fields/[workFieldId]/criteria-active-version/route.ts",
  import.meta.url,
);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);

test("Tender setup mutation routes enforce origin, CSRF, strict bodies, and idempotency", async () => {
  const sources = await Promise.all(
    [catalog, catalogItem, criteria, activeCriteria].map((path) => readFile(path, "utf8")),
  );
  const mutations = sources.join("\n");
  assert.match(mutations, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(mutations, /request\.headers\.get\("Idempotency-Key"\)/);
  assert.match(mutations, /Object\.keys\(input\)\.some/);
  assert.match(mutations, /runTenderSetupCommand\(handle/);
  assert.doesNotMatch(mutations, /actorId|companyId|roleId|permission|access_token|storageLocator/);
});

test("Tender setup criteria routes reject malformed identifiers and preserve exact path pairs", async () => {
  const source = await readFile(criteria, "utf8");
  const activationSource = await readFile(activeCriteria, "utf8");
  for (const routeSource of [source, activationSource]) {
    assert.match(routeSource, /UUID\.test\(projectId\)/);
    assert.match(routeSource, /UUID\.test\(workFieldId\)/);
    assert.match(routeSource, /encodeURIComponent\(projectId\)/);
    assert.match(routeSource, /encodeURIComponent\(workFieldId\)/);
  }
  assert.match(source, /standard_document/);
  assert.match(activationSource, /criteria_id/);
  assert.match(activationSource, /criteria_version/);
});

test("Tender setup server adapter uses the protected API paths and server Bearer session", async () => {
  const source = await readFile(bff, "utf8");
  assert.match(source, /\/api\/v1\/tender-setup\/work-fields/);
  assert.match(source, /\/api\/v1\/projects\/\$\{encodeURIComponent\(project\)\}\/tender-work-fields/);
  assert.match(source, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.match(source, /"Idempotency-Key": input\.commandId/);
  assert.match(source, /cache: "no-store"/);
});
