import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/tenders/openings/page.tsx", import.meta.url);
const tenderContractFile = new URL("../../../contracts/openapi/phases/tender.yaml", import.meta.url);

function openingCopy(source, language) {
  const localeStart = source.indexOf(`  ${language}: {`);
  assert.notEqual(localeStart, -1, `expected ${language} messages`);
  const start = source.indexOf("    tenderOpenings: {", localeStart);
  assert.ok(start >= 0, `expected ${language} Tender opening copy`);
  const end = source.indexOf("\n    },", start);
  assert.ok(end > start, `expected ${language} Tender opening copy boundary`);
  return source.slice(start, end);
}

test("Tender opening queue metadata follows the active EN/AR dashboard locale", async () => {
  const [locale, page, tenderContract] = await Promise.all([
    readFile(localeFile, "utf8"),
    readFile(pageFile, "utf8"),
    readFile(tenderContractFile, "utf8"),
  ]);
  assert.match(openingCopy(locale, "en"), /title: "Tender openings"/);
  assert.match(openingCopy(locale, "en"), /description: "Published Tenders assigned to your current Owner account\./);
  assert.match(openingCopy(locale, "ar"), /title: "جلسات فتح المظاريف"/);
  assert.match(openingCopy(locale, "ar"), /description: "المناقصات المنشورة المسندة إلى حساب المالك الحالي\./);
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /dashboardMessages\[locale\]\.tenderOpenings/);
  assert.match(page, /title: `\$\{copy\.title\} \| Blueprint Authority`/);
  assert.match(page, /description: copy\.description/);
  assert.match(page, /\/dashboard\/tenders\/\$\{encodeURIComponent\(opening\.tenderId\)\}\/opening/);
  assert.match(page, /\{opening\.copy\.open\}/);
  const statusLink = page.match(/\{opening\.canReadStatus \? \([\s\S]*?\) : null\}/);
  assert.ok(statusLink, "expected the Tender status link to use the exact API capability");
  assert.match(statusLink[0], /\/dashboard\/tenders\/\$\{encodeURIComponent\(opening\.tenderId\)\}\/status/);
  assert.match(statusLink[0], /dashboardMessages\[opening\.locale\]\.tenderStatus\.title/);
  assert.doesNotMatch(statusLink[0], /viewerRole|owner-tender-committee-(?:chair|member)/);
  assert.match(tenderContract, /MyTenderOpening: \{[^\n]*required: \[tender_id, project_id, package_number, opening_at, viewer_role, can_read_status\]/);
  assert.match(tenderContract, /can_read_status: \{ type: boolean/);
  assert.doesNotMatch(page, /title: "Tender openings \| Blueprint Authority"/);
});

test("Tender status navigation uses only the exact per-Tender capability", async () => {
  const [page, tenderContract] = await Promise.all([
    readFile(pageFile, "utf8"),
    readFile(tenderContractFile, "utf8"),
  ]);
  const openingRole = tenderContract.match(/MyTenderOpening: \{[^\n]*/)?.[0] ?? "";
  assert.match(openingRole, /owner-procurement-manager/);
  assert.match(openingRole, /viewer_role/);
  assert.match(openingRole, /can_read_status/);
  assert.match(page, /\{opening\.canReadStatus \?/);
  assert.doesNotMatch(page, /opening\.viewerRole === "owner-procurement-manager"[\s\S]{0,400}\/status/);
});
