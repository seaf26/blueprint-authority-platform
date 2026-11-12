import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL("../src/app/api/tenders/[tenderId]/register/route.ts", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const page = new URL("../src/app/(main)/dashboard/tenders/browse/page.tsx", import.meta.url);
const registerButton = new URL("../src/app/(main)/dashboard/tenders/browse/register-interest-button.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Tender registration route validates trusted origin, CSRF, exact versions, and idempotency", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /expected_concurrency_version/);
  assert.match(source, /business_version/);
  assert.match(source, /request\.headers\.get\("Idempotency-Key"\)/);
  assert.match(source, /registered: 202,[\s\S]*denied: 403,[\s\S]*conflict: 409/);
  assert.doesNotMatch(source, /actorId|companyId|financial_envelope|total_price/);
});

test("register interest retries retain an idempotency key and announce confirmed registration", async () => {
  const source = await readFile(registerButton, "utf8");
  const localeSource = await readFile(locale, "utf8");
  assert.match(source, /useRef<string \| null>\(null\)/);
  assert.match(source, /idempotencyKey\.current \?\?= crypto\.randomUUID\(\)/);
  assert.match(source, /"Idempotency-Key": idempotencyKey\.current \?\? crypto\.randomUUID\(\)/);
  assert.match(source, /setMessage\(copy\.registerSuccess\)/);
  assert.match(source, /role=\{message \? "status" : undefined\}/);
  assert.match(source, /response\.status === 409 \|\| response\.status === 422/);
  assert.match(localeSource, /registerSuccess: "Your company is registered for this Tender\."/);
  assert.match(localeSource, /registerSuccess: "تم تسجيل شركتك في هذه المناقصة\."/);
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
