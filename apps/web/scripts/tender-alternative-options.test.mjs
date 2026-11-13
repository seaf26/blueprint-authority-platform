import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("alternative BFF list decoder whitelists the versioned technical-only GET shape", async () => {
  const source = await read("../src/server/auth/dashboard-data.mjs");
  assert.match(source, /function parseTenderAlternativeList\(body, tenderId, bidId\)/);
  assert.match(source, /data\.tender_id !== tenderId \|\| data\.bid_id !== bidId/);
  assert.match(source, /item\.referral !== null/);
  assert.match(source, /item\.assessments\.map/);
  assert.match(source, /eligible_for_future_recommendation/);
  assert.match(source, /const expected = `\/api\/v1\/tenders/);
  assert.doesNotMatch(source.slice(source.indexOf("function parseTenderAlternativeList"), source.indexOf("export async function loadTenderAlternatives")), /financial_envelope_id|amount_minor|ciphertext|storage_locator/);
});

test("same-origin alternative routes protect writes with origin, CSRF, session, versions, and idempotency", async () => {
  const collection = await read("../src/app/api/tenders/[tenderId]/bids/[bidId]/alternatives/route.ts");
  const action = await read("../src/app/api/tenders/[tenderId]/bids/[bidId]/alternatives/[alternativeId]/[action]/route.ts");
  assert.match(collection, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(collection, /Idempotency-Key/);
  for (const name of ["expected_package_version", "expected_bid_version"]) assert.ok(collection.includes(name));
  for (const name of ["expected_alternative_version", "expected_configuration_version", "committee-assessments", "commands:decide"]) assert.ok(action.includes(name));
  assert.match(action, /multipart\/form-data/);
});

test("alternative content previews stream through an exact same-origin FileVersion route", async () => {
  const route = await read("../src/app/api/tenders/[tenderId]/bids/[bidId]/alternatives/[alternativeId]/evidence/[fileVersionId]/content/route.ts");
  const preview = await read("../src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx");
  assert.match(route, /downloadTenderAlternativeEvidence\(handle, ids\.tenderId, ids\.bidId, ids\.alternativeId, ids\.fileVersionId\)/);
  assert.match(route, /private, no-store/);
  assert.match(preview, /alternatives\/\$\{uuid\}\/evidence\/\$\{uuid\}\/content/);
});

test("contractor and technical-review surfaces stay separate from price and award workflows", async () => {
  const workspace = await read("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-alternatives.tsx");
  const configuration = await read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/configure/configure-evaluation.tsx");
  assert.match(workspace, /mode === "contractor"/);
  assert.match(workspace, /mode === "review"/);
  assert.match(workspace, /eligibleForFutureRecommendation/);
  assert.doesNotMatch(workspace, /financialEnvelopeId|financial_envelope_id|amountMinor|priceComparison/);
  assert.match(configuration, /alternative_minimum_assessments/);
  assert.match(configuration, /alternative_decision_authority_account_id/);
});

test("alternative copy is present in English and Arabic", async () => {
  const source = await read("../src/lib/i18n/dashboard-locale.ts");
  const english = source.slice(source.indexOf("tenderAlternatives:"), source.indexOf("technicalList:"));
  const arabicStart = source.indexOf("tenderAlternatives:", source.indexOf("tenderAlternatives:") + 1);
  const arabic = source.slice(arabicStart, source.indexOf("technicalList:", arabicStart));
  assert.match(english, /Committee assessments/);
  assert.match(arabic, /تقييمات اللجنة/);
  assert.match(arabic, /الأسعار/);
});
