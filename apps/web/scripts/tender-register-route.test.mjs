import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL("../src/app/api/tenders/[tenderId]/register/route.ts", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const page = new URL("../src/app/(main)/dashboard/tenders/browse/page.tsx", import.meta.url);

test("Tender registration route validates trusted origin, CSRF, exact versions, and idempotency", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /expected_concurrency_version/);
  assert.match(source, /business_version/);
  assert.match(source, /request\.headers\.get\("Idempotency-Key"\)/);
  assert.match(source, /registered: 202,[\s\S]*denied: 403,[\s\S]*conflict: 409/);
  assert.doesNotMatch(source, /actorId|companyId|financial_envelope|total_price/);
});

test("opportunity list uses the current server session and publishes no financial or bidder payload", async () => {
  const bffSource = await readFile(bff, "utf8");
  const pageSource = await readFile(page, "utf8");
  assert.match(bffSource, /\/api\/v1\/tenders\/opportunities/);
  assert.match(bffSource, /loadTenderOpportunities\(handle/);
  assert.match(pageSource, /tenderOpportunities\(handle\)/);
  assert.match(pageSource, /RegisterInterestButton/);
  assert.doesNotMatch(pageSource, /financialEnvelope|bidderCompany|totalPrice|sealedBid/);
});
