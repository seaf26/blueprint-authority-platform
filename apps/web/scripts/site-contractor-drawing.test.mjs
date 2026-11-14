import {
  approveSiteContractorDrawing,
  downloadSiteContractorDrawingEvidence,
  downloadSiteContractorDrawingDisputeEvidence,
  loadSiteContractorDrawing,
  loadSiteContractorDrawingEscalations,
  loadSiteContractorDrawingHistory,
  loadSiteContractorDrawingOptions,
  loadSiteContractorDrawingReviewQueue,
  submitSiteContractorDrawingDispute,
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
              sourceFileVersionId: "70000000-0000-0000-0000-000000000001",
              submittedAt: "2026-10-26T10:30:00.000000Z",
              designRevisionRef: {
                recordType: "design-drawing-revision",
                recordId: revisionId,
                businessVersion: 2,
              },
              fileVersionId: "must-not-reach-browser",
            },
          ],
          submittedDisputes: [
            {
              disputeRef: { recordType: "site-contractor-drawing-dispute", recordId: "50000000-0000-0000-0000-000000000001", businessVersion: 1 },
              drawingRef: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
              reviewRef: { recordType: "site-contractor-drawing-review", recordId: "60000000-0000-0000-0000-000000000001", businessVersion: 1 },
              decision: "rejected",
              discipline: "Structural",
              drawingNumber: "S-101",
              title: "Footing layout",
              reason: "The issued detail supports this submission.",
              status: "submitted",
              submittedAt: "2026-10-26T11:30:00Z",
              evidenceFileVersionIds: ["70000000-0000-0000-0000-000000000009"],
              adjudication: "must-not-reach-browser",
              ownerCompanyId: "must-not-reach-browser",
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
          sourceFileVersionId: "70000000-0000-0000-0000-000000000001",
          submittedAt: "2026-10-26T10:30:00.000000Z",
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
              evidenceFileVersionId: "70000000-0000-0000-0000-000000000001",
              reviewRef: {
                recordType: "site-contractor-drawing-review",
                recordId: "60000000-0000-0000-0000-000000000001",
                businessVersion: 1,
              },
              disputeRef: null,
              disputeStatus: null,
              disputeSubmittedAt: null,
              decision: "revise-and-resubmit",
              reason: "Update the reinforcement schedule.",
              discipline: "Structural",
              drawingNumber: "S-101",
              title: "Footing layout",
              seriesRevision: 1,
              rejectionNumber: 1,
              warningIssued: true,
              decidedAt: "2026-10-26T10:30:00Z",
            },
          ],
        },
      }),
    requestSiteContractorDrawingEscalations: async () => response({ data: { items: [] } }),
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
        sourceFileVersionId: "70000000-0000-0000-0000-000000000001",
        submittedAt: "2026-10-26T10:30:00.000000Z",
        designRevisionRef: { recordType: "design-drawing-revision", recordId: revisionId, businessVersion: 2 },
      },
    ],
    submittedDisputes: [
      {
        disputeRef: { recordType: "site-contractor-drawing-dispute", recordId: "50000000-0000-0000-0000-000000000001", businessVersion: 1 },
        drawingRef: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 },
        reviewRef: { recordType: "site-contractor-drawing-review", recordId: "60000000-0000-0000-0000-000000000001", businessVersion: 1 },
        decision: "rejected",
        discipline: "Structural",
        drawingNumber: "S-101",
        title: "Footing layout",
        reason: "The issued detail supports this submission.",
        evidenceFileVersionIds: ["70000000-0000-0000-0000-000000000009"],
        status: "submitted",
        submittedAt: "2026-10-26T11:30:00Z",
      },
    ],
  });
  const malformedDispute = await loadSiteContractorDrawingReviewQueue(
    "session",
    dependencies({
      requestSiteContractorDrawingReviewQueue: async () => response({ data: { items: [], submittedDisputes: [{ status: "adjudicated" }] } }),
    }),
    contractId,
  );
  assert.deepEqual(malformedDispute, { status: "unavailable" });
  assert.equal(drawing.status, "ready");
  assert.equal(drawing.drawing.ref.recordId, drawingId);
});

