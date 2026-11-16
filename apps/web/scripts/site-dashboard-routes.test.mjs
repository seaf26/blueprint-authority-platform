import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const detailRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/route.ts",
  import.meta.url,
);
const gradeRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/grade/route.ts",
  import.meta.url,
);
const photoRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/photos/route.ts",
  import.meta.url,
);
const requestOptionsRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspection-options/route.ts",
  import.meta.url,
);
const requestEvidenceRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/evidence/route.ts",
  import.meta.url,
);
const requestSubmitRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-inspections/submit/route.ts",
  import.meta.url,
);
const inspectionQueue = new URL("../src/app/(main)/dashboard/site/site-inspection-queue.tsx", import.meta.url);
const rfiOptionsRoute = new URL("../src/app/api/contracts/[contractId]/site-rfi-options/route.ts", import.meta.url);
const rfiSubmitRoute = new URL("../src/app/api/contracts/[contractId]/site-rfis/submit/route.ts", import.meta.url);
const rfiAttachmentRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfis/[rfiId]/question-attachments/route.ts",
  import.meta.url,
);
const rfiRoutingOptionsRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfi-routing-options/route.ts",
  import.meta.url,
);
const rfiAssignRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfis/[rfiId]/assign/route.ts",
  import.meta.url,
);
const rfiHistoryRoute = new URL("../src/app/api/contracts/[contractId]/site-rfi-history/route.ts", import.meta.url);
const rfiDownloadRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfis/[rfiId]/attachments/[kind]/[fileVersionId]/route.ts",
  import.meta.url,
);
const rfiResponseOptionsRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfi-response-options/route.ts",
  import.meta.url,
);
const rfiAnswerRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfis/[rfiId]/answer/route.ts",
  import.meta.url,
);
const rfiAnswerAttachmentRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-rfis/[rfiId]/answers/[answerId]/attachments/route.ts",
  import.meta.url,
);
const rfiResponseQueue = new URL("../src/app/(main)/dashboard/site/site-rfi-response-queue.tsx", import.meta.url);
const ncrRoute = new URL("../src/app/api/contracts/[contractId]/site-ncrs/route.ts", import.meta.url);
const ncrEvidenceRoute = new URL("../src/app/api/contracts/[contractId]/site-ncrs/evidence/route.ts", import.meta.url);
const ncrRaiseRoute = new URL("../src/app/api/contracts/[contractId]/site-ncrs/raise/route.ts", import.meta.url);
const ncrResponseRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-ncrs/[ncrId]/respond/route.ts",
  import.meta.url,
);
const ncrReviewRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-ncrs/[ncrId]/review/route.ts",
  import.meta.url,
);
const ncrDeadlineRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-ncrs/[ncrId]/deadline/route.ts",
  import.meta.url,
);
const gradeDNcrResponseRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-grade-d-ncrs/[ncrId]/respond/route.ts",
  import.meta.url,
);
const gradeDNcrResponseEvidenceRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-grade-d-ncrs/[ncrId]/response-evidence/route.ts",
  import.meta.url,
);
const gradeDNcrReviewRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-grade-d-ncrs/[ncrId]/review/route.ts",
  import.meta.url,
);
const gradeDNcrEvidenceDownloadRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-grade-d-ncrs/[ncrId]/responses/[responseId]/evidence/[fileVersionId]/route.ts",
  import.meta.url,
);
const ncrDownloadRoute = new URL(
  "../src/app/api/contracts/[contractId]/site-ncrs/[ncrId]/evidence/[kind]/[fileVersionId]/route.ts",
  import.meta.url,
);
const ncrDashboard = new URL("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx", import.meta.url);

test("Site inspection detail BFF fails closed for malformed scope and maps concealed access to 404", async () => {
  const source = await readFile(detailRoute, "utf8");
  assert.match(source, /\[contractId, inspectionId, projectId\]\.every\(\(value\) => UUID\.test\(value\)\)/);
  assert.match(source, /status: "inaccessible" }, \{ status: 404 \}/);
  assert.match(source, /ready: 200, unauthenticated: 401, inaccessible: 404, unavailable: 502/);
  assert.match(source, /siteInspection\(handle, \{ projectId, contractId, inspectionId \}\)/);
});

