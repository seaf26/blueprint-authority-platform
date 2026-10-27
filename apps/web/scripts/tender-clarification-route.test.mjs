import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL(
  "../src/app/api/tenders/[tenderId]/clarifications/[clarificationId]/answer/route.ts",
  import.meta.url,
);
const sealedBidRoute = new URL("../src/app/api/tenders/[tenderId]/bids/submit/route.ts", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);

test("Tender answer BFF requires same-origin CSRF and an exact allowlisted command", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /expected_concurrency_version/);
  assert.match(source, /question_version/);
  assert.match(source, /OutOfScope.*ScopeChangePending.*Answered/);
  assert.match(source, /status === "OutOfScope" && typeof input\.reason !== "string"/);
  assert.match(source, /request\.headers\.get\("Idempotency-Key"\)/);
  assert.doesNotMatch(source, /actorId|companyId|projectId|storageKey|evidenceOwner/);
});

test("Tender answer BFF maps current authority, stale versions and malformed commands safely", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /!handle\) return NextResponse\.json\(\{ status: "unauthenticated" \}, \{ status: 401 \}\)/);
  assert.match(source, /denied: 403,[\s\S]*inaccessible: 404,[\s\S]*conflict: 409,[\s\S]*invalid: 422/);
  assert.match(source, /answerTenderClarification\(handle/);
});

test("sealed-bid route and BFF preserve the encrypted Tender envelope selector", async () => {
  const routeSource = await readFile(sealedBidRoute, "utf8");
  const bffSource = await readFile(bff, "utf8");
  assert.match(routeSource, /"financial_envelope_id"/);
  assert.match(routeSource, /input\.financial_envelope_id/);
  assert.match(routeSource, /financialEnvelopeId: input\.financial_envelope_id/);
  assert.doesNotMatch(routeSource, /financial_file_version_id/);
  assert.match(bffSource, /financial_envelope_id: command\.financialEnvelopeId/);
});