test("Site Contractor drawing escalation adapter requires a sequenced immutable history and strips unknown fields", async () => {
  const history = [1, 2, 3].map((number) => ({
    drawingRef: { recordType: "shop-drawing", recordId: `20000000-0000-0000-0000-00000000000${number}`, businessVersion: 1 },
    evidenceFileVersionId: "70000000-0000-0000-0000-000000000001",
    reviewRef: { recordType: "site-contractor-drawing-review", recordId: `60000000-0000-0000-0000-00000000000${number}`, businessVersion: 1 },
    disputeRef: null,
    disputeStatus: null,
    disputeSubmittedAt: null,
    decision: "revise-and-resubmit",
    reason: `Decision ${number} reason.`,
    discipline: "Structural",
    drawingNumber: "S-101",
    title: "Footing layout",
    seriesRevision: number,
    rejectionNumber: number,
    warningIssued: number <= 2,
    decidedAt: `2026-10-26T10:3${number}:00Z`,
  }));
  const current = {
    drawingRef: history[2].drawingRef,
    reviewRef: history[2].reviewRef,
    decision: history[2].decision,
    reason: history[2].reason,
    discipline: history[2].discipline,
    drawingNumber: history[2].drawingNumber,
    title: history[2].title,
    seriesRevision: history[2].seriesRevision,
    rejectionNumber: history[2].rejectionNumber,
    warningIssued: history[2].warningIssued,
    decidedAt: history[2].decidedAt,
    history,
    fileVersionId: "must-not-reach-browser",
  };
  const result = await loadSiteContractorDrawingEscalations(
    "session",
    dependencies({ requestSiteContractorDrawingEscalations: async () => response({ data: { items: [current] } }) }),
    contractId,
  );
  assert.equal(result.status, "ready");
  if (result.status !== "ready") return;
  assert.equal(result.items[0].history.length, 3);
  assert.equal("fileVersionId" in result.items[0], false);
  assert.deepEqual(
      await loadSiteContractorDrawingEscalations(
      "session",
      dependencies({ requestSiteContractorDrawingEscalations: async () => response({ data: { items: [{ ...current, history: history.slice(0, 2) }] } }) }),
      contractId,
    ),
    { status: "unavailable" },
  );
});