test("Site grade BFF requires CSRF, exact safe payload keys, and only opaque photo IDs", async () => {
  const source = await readFile(gradeRoute, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== keys\.join\(","\)/);
  assert.match(source, /inspectionPhotoFileVersionIds/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
  assert.match(source, /denied:\s*403,[\s\S]*inaccessible:\s*404,[\s\S]*conflict:\s*409,[\s\S]*invalid:\s*422/);
});

test("Site grade screen shows the API-computed signed quantity balance and hides A/B at zero balance", async () => {
  const component = await readFile(
    new URL(
      "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-inspection-grade-form.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(component, /remainingQuantity: string/);
  assert.match(component, /quantityLimit\.remainingQuantity/);
  assert.match(component, /copy\.gradeForm\.quantityGuidance/);
  assert.match(component, /hasRemainingQuantity \? <SelectItem value="A"/);
  assert.match(component, /hasRemainingQuantity \? <SelectItem value="B"/);
  assert.match(component, /copy\.gradeForm\.noQuantityRemaining/);
  assert.doesNotMatch(component, /Number\(quantityLimit\.remainingQuantity\)/);
});

test("Site photo BFF accepts one file only and never accepts browser-owned evidence authority", async () => {
  const source = await readFile(photoRoute, "utf8");
  assert.match(source, /entries\.length !== 1 \|\| entries\[0\]\?\.\[0\] !== "file"/);
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /uploadSiteInspectionPhoto\(handle, \{ inspectionId, commandId, file: entries\[0\]\[1\] \}\)/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("Contractor inspection source list is private, no-store, and uses the current authenticated session", async () => {
  const source = await readFile(requestOptionsRoute, "utf8");
  assert.match(source, /siteInspectionSubmissionOptions\(handle, contractId\)/);
  assert.match(source, /Cache-Control.*private, no-store/);
  assert.match(source, /inaccessible: 404/);
});

test("Contractor inspection evidence BFF accepts only the exact multipart source selectors and file", async () => {
  const source = await readFile(requestEvidenceRoute, "utf8");
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(
    source,
    /keys\.join\(","\) !== \["drawingBusinessVersion", "drawingId", "file", "workItemId"\]\.join\(","\)/,
  );
  assert.match(source, /uploadSiteInspectionEvidence\(handle, \{/);
  assert.match(source, /drawingBusinessVersion,/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("Contractor inspection submit BFF rejects extra authority fields and requires CSRF", async () => {
  const source = await readFile(requestSubmitRoute, "utf8");
  assert.match(source, /expectedWithNcr/);
  assert.match(source, /expectedWithRfiAnswer/);
  assert.match(source, /validRfiAnswerRef/);
  assert.match(source, /validNcrRef/);
  assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(source, /submitSiteInspection\(handle, \{/);
  assert.match(source, /\.\.\.\(ncrRef/);
  assert.match(source, /\.\.\.\(rfiAnswerRef/);
  assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("Consultant claim reports failed requests and refreshes the queue for a safe retry", async () => {
  const source = await readFile(inspectionQueue, "utf8");
  assert.match(source, /const \[claimMessage, setClaimMessage\] = useState\(""\)/);
  assert.match(source, /if \(response\.ok\)[\s\S]*setClaimMessage/);
  assert.match(source, /response\.status === 403[\s\S]*response\.status === 404 \|\| response\.status === 409/);
  assert.match(source, /catch \{[\s\S]*setClaimMessage/);
  assert.match(source, /role="status" aria-live="polite"/);
  assert.match(source, /void load\(\)/);
});

test("Site inspection queue localizes system copy, formats dates, and marks Arabic as RTL", async () => {
  const page = await readFile(new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url), "utf8");
  const queue = await readFile(inspectionQueue, "utf8");
  const locale = await readFile(new URL("../src/lib/dashboard-locale.ts", import.meta.url), "utf8");

  assert.match(page, /<SiteInspectionQueue locale=\{locale\} timeZone=\{timeZone\} \/>/);
  assert.match(queue, /export function SiteInspectionQueue\(\{ locale, timeZone \}: \{ locale: DashboardLocale; timeZone: string \}\)/);
  assert.match(queue, /dashboardMessages|siteInspectionQueueMessages/);
  assert.match(queue, /sortMode === "deadline"/);
  assert.match(queue, /Number\.POSITIVE_INFINITY/);
  assert.match(queue, /aria-pressed=\{sortMode === "deadline"\}/);
  assert.match(queue, /<fieldset[^>]*>[\s\S]*?<legend className="text-sm font-medium">\{copy\.queueSortLabel\}<\/legend>/);
  assert.match(locale, /sortByDeadline: "Soonest deadline"/);
  assert.match(locale, /sortByDeadline: "الأقرب موعدًا نهائيًا"/);
  assert.match(locale, /does not change inspection deadlines or assignment rules/);
  assert.match(queue, /formatProjectDateTime\(item\.submitted_at, locale, timeZone\)/);
  assert.match(queue, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(locale, /ar:\s*\{[\s\S]*invalidScopeTitle:\s*"اختر عقدًا"/);
});

test("Site inspection queue keeps denied or inaccessible contracts visible with localized access-state copy", async () => {
  const [queue, locale] = await Promise.all([
    readFile(inspectionQueue, "utf8"),
    readFile(new URL("../src/lib/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);

  assert.match(queue, /response\.status === 403 \|\| response\.status === 404\) return setState\("denied"\)/);
  assert.match(queue, /if \(state === "denied"\) return <Status locale=\{locale\} title=\{copy\.accessDeniedTitle\} detail=\{copy\.accessDeniedDetail\} \/>;/);
  assert.doesNotMatch(queue, /setState\("hidden"\)|state === "hidden"/);
  assert.match(locale, /accessDeniedTitle: "Site inspections unavailable under this access"/);
  assert.match(locale, /accessDeniedDetail: "Your current access does not permit viewing this Site inspection queue\."/);
  assert.match(locale, /accessDeniedTitle: "فحوصات الموقع غير متاحة ضمن هذه الصلاحية"/);
  assert.match(locale, /accessDeniedDetail: "صلاحيتك الحالية لا تسمح بعرض قائمة فحوصات الموقع هذه\."/);
});

test("Contractor RFI BFF uses private source reads and strict authorized mutation payloads", async () => {
  const options = await readFile(rfiOptionsRoute, "utf8");
  assert.match(options, /siteRfiSubmissionOptions\(handle, contractId\)/);
  assert.match(options, /Cache-Control.*private, no-store/);
  const submit = await readFile(rfiSubmitRoute, "utf8");
  assert.match(submit, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(submit, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(submit, /submitSiteRfiQuestion\(handle, \{/);
  assert.doesNotMatch(submit, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
  const attachment = await readFile(rfiAttachmentRoute, "utf8");
  assert.match(attachment, /entries\.length !== 1/);
  assert.match(attachment, /entries\[0\]\?\.\[0\] !== "file"/);
  assert.match(attachment, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(attachment, /uploadSiteRfiQuestionAttachment\(handle, \{/);
  assert.doesNotMatch(attachment, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("Document Controller RFI routing BFF keeps reads private and assignment payload exact", async () => {
  const options = await readFile(rfiRoutingOptionsRoute, "utf8");
  assert.match(options, /siteRfiRoutingOptions\(handle, contractId\)/);
  assert.match(options, /Cache-Control.*private, no-store/);
  const assign = await readFile(rfiAssignRoute, "utf8");
  assert.match(assign, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(assign, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(assign, /assignSiteRfi\(handle, \{/);
  assert.doesNotMatch(assign, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
});

test("Contractor RFI history BFF is session-bound and private", async () => {
  const history = await readFile(rfiHistoryRoute, "utf8");
  assert.match(history, /siteRfiHistory\(handle, contractId\)/);
  assert.match(history, /Cache-Control.*private, no-store/);
  assert.match(history, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.doesNotMatch(history, /Authorization|access_token|fileVersionId|storageLocation/);
});

test("RFI exact-version download BFF streams only through the authenticated server session", async () => {
  const source = await readFile(rfiDownloadRoute, "utf8");
  assert.match(source, /downloadSiteRfiAttachment\(/);
  assert.match(source, /contractId,[\s\S]*rfiId,[\s\S]*kind as "question" \| "answer",[\s\S]*fileVersionId/);
  assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(source, /Cache-Control.*private, no-store/);
  assert.match(source, /X-Content-Type-Options.*nosniff/);
  assert.doesNotMatch(source, /Authorization|access_token|storageLocation|storageKey/);
});

test("Design Consultant RFI response flow uses a private queue and exact CSRF-protected answer payload", async () => {
  const options = await readFile(rfiResponseOptionsRoute, "utf8");
  assert.match(options, /siteRfiResponseOptions\(handle, contractId\)/);
  assert.match(options, /Cache-Control.*private, no-store/);
  const answer = await readFile(rfiAnswerRoute, "utf8");
  assert.match(answer, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(answer, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(answer, /answerSiteRfi\(handle, \{/);
  assert.doesNotMatch(answer, /designRevisionRef|companyId|roleId|actorId|storageKey/);
  const attachment = await readFile(rfiAnswerAttachmentRoute, "utf8");
  assert.match(attachment, /entries\.length !== 1/);
  assert.match(attachment, /entries\[0\]\?\.\[0\] !== "file"/);
  assert.match(attachment, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(attachment, /uploadSiteRfiAnswerAttachment\(/);
  const queue = await readFile(rfiResponseQueue, "utf8");
  assert.match(queue, /canAnswer/);
  assert.match(queue, /responseCopy\.pendingRetry/);
  assert.match(queue, /responseCopy\.notConfirmed/);
  assert.match(queue, /responseCopy\.interrupted/);
  assert.match(queue, /designRevisionRef/);
});

test("Site NCR summary BFF is session-bound, private, and hides inaccessible contracts", async () => {
  const source = await readFile(ncrRoute, "utf8");
  const bff = await readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8");
  const decoder = await readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8");
  assert.match(source, /new URL\(request\.url\)\.searchParams\.get\("cursor"\)/);
  assert.match(source, /siteNcrs\(handle, contractId, cursor\)/);
  assert.match(bff, /new URLSearchParams\(\{ cursor: nextCursor \}\)/);
  assert.match(decoder, /loadSiteNcrs\(sessionHandle, dependencies, contractId, cursor = null\)/);
  assert.match(decoder, /hasExactKeys\(payload\.data, \["items", "nextCursor"\]\)/);
  assert.match(source, /Cache-Control.*private, no-store/);
  assert.match(source, /inaccessible: 404/);
  assert.doesNotMatch(source, /Authorization|access_token|storageLocation/);
});

test("Site NCR uploads and transitions require same-origin CSRF and reject caller-supplied role or storage authority", async () => {
  const upload = await readFile(ncrEvidenceRoute, "utf8");
  assert.match(upload, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(upload, /keys\.join\(","\) !== allowed\.join\(","\)/);
  assert.match(upload, /uploadSiteNcrEvidence\(handle, \{/);
  assert.doesNotMatch(upload, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
  const raise = await readFile(ncrRaiseRoute, "utf8");
  assert.match(raise, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(raise, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(raise, /raiseManualSiteNcr\(handle, \{/);
  for (const route of [ncrResponseRoute, ncrReviewRoute, ncrDeadlineRoute]) {
    const source = await readFile(route, "utf8");
    assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
    assert.match(source, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
    assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
  }
  const dashboard = await readFile(ncrDashboard, "utf8");
  assert.match(dashboard, /copy\.messages\.responseSucceeded/);
  assert.match(dashboard, /copy\.messages\.reviewClosed/);
  assert.match(dashboard, /site-ncrs\/raise/);
  assert.match(dashboard, /site-ncrs\/\$\{encodeURIComponent\(ncr\.ref\.recordId\)\}\/review/);
  assert.match(dashboard, /site-ncrs\/\$\{encodeURIComponent\(ncr\.ref\.recordId\)\}\/deadline/);
});

test("Site NCR exact-version download is session-bound, allowlisted, and private", async () => {
  const source = await readFile(ncrDownloadRoute, "utf8");
  assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(source, /\["ncr", "response", "decision"\]\.includes\(kind\)/);
  assert.match(source, /downloadManualSiteNcrEvidence\(/);
  assert.match(source, /Cache-Control.*private, no-store, max-age=0/);
  assert.match(source, /X-Content-Type-Options.*nosniff/);
  assert.doesNotMatch(source, /storageKey|objectVersionId|checksum|companyId|roleId|actorId/);
});

test("Grade D NCR response BFF uses private session routes, CSRF, and exact response evidence", async () => {
  const response = await readFile(gradeDNcrResponseRoute, "utf8");
  assert.match(response, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(response, /Object\.keys\(value\)\.sort\(\)\.join\(","\) !== expected\.join\(","\)/);
  assert.match(response, /respondToGradeDSiteNcr\(handle/);
  assert.match(response, /Cache-Control.*private, no-store/);
  assert.doesNotMatch(response, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
  const evidence = await readFile(gradeDNcrResponseEvidenceRoute, "utf8");
  assert.match(evidence, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(evidence, /\[\.\.\.body\.keys\(\)\]\.sort\(\)\.join\(","\) !== allowed\.join\(","\)/);
  assert.match(evidence, /uploadGradeDSiteNcrResponseEvidence\(handle/);
  assert.match(evidence, /Cache-Control.*private, no-store/);
  const [form, locale] = await Promise.all([readFile(
    new URL(
      "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-response-form.tsx",
      import.meta.url,
    ),
    "utf8",
  ), readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8")]);
  assert.match(form, /ids\.current \?\?=/);
  assert.match(form, /copy\.messages\.saved/);
  assert.match(form, /site-grade-d-ncrs/);
  assert.match(locale, /saved: "Contractor response saved\. The NCR remains open for the Consultant’s separate review\."/);
  assert.match(locale, /saved: "تم حفظ رد المقاول\. تظل حالة عدم المطابقة مفتوحة لمراجعة الاستشاري بشكل منفصل\."/);
  const review = await readFile(gradeDNcrReviewRoute, "utf8");
  assert.match(review, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
  assert.match(review, /reviewGradeDSiteNcr\(handle/);
  assert.match(review, /Cache-Control.*private, no-store/);
  assert.doesNotMatch(review, /companyId|roleId|actorId|storageKey|ownerVersion|uploader/);
  const download = await readFile(gradeDNcrEvidenceDownloadRoute, "utf8");
  assert.match(download, /downloadGradeDSiteNcrResponseEvidence\(/);
  assert.match(download, /Cache-Control.*private, no-store, max-age=0/);
  assert.match(download, /X-Content-Type-Options.*nosniff/);
  assert.doesNotMatch(download, /storageKey|objectVersionId|checksum|companyId|roleId|actorId/);
  const inspectionEvidenceDownload = await readFile(
    new URL(
      "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/evidence/[fileVersionId]/route.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(inspectionEvidenceDownload, /downloadSiteInspectionEvidence\(/);
  assert.match(inspectionEvidenceDownload, /Cache-Control.*private, no-store/);
  assert.match(inspectionEvidenceDownload, /X-Content-Type-Options.*nosniff/);
  assert.doesNotMatch(inspectionEvidenceDownload, /storageKey|objectVersionId|checksum|companyId|roleId|actorId/);
  const correctionEvidenceDownload = await readFile(
    new URL(
      "../src/app/api/contracts/[contractId]/site-inspections/[inspectionId]/correction-follow-ups/[correctionId]/evidence/[fileVersionId]/route.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(correctionEvidenceDownload, /downloadGradeCCorrectionEvidence\(/);
  assert.match(correctionEvidenceDownload, /Cache-Control.*private, no-store/);
  assert.match(correctionEvidenceDownload, /X-Content-Type-Options.*nosniff/);
  assert.doesNotMatch(correctionEvidenceDownload, /storageKey|objectVersionId|checksum|companyId|roleId|actorId/);
  const detail = await readFile(
    new URL("../src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(detail, /gradeDNcr\.responseHistory\.map/);
  assert.match(detail, /site-grade-d-ncrs\/\$\{encodeURIComponent\(gradeDNcr\.ref\.recordId\)\}\/responses/);
  assert.match(detail, /evidenceFileVersionIds\.map/);
  assert.match(detail, /site-inspections\/\$\{encodeURIComponent\(inspectionId\)\}\/evidence/);
  assert.match(detail, /correctionHistory\.map/);
  assert.match(detail, /entry\.gradeCDecision/);
  assert.match(detail, /entry\.gradeABOutcome/);
  assert.match(detail, /entry\.gradeDDecision/);
  assert.match(detail, /dashboardMessages\[locale\]\.siteInspection/);
  assert.match(detail, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  const dashboardLocale = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.match(dashboardLocale, /historyTitle: "Inspection correction history"/);
  assert.match(dashboardLocale, /historyTitle: "سجل تصحيحات الفحص"/);
  assert.match(dashboardLocale, /"correction-required": "Correction required"/);
  assert.match(dashboardLocale, /"correction-required": "يتطلب تصحيحًا"/);
  const reviewForm = await readFile(
    new URL(
      "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-review-form.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(reviewForm, /copy\.messages\.closed/);
  assert.match(reviewForm, /copy\.messages\.instructionsSaved/);
  assert.match(locale, /closed: "The NCR was closed against the accepted Grade A reinspection\."/);
  assert.match(locale, /closed: "أُغلقت حالة عدم المطابقة استنادًا إلى إعادة الفحص المقبولة بالتقدير أ\."/);
  assert.match(reviewForm, /furtherInstructions/);
  assert.match(reviewForm, /copy\.buttons\.closeAfterGradeA/);
  assert.match(locale, /closeAfterGradeA: "Close after Grade A"/);
  assert.match(locale, /closeAfterGradeA: "الإغلاق بعد قبول إعادة الفحص بالتقدير أ"/);
  assert.match(review, /redoInspectionRef/);
});

test("Contractor inspection history uses the private BFF route and displays only the server-projected stored deadline", async () => {
  const [route, component, locale] = await Promise.all([
    readFile(
      new URL("../src/app/api/contracts/[contractId]/site-my-inspection-requests/route.ts", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../src/app/(main)/dashboard/site/site-inspection-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(route, /mySiteInspectionRequests\(handle, contractId\)/);
  assert.match(route, /Cache-Control.*private, no-store/);
  assert.doesNotMatch(route, /companyId|actorId|roleId/);
  assert.match(component, /copy\.title/);
  assert.match(component, /copy\.noDeadline/);
  assert.match(locale, /title: "My inspection requests"/);
  assert.match(locale, /title: "طلبات الفحص الخاصة بي"/);
  assert.match(locale, /noDeadline: "Deadline not set"/);
  assert.match(locale, /noDeadline: "لم يُحدد موعد نهائي"/);
  assert.match(component, /dueAt/);
  assert.match(component, /dashboard\/site\/inspections/);
  assert.doesNotMatch(component, /site\.ir\.submit|site\.ir\.grade|customerAccountId/);
});

test("Consultant inspection queue shows only persisted submission and deadline facts", async () => {
  const component = await readFile(
    new URL("../src/app/(main)/dashboard/site/site-inspection-queue.tsx", import.meta.url),
    "utf8",
  );
  assert.match(component, /submitted_at/);
  assert.match(component, /due_at/);
  assert.match(component, /adjusted_due_at/);
  assert.match(component, /copy\.deadlineNotConfigured/);
  assert.match(component, /copy\.adjustedDue/);
  assert.match(component, /copy\.deadlineNotConfigured/);
  assert.match(component, /copy\.responseWindow/);
  assert.match(component, /siteContractorDrawings\.disciplines/);
  assert.match(component, /disciplineLabels\[item\.work_item\.discipline as keyof typeof disciplineLabels\]/);
  assert.doesNotMatch(component, /slaHours|addHours|breach/);
});

test("Site dashboard mutations read the BFF-issued CSRF cookie", async () => {
  const forms = [
    "../src/app/(main)/dashboard/site/site-inspection-request-form.tsx",
    "../src/app/(main)/dashboard/site/site-inspection-queue.tsx",
    "../src/app/(main)/dashboard/site/site-ncr-workflow.tsx",
    "../src/app/(main)/dashboard/site/site-rfi-form.tsx",
    "../src/app/(main)/dashboard/site/site-rfi-routing-queue.tsx",
    "../src/app/(main)/dashboard/site/site-rfi-response-queue.tsx",
    "../src/app/(main)/dashboard/site/daily-progress-report-form.tsx",
    "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-response-form.tsx",
    "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-review-form.tsx",
  ];

  for (const path of forms) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    assert.match(source, /blueprint-csrf/, path);
    assert.doesNotMatch(source, /csrf_token/, path);
  }
});

test("Consultant shop-drawing review exposes only the exact queued source for private preview", async () => {
  const [queue, preview, sourceRoute, apiService, openapi, inventory] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-review-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-evidence-preview.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/site-contractor-drawings/[drawingId]/source/[fileVersionId]/content/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Site/Services/DownloadSiteContractorDrawingSubmission.php", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/site.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"),
  ]);
  assert.match(queue, /sourceFileVersionId/);
  assert.match(queue, /site-contractor-drawings\/\$\{encodeURIComponent\(item\.ref\.recordId\)\}\/source/);
  assert.match(queue, /SiteEvidencePreview/);
  assert.match(preview, /readBoundedBody/);
  assert.match(sourceRoute, /downloadSiteContractorDrawingSubmission\(/);
  assert.match(apiService, /site\.drawing\.submission\.preview\.started/);
  assert.match(apiService, /findOriginalVersionForExactOwnerScope/);
  assert.match(openapi, /downloadSiteContractorDrawingSubmissionSource/);
  assert.match(inventory, /site\/contractor-drawings\/\{drawingId\}\/source\/\{fileVersionId\}\/content/);
});
