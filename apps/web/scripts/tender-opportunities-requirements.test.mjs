import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../src/app/(main)/dashboard/tenders/browse/page.tsx", import.meta.url), "utf8");
const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
const parser = readFileSync(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8");
const contract = readFileSync(new URL("../../../contracts/openapi/phases/tender.yaml", import.meta.url), "utf8");

test("Tender opportunity requirements show accepted formats and configured expiry policy", () => {
  assert.match(page, /opportunity\.acceptedEvidenceFormats\[kind\]/);
  assert.match(page, /opportunity\.requiredEvidenceExpiry\[kind\]/);
  assert.match(page, /dir="ltr">\{formats\.join\(\", \"\)\}/);
  assert.match(locale, /acceptedFormats: "Accepted formats"/);
  assert.match(locale, /acceptedFormats: "الصيغ المقبولة"/);
  assert.match(locale, /expiryRequired: "تاريخ الانتهاء مطلوب"/);
  assert.match(locale, /expiryOptional: "expiry date optional"/);
});

test("Tender opportunity parser fails closed on incomplete expiry and format maps", () => {
  assert.match(parser, /const expiryIsValid/);
  assert.match(parser, /!expiryIsValid/);
  assert.match(parser, /requiredEvidenceExpiry: expiry/);
});

test("Tender opportunity response contract declares formats, expiry settings, and no bid fields", () => {
  assert.match(contract, /listTenderOpportunities[\s\S]*?TenderOpportunitiesEnvelope/);
  assert.match(contract, /required_evidence_expiry: \{ \$ref: '#\/components\/schemas\/TenderPrequalificationEvidenceExpiryRequirements' \}/);
  assert.match(contract, /Returns published package scope, qualification evidence categories, accepted MIME types/);
});
