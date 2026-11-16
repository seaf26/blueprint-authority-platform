import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const createRoute = new URL("../src/app/api/tenders/[tenderId]/technical-recommendation/route.ts", import.meta.url);
const decisionRoute = new URL(
  "../src/app/api/tenders/[tenderId]/technical-recommendation/[recommendationId]/decision/route.ts",
  import.meta.url,
);
const recommendationWorkspace = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/recommendation/technical-recommendation-workspace.tsx",
  import.meta.url,
);
const technicalWorkspace = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx",
  import.meta.url,
);
const legacyPage = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/recommendation/page.tsx",
  import.meta.url,
);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const apiRoutes = new URL("../../api/routes/api.php", import.meta.url);
const routeInventory = new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url);

test("deferred Tender recommendation has no same-origin read or command routes", async () => {
  for (const route of [createRoute, decisionRoute]) {
    await assert.rejects(access(route), { code: "ENOENT" });
  }
  assert.doesNotMatch(await readFile(bff, "utf8"), /tenderTechnicalRecommendation|technical-recommendations/);
  assert.doesNotMatch(await readFile(apiRoutes, "utf8"), /tender[-_]technical[-_]recommendation|technical-recommendations/);
  const inventory = JSON.parse(await readFile(routeInventory, "utf8"));
  assert.equal(inventory.routes.some((route) => /tender[-_]technical[-_]recommendation|technical-recommendations/.test(route.uri + route.name)), false);
});

test("technical review does not link to an actionable recommendation workspace", async () => {
  const source = await readFile(technicalWorkspace, "utf8");
  assert.doesNotMatch(source, /evaluation\/recommendation/);
  await assert.rejects(access(recommendationWorkspace), { code: "ENOENT" });
  const legacySource = await readFile(legacyPage, "utf8");
  assert.match(legacySource, /recommendationDeferred/);
  assert.doesNotMatch(legacySource, /tenderTechnicalRecommendation|TechnicalRecommendationWorkspace|fetch\(/);
  const metadataStart = legacySource.indexOf("export async function generateMetadata");
  const metadataEnd = legacySource.indexOf("\nexport default async function Page", metadataStart);
  assert.ok(metadataStart >= 0 && metadataEnd > metadataStart, "legacy recommendation page has localized metadata");
  const metadata = legacySource.slice(metadataStart, metadataEnd);
  assert.match(metadata, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)\?\.value\)/);
  assert.doesNotMatch(metadata, /SESSION_COOKIE|tenderEvaluationQueue|permittedProjectDetails|\bfetch\s*\(|@\/server\/auth\/bff/);
  assert.doesNotMatch(legacySource, /tenderEvaluationQueue|permittedProjectDetails/);
});

test("deferred recommendation metadata does not promise an unavailable award workflow", async () => {
  const source = await readFile(locale, "utf8");
  assert.match(source, /recommendationPageDescription:\s*\n\s*"Committee recommendation, approval, award, LOA, and Tender-to-Contracts handoff are unavailable in this phase\."/);
  assert.match(source, /recommendationPageDescription:\s*\n\s*"توصية اللجنة والاعتماد والترسية وخطاب الترسية وتسليمها إلى العقود غير متاحة في هذه المرحلة\."/);
  assert.doesNotMatch(source, /recommendationPageDescription: "Prepare and review the Tender committee recommendation\."/);
  assert.doesNotMatch(source, /recommendationPageDescription: "إعداد توصية اللجنة ومراجعة قرار الاعتماد\."/);
});
