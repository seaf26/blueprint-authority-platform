import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const page = new URL("app/(main)/dashboard/tenders/[tenderId]/evaluation/configure/page.tsx", root);
const form = new URL("app/(main)/dashboard/tenders/[tenderId]/evaluation/configure/configure-evaluation.tsx", root);
const opening = new URL("app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx", root);
const route = new URL("app/api/tenders/[tenderId]/evaluation-configuration/route.ts", root);
const amendmentRoute = new URL("app/api/tenders/[tenderId]/evaluation-configuration/amend/route.ts", root);
const data = new URL("server/auth/dashboard-data.mjs", root);
const locale = new URL("lib/i18n/dashboard-locale.ts", root);

test("evaluation configuration is reachable from Owner opening setup and uses project locale", async () => {
  const [pageSource, openingSource] = await Promise.all([readFile(page, "utf8"), readFile(opening, "utf8")]);
  assert.match(pageSource, /tenderEvaluationConfigurationWorkspace\(handle, tenderId\)/);
  assert.match(pageSource, /resolveDashboardLocale\(project\.project\.settings\.uiLocale \?\? locale\)/);
  assert.match(openingSource, /evaluation\/configure/);
  assert.match(openingSource, /copy\.evaluationSetupLink/);
});

test("configuration commands preserve CSRF, idempotency, exact package version, and technical-only criteria", async () => {
  const [formSource, routeSource, amendmentSource, dataSource] = await Promise.all([readFile(form, "utf8"), readFile(route, "utf8"), readFile(amendmentRoute, "utf8"), readFile(data, "utf8")]);
  assert.match(formSource, /"X-CSRF-Token": csrf/);
  assert.match(formSource, /"Idempotency-Key": commandId/);
  assert.match(formSource, /packageVersion: workspace\.packageVersion/);
  assert.match(formSource, /expectedVersion: workspace\.expectedVersion/);
  assert.match(formSource, /category: "technical" as const/);
  assert.match(formSource, /existing && !amendmentMode \? <>/);
  assert.match(routeSource, /requestHasTrustedOrigin\(request\)/);
  assert.match(routeSource, /requestHasValidCsrf\(request\)/);
  assert.match(dataSource, /item\.category !== "technical"/);
  assert.match(dataSource, /new Set\(input\.committeeAccountIds\)/);
  assert.match(dataSource, /new Set\(input\.approvalAccountIds\)/);
  assert.match(amendmentSource, /requestHasValidCsrf\(request\)/);
  assert.match(formSource, /selectedAddendum/);
  assert.match(formSource, /evaluation-configuration\/amend/);
  assert.match(dataSource, /published_addenda/);
});

test("criteria configuration is bilingual, RTL-aware, and exposes no award or financial action", async () => {
  const [formSource, localeSource] = await Promise.all([readFile(form, "utf8"), readFile(locale, "utf8")]);
  assert.match(formSource, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(formSource, /lang="ar"/);
  assert.match(formSource, /copy\.financialNotConfigured/);
  assert.match(localeSource, /configurationTitle: "Evaluation criteria and committee"/);
  assert.match(localeSource, /configurationTitle: "معايير التقييم واللجنة"/);
  assert.doesNotMatch(formSource, /award\/approve|financialEnvelope|openOfficial|priceRanking/);
});
