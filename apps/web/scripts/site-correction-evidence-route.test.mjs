import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL("../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/correction-evidence/route.ts", import.meta.url);
const adapter = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);

test("Contractor correction-evidence BFF accepts only one opaque file upload and returns an opaque FileVersion", async () => {
  const [routeSource, adapterSource] = await Promise.all([readFile(route, "utf8"), readFile(adapter, "utf8")]);
  assert.match(routeSource, /entries\.length !== 1 \|\| entries\[0\]\?\.\[0\] !== "file"/);
  assert.match(routeSource, /uploadSiteCorrectionEvidence\(handle, \{ inspectionId, commandId, file: entries\[0\]\[1] \}\)/);
  assert.match(adapterSource, /status: "uploaded", fileVersionId/);
  assert.doesNotMatch(routeSource, /companyId|actorId|roleId|ownerVersion|storageKey|uploader/);
});

test("Contractor correction-evidence BFF fails closed for bad multipart, session, and concealed access", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /!handle\) return NextResponse\.json\(\{ status: "unauthenticated" \}, \{ status: 401 \}\)/);
  assert.match(source, /!UUID\.test\(contractId\) \|\| !UUID\.test\(inspectionId\).*status: "inaccessible"/s);
  assert.match(source, /multipart\/form-data/);
  assert.match(source, /denied: 403, inaccessible: 404, conflict: 409, invalid: 422/);
});
