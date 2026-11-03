import {
  approveSiteContractorDrawing,
  loadSiteContractorDrawing,
  loadSiteContractorDrawingHistory,
  loadSiteContractorDrawingOptions,
  loadSiteContractorDrawingReviewQueue,
  submitSiteContractorDrawing,
} from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const contractId = "10000000-0000-0000-0000-000000000001";
const drawingId = "20000000-0000-0000-0000-000000000001";
const revisionId = "30000000-0000-0000-0000-000000000001";

function response(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function dependencies(overrides = {}) {
  return {
    getSessionCredentials: async () => ({
      access_token: "access-token",
      refresh_token: "refresh-token",
      access_token_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteContractorDrawingOptions: async () =>
      response({
        data: {
          items: [
            {
              discipline: "Structural",
              designRevisionRef: {
                recordType: "design-drawing-revision",
                recordId: revisionId,
                businessVersion: 2,
                storageKey: "must-not-reach-browser",
              },
              ownerCompanyId: "must-not-reach-browser",
            },
          ],
          resubmissionOptions: [],
        },
      }),
    requestSiteContractorDrawingReviewQueue: async () =>
      response({
        data: {
          items: [
            {
              ref: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
              discipline: "Structural",
              drawingNumber: "S-101",
              title: "Footing layout",
              designRevisionRef: {
                recordType: "design-drawing-revision",
                recordId: revisionId,
                businessVersion: 2,
              },
              fileVersionId: "must-not-reach-browser",
            },
          ],
        },
      }),
    requestSiteContractorDrawing: async () =>
      response({
        data: {
          ref: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
          discipline: "Structural",
          drawingNumber: "S-101",
          title: "Footing layout",
          designRevisionRef: {
            recordType: "design-drawing-revision",
            recordId: revisionId,
            businessVersion: 2,
          },
        },
      }),
    requestSiteContractorDrawingHistory: async () =>
      response({
        data: {
          items: [
            {
              drawingRef: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
              reviewRef: {
                recordType: "site-contractor-drawing-review",
                recordId: "60000000-0000-0000-0000-000000000001",
                businessVersion: 1,
              },
              decision: "revise-and-resubmit",
              reason: "Update the reinforcement schedule.",
              discipline: "Structural",
              drawingNumber: "S-101",
              title: "Footing layout",
              seriesRevision: 1,
              decidedAt: "2026-10-26T10:30:00Z",
            },
          ],
        },
      }),
    ...overrides,
  };
}

test("Site Contractor drawing adapters project only safe current selectors and review details", async () => {
  const deps = dependencies();
  const options = await loadSiteContractorDrawingOptions("session", deps, contractId);
  const queue = await loadSiteContractorDrawingReviewQueue("session", deps, contractId);
  const drawing = await loadSiteContractorDrawing("session", deps, { contractId, drawingId });

  assert.deepEqual(options, {
    status: "ready",
    items: [
      {
        discipline: "Structural",
        designRevisionRef: { recordType: "design-drawing-revision", recordId: revisionId, businessVersion: 2 },
      },
    ],
    resubmissionOptions: [],
  });
  assert.deepEqual(queue, {
    status: "ready",
    items: [
      {
        ref: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
        discipline: "Structural",
        drawingNumber: "S-101",
        title: "Footing layout",
        designRevisionRef: { recordType: "design-drawing-revision", recordId: revisionId, businessVersion: 2 },
      },
    ],
  });
  assert.equal(drawing.status, "ready");
  assert.equal(drawing.drawing.ref.recordId, drawingId);
});

test("Site Contractor drawing adapters fail closed for malformed or revoked responses", async () => {
  const malformed = await loadSiteContractorDrawingOptions(
    "session",
    dependencies({
      requestSiteContractorDrawingOptions: async () => response({ data: { items: [{ discipline: "Bad" }] } }),
    }),
    contractId,
  );
  const revoked = await loadSiteContractorDrawingReviewQueue(
    "session",
    dependencies({ requestSiteContractorDrawingReviewQueue: async () => response({ error: {} }, 404) }),
    contractId,
  );

  assert.deepEqual(malformed, { status: "unavailable" });
  assert.deepEqual(revoked, { status: "inaccessible" });
});

test("Site Contractor drawing history adapter preserves exact immutable review links and fails closed", async () => {
  const history = await loadSiteContractorDrawingHistory("session", dependencies(), contractId);
  assert.deepEqual(history, {
    status: "ready",
    items: [
      {
        drawingRef: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
        reviewRef: {
          recordType: "site-contractor-drawing-review",
          recordId: "60000000-0000-0000-0000-000000000001",
          businessVersion: 1,
        },
        decision: "revise-and-resubmit",
        reason: "Update the reinforcement schedule.",
        discipline: "Structural",
        drawingNumber: "S-101",
        title: "Footing layout",
        seriesRevision: 1,
        decidedAt: "2026-10-26T10:30:00Z",
      },
    ],
  });
  assert.deepEqual(
    await loadSiteContractorDrawingHistory(
      "session",
      dependencies({
        requestSiteContractorDrawingHistory: async () =>
          response({ data: { items: [{ decision: "approved-for-field" }] } }),
      }),
      contractId,
    ),
    { status: "unavailable" },
  );
});

test("Site Contractor drawing commands accept only documented review decisions and an exact optional parent review", async () => {
  const reviewInputs = [];
  const approvalDependencies = dependencies({
    requestSiteContractorDrawingApproval: async (_token, input) => {
      reviewInputs.push(input);
      return response({ data: {} }, 201);
    },
  });
  const commonReview = {
    drawingId,
    commandId: "40000000-0000-0000-0000-000000000001",
    businessVersion: 2,
    reason: "Reviewed against the current Contract drawing source.",
  };

  for (const decision of ["approved-for-field", "rejected", "revise-and-resubmit"]) {
    assert.deepEqual(
      await approveSiteContractorDrawing("session", approvalDependencies, { ...commonReview, decision }),
      {
        status: decision === "approved-for-field" ? "approved" : "reviewed",
      },
    );
  }
  assert.deepEqual(
    await approveSiteContractorDrawing("session", approvalDependencies, { ...commonReview, decision: "approved" }),
    { status: "invalid" },
  );
  assert.deepEqual(
    reviewInputs.map((input) => input.decision),
    ["approved-for-field", "rejected", "revise-and-resubmit"],
  );

  const submitInputs = [];
  const submitDependencies = dependencies({
    requestSiteContractorDrawingSubmit: async (_token, input) => {
      submitInputs.push(input);
      return response({ data: {} }, 201);
    },
  });
  const commonSubmission = {
    contractId,
    drawingId,
    commandId: "40000000-0000-0000-0000-000000000002",
    designRevisionId: revisionId,
    designRevisionBusinessVersion: 2,
    fileVersionId: "50000000-0000-0000-0000-000000000001",
    discipline: "Structural",
    drawingNumber: "S-101",
    title: "Footing layout revision 2",
  };
  const parentReviewRef = {
    recordType: "site-contractor-drawing-review",
    recordId: "60000000-0000-0000-0000-000000000001",
    businessVersion: 1,
  };
  assert.deepEqual(
    await submitSiteContractorDrawing("session", submitDependencies, { ...commonSubmission, parentReviewRef }),
    { status: "submitted" },
  );
  assert.deepEqual(submitInputs[0].parentReviewRef, parentReviewRef);
  assert.deepEqual(
    await submitSiteContractorDrawing("session", submitDependencies, {
      ...commonSubmission,
      parentReviewRef: { ...parentReviewRef, businessVersion: 2 },
    }),
    { status: "invalid" },
  );
  assert.deepEqual(
    await submitSiteContractorDrawing("session", submitDependencies, {
      ...commonSubmission,
      parentReviewRef: { ...parentReviewRef, recordType: "shop-drawing" },
    }),
    { status: "invalid" },
  );
});

test("Site Contractor drawing BFF routes require CSRF, exact command payloads, and hide inaccessible reads", async () => {
  const routes = [
    new URL("../src/app/api/contracts/[contractId]/site-contractor-drawing-options/route.ts", import.meta.url),
    new URL("../src/app/api/contracts/[contractId]/site-contractor-drawing-history/route.ts", import.meta.url),
    new URL("../src/app/api/contracts/[contractId]/site-contractor-drawings/review-queue/route.ts", import.meta.url),
    new URL("../src/app/api/contracts/[contractId]/site-contractor-drawings/[drawingId]/route.ts", import.meta.url),
    new URL(
      "../src/app/api/contracts/[contractId]/site-contractor-drawings/[drawingId]/evidence/route.ts",
      import.meta.url,
    ),
    new URL("../src/app/api/contracts/[contractId]/site-contractor-drawings/submit/route.ts", import.meta.url),
    new URL(
      "../src/app/api/contracts/[contractId]/site-contractor-drawings/[drawingId]/approve/route.ts",
      import.meta.url,
    ),
  ];
  const sources = await Promise.all(routes.map((route) => readFile(route, "utf8")));
  const [options, history, queue, detail, upload, submit, approve] = sources;

  for (const source of [options, history, queue, detail]) {
    assert.match(source, /Cache-Control.*private, no-store/);
    assert.match(source, /inaccessible: 404/);
  }
  assert.match(history, /siteContractorDrawingHistory\(handle, contractId\)/);
  for (const source of [upload, submit, approve]) {
    assert.match(source, /requestHasTrustedOrigin\(request\)\s*\|\|\s*!requestHasValidCsrf\(request\)/);
    assert.doesNotMatch(source, /companyId|roleId|actorId|storageKey|objectVersionId|ownerVersion/);
  }
  assert.match(upload, /\["designRevisionBusinessVersion", "designRevisionId", "discipline", "file"\]/);
  assert.match(upload, /headers\.get\("idempotency-key"\)/);
  assert.match(submit, /Object\.keys\(value\)\.sort\(\)\.join\(","\)/);
  assert.match(submit, /parentReviewRef/);
  assert.match(submit, /site-contractor-drawing-review/);
  assert.match(submit, /ref\.businessVersion === 1/);
  assert.match(submit, /expected\.sort\(\)/);
  assert.match(submit, /submitSiteContractorDrawing\(handle/);
  assert.match(approve, /approved-for-field.*rejected.*revise-and-resubmit/);
  assert.match(approve, /decision: value\.decision/);
  assert.match(approve, /reviewed: 201/);
  assert.match(approve, /approveSiteContractorDrawing\(handle/);
});

test("Site Contractor dashboard exposes all review outcomes, exact-parent submission, and retry-safe visible states", async () => {
  const [form, queue, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-review-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(form, /uploadCommandId \|\| crypto\.randomUUID\(\)/);
  assert.match(form, /submitCommandId \|\| crypto\.randomUUID\(\)/);
  assert.match(form, /accept="application\/pdf"/);
  assert.match(form, /blueprint-csrf/);
  assert.match(form, /parentReviewRef/);
  assert.match(form, /copy\.submissionType/);
  assert.match(form, /copy\.resubmissionLinked/);
  assert.match(locale, /submissionType: "Submission type"/);
  assert.match(locale, /submissionType: "نوع التقديم"/);
  assert.match(locale, /resubmissionLinked: "This resubmission is linked to the exact/);
  assert.match(locale, /resubmissionLinked: "يرتبط هذا التقديم بالمراجعة المحددة/);
  assert.match(form, /selectedParent \? \{ parentReviewRef: selectedParent\.parentReviewRef \} : \{\}/);
  assert.match(queue, /approved-for-field/);
  assert.match(queue, /rejected/);
  assert.match(queue, /revise-and-resubmit/);
  assert.match(queue, /reviewCommands\[item\.ref\.recordId\]/);
  assert.match(queue, /htmlFor={`contractor-drawing-decision-\$\{item\.ref\.recordId\}`}/);
  assert.match(queue, /copy\.rejected/);
  assert.match(queue, /copy\.returned/);
  assert.match(queue, /copy\.accessChanged/);
  assert.match(locale, /rejected: "Drawing rejected\."/);
  assert.match(locale, /returned: "Drawing returned for revision and resubmission\."/);
  assert.match(locale, /accessChanged: "Your current appointment or access no longer permits this decision/);
  assert.match(locale, /rejected: "تم رفض الرسم\."/);
  assert.match(locale, /returned: "أُعيد الرسم للتعديل وإعادة التقديم\."/);
  assert.match(locale, /accessChanged: "لم يعد التكليف أو الوصول الحالي يسمح بهذا القرار/);
  assert.match(queue, /role="status" aria-live="polite"/);
});

test("Site Contractor drawing history dashboard uses the authenticated read-only BFF and locale copy", async () => {
  const [history, page, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(history, /site-contractor-drawing-history/);
  assert.match(history, /cache: "no-store"/);
  assert.doesNotMatch(history, /method:\s*["']POST/);
  assert.match(history, /dashboardMessages\[locale\]\.siteDrawingHistory/);
  assert.match(page, /SiteContractorDrawingHistory locale=\{locale\}/);
  assert.match(locale, /siteDrawingHistory:/);
});
