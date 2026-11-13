import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("alternative BFF list decoder whitelists the versioned technical-only GET shape", async () => {
  const source = await read("../src/server/auth/dashboard-data.mjs");
  assert.match(source, /function parseTenderAlternativeList\(body, tenderId, bidId\)/);
  assert.match(source, /data\.tender_id !== tenderId \|\| data\.bid_id !== bidId/);
  assert.match(source, /item\.referral !== null/);
  assert.match(source, /item\.assessments\.map/);
  assert.match(source, /item\.permissions\.can_refer/);
  assert.match(source, /canAssess: item\.permissions\.can_assess, canDecide: item\.permissions\.can_decide/);
  assert.match(source, /eligible_for_future_recommendation/);
  assert.match(source, /const expected = `\/api\/v1\/tenders/);
  assert.doesNotMatch(source.slice(source.indexOf("function parseTenderAlternativeList"), source.indexOf("export async function loadTenderAlternatives")), /financial_envelope_id|amount_minor|ciphertext|storage_locator/);
});

test("same-origin alternative routes protect writes with origin, CSRF, session, versions, and idempotency", async () => {
  const collection = await read("../src/app/api/tenders/[tenderId]/bids/[bidId]/alternatives/route.ts");
  const action = await read("../src/app/api/tenders/[tenderId]/bids/[bidId]/alternatives/[alternativeId]/[action]/route.ts");
  assert.match(collection, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(collection, /Idempotency-Key/);
  for (const name of ["expected_package_version", "expected_bid_version"]) assert.ok(collection.includes(name));
  for (const name of ["expected_alternative_version", "expected_configuration_version", "committee-assessments", "commands:decide"]) assert.ok(action.includes(name));
  assert.match(action, /multipart\/form-data/);
});

test("evaluation configuration BFF serializes alternative fields with the API's camelCase names", async () => {
  const bff = await read("../src/server/auth/bff.ts");
  const start = bff.indexOf("export async function configureTenderEvaluation(");
  const end = bff.indexOf("\nexport async function amendTenderEvaluationCriteria(", start);
  assert.ok(start >= 0 && end > start);
  const serializationStart = bff.indexOf("body: JSON.stringify({", start);
  assert.ok(serializationStart >= start && serializationStart < end);
  const serialization = bff.slice(serializationStart, end);
  assert.match(serialization, /alternativeMinimumAssessments: command\.alternativeMinimumAssessments \?\? null/);
  assert.match(serialization, /alternativeDecisionAuthorityAccountId: command\.alternativeDecisionAuthorityAccountId \?\? null/);
  assert.doesNotMatch(serialization, /alternative_minimum_assessments|alternative_decision_authority_account_id/);
});

test("alternative content previews stream through an exact same-origin FileVersion route", async () => {
  const route = await read("../src/app/api/tenders/[tenderId]/bids/[bidId]/alternatives/[alternativeId]/evidence/[fileVersionId]/content/route.ts");
  const preview = await read("../src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx");
  assert.match(route, /downloadTenderAlternativeEvidence\(handle, ids\.tenderId, ids\.bidId, ids\.alternativeId, ids\.fileVersionId\)/);
  assert.match(route, /private, no-store/);
  assert.match(preview, /alternatives\/\$\{uuid\}\/evidence\/\$\{uuid\}\/content/);
});

test("contractor and technical-review surfaces stay separate from price and award workflows", async () => {
  const workspace = await read("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-alternatives.tsx");
  const configuration = await read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/configure/configure-evaluation.tsx");
  assert.match(workspace, /mode === "contractor"/);
  assert.match(workspace, /mode === "review"/);
  assert.match(workspace, /item\.permissions\.canRefer/);
  assert.match(workspace, /item\.permissions\.canAssess/);
  assert.match(workspace, /item\.permissions\.canDecide/);
  assert.match(workspace, /mode === "review" && item\.permissions\.canAssess/);
  assert.match(workspace, /mode === "review" && item\.permissions\.canDecide/);
  assert.doesNotMatch(workspace, /alternativeMinimumAssessments|alternativeDecisionAuthorityConfigured/);
  const technicalReview = await read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx");
  assert.doesNotMatch(technicalReview, /alternativeMinimumAssessments=|alternativeDecisionAuthorityConfigured=/);
  assert.match(workspace, /eligibleForFutureRecommendation/);
  assert.doesNotMatch(workspace, /financialEnvelopeId|financial_envelope_id|amountMinor|priceComparison/);
  assert.match(configuration, /alternative_minimum_assessments/);
  assert.match(configuration, /alternative_decision_authority_account_id/);
});

test("alternative drafts guard dashboard navigation and lock fields while commands are pending", async () => {
  const workspace = await read("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-alternatives.tsx");
  const messages = await read("../src/lib/i18n/dashboard-locale.ts");
  assert.match(workspace, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(workspace, /markDirty\(createDraftKey\)/);
  assert.match(workspace, /clearDirty\(createDraftKey\)/);
  assert.match(workspace, /if \(saved\) \{ clearDirty\(createDraftKey\);/);
  assert.match(workspace, /markDirty\(assessmentDraftKey\(item\.alternativeId\)\)/);
  assert.match(workspace, /clearDirty\(assessmentDraftKey\(item\.alternativeId\)\)/);
  assert.match(workspace, /if \(saved\) \{\s*setReasonById\(\(current\) => \(\{ \.\.\.current, \[item\.alternativeId\]: "" \}\)\);\s*setDecisionById\(\(current\) => \(\{ \.\.\.current, \[item\.alternativeId\]: "compliant" \}\)\);\s*clearDirty\(assessmentDraftKey\(item\.alternativeId\)\);\s*\}/);
  assert.match(workspace, /markDirty\(finalDecisionDraftKey\(item\.alternativeId\)\)/);
  assert.match(workspace, /clearDirty\(finalDecisionDraftKey\(item\.alternativeId\)\)/);
  assert.match(workspace, /if \(saved\) \{\s*setFinalReasonById\(\(current\) => \(\{ \.\.\.current, \[item\.alternativeId\]: "" \}\)\);\s*setFinalDecisionById\(\(current\) => \(\{ \.\.\.current, \[item\.alternativeId\]: "admissible" \}\)\);\s*clearDirty\(finalDecisionDraftKey\(item\.alternativeId\)\);\s*\}/);
  assert.match(workspace, /hasUnsavedChanges\s*\?\s*<p role="status"[^>]*>\{copy\.unsavedChanges\}/);
  assert.match(workspace, /value=\{reviewDecision\} disabled=\{busy\}/);
  assert.match(workspace, /value=\{reason\} disabled=\{busy\}/);
  assert.match(workspace, /value=\{finalReason\} disabled=\{busy\}/);
  assert.match(workspace, /value=\{finalDecision\} disabled=\{busy\}/);
  const englishStart = messages.indexOf("  en: {");
  const arabicStart = messages.indexOf("  ar: {");
  const english = messages.slice(englishStart, arabicStart);
  const arabic = messages.slice(arabicStart);
  assert.match(english, /unsavedChanges: "This alternative draft or committee assessment\/decision has unsaved changes\."/);
  assert.match(english, /leaveUnsavedConfirm: "Leave this page and discard the unsaved alternative or committee assessment\/decision\?"/);
  assert.match(arabic, /unsavedChanges: "توجد تغييرات غير محفوظة في مسودة البديل أو تقييم اللجنة أو قرارها\."/);
  assert.match(arabic, /leaveUnsavedConfirm: "هل تريد مغادرة الصفحة وإلغاء مسودة البديل أو تقييم اللجنة أو قرارها غير المحفوظ؟"/);
});

test("alternative commands require an exact recorded response before clearing drafts or reporting success", async () => {
  const workspace = await read("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-alternatives.tsx");
  const mutate = workspace.slice(workspace.indexOf("async function mutate("), workspace.indexOf("\n  async function create()"));
  assert.match(mutate, /const result = await response\.json\(\)\.catch\(\(\) => null\);/);
  assert.match(mutate, /if \(!response\.ok \|\| result\?\.status !== "recorded"\) \{/);
  const failed = mutate.indexOf("if (!response.ok || result?.status !== \"recorded\") {");
  const commandClear = mutate.indexOf("command.current = null;", failed);
  const successMessage = mutate.indexOf("setMessage(copy.actionSaved);", failed);
  const refreshSuccess = mutate.indexOf("await refresh();", failed);
  assert.ok(failed >= 0 && commandClear > failed && successMessage > commandClear && refreshSuccess > successMessage);
  const failurePath = mutate.slice(failed, commandClear);
  assert.match(failurePath, /command\.current = response\.status === 409 \? null : command\.current;/);
  assert.match(failurePath, /setMessage\(.*copy\.actionFailed/);
  assert.match(failurePath, /return false;/);
  assert.match(workspace, /if \(saved\) \{\s*setReasonById\([\s\S]*?clearDirty\(assessmentDraftKey\(item\.alternativeId\)\);\s*\}/);
  assert.match(workspace, /if \(saved\) \{\s*setFinalReasonById\([\s\S]*?clearDirty\(finalDecisionDraftKey\(item\.alternativeId\)\);\s*\}/);
});

test("alternative copy is present in English and Arabic", async () => {
  const source = await read("../src/lib/i18n/dashboard-locale.ts");
  const english = source.slice(source.indexOf("tenderAlternatives:"), source.indexOf("technicalList:"));
  const arabicStart = source.indexOf("tenderAlternatives:", source.indexOf("tenderAlternatives:") + 1);
  const arabic = source.slice(arabicStart, source.indexOf("technicalList:", arabicStart));
  assert.match(english, /Committee assessments/);
  assert.match(arabic, /تقييمات اللجنة/);
  assert.match(arabic, /الأسعار/);
});
