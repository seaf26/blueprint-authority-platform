import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL(
  "../src/app/api/tenders/[tenderId]/committee-clarifications/[requestId]/responses/route.ts",
  import.meta.url,
);

test("committee clarification portal response requires same-origin CSRF and an exact text-only command", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /Object\.keys\(body\)\.some\(\(key\) => key !== "response_text"\)/);
  assert.match(source, /request\.headers\.get\("Idempotency-Key"\)/);
  assert.match(source, /submitTenderCommitteeClarificationResponse\(handle/);
  assert.doesNotMatch(source, /companyId|bidder_company_id|recipient|correlation_token/);
});

test("committee response route validates exact IDs, body size, session, and safe API outcomes", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /UUID\.test\(tenderId\)\s*\|\|\s*!UUID\.test\(requestId\)/);
  assert.match(source, /response_text.*length > 10000/s);
  assert.match(source, /!handle\) return NextResponse\.json\(\{ status: "unauthenticated" \}, \{ status: 401 \}\)/);
  assert.match(source, /denied: 403,[\s\S]*inaccessible: 404,[\s\S]*conflict: 409,[\s\S]*invalid: 422/);
});
