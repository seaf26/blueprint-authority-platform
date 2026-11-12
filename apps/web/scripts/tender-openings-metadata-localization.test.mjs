import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/tenders/openings/page.tsx", import.meta.url);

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
  const [locale, page] = await Promise.all([readFile(localeFile, "utf8"), readFile(pageFile, "utf8")]);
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
  const ownerStatusLink = page.match(/\{opening\.viewerRole === "owner-procurement-manager" \? \([\s\S]*?\) : null\}/);
  assert.ok(ownerStatusLink, "expected the Tender status link to be restricted to Owner Procurement Managers");
  assert.match(ownerStatusLink[0], /\/dashboard\/tenders\/\$\{encodeURIComponent\(opening\.tenderId\)\}\/status/);
  assert.match(ownerStatusLink[0], /dashboardMessages\[opening\.locale\]\.tenderStatus\.title/);
  assert.doesNotMatch(ownerStatusLink[0], /owner-tender-committee-(?:chair|member)/);
  assert.doesNotMatch(page, /title: "Tender openings \| Blueprint Authority"/);
});