test("Consultant dispute evidence adapter accepts only exact private no-store byte streams", async () => {
  const privateResponse = new Response("%PDF synthetic dispute evidence", {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=dispute-evidence.pdf",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
  const result = await downloadSiteContractorDrawingDisputeEvidence(
    "session",
    dependencies({ requestSiteContractorDrawingDisputeEvidence: async () => privateResponse }),
    contractId,
    "50000000-0000-0000-0000-000000000001",
    "70000000-0000-0000-0000-000000000009",
  );
  assert.equal(result.status, "ready");
  assert.deepEqual(
    await downloadSiteContractorDrawingDisputeEvidence(
      "session",
      dependencies({ requestSiteContractorDrawingDisputeEvidence: async () => new Response("private", { status: 200 }) }),
      contractId,
      "50000000-0000-0000-0000-000000000001",
      "70000000-0000-0000-0000-000000000009",
    ),
    { status: "unavailable" },
  );
});

test("Consultant dispute queue uses project time zone and exact evidence version projection", async () => {
  const page = await readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-review-queue.tsx", import.meta.url), "utf8");
  const route = await readFile(new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url), "utf8");
  assert.match(page, /evidenceFileVersionIds: string\[\]/);
  assert.match(page, /formatProjectDateTime\(dispute\.submittedAt, locale, timeZone\)/);
  assert.doesNotMatch(page, /new Date\(dispute\.submittedAt\)\.toLocaleString/);
  assert.match(route, /SiteContractorDrawingReviewQueue locale=\{locale\} timeZone=\{timeZone\}/);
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
        evidenceFileVersionId: "70000000-0000-0000-0000-000000000001",
        reviewRef: {
          recordType: "site-contractor-drawing-review",
          recordId: "60000000-0000-0000-0000-000000000001",
          businessVersion: 1,
        },
        disputeRef: null,
        disputeStatus: null,
        disputeSubmittedAt: null,
        decision: "revise-and-resubmit",
        reason: "Update the reinforcement schedule.",
        discipline: "Structural",
        drawingNumber: "S-101",
        title: "Footing layout",
        seriesRevision: 1,
        rejectionNumber: 1,
        warningIssued: true,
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

test("Site Contractor drawing dispute command validates exact evidence and maps conflicts safely", async () => {
  let sent;
  const input = {
    contractId,
    reviewId: "60000000-0000-0000-0000-000000000001",
    commandId: "70000000-0000-0000-0000-000000000002",
    reason: "The decision references a superseded detail.",
    evidenceFileVersionIds: ["70000000-0000-0000-0000-000000000001"],
  };
  const result = await submitSiteContractorDrawingDispute("session", dependencies({
    requestSiteContractorDrawingDispute: async (_token, value) => { sent = value; return response({ data: {} }, 201); },
  }), input);
  assert.deepEqual(result, { status: "submitted" });
  assert.deepEqual(sent, input);
  assert.deepEqual(await submitSiteContractorDrawingDispute("session", dependencies({
    requestSiteContractorDrawingDispute: async () => response({ error: {} }, 409),
  }), input), { status: "conflict" });
  assert.deepEqual(await submitSiteContractorDrawingDispute("session", dependencies(), { ...input, evidenceFileVersionIds: [] }), { status: "invalid" });
});

test("Site Contractor drawing preview accepts only private binary delivery and exact review scope", async () => {
  let requestArgs;
  const expected = new Response(new Uint8Array([37, 80, 68, 70]), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="drawing.pdf"',
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
  const result = await downloadSiteContractorDrawingEvidence("session", dependencies({
    requestSiteContractorDrawingEvidence: async (...args) => { requestArgs = args; return expected; },
  }), contractId, "60000000-0000-0000-0000-000000000001", "70000000-0000-0000-0000-000000000001");
  assert.equal(result.status, "ready");
  assert.deepEqual(requestArgs.slice(1), [contractId, "60000000-0000-0000-0000-000000000001", "70000000-0000-0000-0000-000000000001"]);
  assert.deepEqual(await downloadSiteContractorDrawingEvidence("session", dependencies({
    requestSiteContractorDrawingEvidence: async () => new Response("unsafe", { status: 200 }),
  }), contractId, "60000000-0000-0000-0000-000000000001", "70000000-0000-0000-0000-000000000001"), { status: "unavailable" });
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
    new URL(
      "../src/app/api/contracts/[contractId]/site-contractor-drawing-disputes/[disputeId]/evidence/[fileVersionId]/content/route.ts",
      import.meta.url,
    ),
  ];
  const sources = await Promise.all(routes.map((route) => readFile(route, "utf8")));
  const [options, history, queue, detail, upload, submit, approve, disputeEvidence] = sources;

  for (const source of [options, history, queue, detail, disputeEvidence]) {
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
  assert.match(disputeEvidence, /downloadSiteContractorDrawingDisputeEvidence\(handle/);
});

test("Site Contractor dashboard exposes all review outcomes, exact-parent submission, and retry-safe visible states", async () => {
  const [form, queue, locale] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-review-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(form, /uploadCommandId \|\| crypto\.randomUUID\(\)/);
  assert.match(form, /submitCommandId \|\| crypto\.randomUUID\(\)/);
  assert.match(form, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(form, /clearDirty\(draftKey\)/);
  assert.match(form, /copy\.unsavedChanges/);
  assert.match(form, /markDirty\(draftKey\)/);
  assert.match(form, /response\.status === 409 && result\?\.status === "source-changed"\) \{\s*setSourceRecoveryRequired\(true\);\s*setMessage\(copy\.sourceChanged\);\s*await refreshSourcesAfterConflict\(\);/);
  assert.match(form, /result\?\.conflictReason === "idempotency-key-reused"[\s\S]*copy\.idempotencyConflict/);
  assert.match(form, /result\?\.conflictReason === "target-already-exists"[\s\S]*copy\.targetExists/);
  assert.match(form, /result\?\.conflictReason === "contract-or-handover-changed"[\s\S]*copy\.contractChanged/);
  assert.match(form, /result\?\.conflictReason === "target-series-changed"[\s\S]*copy\.targetSeriesChanged/);
  assert.doesNotMatch(form, /else if \(response\.status === 409\)[\s\S]{0,180}clearDirty\(draftKey\)/);
  assert.match(form, /disabled=\{busy \|\| \(Boolean\(drawingId\) && !sourceRecoveryRequired\)\}/);
  assert.match(form, /setDrawingId\(""\);\s*setUploadCommandId\(""\);\s*setSubmitCommandId\(""\);\s*setFileVersionId\(""\);/);
  assert.match(form, /setSourceRecoveryRequired\(false\);\s*setMessage\(""\);\s*markDirty\(draftKey\);/);
  assert.doesNotMatch(form, /function resetStagedUpload[\s\S]*?setFile\(null\)/);
  assert.doesNotMatch(form, /function resetStagedUpload[\s\S]*?setDrawingNumber\(""\)|function resetStagedUpload[\s\S]*?setTitle\(""\)/);
  assert.match(form, /accept="application\/pdf"/);
  assert.match(form, /blueprint-csrf/);
  assert.match(form, /parentReviewRef/);
  assert.match(form, /copy\.submissionType/);
  assert.match(form, /copy\.resubmissionLinked/);
  assert.match(locale, /submissionType: "Submission type"/);
  assert.match(locale, /submissionType: "نوع التقديم"/);
  assert.match(locale, /resubmissionLinked: "This resubmission is linked to the exact/);
  assert.match(locale, /resubmissionLinked: "يرتبط هذا التقديم بالمراجعة المحددة/);
  assert.match(locale, /leaveUnsavedConfirm: "Leave this page and discard the drawing submission/);
  assert.match(locale, /leaveUnsavedConfirm: "هل تريد مغادرة الصفحة والتخلص من مسودة تقديم الرسم/);
  assert.match(form, /selectedParent \? \{ parentReviewRef: selectedParent\.parentReviewRef \} : \{\}/);
  assert.match(queue, /approved-for-field/);
  assert.match(queue, /rejected/);
  assert.match(queue, /revise-and-resubmit/);
  assert.match(queue, /reviewCommands\[item\.ref\.recordId\]/);
  assert.match(queue, /submittedDisputes/);
  assert.match(queue, /disputeReadOnly/);
  assert.match(queue, /site-contractor-drawing-disputes/);
  assert.match(queue, /dispute\.evidenceFileVersionIds\.map/);
  assert.match(locale, /disputeQueueTitle: "Contractor drawing challenges"/);
  assert.match(locale, /disputeQueueTitle: "اعتراضات المقاول على الرسومات"/);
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

test("Site Contractor drawing submit enables recovery only for the explicit stale-source conflict", async () => {
  const input = {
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
  const staleSource = await submitSiteContractorDrawing(
    "session",
    dependencies({
      requestSiteContractorDrawingSubmit: async () =>
        response({ error: { code: "VERSION_CONFLICT", conflict_reason: "stale-selected-source" } }, 409),
    }),
    input,
  );
  const idempotencyConflict = await submitSiteContractorDrawing(
    "session",
    dependencies({
      requestSiteContractorDrawingSubmit: async () =>
        response({ error: { code: "IDEMPOTENCY_CONFLICT", conflict_reason: "idempotency-key-reused" } }, 409),
    }),
    input,
  );
  const existingTarget = await submitSiteContractorDrawing(
    "session",
    dependencies({
      requestSiteContractorDrawingSubmit: async () =>
        response({ error: { code: "TARGET_EXISTS", conflict_reason: "target-already-exists" } }, 409),
    }),
    input,
  );
  const contractChanged = await submitSiteContractorDrawing(
    "session",
    dependencies({
      requestSiteContractorDrawingSubmit: async () =>
        response({ error: { code: "VERSION_CONFLICT", conflict_reason: "contract-or-handover-changed" } }, 409),
    }),
    input,
  );
  const targetSeriesChanged = await submitSiteContractorDrawing(
    "session",
    dependencies({
      requestSiteContractorDrawingSubmit: async () =>
        response({ error: { code: "VERSION_CONFLICT", conflict_reason: "target-series-changed" } }, 409),
    }),
    input,
  );

  assert.deepEqual(staleSource, { status: "source-changed" });
  assert.deepEqual(idempotencyConflict, { status: "conflict", conflictReason: "idempotency-key-reused" });
  assert.deepEqual(existingTarget, { status: "conflict", conflictReason: "target-already-exists" });
  assert.deepEqual(contractChanged, { status: "conflict", conflictReason: "contract-or-handover-changed" });
  assert.deepEqual(targetSeriesChanged, { status: "conflict", conflictReason: "target-series-changed" });

  const [controller, openapi, adapter, route, form, locale] = await Promise.all([
    readFile(new URL("../../api/app/Modules/Site/Http/Controllers/SubmitSiteContractorDrawingController.php", import.meta.url), "utf8"),
    readFile(new URL("../../../contracts/openapi/phases/site.yaml", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/dashboard-data.mjs", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/site-contractor-drawings/submit/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  assert.match(controller, /'selected-source-changed'\s*=>\s*\$this->conflict\('VERSION_CONFLICT',[\s\S]*'stale-selected-source'\)/);
  assert.match(controller, /'retry-conflict'\s*=>\s*\$this->conflict\('IDEMPOTENCY_CONFLICT',[\s\S]*'idempotency-key-reused'\)/);
  assert.match(controller, /'target-exists'\s*=>\s*\$this->conflict\('TARGET_EXISTS',[\s\S]*'target-already-exists'\)/);
  assert.match(controller, /'contract-or-handover-changed'\s*=>\s*\$this->conflict\('VERSION_CONFLICT',[\s\S]*'contract-or-handover-changed'\)/);
  assert.match(controller, /'target-series-changed'\s*=>\s*\$this->conflict\('VERSION_CONFLICT',[\s\S]*'target-series-changed'\)/);
  assert.match(openapi, /conflict_reason:[\s\S]*enum: \[stale-selected-source, idempotency-key-reused, target-already-exists, contract-or-handover-changed, target-series-changed\]/);
  assert.match(openapi, /'409': \{ \$ref: '#\/components\/responses\/ContractorDrawingConflict' \}/);
  assert.match(openapi, /required: \[code, message, retryable, conflict_reason\]/);
  assert.match(adapter, /conflictReason === "stale-selected-source"\) return \{ status: "source-changed" \}/);
  assert.match(adapter, /conflictReason === "contract-or-handover-changed"/);
  assert.match(adapter, /conflictReason === "target-series-changed"/);
  assert.match(route, /"source-changed": 409/);
  assert.match(route, /conflict: 409/);
  assert.match(route, /return NextResponse\.json\(result, \{ status, headers: \{ "Cache-Control": "private, no-store" \} \}\)/);
  assert.match(form, /response\.status === 409 && result\?\.status === "source-changed"/);
  assert.match(form, /result\?\.conflictReason === "contract-or-handover-changed"[\s\S]*copy\.contractChanged/);
  assert.match(form, /result\?\.conflictReason === "target-series-changed"[\s\S]*copy\.targetSeriesChanged/);
  assert.match(form, /if \(response\.status === 409 && result\?\.status === "source-changed"\) \{[\s\S]*?await refreshSourcesAfterConflict\(\);\s*\} else if \(response\.status === 409\)/);
  assert.doesNotMatch(form, /response\.status === 409\) \{\s*setSourceRecoveryRequired\(true\)/);
  assert.match(locale, /contractChanged: "The active Contract or handover changed\. Reload the Contract before submitting\."/);
  assert.match(locale, /targetSeriesChanged: "The drawing series or resubmission target changed\. Reload drawing history before submitting\."/);
});

test("Site Contractor drawing history dashboard uses scoped evidence preview, dispute BFF, and locale copy", async () => {
  const [history, page, locale, previewRoute, disputeRoute] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/site/site-contractor-drawing-history.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/site-contractor-drawing-reviews/[reviewId]/evidence/[fileVersionId]/content/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/site-contractor-drawing-reviews/[reviewId]/dispute/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(history, /site-contractor-drawing-history/);
  assert.match(history, /<p dir="auto" className="text-sm">\{item\.reason\}<\/p>/);
  assert.match(history, /cache: "no-store"/);
  assert.match(history, /method:\s*["']POST/);
  assert.match(history, /site-contractor-drawing-reviews/);
  assert.match(history, /function csrfToken\(\): string \| null \{[\s\S]*?try \{[\s\S]*?decodeURIComponent\(encoded\)[\s\S]*?catch \{[\s\S]*?return null;/);
  assert.match(history, /"X-CSRF-Token": csrf,/);
  assert.doesNotMatch(history, /decodeURIComponent\(csrf\)/);
  assert.match(history, /messages\[item\.reviewRef\.recordId\] === "session"[\s\S]{0,120}copy\.disputeSession/);
  assert.match(history, /<SiteEvidencePreview/);
  assert.match(history, /site-contractor-drawing-reviews\/\$\{encodeURIComponent\(item\.reviewRef\.recordId\)\}\/evidence/);
  assert.match(history, /dashboardMessages\[locale\]\.siteDrawingHistory/);
  assert.match(previewRoute, /downloadSiteContractorDrawingEvidence\(handle, contractId, reviewId, fileVersionId\)/);
  assert.match(disputeRoute, /requestHasValidCsrf/);
  assert.match(history, /item\.warningIssued \? copy\.warning : copy\.ruleUnavailable/);
  assert.match(page, /SiteContractorDrawingHistory locale=\{locale\}/);
  assert.match(locale, /warning: "Warning \{number\} of 2/);
  assert.match(locale, /تحذير الرفض رقم \{number\} من 2/);
  assert.match(locale, /disputeSession: "Your session token is missing or invalid/);
  assert.match(locale, /disputeSession: "رمز الجلسة مفقود أو غير صالح/);
  assert.match(locale, /No signed penalty rule is configured/);
});
