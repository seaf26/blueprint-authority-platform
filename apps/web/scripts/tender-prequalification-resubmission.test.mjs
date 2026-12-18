import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workspace = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/prequalification/workspace.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const decisionForm = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/decision-form.tsx",
  import.meta.url,
);
const loading = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/prequalification/loading.tsx",
  import.meta.url,
);
const manifest = new URL("../package.json", import.meta.url);
const apiRead = new URL("../../api/app/Modules/Tender/Services/ReadTenderPrequalification.php", import.meta.url);
const adapter = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);
const contract = new URL("../../../contracts/openapi/phases/tender.yaml", import.meta.url);

function reviewCopy(source, language) {
  const localeStart = source.indexOf(`  ${language}: {`);
  assert.notEqual(localeStart, -1);
  const start = source.indexOf("    prequalificationReview: {", localeStart);
  const end = source.indexOf("    sealedBid: {", start);
  assert.ok(start >= 0 && end > start, `expected ${language} prequalification review copy`);
  return source.slice(start, end);
}

test("prequalification resubmission controls honor the API-supplied Tender rule", async () => {
  const source = await readFile(workspace, "utf8");
  assert.match(source, /workspace\.resubmissionRule === "after_fail_until_deadline"/);
  assert.match(source, /workspace\.attempts\.length === 1/);
  assert.match(source, /workspace\.attempts\[0\]\.decision === "Fail"/);
  assert.doesNotMatch(source, /workspace\.attempts\.length === 1 && workspace\.attempts\[0\]\.decision === "Fail"\);/);
});

test("prequalification resubmission controls require the configured window to remain open", async () => {
  const source = await readFile(workspace, "utf8");
  assert.match(source, /Date\.parse\(workspace\.deadlines\.resubmission\) > estimatedServerNow/);
  assert.match(source, /performance\.now\(\)/);
  assert.doesNotMatch(source, /Date\.now\(\)/);
  assert.match(source, /resubmissionWindowOpen/);
});

test("prequalification workspace deadline display is anchored to validated API server time", async () => {
  const [api, adapterSource, openapi] = await Promise.all([
    readFile(apiRead, "utf8"),
    readFile(adapter, "utf8"),
    readFile(contract, "utf8"),
  ]);
  assert.match(api, /'server_time'\s*=>\s*now\(\)->toISOString\(\)/);
  assert.match(adapterSource, /!validDateTime\(item\.server_time\)/);
  assert.match(adapterSource, /serverTime:\s*item\.server_time/);
  assert.match(openapi, /server_time: \{ type: string, format: date-time, description: Authoritative API response time/);
});

test("prequalification documents are one row each, with logical spacing in RTL", async () => {
  const source = await readFile(workspace, "utf8");
  // Owner request 18 Dec 2026: one row per document with its own upload; the version list shows only when there is a choice.
  assert.match(source, /workspace\.requiredEvidence\.map\(\(requirement, index\) =>/);
  assert.match(source, /canMakeAttempt && usable\.length > 1/);
  assert.match(source, /setUploadKind\(requirement\.evidenceKind\)/);
  assert.doesNotMatch(source, /<table/);
  assert.doesNotMatch(source, /\b(?:pl|pr)-\d|\btext-(?:left|right)\b/);
});

test("prequalification resubmission guidance is explicit in English and Arabic", async () => {
  const source = await readFile(locale, "utf8");
  assert.match(source, /this Tender allows resubmission/);
  assert.match(source, /سمحت هذه المناقصة بإعادة التقديم/);
});

test("prequalification route has a localized non-authorizing loading state", async () => {
  const source = await readFile(loading, "utf8");
  assert.match(source, /cookies/);
  assert.match(source, /dashboardMessages\[locale\]\.prequalificationWorkspace/);
  assert.match(source, /copy\.working/);
  assert.match(source, /aria-busy="true"/);
});

test("prequalification decision choices use localized labels without changing API values", async () => {
  const [copy, form] = await Promise.all([readFile(locale, "utf8"), readFile(decisionForm, "utf8")]);
  assert.match(reviewCopy(copy, "en"), /passDecision: "Pass"/);
  assert.match(reviewCopy(copy, "en"), /failDecision: "Fail"/);
  assert.match(reviewCopy(copy, "ar"), /passDecision: "اجتاز"/);
  assert.match(reviewCopy(copy, "ar"), /failDecision: "لم يجتز"/);
  assert.match(form, /dashboardMessages\[locale\]\.prequalificationReview/);
  assert.match(form, /<option value="Pass">\{copy\.passDecision\}<\/option>/);
  assert.match(form, /<option value="Fail">\{copy\.failDecision\}<\/option>/);
});

test("the foundation batch discovers source regressions through its test-file glob", async () => {
  const source = await readFile(manifest, "utf8");
  assert.match(source, /"test:foundation":\s*"node --test scripts\/\*\.test\.mjs"/);
});
