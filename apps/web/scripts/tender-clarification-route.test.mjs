import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL(
  "../src/app/api/tenders/[tenderId]/clarifications/[clarificationId]/answer/route.ts",
  import.meta.url,
);
const sealedBidRoute = new URL("../src/app/api/tenders/[tenderId]/bids/submit/route.ts", import.meta.url);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const documentActions = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx",
  import.meta.url,
);
const clarificationAnswer = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-clarification-answer.tsx",
  import.meta.url,
);
const dashboardLocale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Tender answer BFF requires same-origin CSRF and an exact allowlisted command", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /expected_concurrency_version/);
  assert.match(source, /question_version/);
  assert.match(source, /OutOfScope.*ScopeChangePending.*Answered/);
  assert.match(source, /status === "OutOfScope" && typeof input\.reason !== "string"/);
  assert.match(source, /request\.headers\.get\("Idempotency-Key"\)/);
  assert.doesNotMatch(source, /actorId|companyId|projectId|storageKey|evidenceOwner/);
});

test("Tender answer BFF maps current authority, stale versions and malformed commands safely", async () => {
  const source = await readFile(route, "utf8");
  assert.match(source, /!handle\) return NextResponse\.json\(\{ status: "unauthenticated" \}, \{ status: 401 \}\)/);
  assert.match(source, /denied: 403,[\s\S]*inaccessible: 404,[\s\S]*conflict: 409,[\s\S]*invalid: 422/);
  assert.match(source, /answerTenderClarification\(handle/);
});

test("Owner official answer draft preserves its idempotent retry until the response is confirmed", async () => {
  const [source, locale] = await Promise.all([readFile(clarificationAnswer, "utf8"), readFile(dashboardLocale, "utf8")]);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.answerLeaveConfirm\)/);
  assert.match(source, /onChange=\{\(\) => \{\s*markDirty\(draftKey\);\s*setMessage\(""\);\s*\}\}/);
  assert.match(source, /clearDirty\(draftKey\)/);
  assert.match(source, /command\.current\?\.fingerprint !== fingerprint/);
  assert.match(source, /"Idempotency-Key": attempt\.id/);
  assert.match(source, /required=\{disposition === "OutOfScope"\}/);
  assert.match(source, /onInvalid=\{\(event\) => \{\s*if \(disposition === "OutOfScope"\) \{\s*event\.preventDefault\(\);\s*setMessage\(copy\.outOfScopeReasonRequiredValidation\);/);
  assert.match(source, /disposition === "OutOfScope" && \(typeof reason !== "string" \|\| !reason\.trim\(\)\)/);
  assert.match(source, /setMessage\(copy\.outOfScopeReasonRequiredValidation\);\s*return;/);
  assert.ok(source.indexOf('disposition === "OutOfScope" && (typeof reason !== "string" || !reason.trim())') < source.indexOf("const response = await fetch("));
  assert.match(source, /response\.status === 422[\s\S]{0,40}copy\.answerInvalid/);
  assert.match(source, /outOfScopeReasonRequiredValidation\}/);
  assert.match(source, /disposition === "OutOfScope" \? copy\.outOfScopeReasonRequired : copy\.outOfScopeReasonOptional/);
  assert.match(source, /typeof reason === "string" && reason\.trim\(\) \? \{ reason: reason\.trim\(\) \} : \{\}/);
  assert.match(locale, /outOfScopeReasonOptional: "Reason \(optional unless the decision is out of scope\)"/);
  assert.match(locale, /outOfScopeReasonRequired: "Reason \(required for out-of-scope decisions\)"/);
  assert.match(locale, /outOfScopeReasonRequiredValidation: "Enter a reason for an out-of-scope decision\."/);
  assert.match(locale, /outOfScopeReasonOptional: "السبب \(اختياري ما لم يكن القرار خارج النطاق\)"/);
  assert.match(locale, /outOfScopeReasonRequired: "السبب \(مطلوب لقرارات خارج النطاق\)"/);
  assert.match(locale, /outOfScopeReasonRequiredValidation: "أدخل سببًا للقرار الذي يفيد بأن الأمر خارج النطاق\."/);
  assert.match(locale, /answerInvalid: "Review the required fields and try again\."/);
  assert.match(locale, /answerInvalid: "راجع الحقول المطلوبة ثم أعد المحاولة\."/);
  assert.match(source, /<fieldset disabled=\{pending \|\| uncertain\} className="contents">/);
  assert.match(locale, /answerUnsavedStatus: "The official clarification answer has not been recorded\."/);
  assert.match(locale, /answerUnsavedStatus: "لم يتم تسجيل الإجابة الرسمية على الاستفسار بعد\."/);
});

test("Contractor clarification submission binds the current issued Tender package record version", async () => {
  const source = await readFile(documentActions, "utf8");
  const clarificationSubmission = source.slice(0, source.indexOf("async function acknowledge"));
  assert.match(clarificationSubmission, /expected_concurrency_version:\s*packageData\.packageRecordVersion/);
  assert.doesNotMatch(clarificationSubmission, /expected_concurrency_version:\s*1/);
  assert.match(clarificationSubmission, /business_version:\s*packageData\.packageBusinessVersion/);
  assert.match(clarificationSubmission, /source_file_version_id:\s*fileVersionId/);
  assert.match(source, /<textarea[\s\S]*?id="question-text"[\s\S]*?dir="auto"/);
  assert.match(source, /copy\[document\.kind as keyof typeof copy\] \?\? document\.kind/);
});

test("sealed-bid route and BFF preserve the encrypted Tender envelope selector", async () => {
  const routeSource = await readFile(sealedBidRoute, "utf8");
  const bffSource = await readFile(bff, "utf8");
  assert.match(routeSource, /"financial_envelope_id"/);
  assert.match(routeSource, /"addenda-unacknowledged": 422/);
  assert.match(routeSource, /input\.financial_envelope_id/);
  assert.match(routeSource, /financialEnvelopeId: input\.financial_envelope_id/);
  assert.doesNotMatch(routeSource, /financial_file_version_id/);
  assert.match(bffSource, /financial_envelope_id: command\.financialEnvelopeId/);
});
