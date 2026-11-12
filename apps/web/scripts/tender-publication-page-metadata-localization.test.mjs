import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../src/app/(main)/dashboard/projects/[projectId]/tenders/new/page.tsx", import.meta.url), "utf8");
const locale = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

test("Tender publication metadata follows the project EN/AR locale", () => {
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /projectDashboardLocale\(handle, projectId, fallbackLocale\)/);
  assert.match(page, /dashboardMessages\[locale\]\.tenderPublication/);
  assert.match(page, /return \{ title: copy\.metadataTitle, description: copy\.metadataDescription \}/);
  assert.match(locale, /metadataTitle: "Create Tender \| Blueprint Authority"/);
  assert.match(locale, /metadataDescription: "Prepare an Owner-supplied Tender package from a permitted project\."/);
  assert.match(locale, /metadataTitle: "إنشاء مناقصة \| Blueprint Authority"/);
  assert.match(locale, /metadataDescription: "أعد حزمة مناقصة يقدمها المالك من مشروع متاح لحسابك\."/);
});
