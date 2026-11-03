import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const contextRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/dispute-context/route.ts",
  import.meta.url,
);
const receiptRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/dispute-receipts/route.ts",
  import.meta.url,
);
const disputeRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/dispute/route.ts",
  import.meta.url,
);
const page = new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url);
const form = new URL(
  "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-dispute-form.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("site grade dispute BFF exposes only the scoped dispute context and exact opaque command", async () => {
  const [bffSource, contextSource, receiptSource, disputeSource] = await Promise.all([
    readFile(bff, "utf8"),
    readFile(contextRoute, "utf8"),
    readFile(receiptRoute, "utf8"),
    readFile(disputeRoute, "utf8"),
  ]);

  assert.match(bffSource, /export async function siteGradeDisputeContext/);
  assert.match(
    bffSource,
    /inspection-requests\/\$\{encodeURIComponent\(value\.inspectionId\)\}\/dispute-context\?projectId=/,
  );
  assert.match(bffSource, /export async function disputeSiteInspectionGrade/);
  assert.match(bffSource, /commands:dispute-grade/);
  assert.match(bffSource, /"Idempotency-Key": value\.commandId/);
  assert.match(
    bffSource,
    /body: JSON\.stringify\(\{\s*target: value\.target,\s*contractId: value\.contractId,\s*originalDecisionRef: value\.originalDecisionRef,\s*reason: value\.reason,\s*evidenceFileVersionIds: value\.evidenceFileVersionIds,\s*\}\)/,
  );
  assert.match(contextSource, /siteGradeDisputeContext\(handle, \{ projectId, contractId, inspectionId \}\)/);
  assert.match(contextSource, /Cache-Control": "private, no-store"/);
  assert.match(bffSource, /export async function siteGradeDisputeReceipts/);
  assert.match(
    bffSource,
    /inspection-requests\/\$\{encodeURIComponent\(value\.inspectionId\)\}\/dispute-receipts\?projectId=/,
  );
  assert.match(receiptSource, /siteGradeDisputeReceipts\(handle, \{ projectId, contractId, inspectionId \}\)/);
  assert.match(receiptSource, /Cache-Control": "private, no-store"/);
  assert.match(disputeSource, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(disputeSource, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== keys\.join\(","\)/);
  assert.match(disputeSource, /target\.recordType !== "inspection-request"/);
  assert.match(disputeSource, /originalDecisionRef\.recordType !== "inspection-grade"/);
  assert.doesNotMatch(
    `${bffSource}\n${contextSource}\n${receiptSource}\n${disputeSource}`,
    /storageKey|ownerVersion|uploader|companyId|actorId/,
  );
});

test("site grade dispute view accepts only Grade C or D contexts and requires selected eligible evidence", async () => {
  const [pageSource, formSource, localeSource] = await Promise.all([
    readFile(page, "utf8"),
    readFile(form, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(
    pageSource,
    /Promise\.all\(\[\s*siteInspection\([\s\S]*?siteGradeDisputeContext\([\s\S]*?siteGradeDisputeReceipts\(/,
  );
  assert.match(
    pageSource,
    /result\.status === "inaccessible" && \(disputeContext\.status === "ready" \|\| disputeHistory\.status === "ready"\)/,
  );
  assert.match(pageSource, /receiptOnly/);
  assert.match(pageSource, /copy\.dispute\.receiptOnly/);
  assert.match(formSource, /decision\.grade !== "C" && decision\.grade !== "D"/);
  assert.match(formSource, /selectedEvidenceFileVersionIds\.length === 0/);
  assert.match(formSource, /evidenceFileVersionIds: selectedEvidenceFileVersionIds/);
  assert.match(formSource, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(formSource, /lang=\{locale\}/);
  for (const key of [
    "dispute",
    "restrictedDispute",
    "invalidGrade",
    "selectEvidence",
    "reason",
    "submit",
    "historyTitle",
    "receiptOnly",
    "historyUnavailable",
    "originalDecisionReference",
  ]) {
    assert.match(localeSource, new RegExp(`dispute:\\s*\\{[\\s\\S]*?${key}:`));
  }
});

test("site grade dispute keeps its command stable after an uncertain submission and does not require drawing facts", async () => {
  const [pageSource, formSource] = await Promise.all([readFile(page, "utf8"), readFile(form, "utf8")]);

  assert.match(formSource, /const \[locked, setLocked\] = useState\(false\)/);
  assert.match(formSource, /setLocked\(true\)/);
  assert.match(formSource, /disabled=\{pending \|\| locked\}/);
  assert.match(
    formSource,
    /if \(\[400, 403, 404, 409, 422\]\.includes\(response\.status\)\) \{\s*commandId\.current = "";\s*setLocked\(false\);\s*\}/,
  );
  const restrictedViewSource = pageSource.slice(pageSource.indexOf("function RestrictedDisputeView"));
  assert.match(restrictedViewSource, /function RestrictedDisputeView/);
  assert.doesNotMatch(restrictedViewSource, /drawingRef/);
});

test("site grade dispute previews each eligible opaque evidence ID through the scoped inspection evidence route", async () => {
  const formSource = await readFile(form, "utf8");

  assert.match(formSource, /import \{ SiteEvidencePreview \} from "\.\.\/\.\.\/site-evidence-preview"/);
  assert.match(
    formSource,
    /evidenceFileVersionIds\.map\(\(fileVersionId, index\) =>[\s\S]*?<SiteEvidencePreview[\s\S]*?href=\{`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/site-inspections\/\$\{encodeURIComponent\(inspectionId\)\}\/evidence\/\$\{encodeURIComponent\(fileVersionId\)\}`\}/,
  );
});
