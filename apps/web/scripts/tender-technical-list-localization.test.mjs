import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/tenders/technical-review/page.tsx", import.meta.url);

function technicalListCopy(source, language) {
  const localeStart = source.indexOf(`  ${language}: {`);
  assert.notEqual(localeStart, -1, `expected ${language} messages`);
  const start = source.indexOf("    technicalList: {", localeStart);
  const end = source.indexOf("    tenderOpenings: {", start);
  assert.ok(start >= 0 && end > start, `expected ${language} technical review list copy`);
  return source.slice(start, end);
}

test("Tender technical review queue metadata follows the active EN/AR dashboard locale", async () => {
  const [locale, page] = await Promise.all([readFile(localeFile, "utf8"), readFile(pageFile, "utf8")]);
  assert.match(technicalListCopy(locale, "en"), /title: "Technical bid review"/);
  assert.match(
    technicalListCopy(locale, "en"),
    /description: "Published Tenders assigned to your account for technical assessment under current scoped review access\."/,
  );
  assert.match(technicalListCopy(locale, "ar"), /title: "مراجعة العروض الفنية"/);
  assert.match(
    technicalListCopy(locale, "ar"),
    /description: "المناقصات المنشورة المسندة إلى حسابك للتقييم الفني وفق صلاحيات المراجعة المحددة النطاق\."/,
  );
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /dashboardMessages\[locale\]\.technicalList/);
  assert.match(page, /description: copy\.description/);
  assert.match(page, /title: `\$\{copy\.title\} \| Blueprint Authority`/);
  assert.doesNotMatch(page, /title: "Technical bid review \| Blueprint Authority"/);
});
