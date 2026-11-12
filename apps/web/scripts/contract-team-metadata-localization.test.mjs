import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/team/page.tsx", import.meta.url);

test("Contract team metadata follows the project EN/AR locale", async () => {
  const [locale, page] = await Promise.all([readFile(localeFile, "utf8"), readFile(pageFile, "utf8")]);
  assert.match(locale, /siteTeam: \{[\s\S]*?title: "Contract team"/);
  assert.match(locale, /siteTeam: \{[\s\S]*?title: "فريق العقد"/);
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /projectDashboardLocale/);
  assert.match(page, /dashboardMessages\[locale\]\.siteTeam/);
  assert.match(page, /title: `\$\{copy\.title\} \| Blueprint Authority`/);
  assert.match(page, /description: copy\.description/);
  assert.doesNotMatch(page, /title: "Contract team \| Blueprint Authority"/);
});
