import {
  acknowledgeTenderAddendum,
  answerSiteRfi,
  answerTenderClarification,
  assignSiteRfi,
  certifyPaymentIpcClaimQuantity,
  checkInTenderOpening,
  configureTenderOpening,
  createContractSiteHandover,
  createTenderTechnicalRecommendation,
  decideTenderTechnicalRecommendation,
  downloadDailyProgressReportPhoto,
  downloadGradeCCorrectionEvidence,
  downloadGradeDSiteNcrResponseEvidence,
  downloadIssuedTenderDocument,
  downloadSiteInspectionEvidence,
  downloadSiteRfiAttachment,
  evaluateTenderPrequalification,
  gradeSiteInspection,
  loadActiveTenderWorkFields,
  loadCompanySubscription,
  loadContractFieldDocuments,
  loadContractSiteHandover,
  loadContractSiteHandoverEligibleSigners,
  loadCurrentCustomer,
  loadIssuedTenderDocuments,
  loadMySealedTenderBid,
  loadMySiteInspectionRequests,
  loadMyTenderEvaluations,
  loadMyTenderOpenings,
  loadMyTenderRegistrations,
  loadPaymentIpcClaimOptions,
  loadPendingQsIpcClaims,
  loadPermittedProjects,
  loadProjectContracts,
  loadProjectDesignComment,
  loadProjectDesignComments,
  loadProjectDesignDrawingRevisions,
  loadProjectDesignDrawings,
  loadProjectDesignEligibleReviewers,
  loadProjectDesignReceiptInbox,
  loadProjectDesignReviewQueue,
  loadProjectDesignTenderReadiness,
  loadProjectDetails,
  loadProjectDocuments,
  loadSiteDailyProgressReports,
  loadSiteInspection,
  loadSiteInspectionSubmissionOptions,
  loadSiteMeetingMinutesHistory,
  loadSiteNotifications,
  loadSiteRfiHistory,
  loadSiteRfiResponseOptions,
  loadSiteRfiRoutingOptions,
  loadSiteRfiSubmissionOptions,
  loadTenderAddendumWorkspace,
  loadTenderClarifications,
  loadTenderCommitteeClarifications,
  loadTenderEvaluationQueue,
  loadTenderOpeningWorkspace,
  loadTenderOpportunities,
  loadTenderPrequalification,
  loadTenderSetupCriteriaVersions,
  loadTenderSetupWorkFields,
  loadTenderTechnicalRecommendation,
  loadTenderTechnicalReview,
  markAllSiteNotificationsRead,
  markSiteNotificationRead,
  publishTenderAddendum,
  publishTenderPackage,
  recordTenderTechnicalAssessment,
  registerTenderInterest,
  respondToGradeDSiteNcr,
  resubmitSiteCorrection,
  retryDesignRevisionEvidenceAttach,
  reviewGradeDSiteNcr,
  reviseContractSiteHandover,
  reviseDailyProgressReport,
  signContractSiteHandover,
  submitDailyProgressReport,
  submitDesignCommentCommand,
  submitDesignDisciplineFreeze,
  submitDesignDisciplineUnfreeze,
  submitDesignRevisionDecision,
  submitDesignRevisionEvidence,
  submitDesignTransmittalReceipt,
  submitPaymentIpcClaim,
  submitSealedTenderBid,
  submitSiteInspection,
  submitSiteRfiQuestion,
  submitTenderClarification,
  submitTenderCommitteeClarificationResponse,
  submitTenderPrequalification,
  submitTenderSetupCommand,
  updateSiteNotificationPreferences,
  uploadContractSiteHandoverAttachment,
  uploadDailyProgressReportPhoto,
  uploadGradeDSiteNcrResponseEvidence,
  uploadProjectDocument,
  uploadSealedTenderBidEvidence,
  uploadSiteInspectionEvidence,
  uploadSiteInspectionPhoto,
  uploadSiteRfiAnswerAttachment,
  uploadSiteRfiQuestionAttachment,
  uploadTenderPrequalificationEvidence,
} from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const session = (overrides = {}) => ({
  access_token: "server-access-token",
  refresh_token: "server-refresh-token",
  access_token_id: "token-id",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
  refresh_token_expires_at: null,
  expires_in: 300,
  ...overrides,
});

const projectsResponse = (status, body) => new Response(JSON.stringify(body), { status });
const nextCursor = `c1_${Buffer.from(JSON.stringify({ v: 1 })).toString("base64url")}.${"0".repeat(64)}`;
const tenderId = "00000000-0000-4000-8000-000000000101";
const fileVersionId = "00000000-0000-4000-8000-000000000102";

test("preserves the committed daily-report revision reference for dashboard history", async () => {
  const input = {
    contractId: "00000000-0000-4000-8000-000000000511",
    sourceReportId: "00000000-0000-4000-8000-000000000512",
    reportId: "00000000-0000-4000-8000-000000000513",
    commandId: "00000000-0000-4000-8000-000000000514",
    reportDate: "2026-10-27",
    weather: "Clear and dry",
    labourCount: 12,
    equipment: [],
    completedActivities: [],
    ongoingActivities: [],
    issues: [],
    delays: [],
    photoFileVersionIds: [],
    correctionReason: "Corrected labour count.",
  };
  const result = await reviseDailyProgressReport(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDailyReportRevision: async (token, value) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(value, input);
        return projectsResponse(201, { data: { record_ref: { recordId: input.reportId, businessVersion: 2 } } });
      },
    },
    input,
  );
  assert.deepEqual(result, { status: "committed", recordRef: { recordId: input.reportId, businessVersion: 2 } });
});

test("loads only safe, issued daily-report summaries for the selected contract", async () => {
  const contractId = "00000000-0000-4000-8000-000000000521";
  const reportId = "00000000-0000-4000-8000-000000000522";
  let requestedContract = "";
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestDailyReports: async (token, id) => {
      assert.equal(token, "server-access-token");
      requestedContract = id;
      return projectsResponse(200, {
        data: {
          items: [
            {
              ref: { recordType: "daily-report", recordId: reportId, businessVersion: 2 },
              reportDate: "2026-10-30",
              state: "issued",
              submittedAt: "2026-10-30T15:00:00.000Z",
              content: { privateNotes: "must not cross the BFF" },
            },
          ],
        },
      });
    },
  };

  assert.deepEqual(await loadSiteDailyProgressReports("opaque-session", dependencies, contractId), {
    status: "ready",
    items: [
      {
        ref: { recordType: "daily-report", recordId: reportId, businessVersion: 2 },
        reportDate: "2026-10-30",
        state: "issued",
        submittedAt: "2026-10-30T15:00:00.000Z",
      },
    ],
  });
  assert.equal(requestedContract, contractId);
  assert.deepEqual(await loadSiteDailyProgressReports("opaque-session", dependencies, "bad-id"), {
    status: "inaccessible",
  });
});

test("loads only validated open meeting-action summaries for a contract", async () => {
  const contractId = "00000000-0000-4000-8000-000000000531";
  const meetingId = "00000000-0000-4000-8000-000000000532";
  const actionId = "00000000-0000-4000-8000-000000000533";
  const response = (openActions) =>
    projectsResponse(200, {
      data: {
        items: [
          {
            ref: { recordType: "site-meeting-minutes", recordId: meetingId, businessVersion: 1 },
            contractId,
            meetingType: "weekly-coordination",
            meetingDate: "2026-10-30",
            issuedAt: "2026-10-30T12:00:00.000Z",
            supersedesMinutesRef: null,
            openActions,
            agenda: "strip this field",
          },
        ],
      },
    });
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteMeetingMinutesHistory: async () =>
      response([
        {
          ref: { recordType: "site-meeting-action", recordId: actionId, businessVersion: 1 },
          title: "Submit revised schedule",
          ownerAccountId: "00000000-0000-4000-8000-000000000534",
          dueDate: "2026-11-02",
          state: "open",
          internalPin: "strip this field",
        },
      ]),
  };

  assert.deepEqual(await loadSiteMeetingMinutesHistory("opaque-session", dependencies, { contractId }), {
    status: "ready",
    items: [
      {
        ref: { recordType: "site-meeting-minutes", recordId: meetingId, businessVersion: 1 },
        contractId,
        meetingType: "weekly-coordination",
        meetingDate: "2026-10-30",
        issuedAt: "2026-10-30T12:00:00.000Z",
        openActions: [
          {
            ref: { recordType: "site-meeting-action", recordId: actionId, businessVersion: 1 },
            title: "Submit revised schedule",
            ownerAccountId: "00000000-0000-4000-8000-000000000534",
            dueDate: "2026-11-02",
            state: "open",
          },
        ],
        supersedesMinutesRef: null,
      },
    ],
  });
  dependencies.requestSiteMeetingMinutesHistory = async () =>
    response([{ ref: { recordType: "site-meeting-action", recordId: actionId } }]);
  assert.deepEqual(await loadSiteMeetingMinutesHistory("opaque-session", dependencies, { contractId }), {
    status: "unavailable",
  });
});

test("uploads a correction photograph only for a positive explicit daily-report business version", async () => {
  const input = {
    contractId: "00000000-0000-4000-8000-000000000515",
    reportId: "00000000-0000-4000-8000-000000000516",
    commandId: "00000000-0000-4000-8000-000000000517",
    businessVersion: 2,
    file: new File(["correction-photo"], "correction.jpg", { type: "image/jpeg" }),
  };
  let requested = 0;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestDailyReportPhoto: async (token, value) => {
      requested += 1;
      assert.equal(token, "server-access-token");
      assert.deepEqual(value, input);
      return projectsResponse(201, { data: { file_version_id: "00000000-0000-4000-8000-000000000518" } });
    },
  };

  assert.deepEqual(await uploadDailyProgressReportPhoto("opaque-session", dependencies, input), {
    status: "uploaded",
    fileVersionId: "00000000-0000-4000-8000-000000000518",
  });
  assert.deepEqual(
    await uploadDailyProgressReportPhoto("opaque-session", dependencies, { ...input, businessVersion: 0 }),
    {
      status: "invalid",
    },
  );
  assert.equal(requested, 1);
});

test("forwards incomplete daily reports so the API can retain a draft and identify missing facts", async () => {
  const input = {
    contractId: "00000000-0000-4000-8000-000000000501",
    reportId: "00000000-0000-4000-8000-000000000502",
    commandId: "00000000-0000-4000-8000-000000000503",
    reportDate: "2026-10-27",
    weather: "",
    labourCount: null,
    equipment: [],
    completedActivities: [],
    ongoingActivities: [],
    issues: [],
    delays: [],
    photoFileVersionIds: [],
  };
  let submitted;
  const result = await submitDailyProgressReport(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDailyReportSubmit: async (token, value) => {
        submitted = { token, value };
        return projectsResponse(422, { error: { missing: ["weather", "labourCount"] } });
      },
    },
    input,
  );
  assert.deepEqual(result, { status: "incomplete", missing: ["weather", "labourCount"] });
  assert.equal(submitted.token, "server-access-token");
  assert.deepEqual(submitted.value, input);
});

test("resubmits correction work with only the documented opaque references", async () => {
  const inspectionId = "00000000-0000-4000-8000-000000000401";
  const contractId = "00000000-0000-4000-8000-000000000402";
  const commandId = "00000000-0000-4000-8000-000000000403";
  const evidenceFileVersionId = "00000000-0000-4000-8000-000000000404";
  let submitted;
  const result = await resubmitSiteCorrection(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteCorrectionResubmission: async (token, input) => {
        submitted = { token, input };
        return projectsResponse(201, { data: { outcome: "committed" } });
      },
    },
    { contractId, inspectionId, commandId, businessVersion: 3, evidenceFileVersionIds: [evidenceFileVersionId] },
  );
  assert.deepEqual(result, { status: "committed" });
  assert.deepEqual(submitted, {
    token: "server-access-token",
    input: { contractId, inspectionId, commandId, businessVersion: 3, evidenceFileVersionIds: [evidenceFileVersionId] },
  });
});

test("field-document reads expose only validated exact revision and file references", async () => {
  const contractId = "00000000-0000-4000-8000-000000000421";
  const result = await loadContractFieldDocuments(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestFieldDocuments: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return projectsResponse(200, {
          programme_status: "PendingApproval",
          data: [
            {
              discipline: "structural",
              shop_revision: {
                record_type: "shop-drawing",
                record_id: "00000000-0000-4000-8000-000000000422",
                business_version: 2,
              },
              design_revision: {
                record_type: "design.drawing-revision",
                record_id: "00000000-0000-4000-8000-000000000423",
                business_version: 4,
              },
              design_revision_id: "00000000-0000-4000-8000-000000000423",
              file_version_id: "00000000-0000-4000-8000-000000000424",
              field_eligible: true,
              authority: "must-not-escape",
            },
          ],
        });
      },
    },
    contractId,
  );

  assert.deepEqual(result, {
    status: "ready",
    programmeStatus: "PendingApproval",
    documents: [
      {
        discipline: "structural",
        shopDrawingId: "00000000-0000-4000-8000-000000000422",
        shopDrawingBusinessVersion: 2,
        designRevisionId: "00000000-0000-4000-8000-000000000423",
        designRevisionBusinessVersion: 4,
        fileVersionId: "00000000-0000-4000-8000-000000000424",
      },
    ],
  });
});

test("rejects malformed correction resubmission and maps revoked or stale server results", async () => {
  const valid = {
    contractId: "00000000-0000-4000-8000-000000000412",
    inspectionId: "00000000-0000-4000-8000-000000000413",
    commandId: "00000000-0000-4000-8000-000000000414",
    businessVersion: 2,
    evidenceFileVersionIds: ["00000000-0000-4000-8000-000000000415"],
  };
  let calls = 0;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteCorrectionResubmission: async () => {
      calls += 1;
      return projectsResponse(409, { error: { code: "VERSION_CONFLICT" } });
    },
  };
  assert.deepEqual(
    await resubmitSiteCorrection("opaque-session", dependencies, { ...valid, evidenceFileVersionIds: [] }),
    { status: "invalid" },
  );
  assert.equal(calls, 0);
  assert.deepEqual(await resubmitSiteCorrection("opaque-session", dependencies, valid), { status: "conflict" });
  assert.deepEqual(
    await resubmitSiteCorrection(
      "opaque-session",
      { ...dependencies, requestSiteCorrectionResubmission: async () => projectsResponse(401, {}) },
      valid,
    ),
    { status: "unauthenticated" },
  );
});

test("uploads a claimed inspection photo with only opaque server-owned result fields", async () => {
  const inspectionId = "00000000-0000-4000-8000-000000000301";
  const commandId = "00000000-0000-4000-8000-000000000302";
  const uploadedFileVersionId = "00000000-0000-4000-8000-000000000303";
  const file = new File(["photo"], "inspection.jpg", { type: "image/jpeg" });
  let submitted;

  const result = await uploadSiteInspectionPhoto(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteInspectionPhoto: async (token, input) => {
        submitted = { token, input };
        return projectsResponse(201, {
          data: {
            file_version_id: uploadedFileVersionId,
            filename: "inspection.jpg",
            media_type: "image/jpeg",
            project_id: "must-not-escape",
            uploader_actor_id: "must-not-escape",
            owner_version: "must-not-escape",
            storage_key: "must-not-escape",
          },
        });
      },
    },
    { inspectionId, commandId, file },
  );

  assert.equal(submitted.token, "server-access-token");
  assert.deepEqual(submitted.input, { inspectionId, commandId, file });
  assert.deepEqual(result, { status: "uploaded", fileVersionId: uploadedFileVersionId });
  assert.equal(JSON.stringify(result).includes("must-not-escape"), false);
});

test("Site inspection adapters reject malformed payloads and surface auth, revocation, and safe scope outcomes", async () => {
  const inspectionId = "00000000-0000-4000-8000-000000000311";
  const contractId = "00000000-0000-4000-8000-000000000312";
  const projectId = "00000000-0000-4000-8000-000000000313";
  const drawingId = "00000000-0000-4000-8000-000000000314";
  const commandId = "00000000-0000-4000-8000-000000000315";

  assert.deepEqual(
    await uploadSiteInspectionPhoto("opaque-session", {}, { inspectionId, commandId, file: new File([], "", {}) }),
    { status: "invalid" },
  );
  assert.deepEqual(
    await gradeSiteInspection(
      "opaque-session",
      {},
      {
        contractId,
        inspectionId,
        commandId,
        businessVersion: 1,
        drawingId,
        drawingBusinessVersion: 1,
        grade: "C",
        reason: "Reason",
        inspectionPhotoFileVersionIds: ["not-a-uuid"],
      },
    ),
    { status: "invalid" },
  );

  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteInspection: async () => projectsResponse(404, {}),
    requestSiteGrade: async () => projectsResponse(403, {}),
  };
  assert.deepEqual(await loadSiteInspection("opaque-session", dependencies, { projectId, contractId, inspectionId }), {
    status: "inaccessible",
  });
  assert.deepEqual(
    await gradeSiteInspection("opaque-session", dependencies, {
      contractId,
      inspectionId,
      commandId,
      businessVersion: 1,
      drawingId,
      drawingBusinessVersion: 1,
      grade: "D",
      reason: "Reason",
      inspectionPhotoFileVersionIds: ["00000000-0000-4000-8000-000000000316"],
    }),
    { status: "denied" },
  );

  assert.deepEqual(
    await gradeSiteInspection("opaque-session", dependencies, {
      contractId,
      inspectionId,
      commandId,
      businessVersion: 1,
      drawingId,
      drawingBusinessVersion: 1,
      grade: "A",
      verifiedQuantity: "10.250000001",
      inspectionPhotoFileVersionIds: ["00000000-0000-4000-8000-000000000316"],
    }),
    { status: "denied" },
  );
  assert.deepEqual(
    await gradeSiteInspection("opaque-session", dependencies, {
      contractId,
      inspectionId,
      commandId,
      businessVersion: 1,
      drawingId,
      drawingBusinessVersion: 1,
      grade: "B",
      verifiedQuantity: "1.0000000001",
      reason: "Open condition",
      inspectionPhotoFileVersionIds: ["00000000-0000-4000-8000-000000000316"],
    }),
    { status: "invalid" },
  );

  let refreshed = false;
  const revoked = await loadSiteInspection(
    "opaque-session",
    {
      getSessionCredentials: async () => session({ access_token_expires_at: "2000-01-01T00:00:00.000Z" }),
      refreshTokens: async () => {
        refreshed = true;
        return { access_token: "refreshed", refresh_token: "rotated", expires_in: 300 };
      },
      rotateSession: async () => true,
      requestSiteInspection: async () => projectsResponse(401, {}),
      now: () => Date.parse("2030-01-01T00:00:00.000Z"),
    },
    { projectId, contractId, inspectionId },
  );
  assert.equal(refreshed, true);
  assert.deepEqual(revoked, { status: "unauthenticated" });
});

test("Site inspection detail strips authority fields and fails closed on malformed upstream data", async () => {
  const inspectionId = "00000000-0000-4000-8000-000000000321";
  const contractId = "00000000-0000-4000-8000-000000000322";
  const projectId = "00000000-0000-4000-8000-000000000323";
  const answerId = "00000000-0000-4000-8000-000000000328";
  const response = {
    data: {
      ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 2 },
      scope: { projectId, contractId, companyId: "must-not-escape" },
      workItemId: "00000000-0000-4000-8000-000000000324",
      locationGrid: "A-1",
      activity: "Concrete pour",
      inspectionType: "standard",
      discipline: "Structural",
      state: "claimed",
      submittedAt: "2030-01-01T08:00:00.000Z",
      dueAt: null,
      drawingRef: { recordType: "shop-drawing", recordId: "00000000-0000-4000-8000-000000000325", businessVersion: 1 },
      linkedNcrRef: { recordType: "ncr", recordId: "00000000-0000-4000-8000-000000000327", businessVersion: 1 },
      linkedRfiAnswerRef: { recordType: "site-rfi-answer", recordId: answerId, businessVersion: 2 },
      evidenceFileVersionIds: ["00000000-0000-4000-8000-000000000326"],
      correctionHistory: [
        {
          ref: {
            recordType: "inspection-request",
            recordId: "00000000-0000-4000-8000-000000000320",
            businessVersion: 3,
          },
          predecessorRef: null,
          state: "correction-required",
          gradeCDecision: {
            ref: {
              recordType: "inspection-grade",
              recordId: "00000000-0000-4000-8000-000000000319",
              businessVersion: 1,
            },
            reason: "Correct the column reinforcement.",
            evidenceFileVersionIds: ["00000000-0000-4000-8000-000000000326"],
          },
          gradeABOutcome: null,
          gradeDDecision: null,
        },
        {
          ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 2 },
          predecessorRef: {
            recordType: "inspection-request",
            recordId: "00000000-0000-4000-8000-000000000320",
            businessVersion: 3,
          },
          state: "accepted",
          gradeCDecision: null,
          gradeABOutcome: {
            ref: {
              recordType: "inspection-grade",
              recordId: "00000000-0000-4000-8000-000000000318",
              businessVersion: 1,
            },
            grade: "B",
            outcomeState: "accepted-with-conditions",
            conditionDescription: "Seal the edge before handover.",
            conditionStatus: "open",
            acceptedQuantity: {
              ref: {
                recordType: "accepted-quantity",
                recordId: "00000000-0000-4000-8000-000000000317",
                businessVersion: 1,
              },
              verifiedQuantity: "12.500",
              unit: "m3",
            },
          },
          gradeDDecision: null,
        },
      ],
      claim: { claimedAt: "2030-01-01T09:00:00Z", recordVersion: 1, actorId: "must-not-escape" },
      storageKey: "must-not-escape",
    },
  };
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteInspection: async () => projectsResponse(200, response),
  };
  const result = await loadSiteInspection("opaque-session", dependencies, { projectId, contractId, inspectionId });
  assert.equal(result.status, "ready");
  assert.deepEqual(result.inspection.linkedNcrRef, {
    recordId: "00000000-0000-4000-8000-000000000327",
    businessVersion: 1,
  });
  assert.deepEqual(result.inspection.linkedRfiAnswerRef, { recordId: answerId, businessVersion: 2 });
  assert.equal(result.inspection.correctionHistory[1].ref.recordId, inspectionId);
  assert.equal(result.inspection.correctionHistory[0].gradeCDecision.reason, "Correct the column reinforcement.");
  assert.equal(result.inspection.correctionHistory[1].gradeABOutcome.grade, "B");
  assert.equal(
    result.inspection.correctionHistory[1].gradeABOutcome.acceptedQuantity.ref.recordId,
    "00000000-0000-4000-8000-000000000317",
  );
  assert.equal(JSON.stringify(result).includes("must-not-escape"), false);

  const malformed = await loadSiteInspection(
    "opaque-session",
    {
      ...dependencies,
      requestSiteInspection: async () => projectsResponse(200, { data: { ...response.data, state: "invented" } }),
    },
    { projectId, contractId, inspectionId },
  );
  assert.deepEqual(malformed, { status: "unavailable" });

  const malformedChain = await loadSiteInspection(
    "opaque-session",
    {
      ...dependencies,
      requestSiteInspection: async () =>
        projectsResponse(200, {
          data: {
            ...response.data,
            correctionHistory: [
              {
                ...response.data.correctionHistory[0],
                ref: { ...response.data.correctionHistory[0].ref, recordId: "00000000-0000-4000-8000-000000000329" },
              },
            ],
          },
        }),
    },
    { projectId, contractId, inspectionId },
  );
  assert.deepEqual(malformedChain, { status: "unavailable" });
});

test("Site inspection detail preserves the exact signed quantity limit and Grade B condition without private metadata", async () => {
  const inspectionId = "00000000-0000-4000-8000-000000000328";
  const contractId = "00000000-0000-4000-8000-000000000329";
  const projectId = "00000000-0000-4000-8000-000000000330";
  const data = {
    ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 3 },
    scope: { projectId, contractId },
    workItemId: "00000000-0000-4000-8000-000000000324",
    locationGrid: "A-1",
    activity: "Concrete pour",
    inspectionType: "standard",
    discipline: "Structural",
    state: "accepted",
    submittedAt: "2030-01-01T08:00:00.000Z",
    dueAt: null,
    drawingRef: { recordType: "shop-drawing", recordId: "00000000-0000-4000-8000-000000000325", businessVersion: 1 },
    evidenceFileVersionIds: [],
    correctionHistory: [
      {
        ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 3 },
        predecessorRef: null,
        state: "accepted",
        gradeCDecision: null,
        gradeABOutcome: null,
        gradeDDecision: null,
      },
    ],
    quantityLimit: {
      contractedQuantity: "100.000000000",
      previouslyAcceptedQuantity: "25.500000000",
      remainingQuantity: "74.500000000",
      unit: "m3",
      storageKey: "must-not-escape",
    },
    gradeOutcome: {
      ref: { recordType: "inspection-grade", recordId: "00000000-0000-4000-8000-000000000327", businessVersion: 1 },
      grade: "B",
      outcomeState: "accepted-with-conditions",
      conditionDescription: "Minor edge repair remains open",
      conditionStatus: "open",
      acceptedQuantity: {
        ref: { recordType: "accepted-quantity", recordId: "00000000-0000-4000-8000-000000000326", businessVersion: 1 },
        verifiedQuantity: "25.500000000",
        unit: "m3",
      },
    },
  };
  const result = await loadSiteInspection(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteInspection: async () => projectsResponse(200, { data }),
    },
    { projectId, contractId, inspectionId },
  );
  assert.equal(result.status, "ready");
  assert.equal(result.inspection.gradeOutcome.grade, "B");
  assert.equal(result.inspection.gradeOutcome.conditionStatus, "open");
  assert.equal(result.inspection.quantityLimit.contractedQuantity, "100.000000000");
  assert.equal(result.inspection.quantityLimit.remainingQuantity, "74.500000000");
  assert.equal(JSON.stringify(result).includes("must-not-escape"), false);

  const stale = structuredClone(data);
  delete stale.quantityLimit.remainingQuantity;
  const staleResult = await loadSiteInspection(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteInspection: async () => projectsResponse(200, { data: stale }),
    },
    { projectId, contractId, inspectionId },
  );
  assert.deepEqual(staleResult, { status: "unavailable" });
});

test("Site inspection detail exposes Grade D response capability only from validated exact refs", async () => {
  const inspectionId = "00000000-0000-4000-8000-000000000331";
  const contractId = "00000000-0000-4000-8000-000000000332";
  const projectId = "00000000-0000-4000-8000-000000000333";
  const ncrId = "00000000-0000-4000-8000-000000000334";
  const responseId = "00000000-0000-4000-8000-000000000335";
  const data = {
    ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 1 },
    scope: { projectId, contractId },
    workItemId: "00000000-0000-4000-8000-000000000336",
    locationGrid: "A-1",
    activity: "Concrete pour",
    inspectionType: "standard",
    discipline: "Structural",
    state: "rejected",
    submittedAt: "2030-01-01T08:00:00.000Z",
    dueAt: null,
    drawingRef: { recordType: "shop-drawing", recordId: "00000000-0000-4000-8000-000000000337", businessVersion: 1 },
    evidenceFileVersionIds: [],
    correctionHistory: [
      {
        ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 1 },
        predecessorRef: null,
        state: "rejected",
        gradeCDecision: null,
        gradeABOutcome: null,
        gradeDDecision: {
          ref: { recordType: "inspection-grade", recordId: "00000000-0000-4000-8000-000000000339", businessVersion: 1 },
          reason: "Failed inspection requires an NCR.",
          evidenceFileVersionIds: ["00000000-0000-4000-8000-000000000338"],
          linkedNcrRef: { recordType: "ncr", recordId: ncrId, businessVersion: 1 },
        },
      },
    ],
    ncr: {
      ref: { recordType: "ncr", recordId: ncrId, businessVersion: 1 },
      reason: "Failed inspection",
      issuedAt: "2030-01-01T09:00:00Z",
      photoFileVersionIds: [],
      canRespond: false,
      responseRef: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
      responseEvidenceFileVersionIds: ["00000000-0000-4000-8000-000000000338"],
      nextResponseBusinessVersion: null,
      canReview: true,
      canClose: false,
      state: "open",
      redoInspectionRef: null,
      acceptedQuantityRef: null,
      latestDecision: null,
      companyId: "must-not-escape",
    },
  };
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteInspection: async () => projectsResponse(200, { data }),
  };
  const loaded = await loadSiteInspection("opaque-session", dependencies, { projectId, contractId, inspectionId });
  assert.equal(loaded.status, "ready");
  assert.deepEqual(loaded.inspection.ncr.ref, { recordId: ncrId, businessVersion: 1 });
  assert.equal(loaded.inspection.ncr.canRespond, false);
  assert.deepEqual(loaded.inspection.correctionHistory[0].gradeDDecision.linkedNcrRef, {
    recordId: ncrId,
    businessVersion: 1,
  });
  assert.deepEqual(loaded.inspection.ncr.responseRef, { recordId: responseId, businessVersion: 1 });
  assert.deepEqual(loaded.inspection.ncr.responseEvidenceFileVersionIds, ["00000000-0000-4000-8000-000000000338"]);
  assert.equal(JSON.stringify(loaded).includes("must-not-escape"), false);

  const closedNcrData = structuredClone(data);
  closedNcrData.ncr.state = "closed";
  closedNcrData.ncr.latestDecision = {
    ref: { recordType: "ncr-decision", recordId: "00000000-0000-4000-8000-000000000339", businessVersion: 1 },
    responseRef: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 },
    decision: "closed",
    reason: "Accepted Grade A reinspection completed.",
    furtherInstructions: null,
    redoInspectionRef: {
      recordType: "inspection-request",
      recordId: "00000000-0000-4000-8000-000000000340",
      businessVersion: 3,
    },
  };
  closedNcrData.ncr.redoInspectionRef = closedNcrData.ncr.latestDecision.redoInspectionRef;
  closedNcrData.ncr.acceptedQuantityRef = {
    recordType: "accepted-quantity",
    recordId: "00000000-0000-4000-8000-000000000341",
    businessVersion: 1,
  };
  const closedProjection = await loadSiteInspection(
    "opaque-session",
    {
      ...dependencies,
      requestSiteInspection: async () => projectsResponse(200, { data: closedNcrData }),
    },
    { projectId, contractId, inspectionId },
  );
  assert.equal(closedProjection.status, "ready");
  assert.equal(closedProjection.inspection.ncr.state, "closed");
  assert.equal(closedProjection.inspection.ncr.latestDecision.decision, "closed");
  assert.deepEqual(closedProjection.inspection.ncr.acceptedQuantityRef, {
    recordId: "00000000-0000-4000-8000-000000000341",
    businessVersion: 1,
  });

  const malformed = await loadSiteInspection(
    "opaque-session",
    {
      ...dependencies,
      requestSiteInspection: async () =>
        projectsResponse(200, { data: { ...data, ncr: { ...data.ncr, canRespond: "yes" } } }),
    },
    { projectId, contractId, inspectionId },
  );
  assert.deepEqual(malformed, { status: "unavailable" });
});

test("inspection evidence download requires exact IDs and a private attachment response", async () => {
  const ids = [
    "00000000-0000-4000-8000-000000000341",
    "00000000-0000-4000-8000-000000000342",
    "00000000-0000-4000-8000-000000000343",
  ];
  let requested;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteInspectionEvidence: async (token, ...args) => {
      requested = { token, args };
      return new Response("private bytes", {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": 'attachment; filename="evidence.jpg"',
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    },
  };
  const result = await downloadSiteInspectionEvidence("opaque-session", dependencies, ...ids);
  assert.equal(result.status, "ready");
  assert.deepEqual(requested, { token: "server-access-token", args: ids });
  assert.equal(await result.response.text(), "private bytes");
  const invalid = await downloadSiteInspectionEvidence(
    "opaque-session",
    dependencies,
    ...ids.slice(0, 2),
    "not-a-uuid",
  );
  assert.deepEqual(invalid, { status: "inaccessible" });
});

test("daily report photo download requires exact IDs and private attachment headers", async () => {
  const ids = [
    "00000000-0000-4000-8000-000000000361",
    "00000000-0000-4000-8000-000000000362",
    "00000000-0000-4000-8000-000000000363",
  ];
  let requested;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestDailyProgressReportPhoto: async (token, ...args) => {
      requested = { token, args };
      return new Response("private report photo", {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": 'attachment; filename="site-photo.jpg"',
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    },
  };
  const result = await downloadDailyProgressReportPhoto("opaque-session", dependencies, ...ids);
  assert.equal(result.status, "ready");
  assert.deepEqual(requested, { token: "server-access-token", args: ids });
  assert.equal(await result.response.text(), "private report photo");
  const invalid = await downloadDailyProgressReportPhoto("opaque-session", dependencies, ...ids.slice(0, 2), "bad");
  assert.deepEqual(invalid, { status: "inaccessible" });
  const unsafe = await downloadDailyProgressReportPhoto(
    "opaque-session",
    {
      ...dependencies,
      requestDailyProgressReportPhoto: async () => new Response("unsafe", { status: 200 }),
    },
    ...ids,
  );
  assert.deepEqual(unsafe, { status: "unavailable" });
});

test("Site notification inbox validates the current account projection and acknowledges one exact item", async () => {
  const contractId = "00000000-0000-4000-8000-000000000371";
  const notificationId = "00000000-0000-4000-8000-000000000372";
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteNotifications: async (token, contract) => {
      assert.equal(token, "server-access-token");
      assert.equal(contract, contractId);
      return projectsResponse(200, {
        data: {
          unreadCount: 1,
          mutedCategories: [],
          items: [
            {
              id: notificationId,
              category: "assigned",
              title: "Review an RFI",
              targetPath:
                "/dashboard/site?projectId=00000000-0000-4000-8000-000000000373&contractId=00000000-0000-4000-8000-000000000371#site-rfi-response-00000000-0000-4000-8000-000000000374",
              readAt: null,
              occurredAt: "2026-11-01T10:00:00.000Z",
            },
          ],
        },
      });
    },
    requestMarkSiteNotificationRead: async (token, contract, notification) => {
      assert.equal(token, "server-access-token");
      assert.equal(contract, contractId);
      assert.equal(notification, notificationId);
      return projectsResponse(200, { data: { status: "read" } });
    },
  };
  const inbox = await loadSiteNotifications("opaque-session", dependencies, contractId);
  assert.equal(inbox.status, "ready");
  assert.equal(inbox.unreadCount, 1);
  assert.equal(inbox.items[0].id, notificationId);
  assert.deepEqual(await markSiteNotificationRead("opaque-session", dependencies, contractId, notificationId), {
    status: "ready",
  });
  assert.deepEqual(await loadSiteNotifications("opaque-session", dependencies, "invalid"), { status: "inaccessible" });
});

test("Site notification controls require one exact contract and preserve category mute choices", async () => {
  const contractId = "00000000-0000-4000-8000-000000000371";
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestMarkAllSiteNotificationsRead: async (token, contract) => {
      assert.equal(token, "server-access-token");
      assert.equal(contract, contractId);
      return projectsResponse(200, { data: { status: "read", changedCount: 2 } });
    },
    requestUpdateSiteNotificationPreferences: async (token, contract, categories) => {
      assert.equal(token, "server-access-token");
      assert.equal(contract, contractId);
      assert.deepEqual(categories, ["overdue", "returned"]);
      return projectsResponse(200, { data: { mutedCategories: ["overdue", "returned"] } });
    },
  };
  assert.deepEqual(await markAllSiteNotificationsRead("opaque-session", dependencies, contractId), {
    status: "ready",
    changedCount: 2,
  });
  assert.deepEqual(
    await updateSiteNotificationPreferences("opaque-session", dependencies, contractId, ["overdue", "returned"]),
    { status: "ready", mutedCategories: ["overdue", "returned"] },
  );
  assert.deepEqual(await updateSiteNotificationPreferences("opaque-session", dependencies, contractId, ["bad"]), {
    status: "inaccessible",
  });
});

test("Site notification stream refreshes expired credentials before connecting", async () => {
  const { openSiteNotificationStream } = await import("../src/server/auth/dashboard-data.mjs");
  const events = [];
  const result = await openSiteNotificationStream(
    "opaque-session",
    {
      getSessionCredentials: async () => session({ access_token_expires_at: "2029-01-01T00:00:10.000Z" }),
      refreshTokens: async (token) => {
        events.push(["refresh", token]);
        return { access_token: "fresh-access-token", refresh_token: "fresh-refresh-token", expires_in: 300 };
      },
      rotateSession: async (handle, expected, tokens) => {
        events.push(["rotate", handle, expected, tokens.access_token]);
        return true;
      },
      requestSiteNotificationStream: async (token, contract) => {
        events.push(["stream", token, contract]);
        return new Response("event: inbox\\ndata: {}\\n\\n", { status: token === "fresh-access-token" ? 200 : 401 });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    "00000000-0000-4000-8000-000000000900",
  );

  assert.equal(result.status, "response");
  assert.deepEqual(events, [
    ["refresh", "server-refresh-token"],
    ["rotate", "opaque-session", "server-refresh-token", "fresh-access-token"],
    ["stream", "fresh-access-token", "00000000-0000-4000-8000-000000000900"],
  ]);
  assert.equal(await result.response.text(), "event: inbox\\ndata: {}\\n\\n");
});

test("Site notification stream retries once when the API rejects the current token", async () => {
  const { openSiteNotificationStream } = await import("../src/server/auth/dashboard-data.mjs");
  const tokens = [];
  const result = await openSiteNotificationStream(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => ({
        access_token: "retry-access-token",
        refresh_token: "retry-refresh-token",
        expires_in: 300,
      }),
      rotateSession: async () => true,
      requestSiteNotificationStream: async (token) => {
        tokens.push(token);
        return new Response("event: inbox\\ndata: {}\\n\\n", { status: token === "server-access-token" ? 401 : 200 });
      },
    },
    "00000000-0000-4000-8000-000000000900",
  );

  assert.equal(result.status, "response");
  assert.deepEqual(tokens, ["server-access-token", "retry-access-token"]);
  assert.equal(await result.response.text(), "event: inbox\\ndata: {}\\n\\n");
});

test("Grade C correction evidence download is bound to its parent and exact private file version", async () => {
  const ids = [
    "00000000-0000-4000-8000-000000000351",
    "00000000-0000-4000-8000-000000000352",
    "00000000-0000-4000-8000-000000000353",
    "00000000-0000-4000-8000-000000000354",
  ];
  let requested;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestGradeCCorrectionEvidence: async (token, ...args) => {
      requested = { token, args };
      return new Response("correction bytes", {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": 'attachment; filename="correction.jpg"',
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    },
  };
  const result = await downloadGradeCCorrectionEvidence("opaque-session", dependencies, ...ids);
  assert.equal(result.status, "ready");
  assert.deepEqual(requested, { token: "server-access-token", args: ids });
  assert.equal(await result.response.text(), "correction bytes");
  const invalid = await downloadGradeCCorrectionEvidence(
    "opaque-session",
    dependencies,
    ...ids.slice(0, 3),
    "not-a-uuid",
  );
  assert.deepEqual(invalid, { status: "inaccessible" });
});

test("Contractor inspection history is session-bound and accepts only exact scoped request projections", async () => {
  const contractId = "00000000-0000-4000-8000-000000000361";
  const projectId = "00000000-0000-4000-8000-000000000362";
  const inspectionId = "00000000-0000-4000-8000-000000000363";
  const drawingId = "00000000-0000-4000-8000-000000000364";
  let requested;
  const projection = {
    ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 2 },
    scope: { projectId, contractId },
    workItemId: "00000000-0000-4000-8000-000000000365",
    locationGrid: "A1",
    activity: "Completed concrete work",
    inspectionType: "standard",
    discipline: "Structural",
    state: "submitted",
    submittedAt: "2026-10-27T08:00:00.000Z",
    dueAt: null,
    drawingRef: { recordType: "shop-drawing", recordId: drawingId, businessVersion: 3 },
    evidenceFileVersionIds: [],
    correctionHistory: [
      {
        ref: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 2 },
        predecessorRef: null,
        state: "submitted",
        gradeCDecision: null,
        gradeABOutcome: null,
        gradeDDecision: null,
      },
    ],
  };
  const result = await loadMySiteInspectionRequests(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestMySiteInspectionRequests: async (token, id) => {
        requested = { token, id };
        return Response.json({ data: { items: [projection] } });
      },
    },
    contractId,
  );
  assert.equal(result.status, "ready");
  assert.deepEqual(requested, { token: "server-access-token", id: contractId });
  assert.equal(result.items[0].ref.recordId, inspectionId);
  assert.equal(result.items[0].dueAt, null);

  const malformed = await loadMySiteInspectionRequests(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestMySiteInspectionRequests: async () =>
        Response.json({ data: { items: [{ ...projection, dueAt: "not-a-date" }] } }),
    },
    contractId,
  );
  assert.deepEqual(malformed, { status: "unavailable" });
});

test("Grade D NCR evidence download is pinned to an exact response and private server session", async () => {
  const ids = [
    "00000000-0000-4000-8000-000000000341",
    "00000000-0000-4000-8000-000000000342",
    "00000000-0000-4000-8000-000000000343",
    "00000000-0000-4000-8000-000000000344",
  ];
  let requested;
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestGradeDSiteNcrResponseEvidence: async (token, ...args) => {
      requested = { token, args };
      return new Response("private bytes", {
        status: 200,
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": 'attachment; filename="evidence.jpg"',
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    },
  };
  const result = await downloadGradeDSiteNcrResponseEvidence("opaque-session", dependencies, ...ids);
  assert.equal(result.status, "ready");
  assert.deepEqual(requested, { token: "server-access-token", args: ids });
  assert.equal(await result.response.text(), "private bytes");
  const invalid = await downloadGradeDSiteNcrResponseEvidence(
    "opaque-session",
    dependencies,
    ...ids.slice(0, 3),
    "not-a-uuid",
  );
  assert.deepEqual(invalid, { status: "inaccessible" });
});

test("Grade D NCR response adapters require exact IDs and keep uploads and commands on the server session", async () => {
  const contractId = "00000000-0000-4000-8000-000000000341";
  const ncrId = "00000000-0000-4000-8000-000000000342";
  const responseId = "00000000-0000-4000-8000-000000000343";
  const commandId = "00000000-0000-4000-8000-000000000344";
  const fileVersionId = "00000000-0000-4000-8000-000000000345";
  let uploadedInput;
  const uploadResult = await uploadGradeDSiteNcrResponseEvidence(
    "opaque-session",
    {
      getSessionCredentials: async (handle) => (handle === "opaque-session" ? session() : null),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestGradeDSiteNcrResponseEvidence: async (_token, input) => {
        uploadedInput = input;
        return projectsResponse(201, { data: { file_version_id: fileVersionId, storageKey: "must-not-escape" } });
      },
    },
    {
      contractId,
      ncrId,
      responseId,
      responseBusinessVersion: 1,
      commandId,
      file: new File(["image"], "photo.jpg", { type: "image/jpeg" }),
    },
  );
  assert.deepEqual(uploadResult, { status: "uploaded", fileVersionId });
  assert.equal(uploadedInput.responseId, responseId);
  assert.equal(JSON.stringify(uploadResult).includes("must-not-escape"), false);

  let responseInput;
  const responseResult = await respondToGradeDSiteNcr(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestRespondToGradeDSiteNcr: async (_token, input) => {
        responseInput = input;
        return projectsResponse(201, {
          data: { responseRef: { recordType: "ncr-response", recordId: responseId, businessVersion: 1 } },
        });
      },
    },
    {
      contractId,
      ncrId,
      commandId,
      businessVersion: 2,
      responseId,
      responseBusinessVersion: 1,
      actionTaken: "Repaired and checked the affected work.",
      completedAt: "2030-01-01T09:00:00+02:00",
      evidenceFileVersionIds: [fileVersionId],
    },
  );
  assert.deepEqual(responseResult, { status: "responded" });
  assert.equal(responseInput.businessVersion, 2);
  assert.deepEqual(responseInput.evidenceFileVersionIds, [fileVersionId]);

  let reviewInput;
  const reviewResult = await reviewGradeDSiteNcr(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestReviewGradeDSiteNcr: async (_token, input) => {
        reviewInput = input;
        return projectsResponse(201, {
          data: {
            decisionRef: {
              recordType: "ncr-decision",
              recordId: "00000000-0000-4000-8000-000000000346",
              businessVersion: 1,
            },
          },
        });
      },
    },
    {
      contractId,
      ncrId,
      commandId,
      businessVersion: 1,
      responseId,
      responseBusinessVersion: 2,
      decisionId: "00000000-0000-4000-8000-000000000346",
      decisionBusinessVersion: 1,
      decision: "further-instructions",
      reason: "One more correction is needed.",
      furtherInstructions: "Attach a new photo after finishing the repair.",
    },
  );
  assert.deepEqual(reviewResult, { status: "reviewed" });
  assert.equal(reviewInput.responseBusinessVersion, 2);
  assert.equal(reviewInput.decision, "further-instructions");
  assert.deepEqual(
    await reviewGradeDSiteNcr(
      "opaque-session",
      {
        getSessionCredentials: async () => session(),
        refreshTokens: async () => null,
        rotateSession: async () => false,
        requestReviewGradeDSiteNcr: async (_token, input) => {
          assert.equal(input.decision, "closed");
          assert.deepEqual(input.redoInspectionRef, {
            recordType: "inspection-request",
            recordId: "00000000-0000-4000-8000-000000000340",
            businessVersion: 3,
          });
          assert.equal(input.furtherInstructions, null);
          return projectsResponse(201, { data: { decisionRef: { recordType: "ncr-decision" } } });
        },
      },
      {
        contractId,
        ncrId,
        responseId,
        responseBusinessVersion: 2,
        commandId,
        businessVersion: 1,
        decisionId: "00000000-0000-4000-8000-000000000346",
        decisionBusinessVersion: 2,
        decision: "closed",
        reason: "The accepted linked reinspection passed.",
        furtherInstructions: null,
        redoInspectionRef: {
          recordType: "inspection-request",
          recordId: "00000000-0000-4000-8000-000000000340",
          businessVersion: 3,
        },
      },
    ),
    { status: "reviewed" },
  );
  assert.deepEqual(
    await reviewGradeDSiteNcr(
      "opaque-session",
      { getSessionCredentials: async () => session() },
      { contractId, ncrId, responseId, responseBusinessVersion: 2, decision: "closed" },
    ),
    { status: "invalid" },
  );
});

test("loads only current exact-contract handover signer IDs and labels through the server session", async () => {
  const contractId = "00000000-0000-4000-8000-000000000251";
  const result = await loadContractSiteHandoverEligibleSigners(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestEligibleSigners: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return projectsResponse(200, {
          data: {
            owner_project_managers: [
              { account_id: "00000000-0000-4000-8000-000000000252", label: "Owner PM", company_id: "must-not-escape" },
            ],
            contractor_site_managers: [
              {
                account_id: "00000000-0000-4000-8000-000000000253",
                label: "Contractor SM",
                permission_ids: ["must-not-escape"],
              },
            ],
          },
        });
      },
    },
    contractId,
  );

  assert.deepEqual(result, {
    status: "ready",
    signers: {
      ownerProjectManagers: [{ accountId: "00000000-0000-4000-8000-000000000252", label: "Owner PM" }],
      contractorSiteManagers: [{ accountId: "00000000-0000-4000-8000-000000000253", label: "Contractor SM" }],
    },
  });
});

test("creates a handover using exact contract versions and a stable command ID", async () => {
  const input = {
    contractId: "00000000-0000-4000-8000-000000000261",
    commandId: "00000000-0000-4000-8000-000000000262",
    expectedContractRecordVersion: 4,
    contractBusinessVersion: 2,
    inspectionDate: "2029-03-04",
    effectiveDate: "2029-03-05",
    siteConditions: "Access route inspected",
    constraints: "North-gate permit required",
    observations: "Utilities marked",
    designatedOwnerProjectManagerId: "00000000-0000-4000-8000-000000000263",
    designatedContractorSiteManagerId: "00000000-0000-4000-8000-000000000264",
  };
  let submitted;
  const result = await createContractSiteHandover(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestCreateContractSiteHandover: async (token, command) => {
        submitted = { token, command };
        return projectsResponse(201, {
          data: {
            result_id: "00000000-0000-4000-8000-000000000265",
            ref: {
              record_type: "site-handover",
              record_id: "00000000-0000-4000-8000-000000000266",
              business_version: 1,
            },
            state: "pending",
            missing_roles: ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"],
            site_activation: "Locked",
            programme_status: "PendingApproval",
            hidden: "must-not-escape",
          },
        });
      },
    },
    input,
  );

  assert.equal(submitted.token, "server-access-token");
  assert.deepEqual(submitted.command, input);
  assert.deepEqual(result, {
    status: "created",
    handoverId: "00000000-0000-4000-8000-000000000266",
    businessVersion: 1,
    siteActivation: "Locked",
  });
});

test("loads the exact current contract handover and only approved signature fields", async () => {
  const contractId = "00000000-0000-4000-8000-000000000201";
  const handoverId = "00000000-0000-4000-8000-000000000202";
  const result = await loadContractSiteHandover(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestContractSiteHandover: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return projectsResponse(200, {
          data: {
            contract_id: contractId,
            contract_state: "Active",
            contract_record_version: 2,
            programme_status: "PendingApproval",
            site_activation: "Locked",
            handover: {
              id: handoverId,
              business_version: 1,
              contract_business_version: 2,
              inspection_date: "2029-03-01",
              effective_date: "2029-03-02",
              site_conditions: "Access road prepared",
              constraints: "No night work",
              observations: "Utilities marked",
              designated_owner_project_manager_id: "00000000-0000-4000-8000-000000000203",
              designated_contractor_site_manager_id: "00000000-0000-4000-8000-000000000204",
              designated_resident_engineer_id: "00000000-0000-4000-8000-000000000205",
              signatures: [
                {
                  role_id: "owner-project-manager",
                  actor_customer_account_id: "00000000-0000-4000-8000-000000000203",
                  recorded_at: "2029-03-02T09:00:00Z",
                  private_note: "must not escape",
                },
              ],
              attachments: [
                {
                  file_version_id: fileVersionId,
                  filename: "site-condition-photo.txt",
                  media_type: "text/plain",
                  uploader_customer_account_id: "00000000-0000-4000-8000-000000000203",
                  recorded_at: "2029-03-02T08:00:00Z",
                  object_version_id: "must-not-escape",
                  checksum_sha256: "must-not-escape",
                },
              ],
              storage_key: "must-not-escape",
            },
          },
        });
      },
    },
    contractId,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.handover.businessVersion, 1);
  assert.equal(result.handover.signatures.length, 1);
  assert.deepEqual(result.handover.attachments, [
    {
      fileVersionId,
      filename: "site-condition-photo.txt",
      mediaType: "text/plain",
      uploaderCustomerAccountId: "00000000-0000-4000-8000-000000000203",
      recordedAt: "2029-03-02T08:00:00Z",
    },
  ]);
  assert.equal(JSON.stringify(result).includes("must-not-escape"), false);
});

test("uploads a current handover attachment through the server session and strips private storage metadata", async () => {
  const contractId = "00000000-0000-4000-8000-000000000221";
  const handoverId = "00000000-0000-4000-8000-000000000222";
  const commandId = "00000000-0000-4000-8000-000000000223";
  const file = new File(["handover attachment"], "condition.txt", { type: "text/plain" });
  let submitted;
  const result = await uploadContractSiteHandoverAttachment(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestUploadContractSiteHandoverAttachment: async (token, input) => {
        submitted = { token, input };
        return projectsResponse(201, {
          data: {
            file_version_id: fileVersionId,
            filename: "condition.txt",
            media_type: "text/plain",
            uploader_actor_id: "00000000-0000-4000-8000-000000000203",
            project_id: "00000000-0000-4000-8000-000000000204",
            server_recorded_at: "2029-03-02T08:00:00Z",
            object_version_id: "must-not-escape",
            checksum_sha256: "must-not-escape",
          },
        });
      },
    },
    { contractId, handoverId, commandId, file },
  );
  assert.equal(submitted.token, "server-access-token");
  assert.equal(submitted.input.contractId, contractId);
  assert.equal(submitted.input.handoverId, handoverId);
  assert.equal(submitted.input.commandId, commandId);
  assert.equal(submitted.input.file, file);
  assert.deepEqual(result, {
    status: "uploaded",
    attachment: {
      fileVersionId,
      filename: "condition.txt",
      mediaType: "text/plain",
      serverRecordedAt: "2029-03-02T08:00:00Z",
    },
  });
  assert.equal(JSON.stringify(result).includes("must-not-escape"), false);
});

test("signs only the exact current handover version through the server session", async () => {
  const contractId = "00000000-0000-4000-8000-000000000211";
  const handoverId = "00000000-0000-4000-8000-000000000212";
  let submitted;
  const result = await signContractSiteHandover(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSignContractSiteHandover: async (token, input) => {
        submitted = { token, input };
        return projectsResponse(201, {
          data: {
            result_id: "00000000-0000-4000-8000-000000000213",
            ref: { recordType: "site-handover", recordId: handoverId, businessVersion: 1 },
            state: "pending-signatures",
            missing_roles: ["contractor-site-manager", "execution-resident-engineer"],
            site_activation: "Locked",
            programme_status: "PendingApproval",
          },
        });
      },
    },
    {
      contractId,
      handoverId,
      commandId: "00000000-0000-4000-8000-000000000214",
      expectedHandoverVersion: 1,
    },
  );

  assert.equal(submitted.token, "server-access-token");
  assert.deepEqual(submitted.input, {
    contractId,
    handoverId,
    commandId: "00000000-0000-4000-8000-000000000214",
    expectedHandoverVersion: 1,
  });
  assert.deepEqual(result, {
    status: "signed",
    siteActivation: "Locked",
    missingRoles: ["contractor-site-manager", "execution-resident-engineer"],
    programmeStatus: "PendingApproval",
  });
});

test("revises the exact current handover through the server session and receives only the new version result", async () => {
  const input = {
    contractId: "00000000-0000-4000-8000-000000000231",
    handoverId: "00000000-0000-4000-8000-000000000232",
    commandId: "00000000-0000-4000-8000-000000000233",
    expectedContractRecordVersion: 6,
    contractBusinessVersion: 2,
    expectedHandoverVersion: 1,
    inspectionDate: "2029-03-04",
    effectiveDate: "2029-03-05",
    siteConditions: "Revised access route inspected",
    constraints: "Permit required at north gate",
    observations: "Additional utility marked",
  };
  let submitted;
  const result = await reviseContractSiteHandover(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestReviseContractSiteHandover: async (token, command) => {
        submitted = { token, command };
        return projectsResponse(201, {
          data: {
            result_id: input.handoverId,
            event_id: "00000000-0000-4000-8000-000000000234",
            ref: { record_type: "site-handover", record_id: input.handoverId, business_version: 2 },
            state: "pending",
            missing_roles: ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"],
            site_activation: "Locked",
            programme_status: "PendingApproval",
            financial_data: "must-not-escape",
          },
        });
      },
    },
    input,
  );
  assert.equal(submitted.token, "server-access-token");
  assert.deepEqual(submitted.command, input);
  assert.deepEqual(result, {
    status: "revised",
    businessVersion: 2,
    missingRoles: ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"],
    siteActivation: "Locked",
    programmeStatus: "PendingApproval",
  });
});

test("loads only exact issued Tender document references and excludes private evidence metadata", async () => {
  const result = await loadIssuedTenderDocuments(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestIssuedTenderDocuments: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            package_id: tenderId,
            package_business_version: 3,
            package_record_version: 2,
            issued_at: "2029-01-01T00:00:00Z",
            documents: [
              { kind: "boq", file_version_id: fileVersionId, storage_key: "secret" },
              { kind: "conditions", file_version_id: "00000000-0000-4000-8000-000000000103" },
              { kind: "specifications", file_version_id: "00000000-0000-4000-8000-000000000104" },
            ],
            addenda: [
              {
                number: 1,
                business_version: 1,
                issued_at: "2029-01-02T00:00:00Z",
                acknowledged: false,
                changed_file_version_ids: ["00000000-0000-4000-8000-000000000105"],
              },
            ],
          },
          meta: { correlation_id: "opaque", data_as_of: "2029-01-01T00:00:00Z" },
        });
      },
      now: () => Date.parse("2028-01-01T00:00:00Z"),
    },
    tenderId,
  );
  assert.deepEqual(result, {
    status: "ready",
    package: {
      packageId: tenderId,
      packageBusinessVersion: 3,
      packageRecordVersion: 2,
      issuedAt: "2029-01-01T00:00:00Z",
      documents: [
        { kind: "boq", fileVersionId },
        { kind: "conditions", fileVersionId: "00000000-0000-4000-8000-000000000103" },
        { kind: "specifications", fileVersionId: "00000000-0000-4000-8000-000000000104" },
      ],
      addenda: [
        {
          number: 1,
          businessVersion: 1,
          issuedAt: "2029-01-02T00:00:00Z",
          acknowledged: false,
          changedFileVersionIds: ["00000000-0000-4000-8000-000000000105"],
        },
      ],
    },
  });
});

test("loads bidder-scoped committee clarification history without private dispatch fields", async () => {
  const requestId = "00000000-0000-4000-8000-000000000221";
  const responseId = "00000000-0000-4000-8000-000000000222";
  const result = await loadTenderCommitteeClarifications(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderCommitteeClarifications: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: [
            {
              request_id: requestId,
              bid_id: fileVersionId,
              bid_version: 2,
              package_version: 3,
              content: "Clarify your delivery sequence.",
              response_deadline: null,
              requested_at: "2029-01-01T00:00:00Z",
              correlation_token: "private-token",
              recipient: "private@example.test",
              responses: [
                {
                  response_id: responseId,
                  response_number: 1,
                  response_text: "We will submit a schedule.",
                  submitted_at: "2029-01-02T00:00:00Z",
                },
              ],
            },
          ],
        });
      },
    },
    tenderId,
  );
  assert.deepEqual(result, {
    status: "ready",
    requests: [
      {
        requestId,
        bidId: fileVersionId,
        bidVersion: 2,
        packageVersion: 3,
        content: "Clarify your delivery sequence.",
        responseDeadline: null,
        requestedAt: "2029-01-01T00:00:00Z",
        responses: [
          {
            responseId,
            responseNumber: 1,
            responseText: "We will submit a schedule.",
            submittedAt: "2029-01-02T00:00:00Z",
          },
        ],
      },
    ],
  });
});

test("loads a scoped Tender clarification inbox for a bidder or appointed Project Director and conceals invalid access", async () => {
  const bidder = await loadTenderClarifications(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderClarifications: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            viewer_role: "requester",
            clarifications: [
              {
                id: tenderId,
                source_file_version_id: fileVersionId,
                question_text: "Clarify this BOQ item.",
                status: "submitted",
                business_version: 1,
                record_version: 1,
                asked_at: "2030-01-01T00:00:00Z",
                response: null,
              },
            ],
          },
        });
      },
    },
    tenderId,
  );
  assert.deepEqual(bidder, {
    status: "ready",
    inbox: {
      viewerRole: "requester",
      clarifications: [
        {
          id: tenderId,
          sourceFileVersionId: fileVersionId,
          questionText: "Clarify this BOQ item.",
          status: "submitted",
          businessVersion: 1,
          recordVersion: 1,
          askedAt: "2030-01-01T00:00:00Z",
          response: null,
        },
      ],
    },
  });
  const director = await loadTenderClarifications(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderClarifications: async () =>
        projectsResponse(200, { data: { viewer_role: "project-director", clarifications: [] } }),
    },
    tenderId,
  );
  assert.deepEqual(director, { status: "ready", inbox: { viewerRole: "project-director", clarifications: [] } });
  let calls = 0;
  const denied = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestTenderClarifications: async () => {
      calls += 1;
      return projectsResponse(404, {});
    },
  };
  assert.deepEqual(await loadTenderClarifications("opaque-session", denied, "not-a-uuid"), { status: "inaccessible" });
  assert.equal(calls, 0);
  assert.deepEqual(await loadTenderClarifications("opaque-session", denied, tenderId), { status: "inaccessible" });
  const malformed = await loadTenderClarifications(
    "opaque-session",
    {
      ...denied,
      requestTenderClarifications: async () =>
        projectsResponse(200, { data: { viewer_role: "requester", clarifications: [{ id: tenderId }] } }),
    },
    tenderId,
  );
  assert.deepEqual(malformed, { status: "unavailable" });
});

test("loads the Owner addendum workspace with current document versions and pending scope changes", async () => {
  const result = await loadTenderAddendumWorkspace(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderAddendumWorkspace: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            tender_id: tenderId,
            project_id: "00000000-0000-4000-8000-000000000110",
            package_business_version: 3,
            package_record_version: 2,
            bid_deadline: "2029-02-01T00:00:00Z",
            current_documents: [
              {
                project_document_id: fileVersionId,
                kind: "boq",
                title: "Current BOQ",
                version: 2,
                file_version_id: "00000000-0000-4000-8000-000000000103",
                filename: "boq-v2.pdf",
                media_type: "application/pdf",
              },
            ],
            pending_scope_changes: [
              {
                clarification_id: "00000000-0000-4000-8000-000000000104",
                question_text: "Revise item 7",
                source_file_version_id: fileVersionId,
                requester_company_id: "00000000-0000-4000-8000-000000000111",
                asked_at: "2029-01-01T00:00:00Z",
                response_version: 1,
                answer_text: "Issue a new BOQ version.",
                answered_at: "2029-01-02T00:00:00Z",
              },
            ],
          },
        });
      },
      now: () => Date.parse("2028-01-01T00:00:00Z"),
    },
    tenderId,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.workspace.currentDocuments[0].fileVersionId, "00000000-0000-4000-8000-000000000103");
  assert.equal(result.workspace.pendingScopeChanges[0].responseVersion, 1);
  assert.equal(JSON.stringify(result).includes("storage_key"), false);
});

test("loads the Tender opening roster and blockers without passing financial data into the dashboard", async () => {
  const accountId = "00000000-0000-4000-8000-000000000201";
  const result = await loadTenderOpeningWorkspace(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderOpeningWorkspace: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            tender_id: tenderId,
            eligible_members: [
              {
                account_id: "00000000-0000-4000-8000-000000000204",
                label: "Chair",
                role_reference: "owner-tender-committee-chair",
              },
              { account_id: accountId, label: "Committee member", role_reference: "owner-tender-committee-member" },
            ],
            configuration: {
              id: "00000000-0000-4000-8000-000000000202",
              version: 2,
              chair_account_id: "00000000-0000-4000-8000-000000000203",
              opening_at: "2029-02-01T08:00:00Z",
              required_attendance: 2,
              member_count: 2,
              members: [
                {
                  customer_account_id: accountId,
                  label: "Committee member",
                  role_reference: "owner-tender-committee-member",
                  checked_in: true,
                  checked_in_at: "2029-02-01T08:00:05Z",
                },
                {
                  customer_account_id: "00000000-0000-4000-8000-000000000204",
                  label: "Chair",
                  role_reference: "owner-tender-committee-chair",
                  checked_in: false,
                  checked_in_at: null,
                },
              ],
            },
            attendance: { present_count: 1, required_count: 2 },
            readiness: {
              can_open: false,
              time_reached: true,
              quorum_met: false,
              blockers: ["attendance-threshold-not-met", "financial-envelope-protection-unvalidated"],
            },
            financial_envelope_protection: "unvalidated",
            viewer_account_id: accountId,
            viewer_role: "owner-tender-committee-member",
            disclosed_amounts: ["must not reach browser state"],
            financial_file_versions: ["must not reach browser state"],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    tenderId,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.workspace.configuration.members[0].checkedIn, true);
  assert.equal(result.workspace.attendance.presentCount, 1);
  assert.equal(result.workspace.viewer.accountId, accountId);
  assert.equal(result.workspace.eligibleMembers[0].roleReference, "owner-tender-committee-chair");
  assert.equal(result.workspace.readiness.canOpen, false);
  assert.deepEqual(result.workspace.readiness.blockers, [
    "attendance-threshold-not-met",
    "financial-envelope-protection-unvalidated",
  ]);
  assert.equal(JSON.stringify(result).includes("must not reach browser state"), false);
});

test("records an opening check-in through the current server session", async () => {
  const result = await checkInTenderOpening(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestCheckInTenderOpening: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.tenderId, tenderId);
        assert.equal(input.commandId, "opening-check-in-201");
        return projectsResponse(201, { data: { status: "checked-in" } });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    { tenderId, commandId: "opening-check-in-201" },
  );
  assert.deepEqual(result, { status: "submitted" });
});

test("configures a Tender opening from validated appointed account IDs through the server session", async () => {
  const input = {
    tenderId,
    commandId: "opening-config-201",
    expectedVersion: 0,
    chairAccountId: "00000000-0000-4000-8000-000000000203",
    memberAccountIds: ["00000000-0000-4000-8000-000000000203", "00000000-0000-4000-8000-000000000204"],
    requiredAttendance: 2,
    openingAt: "2029-02-01T08:00:00+00:00",
  };
  const result = await configureTenderOpening(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestConfigureTenderOpening: async (token, command) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(command, input);
        return projectsResponse(201, { data: { id: "00000000-0000-4000-8000-000000000205", version: 1 } });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    input,
  );
  assert.deepEqual(result, { status: "submitted" });
});

test("rejects a Tender opening configuration with duplicate members or a chair outside the roster", async () => {
  const id = "00000000-0000-4000-8000-000000000203";
  const result = await configureTenderOpening(
    "opaque-session",
    {},
    {
      tenderId,
      commandId: "opening-config-invalid",
      expectedVersion: 0,
      chairAccountId: id,
      memberAccountIds: [id, id],
      requiredAttendance: 1,
      openingAt: "2029-02-01T08:00:00+00:00",
    },
  );
  assert.deepEqual(result, { status: "invalid" });
});

test("publishes an addendum from exact response and current file-version references", async () => {
  const result = await publishTenderAddendum(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPublishTenderAddendum: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(input.affectedFileVersionIds, [fileVersionId]);
        assert.equal(input.responseVersion, 2);
        return new Response(JSON.stringify({ data: { number: 1, business_version: 1 } }), { status: 202 });
      },
    },
    {
      tenderId,
      clarificationId: "00000000-0000-4000-8000-000000000213",
      responseVersion: 2,
      commandId: "00000000-0000-4000-8000-000000000212",
      expectedConcurrencyVersion: 2,
      businessVersion: 3,
      affectedFileVersionIds: [fileVersionId],
    },
  );
  assert.deepEqual(result, { status: "published", number: 1, businessVersion: 1 });
});

test("submits one exact Tender clarification through the current BFF session and validates its result", async () => {
  const result = await submitTenderClarification(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSubmitClarification: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.sourceFileVersionId, fileVersionId);
        return new Response(JSON.stringify({ data: { ref: { record_id: tenderId } } }), { status: 201 });
      },
    },
    {
      tenderId,
      commandId: "question-001",
      expectedConcurrencyVersion: 1,
      businessVersion: 3,
      sourceFileVersionId: fileVersionId,
      questionText: "Clarify this exact issued document.",
    },
  );
  assert.deepEqual(result, { status: "submitted", clarificationId: tenderId });
});

test("submits a committee clarification response with the current authenticated session", async () => {
  const requestId = "00000000-0000-4000-8000-000000000223";
  const result = await submitTenderCommitteeClarificationResponse(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSubmitTenderCommitteeClarificationResponse: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.requestId, requestId);
        assert.equal(input.responseText, "The sequence is attached in our programme.");
        assert.equal(input.commandId, "committee-reply-001");
        return new Response(JSON.stringify({ data: { status: "submitted", response_id: fileVersionId } }), {
          status: 201,
        });
      },
    },
    {
      tenderId,
      requestId,
      commandId: "committee-reply-001",
      responseText: "The sequence is attached in our programme.",
    },
  );
  assert.deepEqual(result, { status: "submitted", responseId: fileVersionId });
});

test("answers a Tender clarification through the current BFF session with exact versions", async () => {
  const result = await answerTenderClarification(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestAnswerClarification: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.clarificationId, fileVersionId);
        assert.equal(input.businessVersion, input.questionVersion);
        assert.equal(input.questionVersion, 2);
        assert.equal(input.status, "ScopeChangePending");
        return new Response(JSON.stringify({ data: { record_id: tenderId } }), { status: 202 });
      },
    },
    {
      tenderId,
      clarificationId: fileVersionId,
      commandId: "answer-clarification-001",
      expectedConcurrencyVersion: 2,
      businessVersion: 2,
      questionVersion: 2,
      status: "ScopeChangePending",
      answerText: "This changes scope; an Owner addendum is required.",
      reason: null,
    },
  );
  assert.deepEqual(result, { status: "answered" });
});

test("acknowledges one exact numbered addendum through the current BFF session", async () => {
  const result = await acknowledgeTenderAddendum(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestAcknowledgeAddendum: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.number, 1);
        assert.equal(input.addendumVersion, 1);
        return new Response(JSON.stringify({ data: { record_id: tenderId } }), { status: 202 });
      },
    },
    {
      tenderId,
      number: 1,
      commandId: "acknowledge-001",
      expectedConcurrencyVersion: 1,
      businessVersion: 3,
      addendumVersion: 1,
    },
  );
  assert.deepEqual(result, { status: "acknowledged" });
});

test("uploads exact private bid evidence through the current session without exposing tokens", async () => {
  const result = await uploadSealedTenderBidEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestUploadSealedBidEvidence: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.envelope, "technical");
        assert.equal(typeof input.file.arrayBuffer, "function");
        return new Response(
          JSON.stringify({ data: { draft_id: tenderId, envelope: "technical", file_version_id: fileVersionId } }),
          { status: 201 },
        );
      },
    },
    { tenderId, commandId: "bid-upload-001", envelope: "technical", file: new Blob(["private bid file"]) },
  );
  assert.deepEqual(result, { status: "uploaded", draftId: tenderId, fileVersionId, envelope: "technical" });
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("uploads the encrypted financial envelope by its Tender-owned selector", async () => {
  const financialEnvelopeId = "00000000-0000-4000-8000-000000000107";
  const result = await uploadSealedTenderBidEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestUploadSealedBidEvidence: async (_token, input) => {
        assert.equal(input.envelope, "financial");
        return new Response(
          JSON.stringify({
            data: { draft_id: tenderId, envelope: "financial", financial_envelope_id: financialEnvelopeId },
          }),
          { status: 201 },
        );
      },
    },
    { tenderId, commandId: "bid-financial-upload-001", envelope: "financial", file: new Blob(["encrypted bid file"]) },
  );
  assert.deepEqual(result, { status: "uploaded", draftId: tenderId, financialEnvelopeId, envelope: "financial" });
});

test("loads only the current bidder's own draft references and sealed receipt", async () => {
  const result = await loadMySealedTenderBid(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestMySealedTenderBid: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            tender_id: tenderId,
            package_business_version: 1,
            package_record_version: 1,
            draft_id: "00000000-0000-4000-8000-000000000106",
            status: "submitted",
            team_members: [
              {
                member_id: "00000000-0000-4000-8000-000000000109",
                name: "Chief Engineer",
                role: "Lead",
                cv_file_version_id: fileVersionId,
                cv_version: 1,
                storage_key: "must-not-leak",
              },
            ],
            technical_file_version_id: fileVersionId,
            financial_envelope_id: "00000000-0000-4000-8000-000000000107",
            receipt: {
              record_type: "tender.bid",
              record_id: "00000000-0000-4000-8000-000000000108",
              business_version: 1,
              server_received_at: "2029-01-01T00:00:00Z",
              financial_amount: "secret",
            },
            checksum_sha256: "must-not-leak",
          },
        });
      },
      now: () => Date.parse("2028-01-01T00:00:00Z"),
    },
    tenderId,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.bid.status, "submitted");
  assert.equal(result.bid.technicalFileVersionId, fileVersionId);
  assert.equal(result.bid.financialEnvelopeId, "00000000-0000-4000-8000-000000000107");
  assert.equal(result.bid.teamMembers[0].cvFileVersionId, fileVersionId);
  assert.equal(JSON.stringify(result).includes("storage_key"), false);
  assert.equal(JSON.stringify(result).includes("secret"), false);
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
});

test("submits a sealed bid from two distinct exact versions and accepts only a receipt", async () => {
  const result = await submitSealedTenderBid(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSubmitSealedBid: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.notEqual(input.technicalFileVersionId, input.financialEnvelopeId);
        assert.equal(input.financialEnvelopeId, "00000000-0000-4000-8000-000000000107");
        return new Response(
          JSON.stringify({
            data: {
              record_type: "tender.bid",
              record_id: tenderId,
              business_version: 1,
              server_received_at: "2029-01-01T00:00:00Z",
              amount: "private",
            },
          }),
          { status: 202 },
        );
      },
    },
    {
      tenderId,
      commandId: "bid-submit-001",
      expectedConcurrencyVersion: 1,
      businessVersion: 1,
      technicalFileVersionId: fileVersionId,
      financialEnvelopeId: "00000000-0000-4000-8000-000000000107",
    },
  );
  assert.deepEqual(result, {
    status: "submitted",
    receipt: { recordId: tenderId, businessVersion: 1, serverReceivedAt: "2029-01-01T00:00:00Z" },
  });
});

test("streams Tender document bytes through the current server token and conceals upstream credentials", async () => {
  let requestedUrl = "";
  const result = await downloadIssuedTenderDocument(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderDocumentDownload: async (token, id, versionId) => {
        assert.equal(token, "server-access-token");
        requestedUrl = `${id}/${versionId}`;
        return new Response("synthetic private bytes", {
          status: 200,
          headers: {
            "content-type": "application/octet-stream",
            "content-disposition": "attachment; filename=boq.pdf",
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
          },
        });
      },
      now: () => Date.parse("2028-01-01T00:00:00Z"),
    },
    tenderId,
    fileVersionId,
  );
  assert.equal(requestedUrl, `${tenderId}/${fileVersionId}`);
  assert.equal(result.status, "ready");
  assert.equal(await result.response.text(), "synthetic private bytes");
});

test("loads only contracts returned through the current project and contract grants", async () => {
  const projectId = "00000000-0000-0000-0000-000000000081";
  const contractId = "00000000-0000-0000-0000-000000000082";
  const result = await loadProjectContracts(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestContracts: async (token, requestedProjectId) => {
        assert.equal(token, "server-access-token");
        assert.equal(requestedProjectId, projectId);
        return projectsResponse(200, {
          data: [
            {
              contract_id: contractId,
              business_version: 3,
              state: "Active",
              programme_status: "PendingApproval",
              site_activation: "Locked",
              owner_company_id: "must-not-leak",
            },
          ],
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    projectId,
  );
  assert.deepEqual(result, {
    status: "ready",
    contracts: [
      {
        id: contractId,
        businessVersion: 3,
        state: "Active",
        programmeStatus: "PendingApproval",
        siteActivation: "Locked",
      },
    ],
  });
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("rejects malformed scoped contract projections instead of rendering partial records", async () => {
  const projectId = "00000000-0000-0000-0000-000000000081";
  const result = await loadProjectContracts(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestContracts: async () => projectsResponse(200, { data: [{ contract_id: "bad" }] }),
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    projectId,
  );
  assert.deepEqual(result, { status: "unavailable" });
});

test("loads only the current company's accepted plan and current period through the server session", async () => {
  const result = await loadCompanySubscription("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestCompanySubscription: async (token) => {
      assert.equal(token, "server-access-token");
      return projectsResponse(200, {
        data: {
          subscription_id: "00000000-0000-0000-0000-000000000071",
          state: "active",
          accepted_plan: {
            id: "00000000-0000-0000-0000-000000000072",
            code: "business",
            version: 2,
            amount_minor: 125000,
            currency: "EGP",
            interval_count: 1,
            interval_unit: "month",
            entitlements: { projects: 10 },
            accepted_at: "2029-01-01T00:00:00Z",
          },
          current_period: {
            id: "00000000-0000-0000-0000-000000000073",
            state: "pending",
            starts_at: "2029-01-01T00:00:00Z",
            ends_at: "2029-02-01T00:00:00Z",
          },
          company_id: "must-not-leak",
        },
      });
    },
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });

  assert.equal(result.status, "ready");
  assert.equal(result.subscription.acceptedPlan.version, 2);
  assert.equal(result.subscription.currentPeriod.state, "pending");
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("keeps billing data unavailable when the API conceals missing and unauthorized subscriptions", async () => {
  const result = await loadCompanySubscription("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestCompanySubscription: async () => projectsResponse(404, { error: { code: "SUBSCRIPTION_NOT_FOUND" } }),
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });

  assert.deepEqual(result, { status: "inaccessible" });
});

test("loads the current company's Tender evidence workspace and returns only approved metadata", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000010";
  const registrationId = "00000000-0000-0000-0000-000000000011";
  const fileVersionId = "00000000-0000-0000-0000-000000000012";
  let requestedToken;
  const result = await loadTenderPrequalification(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderPrequalification: async (token, id) => {
        requestedToken = token;
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            tender_id: tenderId,
            registration_id: registrationId,
            registration_state: "registered",
            package_business_version: 2,
            registration_business_version: 1,
            registration_record_version: 3,
            deadlines: {
              initial: "2030-01-01T00:00:00Z",
              resubmission: "2030-01-02T00:00:00Z",
              bid: "2030-01-03T00:00:00Z",
            },
            required_evidence: [
              "companyRegistration",
              "projectHistory",
              "employeeCount",
              "equipment",
              "financialStatements",
              "solvencyLetter",
            ].map((evidence_kind) => ({ evidence_kind, accepted_media_types: ["application/pdf"] })),
            evidence_versions: [
              {
                file_version_id: fileVersionId,
                filename: "registration.pdf",
                media_type: "application/pdf",
                server_recorded_at: "2029-01-01T00:00:00Z",
                evidence_kind: "companyRegistration",
                expires_at: null,
                object_version_id: "private-object",
                checksum_sha256: "private-checksum",
              },
            ],
            attempts: [
              {
                id: "00000000-0000-0000-0000-000000000013",
                attempt_number: 1,
                status: "submitted",
                package_business_version: 2,
                submitted_at: "2029-01-01T00:00:00Z",
                decision: "Fail",
                score: 42,
                criteria_id: "00000000-0000-0000-0000-000000000014",
                criteria_version: 4,
                reason: "Experience record missing.",
                evaluated_at: "2029-01-02T00:00:00Z",
              },
            ],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    tenderId,
  );

  assert.equal(requestedToken, "server-access-token");
  assert.equal(result.status, "ready");
  assert.equal(result.workspace.evidenceVersions[0].fileVersionId, fileVersionId);
  assert.equal(result.workspace.attempts[0].criteriaVersion, 4);
  assert.equal(result.workspace.attempts[0].score, 42);
  assert.equal(result.workspace.attempts[0].reason, "Experience record missing.");
  assert.equal(JSON.stringify(result).includes("private-object"), false);
  assert.equal(JSON.stringify(result).includes("private-checksum"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("loads only current-company Tender registrations through the BFF session and drops authority metadata", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000041";
  const registrationId = "00000000-0000-0000-0000-000000000042";
  let tokenSeen;
  const result = await loadMyTenderRegistrations("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestMyTenderRegistrations: async (token) => {
      tokenSeen = token;
      return projectsResponse(200, {
        data: [
          {
            tender_id: tenderId,
            registration_id: registrationId,
            package_number: "TND-2026-004",
            initial_deadline: "2030-01-01T00:00:00Z",
            package_business_version: 2,
            registration_record_version: 3,
            owner_company_id: "must-not-leak",
          },
        ],
      });
    },
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });
  assert.equal(tokenSeen, "server-access-token");
  assert.deepEqual(result, {
    status: "ready",
    registrations: [
      {
        tenderId,
        registrationId,
        packageNumber: "TND-2026-004",
        initialDeadline: "2030-01-01T00:00:00Z",
        packageBusinessVersion: 2,
        registrationRecordVersion: 3,
      },
    ],
  });
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
});

test("loads public tender opportunity details without propagating bid or financial data", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000051";
  const projectId = "00000000-0000-0000-0000-000000000052";
  const result = await loadTenderOpportunities("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestTenderOpportunities: async () =>
      projectsResponse(200, {
        data: [
          {
            tender_id: tenderId,
            project_id: projectId,
            project_label: "Synthetic Project",
            package_number: "TND-2026-051",
            scope: { kind: "selected_sections", sections: ["A-01"] },
            issued_at: "2029-01-01T00:00:00Z",
            initial_deadline: "2030-01-01T00:00:00Z",
            resubmission_deadline: "2030-01-02T00:00:00Z",
            bid_deadline: "2030-01-03T00:00:00Z",
            required_evidence: ["companyRegistration"],
            accepted_evidence_formats: { companyRegistration: ["application/pdf"] },
            business_version: 1,
            record_version: 1,
            registered: false,
            can_register: true,
            financial_envelope_id: "must-not-propagate",
          },
        ],
      }),
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });
  assert.equal(result.status, "ready");
  assert.equal(result.opportunities[0].tenderId, tenderId);
  assert.equal(result.opportunities[0].canRegister, true);
  assert.equal(JSON.stringify(result).includes("must-not-propagate"), false);
});

test("registers for a Tender using the active server session and an idempotent versioned command", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000061";
  let sent;
  const result = await registerTenderInterest(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestRegisterTenderInterest: async (token, input) => {
        sent = { token, input };
        return projectsResponse(202, { data: { result_id: "00000000-0000-0000-0000-000000000062" } });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    {
      tenderId,
      commandId: "register-local-preview-01",
      expectedConcurrencyVersion: 2,
      businessVersion: 3,
    },
  );
  assert.deepEqual(result, { status: "registered" });
  assert.equal(sent.token, "server-access-token");
  assert.deepEqual(sent.input, {
    tenderId,
    commandId: "register-local-preview-01",
    expectedConcurrencyVersion: 2,
    businessVersion: 3,
  });
});

test("loads only current-grant Tender evaluator entries and removes unexpected authority metadata", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000061";
  const result = await loadMyTenderEvaluations("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestMyTenderEvaluations: async (token) => {
      assert.equal(token, "server-access-token");
      return projectsResponse(200, {
        data: [
          {
            tender_id: tenderId,
            package_number: "TND-2026-007",
            package_business_version: 2,
            initial_deadline: "2030-01-01T00:00:00Z",
            project_id: "must-not-leak",
          },
        ],
      });
    },
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });
  assert.deepEqual(result, {
    status: "ready",
    tenders: [
      { tenderId, packageNumber: "TND-2026-007", packageBusinessVersion: 2, initialDeadline: "2030-01-01T00:00:00Z" },
    ],
  });
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
});

test("loads only current-grant Tender openings through the server session and rejects malformed records", async () => {
  const result = await loadMyTenderOpenings("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestMyTenderOpenings: async (token) => {
      assert.equal(token, "server-access-token");
      return projectsResponse(200, {
        data: [
          {
            tender_id: tenderId,
            package_number: "TND-2026-001",
            opening_at: "2029-02-01T08:00:00Z",
            viewer_role: "owner-procurement-manager",
            sealed_bid_prices: ["must not be projected"],
          },
        ],
      });
    },
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });
  assert.deepEqual(result, {
    status: "ready",
    openings: [
      {
        tenderId,
        packageNumber: "TND-2026-001",
        openingAt: "2029-02-01T08:00:00Z",
        viewerRole: "owner-procurement-manager",
      },
    ],
  });
  assert.equal(JSON.stringify(result).includes("must not be projected"), false);
});

test("loads only validated evaluator queue metadata and removes storage fields", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000051";
  const result = await loadTenderEvaluationQueue(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderEvaluationQueue: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, tenderId);
        return projectsResponse(200, {
          data: {
            tender_id: tenderId,
            criteria: {
              id: "00000000-0000-0000-0000-000000000056",
              version: 3,
              document: {
                source: "synthetic-approved-criteria",
                items: [{ id: "experience", label: "Relevant experience" }],
              },
            },
            submissions: [
              {
                attempt_id: "00000000-0000-0000-0000-000000000052",
                registration_id: "00000000-0000-0000-0000-000000000053",
                company_id: "00000000-0000-0000-0000-000000000054",
                registration_business_version: 2,
                registration_record_version: 5,
                attempt_number: 1,
                package_business_version: 2,
                submitted_at: "2029-01-01T00:00:00Z",
                evidence: [
                  {
                    file_version_id: "00000000-0000-0000-0000-000000000055",
                    filename: "license.pdf",
                    media_type: "application/pdf",
                    evidence_kind: "companyRegistration",
                    server_recorded_at: "2028-12-01T00:00:00Z",
                    expires_at: null,
                    object_version_id: "private-object",
                    checksum_sha256: "private-checksum",
                  },
                ],
              },
            ],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    tenderId,
  );
  assert.equal(result.status, "ready");
  assert.deepEqual(result.queue.criteria, {
    id: "00000000-0000-0000-0000-000000000056",
    version: 3,
    document: { source: "synthetic-approved-criteria", items: [{ id: "experience", label: "Relevant experience" }] },
  });
  assert.equal(result.queue.submissions[0].registrationBusinessVersion, 2);
  assert.equal(result.queue.submissions[0].registrationRecordVersion, 5);
  assert.equal(result.queue.submissions[0].evidence[0].fileVersionId, "00000000-0000-0000-0000-000000000055");
  assert.equal(JSON.stringify(result).includes("private-object"), false);
  assert.equal(JSON.stringify(result).includes("private-checksum"), false);
});

test("sends an exact Tender evaluation command through the current server session", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000061";
  const attemptId = "00000000-0000-0000-0000-000000000062";
  const criteriaId = "00000000-0000-0000-0000-000000000063";
  const resultId = "00000000-0000-0000-0000-000000000064";
  let sent;
  const result = await evaluateTenderPrequalification(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestEvaluatePrequalification: async (token, input) => {
        assert.equal(token, "server-access-token");
        sent = input;
        return projectsResponse(202, { data: { outcome: "committed", result_id: resultId } });
      },
    },
    {
      tenderId,
      commandId: "tender-evaluation-0001",
      expectedConcurrencyVersion: 5,
      businessVersion: 2,
      attemptId,
      attemptVersion: 1,
      criteriaId,
      criteriaVersion: 7,
      decision: "Fail",
      score: 42,
      reason: "Missing required experience evidence.",
    },
  );
  assert.deepEqual(result, { status: "submitted", resultId });
  assert.equal(sent.attemptId, attemptId);
  assert.equal(sent.criteriaId, criteriaId);
  assert.equal(sent.expectedConcurrencyVersion, 5);
});

test("requires a reason for a failed Tender qualification decision", async () => {
  let requested = false;
  const result = await evaluateTenderPrequalification(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestEvaluatePrequalification: async () => {
        requested = true;
        return projectsResponse(202, { data: { result_id: "00000000-0000-0000-0000-000000000064" } });
      },
    },
    {
      tenderId: "00000000-0000-0000-0000-000000000061",
      commandId: "tender-evaluation-0002",
      expectedConcurrencyVersion: 5,
      businessVersion: 2,
      attemptId: "00000000-0000-0000-0000-000000000062",
      attemptVersion: 1,
      criteriaId: "00000000-0000-0000-0000-000000000063",
      criteriaVersion: 7,
      decision: "Fail",
      score: 42,
      reason: "  ",
    },
  );
  assert.deepEqual(result, { status: "invalid" });
  assert.equal(requested, false);
});

test("uploads a Tender evidence version through the current server session and drops private storage fields", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000020";
  const registrationId = "00000000-0000-0000-0000-000000000021";
  const fileVersionId = "00000000-0000-0000-0000-000000000022";
  const result = await uploadTenderPrequalificationEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestUploadEvidence: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.tenderId, tenderId);
        return projectsResponse(201, {
          data: {
            file_version_id: fileVersionId,
            filename: "company.pdf",
            media_type: "application/pdf",
            server_recorded_at: "2029-01-01T00:00:00Z",
            object_version_id: "private",
            checksum_sha256: "private",
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    {
      tenderId,
      registrationId,
      commandId: "tender-upload-test-01",
      evidenceKind: "companyRegistration",
      expiresAt: null,
      file: { name: "company.pdf" },
    },
  );
  assert.equal(result.status, "created");
  assert.equal(result.evidence.fileVersionId, fileVersionId);
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("submits only unique exact Tender evidence IDs with current versions and idempotency", async () => {
  const tenderId = "00000000-0000-0000-0000-000000000030";
  const ids = [
    "00000000-0000-0000-0000-000000000031",
    "00000000-0000-0000-0000-000000000032",
    "00000000-0000-0000-0000-000000000033",
    "00000000-0000-0000-0000-000000000034",
    "00000000-0000-0000-0000-000000000035",
    "00000000-0000-0000-0000-000000000036",
  ];
  const result = await submitTenderPrequalification(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSubmitPrequalification: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.equal(input.tenderId, tenderId);
        assert.deepEqual(input.evidenceFileVersionIds, ids);
        return projectsResponse(202, { data: { result_id: "00000000-0000-0000-0000-000000000039" } });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    {
      tenderId,
      commandId: "tender-submit-test-01",
      expectedConcurrencyVersion: 3,
      businessVersion: 2,
      evidenceFileVersionIds: ids,
    },
  );
  assert.deepEqual(result, { status: "submitted", resultId: "00000000-0000-0000-0000-000000000039" });
  const invalid = await submitTenderPrequalification(
    "opaque-session",
    {},
    {
      tenderId,
      commandId: "bad",
      expectedConcurrencyVersion: 3,
      businessVersion: 2,
      evidenceFileVersionIds: [ids[0], ids[0], ...ids.slice(2)],
    },
  );
  assert.deepEqual(invalid, { status: "invalid" });
});

test("does not call Identity or expose credentials without an opaque session", async () => {
  let read = false;
  const result = await loadPermittedProjects(null, {
    getSessionCredentials: async () => {
      read = true;
      return session();
    },
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestProjects: async () => projectsResponse(200, { data: [], page: { next_cursor: null } }),
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  });

  assert.deepEqual(result, { status: "unauthenticated" });
  assert.equal(read, false);
});

test("returns only permitted project fields and passes opaque pagination through the server request", async () => {
  let request;
  const result = await loadPermittedProjects(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestProjects: async (token, cursor, selectors) => {
        request = { token, cursor, selectors };
        return projectsResponse(200, {
          data: [
            {
              id: "00000000-0000-0000-0000-000000000001",
              label: "North Tower",
              record_version: 3,
              company_id: "secret",
            },
          ],
          page: { next_cursor: nextCursor },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    "signed-current-cursor",
    { phase: "Design", designDiscipline: "architectural" },
  );

  assert.deepEqual(request, {
    token: "server-access-token",
    cursor: "signed-current-cursor",
    selectors: { phase: "Design", designDiscipline: "architectural" },
  });
  assert.deepEqual(result, {
    status: "ready",
    projects: [{ id: "00000000-0000-0000-0000-000000000001", label: "North Tower", recordVersion: 3 }],
    nextCursor,
  });
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
  assert.equal(JSON.stringify(result).includes("secret"), false);
});

test("refreshes an expiring access token and rotates the server-side session before reading projects", async () => {
  const events = [];
  const result = await loadPermittedProjects("opaque-session", {
    getSessionCredentials: async () => session({ access_token_expires_at: "2029-01-01T00:00:10.000Z" }),
    refreshTokens: async (token) => {
      events.push(["refresh", token]);
      return { access_token: "fresh-access-token", refresh_token: "fresh-refresh-token", expires_in: 300 };
    },
    rotateSession: async (handle, expected, tokens) => {
      events.push(["rotate", handle, expected, tokens.access_token]);
      return true;
    },
    requestProjects: async (token) => {
      events.push(["projects", token]);
      return projectsResponse(200, { data: [], page: { next_cursor: null } });
    },
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  });

  assert.deepEqual(events, [
    ["refresh", "server-refresh-token"],
    ["rotate", "opaque-session", "server-refresh-token", "fresh-access-token"],
    ["projects", "fresh-access-token"],
  ]);
  assert.deepEqual(result, { status: "ready", projects: [], nextCursor: null });
});

test("retries once after a rejected token using the rotated session", async () => {
  const tokens = [];
  const result = await loadPermittedProjects("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => ({
      access_token: "retry-access-token",
      refresh_token: "retry-refresh-token",
      expires_in: 300,
    }),
    rotateSession: async () => true,
    requestProjects: async (token) => {
      tokens.push(token);
      return token === "server-access-token"
        ? projectsResponse(401, { error: "not for the page" })
        : projectsResponse(200, { data: [], page: { next_cursor: null } });
    },
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  });

  assert.deepEqual(tokens, ["server-access-token", "retry-access-token"]);
  assert.deepEqual(result, { status: "ready", projects: [], nextCursor: null });
});

test("uses the current rotated credentials when another request wins the refresh race", async () => {
  let reads = 0;
  const result = await loadPermittedProjects("opaque-session", {
    getSessionCredentials: async () => {
      reads += 1;
      return reads === 1
        ? session({ access_token_expires_at: "2029-01-01T00:00:01.000Z" })
        : session({ access_token: "concurrent-access-token", refresh_token: "concurrent-refresh-token" });
    },
    refreshTokens: async () => ({
      access_token: "lost-race-token",
      refresh_token: "lost-race-refresh",
      expires_in: 300,
    }),
    rotateSession: async () => false,
    requestProjects: async (token) => {
      assert.equal(token, "concurrent-access-token");
      return projectsResponse(200, { data: [], page: { next_cursor: null } });
    },
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  });

  assert.equal(reads, 2);
  assert.deepEqual(result, { status: "ready", projects: [], nextCursor: null });
});

test("fails closed for inaccessible, unavailable, or malformed project responses", async () => {
  const base = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  };

  assert.deepEqual(
    await loadPermittedProjects("opaque-session", {
      ...base,
      requestProjects: async () => projectsResponse(403, { error: "private" }),
    }),
    { status: "unsupported" },
  );
  assert.deepEqual(
    await loadPermittedProjects("opaque-session", {
      ...base,
      requestProjects: async () => projectsResponse(503, { error: "private" }),
    }),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await loadPermittedProjects("opaque-session", {
      ...base,
      requestProjects: async () =>
        projectsResponse(200, { data: [{ id: "x", label: "", record_version: 0 }], page: {} }),
    }),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await loadPermittedProjects("opaque-session", {
      ...base,
      requestProjects: async () =>
        projectsResponse(200, {
          data: [],
          page: { next_cursor: "https://attacker.example/" },
        }),
    }),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await loadPermittedProjects("opaque-session", {
      ...base,
      requestProjects: async () => {
        throw new Error("private network detail");
      },
    }),
    { status: "unavailable" },
  );
});

test("loads only scoped sent receipt targets and exact-version references without private storage metadata", async () => {
  let requestedToken;
  const result = await loadProjectDesignReceiptInbox(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestReceiptInbox: async (token, projectId) => {
        requestedToken = token;
        assert.equal(projectId, "00000000-0000-0000-0000-000000000001");
        return projectsResponse(200, {
          data: {
            projectId,
            items: [
              {
                transmittalId: "00000000-0000-0000-0000-000000000002",
                projectId,
                issueNumber: "BA-TR-0001",
                sentAt: "2026-10-25T09:00:00+03:00",
                sourceBusinessVersion: 2,
                expectedConcurrencyVersion: 3,
                coverLetterFileVersionId: "00000000-0000-0000-0000-000000000003",
                includedRevisions: [
                  {
                    revisionId: "00000000-0000-0000-0000-000000000004",
                    drawingId: "00000000-0000-0000-0000-000000000005",
                    discipline: "architectural",
                    revisionCode: "A",
                    businessVersion: 1,
                    fileVersionId: "00000000-0000-0000-0000-000000000006",
                    objectVersionId: "must-not-leak",
                    checksumSha256: "must-not-leak",
                    url: "must-not-leak",
                  },
                ],
                storageKey: "must-not-leak",
              },
            ],
          },
        });
      },
      now: () => Date.parse("2026-10-25T07:00:00.000Z"),
    },
    "00000000-0000-0000-0000-000000000001",
  );

  assert.equal(requestedToken, "server-access-token");
  assert.deepEqual(result, {
    status: "ready",
    items: [
      {
        transmittalId: "00000000-0000-0000-0000-000000000002",
        issueNumber: "BA-TR-0001",
        sentAt: "2026-10-25T09:00:00+03:00",
        sourceBusinessVersion: 2,
        expectedConcurrencyVersion: 3,
        coverLetterFileVersionId: "00000000-0000-0000-0000-000000000003",
        includedRevisions: [
          {
            revisionId: "00000000-0000-0000-0000-000000000004",
            drawingId: "00000000-0000-0000-0000-000000000005",
            discipline: "architectural",
            revisionCode: "A",
            businessVersion: 1,
            fileVersionId: "00000000-0000-0000-0000-000000000006",
          },
        ],
      },
    ],
  });
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
});

test("loads eligible Owner reviewers and assigned review queue through the current session", async () => {
  const base = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2026-10-25T07:00:00.000Z"),
  };
  const projectId = "00000000-0000-0000-0000-000000000001";
  const reviewer = await loadProjectDesignEligibleReviewers(
    "opaque-session",
    {
      ...base,
      requestEligibleReviewers: async (token, requestedProjectId) => {
        assert.equal(token, "server-access-token");
        assert.equal(requestedProjectId, projectId);
        return projectsResponse(200, {
          data: {
            projectId,
            reviewers: [{ customerAccountId: "00000000-0000-0000-0000-000000000002", label: "Owner Reviewer" }],
          },
        });
      },
    },
    projectId,
  );
  assert.deepEqual(reviewer, {
    status: "ready",
    reviewers: [{ customerAccountId: "00000000-0000-0000-0000-000000000002", label: "Owner Reviewer" }],
  });

  const queue = await loadProjectDesignReviewQueue(
    "opaque-session",
    {
      ...base,
      requestReviewQueue: async (token, requestedProjectId) => {
        assert.equal(token, "server-access-token");
        assert.equal(requestedProjectId, projectId);
        return projectsResponse(200, { data: { projectId, items: [] } });
      },
    },
    projectId,
  );
  assert.deepEqual(queue, { status: "ready", items: [] });
});

test("loads scoped Design comment inbox data without exposing private evidence locators", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const commentId = "00000000-0000-0000-0000-000000000002";
  const revisionId = "00000000-0000-0000-0000-000000000003";
  let request;
  const result = await loadProjectDesignComments(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestComments: async (token, requestedProject, cursor, pageSize) => {
        request = { token, requestedProject, cursor, pageSize };
        return projectsResponse(200, {
          data: {
            projectId,
            comments: [
              {
                id: commentId,
                projectId,
                drawingId: "00000000-0000-0000-0000-000000000004",
                drawingNumber: "ARC-101",
                discipline: "architectural",
                revisionId,
                latestCorrectingRevisionId: null,
                classification: "major",
                text: "Check the north facade dimensions.",
                state: "open",
                assignedReviewerCustomerAccountId: "00000000-0000-0000-0000-000000000005",
                assignedEngineerCustomerAccountId: "00000000-0000-0000-0000-000000000006",
                viewerSide: "engineer",
                viewerActions: ["design.comment.respond"],
                recordVersion: 2,
                businessVersion: 1,
                recordedAt: "2026-10-25T09:00:00+03:00",
                storageKey: "must-not-leak",
              },
            ],
          },
          page: { itemCount: 1, nextCursor: null },
        });
      },
      now: () => Date.parse("2026-10-25T07:00:00.000Z"),
    },
    projectId,
    null,
    25,
  );

  assert.deepEqual(request, {
    token: "server-access-token",
    requestedProject: projectId,
    cursor: null,
    pageSize: 25,
  });
  assert.equal(result.status, "ready");
  assert.equal(result.comments[0].drawingNumber, "ARC-101");
  assert.equal(result.comments[0].viewerActions[0], "design.comment.respond");
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("loads current Design comment detail and drops non-contract evidence metadata", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const commentId = "00000000-0000-0000-0000-000000000002";
  const result = await loadProjectDesignComment(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestComment: async (token, requestedProject, requestedComment) => {
        assert.equal(token, "server-access-token");
        assert.equal(requestedProject, projectId);
        assert.equal(requestedComment, commentId);
        return projectsResponse(200, {
          data: {
            comment: {
              id: commentId,
              projectId,
              drawingId: "00000000-0000-0000-0000-000000000003",
              drawingNumber: "ARC-101",
              discipline: "architectural",
              revisionId: "00000000-0000-0000-0000-000000000004",
              classification: "major",
              text: "Check the north facade dimensions.",
              state: "resolved",
              authorCustomerAccountId: "00000000-0000-0000-0000-000000000005",
              assignedReviewerCustomerAccountId: "00000000-0000-0000-0000-000000000005",
              assignedEngineerCustomerAccountId: "00000000-0000-0000-0000-000000000006",
              recordVersion: 4,
              businessVersion: 1,
              recordedAt: "2026-10-25T09:00:00+03:00",
              latestCorrectingFileVersionId: "00000000-0000-0000-0000-000000000008",
              eligibleCorrectionRevisions: [
                {
                  revisionId: "00000000-0000-0000-0000-000000000007",
                  revisionCode: "B",
                  businessVersion: 1,
                  storageKey: "must-not-leak",
                },
              ],
              responses: [
                {
                  cycleNumber: 1,
                  authorCustomerAccountId: "00000000-0000-0000-0000-000000000006",
                  text: "Dimension checked and corrected.",
                  correctingRevisionId: "00000000-0000-0000-0000-000000000007",
                  recordedAt: "2026-10-25T10:00:00+03:00",
                  storageKey: "must-not-leak",
                },
              ],
              history: [
                {
                  transition: "design.comment.respond",
                  fromState: "open",
                  toState: "in-progress",
                  actorCustomerAccountId: "00000000-0000-0000-0000-000000000006",
                  explanation: null,
                  occurredAt: "2026-10-25T10:00:00+03:00",
                  fileUrl: "must-not-leak",
                },
              ],
              viewerActions: ["design.comment.close", "design.comment.dispute"],
              objectVersionId: "must-not-leak",
            },
          },
        });
      },
      now: () => Date.parse("2026-10-25T07:00:00.000Z"),
    },
    projectId,
    commentId,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.comment.responses[0].correctingRevisionId, "00000000-0000-0000-0000-000000000007");
  assert.equal(result.comment.latestCorrectingFileVersionId, "00000000-0000-0000-0000-000000000008");
  assert.deepEqual(result.comment.eligibleCorrectionRevisions, [
    { revisionId: "00000000-0000-0000-0000-000000000007", revisionCode: "B", businessVersion: 1 },
  ]);
  assert.deepEqual(result.comment.viewerActions, ["design.comment.close", "design.comment.dispute"]);
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("submits a Design comment action with current server credentials and maps API conflicts", async () => {
  let request;
  const input = {
    projectId: "00000000-0000-0000-0000-000000000001",
    commentId: "00000000-0000-0000-0000-000000000002",
    action: "respond",
    commandId: "00000000-0000-0000-0000-000000000003",
    expectedRecordVersion: 4,
    expectedBusinessVersion: 1,
    text: "The dimension is corrected.",
    correctingRevisionId: "00000000-0000-0000-0000-000000000004",
  };
  const result = await submitDesignCommentCommand(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestCommand: async (token, command) => {
        request = { token, command };
        return projectsResponse(409, { error: { code: "COMMENT_VERSION_STALE" } });
      },
      now: () => Date.parse("2026-10-25T07:00:00.000Z"),
    },
    input,
  );
  assert.equal(request.token, "server-access-token");
  assert.deepEqual(request.command, input);
  assert.deepEqual(result, { status: "conflict" });
});

test("submits only the exact receipt target, current versions, unique reviewers and command ID", async () => {
  let request;
  const result = await submitDesignTransmittalReceipt(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestReceipt: async (token, input) => {
        request = { token, ...input };
        return projectsResponse(201, {
          data: {
            outcome: "committed",
            record: { recordType: "design.transmittal", recordId: input.transmittalId, businessVersion: 2 },
            versions: { businessVersion: 2, concurrencyVersion: 3 },
            receipt: { status: "under-review", receivedAt: "2026-10-25T07:00:00Z" },
          },
        });
      },
      now: () => Date.parse("2026-10-25T07:00:00.000Z"),
    },
    {
      projectId: "00000000-0000-0000-0000-000000000001",
      transmittalId: "00000000-0000-0000-0000-000000000002",
      commandId: "00000000-0000-0000-0000-000000000003",
      businessVersion: 2,
      concurrencyVersion: 3,
      reviewerCustomerAccountIds: ["00000000-0000-0000-0000-000000000004"],
    },
  );

  assert.deepEqual(request, {
    token: "server-access-token",
    projectId: "00000000-0000-0000-0000-000000000001",
    transmittalId: "00000000-0000-0000-0000-000000000002",
    commandId: "00000000-0000-0000-0000-000000000003",
    businessVersion: 2,
    concurrencyVersion: 3,
    reviewerCustomerAccountIds: ["00000000-0000-0000-0000-000000000004"],
  });
  assert.deepEqual(result, { status: "received", receivedAt: "2026-10-25T07:00:00Z" });
});

test("loads only allowlisted Design drawing metadata using the current server session", async () => {
  let request;
  const result = await loadProjectDesignDrawings(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDrawings: async (token, projectId) => {
        request = { token, projectId };
        return projectsResponse(200, {
          data: {
            project_id: "00000000-0000-0000-0000-000000000001",
            drawings: [
              {
                id: "00000000-0000-0000-0000-000000000002",
                project_id: "00000000-0000-0000-0000-000000000001",
                discipline: "architectural",
                drawing_number: "ARC-101",
                title: "North Elevation",
                drawing_type: "elevation",
                scale: "1:100",
                status: "draft",
                record_version: 1,
                business_revision: 1,
                registered_at: "2026-10-25T09:00:00+03:00",
                file_url: "private",
                checksum_sha256: "private",
              },
            ],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    "00000000-0000-0000-0000-000000000001",
  );

  assert.deepEqual(request, { token: "server-access-token", projectId: "00000000-0000-0000-0000-000000000001" });
  assert.deepEqual(result, {
    status: "ready",
    drawings: [
      {
        id: "00000000-0000-0000-0000-000000000002",
        discipline: "architectural",
        drawingNumber: "ARC-101",
        title: "North Elevation",
        drawingType: "elevation",
        scale: "1:100",
        status: "draft",
        recordVersion: 1,
        businessRevision: 1,
        registeredAt: "2026-10-25T09:00:00+03:00",
      },
    ],
  });
  assert.equal(JSON.stringify(result).includes("file_url"), false);
  assert.equal(JSON.stringify(result).includes("checksum_sha256"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("loads five-discipline readiness and keeps freeze actions from the scoped API projection", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  let requested;
  const result = await loadProjectDesignTenderReadiness(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderReadiness: async (token, id) => {
        requested = { token, id };
        return projectsResponse(200, {
          data: {
            ready: false,
            missing: ["architectural", "structural", "mep", "low-current", "civil"],
            freezeRefs: [],
            packages: ["architectural", "structural", "mep", "low-current", "civil"].map((discipline, index) => ({
              discipline,
              recordId: `00000000-0000-0000-0000-${String(index + 10).padStart(12, "0")}`,
              state: "draft",
              businessVersion: 1,
              concurrencyVersion: 2,
            })),
            freezeAllowedDisciplines: ["architectural"],
            unfreezeAllowedDisciplines: ["architectural"],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    projectId,
  );

  assert.deepEqual(requested, { token: "server-access-token", id: projectId });
  assert.equal(result.status, "ready");
  assert.equal(result.ready, false);
  assert.equal(result.packages.length, 5);
  assert.deepEqual(result.freezeAllowedDisciplines, ["architectural"]);
  assert.deepEqual(result.unfreezeAllowedDisciplines, ["architectural"]);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("fails closed when a readiness projection contradicts its five-discipline G1 blockers or hides the project", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const base = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
  };
  const contradictory = await loadProjectDesignTenderReadiness(
    "opaque-session",
    {
      ...base,
      requestTenderReadiness: async () =>
        projectsResponse(200, {
          data: {
            ready: true,
            missing: ["architectural", "structural", "mep", "low-current", "civil"],
            freezeRefs: [],
            packages: ["architectural", "structural", "mep", "low-current", "civil"].map((discipline, index) => ({
              discipline,
              recordId: `00000000-0000-0000-0000-${String(index + 10).padStart(12, "0")}`,
              state: "draft",
              businessVersion: 1,
              concurrencyVersion: 1,
            })),
            freezeAllowedDisciplines: ["architectural"],
            unfreezeAllowedDisciplines: [],
          },
        }),
    },
    projectId,
  );
  assert.deepEqual(contradictory, { status: "unavailable" });

  const hidden = await loadProjectDesignTenderReadiness(
    "opaque-session",
    { ...base, requestTenderReadiness: async () => projectsResponse(404, {}) },
    projectId,
  );
  assert.deepEqual(hidden, { status: "inaccessible" });
});

test("fails closed when a purported frozen package reference does not bind to its server package", async () => {
  const projectId = "00000000-0000-0000-0000-000000000001";
  const result = await loadProjectDesignTenderReadiness(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderReadiness: async () =>
        projectsResponse(200, {
          data: {
            ready: true,
            missing: [],
            freezeRefs: ["architectural", "structural", "mep", "low-current", "civil"].map((discipline, index) => ({
              discipline,
              package: {
                recordType: "design.discipline-package",
                recordId: `00000000-0000-0000-0000-${String(index + 30).padStart(12, "0")}`,
                businessVersion: 2,
              },
              includedRevisions: [],
            })),
            packages: ["architectural", "structural", "mep", "low-current", "civil"].map((discipline, index) => ({
              discipline,
              recordId: `00000000-0000-0000-0000-${String(index + 10).padStart(12, "0")}`,
              state: "frozen",
              businessVersion: 2,
              concurrencyVersion: 3,
            })),
            freezeAllowedDisciplines: [],
            unfreezeAllowedDisciplines: ["architectural"],
          },
        }),
    },
    projectId,
  );

  assert.deepEqual(result, { status: "unavailable" });
});

test("submits an idempotent freeze through the current server session and fails closed on blocked packages", async () => {
  const input = {
    projectId: "00000000-0000-0000-0000-000000000001",
    discipline: "architectural",
    recordId: "00000000-0000-0000-0000-000000000010",
    businessVersion: 1,
    concurrencyVersion: 2,
    commandId: "00000000-0000-0000-0000-000000000099",
  };
  let submitted;
  const success = await submitDesignDisciplineFreeze(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestFreeze: async (token, command) => {
        submitted = { token, command };
        return projectsResponse(201, {
          data: { outcome: "committed", record: { recordType: "design.discipline-package", recordId: input.recordId } },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    input,
  );
  assert.deepEqual(success, { status: "frozen" });
  assert.deepEqual(submitted, { token: "server-access-token", command: input });

  const blocked = await submitDesignDisciplineFreeze(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestFreeze: async () =>
        projectsResponse(422, {
          error: {
            code: "GUARD_FAILED",
            blockers: [
              {
                type: "drawing-not-approved",
                drawingId: "00000000-0000-0000-0000-000000000010",
                drawingNumber: "ARC-101",
                currentRevisionStatus: "submitted",
              },
            ],
          },
        }),
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    input,
  );
  assert.deepEqual(blocked, {
    status: "blocked",
    blockers: [
      {
        type: "drawing-not-approved",
        drawingId: "00000000-0000-0000-0000-000000000010",
        drawingNumber: "ARC-101",
        status: "submitted",
      },
    ],
  });
});

test("submits a reasoned unfreeze through the current server session", async () => {
  const input = {
    projectId: "00000000-0000-0000-0000-000000000001",
    discipline: "architectural",
    recordId: "00000000-0000-0000-0000-000000000010",
    businessVersion: 2,
    concurrencyVersion: 2,
    commandId: "00000000-0000-0000-0000-000000000100",
    reason: "Reopen after the formal owner coordination review.",
  };
  let submitted;
  const result = await submitDesignDisciplineUnfreeze(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestUnfreeze: async (token, command) => {
        submitted = { token, command };
        return projectsResponse(201, {
          data: { outcome: "committed", record: { recordType: "design.discipline-package", recordId: input.recordId } },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    input,
  );
  assert.deepEqual(result, { status: "unfrozen" });
  assert.deepEqual(submitted, { token: "server-access-token", command: input });
  assert.deepEqual(
    await submitDesignDisciplineUnfreeze(
      "opaque-session",
      {
        getSessionCredentials: async () => session(),
        refreshTokens: async () => null,
        rotateSession: async () => false,
        requestUnfreeze: async () => projectsResponse(201, {}),
        now: () => Date.now(),
      },
      { ...input, reason: "   " },
    ),
    { status: "invalid" },
  );
});

test("fails closed on malformed or inaccessible Design drawing responses", async () => {
  const base = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  };
  const projectId = "00000000-0000-0000-0000-000000000001";

  assert.deepEqual(
    await loadProjectDesignDrawings(
      null,
      { ...base, requestDrawings: async () => projectsResponse(200, {}) },
      projectId,
    ),
    { status: "unauthenticated" },
  );
  assert.deepEqual(
    await loadProjectDesignDrawings(
      "opaque-session",
      { ...base, requestDrawings: async () => projectsResponse(404, {}) },
      projectId,
    ),
    { status: "inaccessible" },
  );
  assert.deepEqual(
    await loadProjectDesignDrawings(
      "opaque-session",
      {
        ...base,
        requestDrawings: async () =>
          projectsResponse(200, { data: { project_id: projectId, drawings: [{ id: "x" }] } }),
      },
      projectId,
    ),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await loadProjectDesignDrawings(
      "opaque-session",
      { ...base, requestDrawings: async () => projectsResponse(200, {}) },
      "bad-id",
    ),
    { status: "inaccessible" },
  );
});

test("loads only scoped Design revision metadata and drops Evidence details using the current server session", async () => {
  let request;
  const result = await loadProjectDesignDrawingRevisions(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestRevisions: async (token, projectId, drawingId) => {
        request = { token, projectId, drawingId };
        return projectsResponse(200, {
          data: {
            project_id: "00000000-0000-0000-0000-000000000001",
            drawing_id: "00000000-0000-0000-0000-000000000002",
            revisions: [
              {
                revision_id: "00000000-0000-0000-0000-000000000003",
                drawing_id: "00000000-0000-0000-0000-000000000002",
                revision_code: "A",
                status: "draft",
                file_version_id: "00000000-0000-0000-0000-000000000004",
                evidence_uploader_actor_id: "00000000-0000-0000-0000-000000000006",
                evidence_uploaded_at: "2026-10-25T06:20:30Z",
                record_version: 2,
                business_version: 1,
                created_at: "2026-10-25T09:00:00+03:00",
                evidence_ref: { checksumSha256: "private" },
                storage_key: "private",
              },
              {
                revision_id: "00000000-0000-0000-0000-000000000005",
                drawing_id: "00000000-0000-0000-0000-000000000002",
                revision_code: "B",
                status: "awaiting_evidence",
                file_version_id: null,
                evidence_uploader_actor_id: null,
                evidence_uploaded_at: null,
                record_version: 1,
                business_version: 1,
                created_at: "2026-10-25T10:00:00+03:00",
              },
            ],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    "00000000-0000-0000-0000-000000000001",
    "00000000-0000-0000-0000-000000000002",
  );

  assert.deepEqual(request, {
    token: "server-access-token",
    projectId: "00000000-0000-0000-0000-000000000001",
    drawingId: "00000000-0000-0000-0000-000000000002",
  });
  assert.deepEqual(result, {
    status: "ready",
    projectId: "00000000-0000-0000-0000-000000000001",
    drawingId: "00000000-0000-0000-0000-000000000002",
    revisions: [
      {
        revisionId: "00000000-0000-0000-0000-000000000003",
        revisionCode: "A",
        status: "draft",
        fileVersionId: "00000000-0000-0000-0000-000000000004",
        evidenceUploaderActorId: "00000000-0000-0000-0000-000000000006",
        evidenceUploadedAt: "2026-10-25T06:20:30Z",
        recordVersion: 2,
        businessVersion: 1,
        createdAt: "2026-10-25T09:00:00+03:00",
      },
      {
        revisionId: "00000000-0000-0000-0000-000000000005",
        revisionCode: "B",
        status: "awaiting_evidence",
        fileVersionId: null,
        evidenceUploaderActorId: null,
        evidenceUploadedAt: null,
        recordVersion: 1,
        businessVersion: 1,
        createdAt: "2026-10-25T10:00:00+03:00",
      },
    ],
  });
  assert.equal(JSON.stringify(result).includes("private"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("loads revisions through the CEO decision states without exposing private evidence details", async () => {
  const result = await loadProjectDesignDrawingRevisions(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestRevisions: async () =>
        projectsResponse(200, {
          data: {
            project_id: "00000000-0000-0000-0000-000000000001",
            drawing_id: "00000000-0000-0000-0000-000000000002",
            revisions: ["pending-ceo-approval", "approved", "rejected"].map((status, index) => ({
              revision_id: `00000000-0000-4000-8000-00000000000${index + 3}`,
              drawing_id: "00000000-0000-0000-0000-000000000002",
              revision_code: String.fromCharCode(65 + index),
              status,
              file_version_id: "00000000-0000-0000-0000-000000000004",
              evidence_uploader_actor_id: "00000000-0000-0000-0000-000000000006",
              evidence_uploaded_at: "2026-10-25T06:20:30Z",
              record_version: 3,
              business_version: 2,
              created_at: "2026-10-25T09:00:00+03:00",
              storage_key: "must-not-be-returned",
            })),
          },
        }),
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    "00000000-0000-0000-0000-000000000001",
    "00000000-0000-0000-0000-000000000002",
  );

  assert.equal(result.status, "ready");
  assert.deepEqual(
    result.revisions.map(({ status }) => status),
    ["pending-ceo-approval", "approved", "rejected"],
  );
  assert.equal("storageKey" in result.revisions[0], false);
});

test("fails closed when a decided Design revision has no exact evidence version", async () => {
  const result = await loadProjectDesignDrawingRevisions(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestRevisions: async () =>
        projectsResponse(200, {
          data: {
            project_id: "00000000-0000-0000-0000-000000000001",
            drawing_id: "00000000-0000-0000-0000-000000000002",
            revisions: [
              {
                revision_id: "00000000-0000-4000-8000-000000000003",
                drawing_id: "00000000-0000-0000-0000-000000000002",
                revision_code: "A",
                status: "pending-ceo-approval",
                file_version_id: null,
                evidence_uploader_actor_id: null,
                evidence_uploaded_at: null,
                record_version: 3,
                business_version: 2,
                created_at: "2026-10-25T09:00:00+03:00",
              },
            ],
          },
        }),
    },
    "00000000-0000-0000-0000-000000000001",
    "00000000-0000-0000-0000-000000000002",
  );

  assert.deepEqual(result, { status: "unavailable" });
});

test("submits Design sign-off and CEO decisions with the exact current revision through the server session", async () => {
  const input = {
    projectId: "00000000-0000-0000-0000-000000000001",
    drawingId: "00000000-0000-0000-0000-000000000002",
    revisionId: "00000000-0000-0000-0000-000000000003",
    action: "reject",
    commandId: "00000000-0000-0000-0000-000000000099",
    businessVersion: 2,
    concurrencyVersion: 3,
    reason: "Update the submitted coordination details.",
  };
  let submitted;
  const result = await submitDesignRevisionDecision(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDecision: async (token, command) => {
        submitted = { token, command };
        return projectsResponse(201, {
          data: {
            outcome: "committed",
            record: { recordType: "design.drawing-revision", recordId: input.revisionId, businessVersion: 2 },
            versions: { businessVersion: 2, concurrencyVersion: 4 },
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    input,
  );

  assert.deepEqual(result, { status: "submitted" });
  assert.deepEqual(submitted, { token: "server-access-token", command: input });
});

test("rejects a Design decision request without a valid rejection reason before contacting the API", async () => {
  let requested = false;
  const result = await submitDesignRevisionDecision(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDecision: async () => {
        requested = true;
        return projectsResponse(201, {});
      },
    },
    {
      projectId: "00000000-0000-0000-0000-000000000001",
      drawingId: "00000000-0000-0000-0000-000000000002",
      revisionId: "00000000-0000-0000-0000-000000000003",
      action: "reject",
      commandId: "00000000-0000-0000-0000-000000000099",
      businessVersion: 2,
      concurrencyVersion: 3,
      reason: "   ",
    },
  );

  assert.deepEqual(result, { status: "invalid" });
  assert.equal(requested, false);
});

test("does not report sign-off success when the API returns a different business version", async () => {
  const result = await submitDesignRevisionDecision(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDecision: async () =>
        projectsResponse(201, {
          data: {
            outcome: "committed",
            record: {
              recordType: "design.drawing-revision",
              recordId: "00000000-0000-0000-0000-000000000003",
              businessVersion: 99,
            },
            versions: { businessVersion: 99, concurrencyVersion: 4 },
          },
        }),
    },
    {
      projectId: "00000000-0000-0000-0000-000000000001",
      drawingId: "00000000-0000-0000-0000-000000000002",
      revisionId: "00000000-0000-0000-0000-000000000003",
      action: "signoff",
      commandId: "00000000-0000-0000-0000-000000000099",
      businessVersion: 2,
      concurrencyVersion: 3,
    },
  );

  assert.deepEqual(result, { status: "unavailable" });
});

test("loads only the current permitted project summary through the server session", async () => {
  let request;
  const result = await loadProjectDetails(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestProject: async (token, projectId, selectors) => {
        request = { token, projectId, selectors };
        return projectsResponse(200, {
          data: {
            id: projectId,
            label: "North Tower",
            record_version: 4,
            owner_company_id: "not-public",
            settings_source_refs: ["not-public"],
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    "00000000-0000-0000-0000-000000000001",
    { phase: "Design", designDiscipline: "architectural" },
  );

  assert.deepEqual(request, {
    token: "server-access-token",
    projectId: "00000000-0000-0000-0000-000000000001",
    selectors: { phase: "Design", designDiscipline: "architectural" },
  });
  assert.deepEqual(result, {
    status: "ready",
    project: { id: "00000000-0000-0000-0000-000000000001", label: "North Tower", recordVersion: 4 },
  });
  assert.equal(JSON.stringify(result).includes("owner_company_id"), false);
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("project details fail closed for bad IDs, inaccessible projects, and malformed responses", async () => {
  const base = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  };
  const projectId = "00000000-0000-0000-0000-000000000001";

  assert.deepEqual(
    await loadProjectDetails(null, { ...base, requestProject: async () => projectsResponse(200, {}) }, projectId),
    { status: "unauthenticated" },
  );
  assert.deepEqual(
    await loadProjectDetails(
      "opaque-session",
      { ...base, requestProject: async () => projectsResponse(404, {}) },
      projectId,
    ),
    { status: "inaccessible" },
  );
  assert.deepEqual(
    await loadProjectDetails(
      "opaque-session",
      {
        ...base,
        requestProject: async () => projectsResponse(200, { data: { id: projectId, label: "", record_version: 0 } }),
      },
      projectId,
    ),
    { status: "unavailable" },
  );
  assert.deepEqual(
    await loadProjectDetails(
      "opaque-session",
      { ...base, requestProject: async () => projectsResponse(200, {}) },
      "bad-id",
    ),
    { status: "inaccessible" },
  );
});

test("loads only the authenticated customer account fields from the server session", async () => {
  let requestToken;
  const result = await loadCurrentCustomer("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestCurrentCustomer: async (token) => {
      requestToken = token;
      return projectsResponse(200, {
        data: {
          id: "60000000-0000-0000-0000-000000000001",
          label: "Current customer account",
          company_id: "50000000-0000-0000-0000-000000000001",
          record_version: 3,
          email: "must-not-be-exposed@example.test",
          permissions: ["admin"],
        },
      });
    },
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  });

  assert.equal(requestToken, "server-access-token");
  assert.deepEqual(result, {
    status: "ready",
    customer: {
      id: "60000000-0000-0000-0000-000000000001",
      label: "Current customer account",
      companyId: "50000000-0000-0000-0000-000000000001",
      recordVersion: 3,
    },
  });
  assert.equal(JSON.stringify(result).includes("must-not-be-exposed"), false);
  assert.equal(JSON.stringify(result).includes("permissions"), false);
});

test("current customer lookup denies unsupported principals and fails closed on malformed responses", async () => {
  const base = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2029-01-01T00:00:00.000Z"),
  };

  assert.deepEqual(
    await loadCurrentCustomer("opaque-session", {
      ...base,
      requestCurrentCustomer: async () => projectsResponse(403, { error: "unsupported" }),
    }),
    { status: "unsupported" },
  );
  assert.deepEqual(
    await loadCurrentCustomer("opaque-session", {
      ...base,
      requestCurrentCustomer: async () =>
        projectsResponse(200, { data: { id: "x", label: "", company_id: "y", record_version: 0 } }),
    }),
    { status: "unavailable" },
  );
});

test("uploads then attaches exact Design evidence through separate API commands without returning credentials", async () => {
  const events = [];
  const file = { name: "ARC-101-A.dwg", syntheticBytes: true };
  const result = await submitDesignRevisionEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestEvidenceUpload: async (token, input) => {
        events.push(["upload", token, input]);
        return projectsResponse(201, {
          data: {
            file_version_id: "00000000-0000-0000-0000-000000000013",
            filename: "ARC-101-A.dwg",
            media_type: "application/octet-stream",
            uploader_actor_id: "00000000-0000-0000-0000-000000000014",
            project_id: "00000000-0000-0000-0000-000000000011",
            server_recorded_at: "2026-10-25T09:00:00Z",
            object_version_id: "private",
            checksum_sha256: "private",
          },
        });
      },
      requestEvidenceAttach: async (token, input) => {
        events.push(["attach", token, input]);
        return projectsResponse(201, {
          data: {
            revision_id: input.revisionId,
            file_version_id: input.fileVersionId,
            status: "draft",
            record_version: 2,
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    {
      projectId: "00000000-0000-0000-0000-000000000011",
      drawingId: "00000000-0000-0000-0000-000000000012",
      revisionId: "00000000-0000-0000-0000-000000000015",
      uploadCommandId: "00000000-0000-0000-0000-000000000016",
      attachCommandId: "00000000-0000-0000-0000-000000000017",
      file,
    },
  );

  assert.deepEqual(
    events.map(([name]) => name),
    ["upload", "attach"],
  );
  assert.deepEqual(events[0][2], {
    projectId: "00000000-0000-0000-0000-000000000011",
    drawingId: "00000000-0000-0000-0000-000000000012",
    revisionId: "00000000-0000-0000-0000-000000000015",
    commandId: "00000000-0000-0000-0000-000000000016",
    file,
  });
  assert.deepEqual(events[1][2], {
    projectId: "00000000-0000-0000-0000-000000000011",
    drawingId: "00000000-0000-0000-0000-000000000012",
    revisionId: "00000000-0000-0000-0000-000000000015",
    commandId: "00000000-0000-0000-0000-000000000017",
    fileVersionId: "00000000-0000-0000-0000-000000000013",
  });
  assert.deepEqual(result, {
    status: "attached",
    revisionId: "00000000-0000-0000-0000-000000000015",
    fileVersionId: "00000000-0000-0000-0000-000000000013",
    revisionStatus: "draft",
    recordVersion: 2,
  });
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("retains the exact uploaded version for retry when attachment fails", async () => {
  const attachCalls = [];
  const result = await submitDesignRevisionEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestEvidenceUpload: async () =>
        projectsResponse(200, {
          data: {
            file_version_id: "00000000-0000-0000-0000-000000000023",
            filename: "ARC-101-A.dwg",
            media_type: "application/octet-stream",
            uploader_actor_id: "00000000-0000-0000-0000-000000000024",
            project_id: "00000000-0000-0000-0000-000000000021",
            server_recorded_at: "2026-10-25T09:00:00Z",
          },
        }),
      requestEvidenceAttach: async (_token, input) => {
        attachCalls.push(input);
        return projectsResponse(503, { error: "private detail" });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    {
      projectId: "00000000-0000-0000-0000-000000000021",
      drawingId: "00000000-0000-0000-0000-000000000022",
      revisionId: "00000000-0000-0000-0000-000000000025",
      uploadCommandId: "00000000-0000-0000-0000-000000000026",
      attachCommandId: "00000000-0000-0000-0000-000000000027",
      file: { name: "ARC-101-A.dwg" },
    },
  );

  assert.equal(attachCalls.length, 1);
  assert.deepEqual(result, {
    status: "uploaded",
    revisionId: "00000000-0000-0000-0000-000000000025",
    fileVersionId: "00000000-0000-0000-0000-000000000023",
    attachStatus: "unavailable",
  });
});

test("retries attachment with the same command and exact file version", async () => {
  let request;
  const result = await retryDesignRevisionEvidenceAttach(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestEvidenceAttach: async (token, input) => {
        request = { token, input };
        return projectsResponse(200, {
          data: {
            revision_id: input.revisionId,
            file_version_id: input.fileVersionId,
            status: "draft",
            record_version: 2,
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00.000Z"),
    },
    {
      projectId: "00000000-0000-0000-0000-000000000031",
      drawingId: "00000000-0000-0000-0000-000000000032",
      revisionId: "00000000-0000-0000-0000-000000000033",
      attachCommandId: "00000000-0000-0000-0000-000000000034",
      fileVersionId: "00000000-0000-0000-0000-000000000035",
    },
  );

  assert.deepEqual(request, {
    token: "server-access-token",
    input: {
      projectId: "00000000-0000-0000-0000-000000000031",
      drawingId: "00000000-0000-0000-0000-000000000032",
      revisionId: "00000000-0000-0000-0000-000000000033",
      commandId: "00000000-0000-0000-0000-000000000034",
      fileVersionId: "00000000-0000-0000-0000-000000000035",
    },
  });
  assert.deepEqual(result, {
    status: "attached",
    revisionId: "00000000-0000-0000-0000-000000000033",
    fileVersionId: "00000000-0000-0000-0000-000000000035",
    revisionStatus: "draft",
    recordVersion: 2,
  });
});

test("loads only active Tender work fields through the current server session", async () => {
  const workFieldId = "00000000-0000-4000-8000-000000000091";
  const result = await loadActiveTenderWorkFields("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestTenderWorkFields: async (token) => {
      assert.equal(token, "server-access-token");
      return projectsResponse(200, { data: [{ id: workFieldId, code: "FIELD-1", label: "Platform field" }] });
    },
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });
  assert.deepEqual(result, {
    status: "ready",
    workFields: [{ id: workFieldId, code: "FIELD-1", label: "Platform field" }],
  });
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("rejects malformed Tender work-field catalogue projections", async () => {
  const result = await loadActiveTenderWorkFields("opaque-session", {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestTenderWorkFields: async () =>
      projectsResponse(200, { data: [{ id: "not-a-uuid", code: "F", label: "Field" }] }),
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  });
  assert.deepEqual(result, { status: "unavailable" });
});

test("publishes an Owner Tender package through the current session and returns only its public identity", async () => {
  const projectId = "00000000-0000-4000-8000-000000000092";
  const tenderId = "00000000-0000-4000-8000-000000000093";
  const input = {
    commandId: "publish-command-001",
    workFieldId: "00000000-0000-4000-8000-000000000094",
    scope: { kind: "sections", sectionRefs: ["02"] },
    boqFileVersionId: "00000000-0000-4000-8000-000000000095",
    specificationFileVersionIds: ["00000000-0000-4000-8000-000000000096"],
    conditionFileVersionIds: ["00000000-0000-4000-8000-000000000097"],
    proposedPenaltyText: "Owner supplied tender terms",
    bidBondRequired: false,
    bidBondRequirementText: null,
    requiredEvidenceFormats: {
      companyRegistration: ["application/pdf"],
      projectHistory: ["application/pdf"],
      employeeCount: ["application/pdf"],
      equipment: ["application/pdf"],
      financialStatements: ["application/pdf"],
      solvencyLetter: ["application/pdf"],
    },
    prequalification: { initialDeadline: "2030-01-01T00:00:00Z", resubmissionDeadline: "2030-01-02T00:00:00Z" },
    bidDeadline: "2030-01-03T00:00:00Z",
    openingAt: "2030-01-04T00:00:00Z",
  };
  const result = await publishTenderPackage(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPublishTenderPackage: async (token, id, payload, commandId) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, projectId);
        assert.equal(commandId, input.commandId);
        assert.equal(payload.work_field_id, input.workFieldId);
        assert.deepEqual(payload.scope, { kind: "sections", section_refs: ["02"] });
        return projectsResponse(201, { data: { record: { recordId: tenderId }, packageNumber: "TND-20300101-001" } });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    projectId,
    input,
  );
  assert.deepEqual(result, { status: "published", tenderId, packageNumber: "TND-20300101-001" });
  assert.equal(JSON.stringify(result).includes("server-access-token"), false);
});

test("preserves Tender publication gate blockers and rejects an invalid project or command", async () => {
  const projectId = "00000000-0000-4000-8000-000000000092";
  const input = {
    commandId: "publish-command-001",
    workFieldId: "00000000-0000-4000-8000-000000000094",
    scope: { kind: "full_project", sectionRefs: [] },
    boqFileVersionId: "00000000-0000-4000-8000-000000000095",
    specificationFileVersionIds: ["00000000-0000-4000-8000-000000000096"],
    conditionFileVersionIds: ["00000000-0000-4000-8000-000000000097"],
    proposedPenaltyText: "Owner supplied terms",
    bidBondRequired: false,
    bidBondRequirementText: null,
    requiredEvidenceFormats: {
      companyRegistration: ["application/pdf"],
      projectHistory: ["application/pdf"],
      employeeCount: ["application/pdf"],
      equipment: ["application/pdf"],
      financialStatements: ["application/pdf"],
      solvencyLetter: ["application/pdf"],
    },
    prequalification: { initialDeadline: "2030-01-01T00:00:00Z", resubmissionDeadline: "2030-01-02T00:00:00Z" },
    bidDeadline: "2030-01-03T00:00:00Z",
    openingAt: "2030-01-04T00:00:00Z",
  };
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPublishTenderPackage: async () =>
      projectsResponse(422, {
        error: {
          code: "TENDER_GUARD_FAILED",
          blockers: [{ type: "design-freeze-not-current", discipline: "structural" }],
        },
      }),
    now: () => Date.parse("2029-01-01T00:00:00Z"),
  };
  assert.deepEqual(await publishTenderPackage("opaque-session", dependencies, projectId, input), {
    status: "blocked",
    blockers: [{ type: "design-freeze-not-current", discipline: "structural" }],
  });
  assert.deepEqual(await publishTenderPackage("opaque-session", dependencies, "invalid", input), { status: "invalid" });
  assert.deepEqual(
    await publishTenderPackage("opaque-session", dependencies, projectId, {
      ...input,
      scope: { kind: "sections", sectionRefs: [] },
    }),
    { status: "invalid" },
  );
  assert.deepEqual(
    await publishTenderPackage("opaque-session", dependencies, projectId, {
      ...input,
      scope: { kind: "sections", sectionRefs: ["01", "02"] },
    }),
    { status: "invalid" },
  );
});

test("loads only validated project document metadata and removes private evidence fields", async () => {
  const projectId = "00000000-0000-4000-8000-000000000081";
  const result = await loadProjectDocuments(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestProjectDocuments: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, projectId);
        return projectsResponse(200, {
          data: [
            {
              id: "00000000-0000-4000-8000-000000000082",
              kind: "boq",
              title: "BOQ",
              version: 2,
              is_current: true,
              file_version_id: "00000000-0000-4000-8000-000000000083",
              file_version: {
                file_version_id: "00000000-0000-4000-8000-000000000083",
                filename: "boq.pdf",
                media_type: "application/pdf",
                checksum_sha256: "secret",
                storage_key: "secret",
              },
            },
          ],
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    projectId,
  );
  assert.deepEqual(result, {
    status: "ready",
    documents: [
      {
        id: "00000000-0000-4000-8000-000000000082",
        kind: "boq",
        title: "BOQ",
        version: 2,
        isCurrent: true,
        fileVersionId: "00000000-0000-4000-8000-000000000083",
        filename: "boq.pdf",
        mediaType: "application/pdf",
      },
    ],
  });
});

test("uploads project documents through the current server session and returns only the exact registered version", async () => {
  const projectId = "00000000-0000-4000-8000-000000000081";
  const input = {
    commandId: "00000000-0000-4000-8000-000000000084",
    documentId: "00000000-0000-4000-8000-000000000082",
    kind: "boq",
    title: "BOQ",
    expectedVersion: 1,
    file: new File(["boq"], "boq.pdf", { type: "application/pdf" }),
  };
  const result = await uploadProjectDocument(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestProjectDocumentUpload: async (token, id, payload) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, projectId);
        assert.equal(payload.expectedVersion, 1);
        return projectsResponse(201, {
          data: {
            id: input.documentId,
            version: 2,
            file_version: { file_version_id: "00000000-0000-4000-8000-000000000085", storage_key: "secret" },
          },
        });
      },
      now: () => Date.parse("2029-01-01T00:00:00Z"),
    },
    projectId,
    input,
  );
  assert.deepEqual(result, {
    status: "uploaded",
    documentId: input.documentId,
    version: 2,
    fileVersionId: "00000000-0000-4000-8000-000000000085",
  });
});

test("Contractor inspection options expose only validated current work and drawing selectors", async () => {
  const contractId = "00000000-0000-4000-8000-000000000481";
  const itemId = "00000000-0000-4000-8000-000000000482";
  const drawingId = "00000000-0000-4000-8000-000000000483";
  const ncrId = "00000000-0000-4000-8000-000000000484";
  const answerId = "00000000-0000-4000-8000-000000000498";
  const result = await loadSiteInspectionSubmissionOptions(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteInspectionOptions: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return projectsResponse(200, {
          data: {
            items: [
              {
                id: itemId,
                itemCode: "STR-01",
                description: "Column concrete",
                discipline: "Structural",
                unit: "m3",
                location: "Grid A1",
                sourceFileVersionId: "secret",
                drawings: [
                  {
                    id: drawingId,
                    businessVersion: 2,
                    drawingNumber: "SD-01",
                    title: "Column reinforcement",
                    discipline: "Structural",
                    storageLocation: "secret",
                  },
                ],
              },
            ],
            redoNcrs: [
              {
                id: ncrId,
                businessVersion: 1,
                workItemId: itemId,
                discipline: "Structural",
                locationGrid: "Grid A1",
                reason: "Repair the cracked column.",
                privateFileVersionId: "secret",
              },
            ],
            rfiAnswers: [
              {
                answerRef: { recordType: "site-rfi-answer", recordId: answerId, businessVersion: 2 },
                subject: "Clarify the corrected column detail",
                issuedAt: "2026-10-27T10:00:00Z",
                requiresReinspection: true,
                fileVersionId: "secret",
              },
            ],
          },
        });
      },
    },
    contractId,
  );
  assert.deepEqual(result, {
    status: "ready",
    items: [
      {
        id: itemId,
        itemCode: "STR-01",
        description: "Column concrete",
        discipline: "Structural",
        unit: "m3",
        location: "Grid A1",
        drawings: [
          {
            id: drawingId,
            businessVersion: 2,
            drawingNumber: "SD-01",
            title: "Column reinforcement",
            discipline: "Structural",
          },
        ],
      },
    ],
    redoNcrs: [
      {
        id: ncrId,
        businessVersion: 1,
        workItemId: itemId,
        discipline: "Structural",
        locationGrid: "Grid A1",
        reason: "Repair the cracked column.",
      },
    ],
    rfiAnswers: [
      {
        answerRef: { recordId: answerId, businessVersion: 2 },
        subject: "Clarify the corrected column detail",
        issuedAt: "2026-10-27T10:00:00Z",
        requiresReinspection: true,
      },
    ],
  });
  const malformed = await loadSiteInspectionSubmissionOptions(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteInspectionOptions: async () =>
        projectsResponse(200, { data: { items: [{ id: itemId, drawings: [] }] } }),
    },
    contractId,
  );
  assert.deepEqual(malformed, { status: "unavailable" });
});

test("Contractor inspection evidence upload and submission use only the current session and opaque IDs", async () => {
  const ncrId = "00000000-0000-4000-8000-000000000497";
  const answerId = "00000000-0000-4000-8000-000000000499";
  const input = {
    contractId: "00000000-0000-4000-8000-000000000491",
    inspectionId: "00000000-0000-4000-8000-000000000492",
    commandId: "00000000-0000-4000-8000-000000000493",
    workItemId: "00000000-0000-4000-8000-000000000494",
    drawingId: "00000000-0000-4000-8000-000000000495",
    drawingBusinessVersion: 2,
    file: new File(["photo"], "site.jpg", { type: "image/jpeg" }),
  };
  const fileVersionId = "00000000-0000-4000-8000-000000000496";
  const uploaded = await uploadSiteInspectionEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteInspectionEvidence: async (token, value) => {
        assert.equal(token, "server-access-token");
        assert.equal(value.workItemId, input.workItemId);
        return projectsResponse(201, { data: { file_version_id: fileVersionId } });
      },
    },
    input,
  );
  assert.deepEqual(uploaded, { status: "uploaded", fileVersionId });

  const submitted = await submitSiteInspection(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteSubmit: async (token, value) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(value.evidenceFileVersionIds, [fileVersionId]);
        assert.deepEqual(value.ncrRef, { id: ncrId, businessVersion: 1 });
        assert.deepEqual(value.rfiAnswerRef, { id: answerId, businessVersion: 2 });
        return projectsResponse(201, { data: { outcome: "committed" } });
      },
    },
    {
      contractId: input.contractId,
      inspectionId: input.inspectionId,
      commandId: input.commandId,
      workItemId: input.workItemId,
      drawingId: input.drawingId,
      drawingBusinessVersion: 2,
      evidenceFileVersionIds: [fileVersionId],
      locationGrid: "Grid A1",
      activity: "Finished column reinforcement",
      discipline: "Structural",
      inspectionType: "standard",
      ncrRef: { id: ncrId, businessVersion: 1 },
      rfiAnswerRef: { id: answerId, businessVersion: 2 },
    },
  );
  assert.deepEqual(submitted, { status: "submitted" });

  const invalidNcr = await submitSiteInspection(
    "opaque-session",
    {},
    {
      contractId: input.contractId,
      inspectionId: input.inspectionId,
      commandId: input.commandId,
      workItemId: input.workItemId,
      drawingId: input.drawingId,
      drawingBusinessVersion: 2,
      evidenceFileVersionIds: [fileVersionId],
      locationGrid: "Grid A1",
      activity: "Finished column reinforcement",
      discipline: "Structural",
      inspectionType: "standard",
      ncrRef: { id: ncrId, businessVersion: 0 },
    },
  );
  assert.deepEqual(invalidNcr, { status: "invalid" });

  const invalidRfiAnswer = await submitSiteInspection(
    "opaque-session",
    {},
    {
      contractId: input.contractId,
      inspectionId: input.inspectionId,
      commandId: input.commandId,
      workItemId: input.workItemId,
      drawingId: input.drawingId,
      drawingBusinessVersion: 2,
      evidenceFileVersionIds: [fileVersionId],
      locationGrid: "Grid A1",
      activity: "Finished column reinforcement",
      discipline: "Structural",
      inspectionType: "standard",
      rfiAnswerRef: { id: answerId, businessVersion: 0 },
    },
  );
  assert.deepEqual(invalidRfiAnswer, { status: "invalid" });
});

test("Site RFI adapters allowlist current drawing sources and preserve retry-safe command boundaries", async () => {
  const contractId = "00000000-0000-4000-8000-000000000111";
  const rfiId = "00000000-0000-4000-8000-000000000112";
  const commandId = "00000000-0000-4000-8000-000000000113";
  const drawingId = "00000000-0000-4000-8000-000000000114";
  const drawing = {
    id: drawingId,
    businessVersion: 2,
    drawingNumber: "S-100",
    title: "Column details",
    discipline: "Structural",
    fileVersionId,
    storageLocation: "/private/path",
  };
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteRfiOptions: async (token, id) => {
      assert.equal(token, "server-access-token");
      assert.equal(id, contractId);
      return projectsResponse(200, { data: { items: [drawing] } });
    },
  };
  const options = await loadSiteRfiSubmissionOptions("opaque-session", dependencies, contractId);
  assert.deepEqual(options, {
    status: "ready",
    items: [
      { id: drawingId, businessVersion: 2, drawingNumber: "S-100", title: "Column details", discipline: "Structural" },
    ],
  });

  const input = {
    contractId,
    rfiId,
    commandId,
    subject: "Clarify splice detail",
    question: "Please confirm the current lap splice.",
    drawingId,
    drawingBusinessVersion: 2,
    attachmentFileVersionIds: [fileVersionId],
  };
  const uploaded = await uploadSiteRfiQuestionAttachment(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteRfiQuestionAttachment: async (token, command) => {
        assert.equal(token, "server-access-token");
        assert.equal(command.contractId, contractId);
        assert.equal(command.rfiId, rfiId);
        return projectsResponse(201, { data: { file_version_id: fileVersionId } });
      },
    },
    { contractId, rfiId, commandId, file: new File(["pdf"], "detail.pdf", { type: "application/pdf" }) },
  );
  assert.deepEqual(uploaded, { status: "uploaded", fileVersionId });

  const submitted = await submitSiteRfiQuestion(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteRfiSubmit: async (token, command) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(command, input);
        return projectsResponse(201, { data: { state: "submitted" } });
      },
    },
    input,
  );
  assert.deepEqual(submitted, { status: "submitted" });

  const inaccessible = await loadSiteRfiSubmissionOptions(
    "opaque-session",
    {
      ...dependencies,
      requestSiteRfiOptions: async () => projectsResponse(404, {}),
    },
    contractId,
  );
  assert.deepEqual(inaccessible, { status: "inaccessible" });
});

test("Site RFI routing adapter allowlists submitted questions and eligible account selectors", async () => {
  const contractId = "00000000-0000-4000-8000-000000000121";
  const rfiId = "00000000-0000-4000-8000-000000000122";
  const commandId = "00000000-0000-4000-8000-000000000123";
  const assignedCustomerAccountId = "00000000-0000-4000-8000-000000000124";
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteRfiRoutingOptions: async (token, id) => {
      assert.equal(token, "server-access-token");
      assert.equal(id, contractId);
      return projectsResponse(200, {
        data: {
          items: [
            {
              id: rfiId,
              state: "submitted",
              businessVersion: 1,
              subject: "Clarify",
              question: "Confirm detail",
              drawingRefs: [{ recordType: "shop-drawing", recordId: tenderId, businessVersion: 2 }],
              attachmentCount: 1,
              submittedAt: "2026-10-27T10:00:00Z",
              storageLocation: "/private",
            },
          ],
          assignableAccounts: [{ id: assignedCustomerAccountId, label: "Site Engineer", roleId: "untrusted-role" }],
        },
      });
    },
  };
  assert.deepEqual(await loadSiteRfiRoutingOptions("opaque-session", dependencies, contractId), {
    status: "ready",
    items: [
      {
        id: rfiId,
        businessVersion: 1,
        subject: "Clarify",
        question: "Confirm detail",
        drawingRefs: [{ recordId: tenderId, businessVersion: 2 }],
        attachmentCount: 1,
        submittedAt: "2026-10-27T10:00:00Z",
      },
    ],
    assignableAccounts: [{ id: assignedCustomerAccountId, label: "Site Engineer" }],
  });
  assert.deepEqual(
    await assignSiteRfi(
      "opaque-session",
      {
        getSessionCredentials: async () => session(),
        refreshTokens: async () => null,
        rotateSession: async () => false,
        requestSiteRfiAssign: async (token, input) => {
          assert.equal(token, "server-access-token");
          assert.deepEqual(input, { contractId, rfiId, commandId, businessVersion: 1, assignedCustomerAccountId });
          return projectsResponse(201, { data: { state: "routed" } });
        },
      },
      { contractId, rfiId, commandId, businessVersion: 1, assignedCustomerAccountId },
    ),
    { status: "routed" },
  );
});

test("Site RFI history adapter exposes the submitter's formal answer without private evidence fields", async () => {
  const contractId = "00000000-0000-4000-8000-000000000131";
  const rfiId = "00000000-0000-4000-8000-000000000132";
  const drawingId = "00000000-0000-4000-8000-000000000133";
  const revisionId = "00000000-0000-4000-8000-000000000134";
  const result = await loadSiteRfiHistory(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteRfiHistory: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return projectsResponse(200, {
          data: {
            items: [
              {
                id: rfiId,
                businessVersion: 3,
                state: "answered",
                subject: "Clarify beam",
                question: "Confirm spacing",
                submittedAt: "2026-10-27T10:00:00Z",
                drawingRefs: [{ recordType: "shop-drawing", recordId: drawingId, businessVersion: 1 }],
                attachments: [],
                answer: {
                  answerRef: {
                    recordType: "site-rfi-answer",
                    recordId: "00000000-0000-4000-8000-000000000135",
                    businessVersion: 1,
                  },
                  text: "Use Revision A",
                  requiresReinspection: true,
                  reinspectionStatus: "required",
                  followUpInspectionRef: null,
                  issuedAt: "2026-10-27T11:00:00Z",
                  designRevisionRef: {
                    recordType: "design-drawing-revision",
                    recordId: revisionId,
                    businessVersion: 1,
                  },
                  attachments: [{ fileVersionId, filename: "answer.pdf" }],
                },
              },
            ],
          },
        });
      },
    },
    contractId,
  );
  assert.deepEqual(result, {
    status: "ready",
    items: [
      {
        id: rfiId,
        businessVersion: 3,
        state: "answered",
        subject: "Clarify beam",
        question: "Confirm spacing",
        submittedAt: "2026-10-27T10:00:00Z",
        drawingRefs: [{ recordId: drawingId, businessVersion: 1 }],
        attachments: [],
        answer: {
          answerRef: { recordId: "00000000-0000-4000-8000-000000000135", businessVersion: 1 },
          text: "Use Revision A",
          requiresReinspection: true,
          reinspectionStatus: "required",
          followUpInspectionRef: null,
          issuedAt: "2026-10-27T11:00:00Z",
          designRevisionRef: { recordId: revisionId, businessVersion: 1 },
          attachments: [{ fileVersionId, filename: "answer.pdf" }],
        },
      },
    ],
  });
});

test("Site RFI attachment download adapter requires safe private streaming headers", async () => {
  const contractId = "00000000-0000-4000-8000-000000000151";
  const rfiId = "00000000-0000-4000-8000-000000000152";
  const fileVersionId = "00000000-0000-4000-8000-000000000153";
  const result = await downloadSiteRfiAttachment(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteRfiAttachment: async (token, contract, rfi, kind, file) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual([contract, rfi, kind, file], [contractId, rfiId, "answer", fileVersionId]);
        return new Response("private bytes", {
          status: 200,
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Disposition": 'attachment; filename="answer.pdf"',
            "Cache-Control": "private, no-store, max-age=0",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
    contractId,
    rfiId,
    "answer",
    fileVersionId,
  );
  assert.equal(result.status, "ready");
  assert.equal(await result.response.text(), "private bytes");
});

test("Design response adapter allowlists the exact source and sends answer commands without browser-chosen revisions", async () => {
  const contractId = "00000000-0000-4000-8000-000000000141";
  const rfiId = "00000000-0000-4000-8000-000000000142";
  const revisionId = "00000000-0000-4000-8000-000000000143";
  const commandId = "00000000-0000-4000-8000-000000000144";
  const answerId = "00000000-0000-4000-8000-000000000145";
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestSiteRfiResponseOptions: async () =>
      projectsResponse(200, {
        data: {
          items: [
            {
              id: rfiId,
              state: "routed",
              businessVersion: 4,
              subject: "Clarify",
              question: "Confirm the lap.",
              discipline: "Structural",
              canAnswer: true,
              designRevisionRef: { recordType: "design-drawing-revision", recordId: revisionId, businessVersion: 3 },
              fileVersionId: "must-not-escape",
              storageKey: "must-not-escape",
            },
          ],
        },
      }),
    requestSiteRfiAnswer: async (token, input) => {
      assert.equal(token, "server-access-token");
      assert.deepEqual(input, {
        contractId,
        rfiId,
        commandId,
        answerId,
        businessVersion: 4,
        answer: "Use detail A.",
        requiresReinspection: true,
        attachmentFileVersionIds: [fileVersionId],
      });
      return projectsResponse(201, { data: { state: "answered" } });
    },
  };
  assert.deepEqual(await loadSiteRfiResponseOptions("opaque-session", dependencies, contractId), {
    status: "ready",
    items: [
      {
        id: rfiId,
        state: "routed",
        businessVersion: 4,
        subject: "Clarify",
        question: "Confirm the lap.",
        discipline: "Structural",
        canAnswer: true,
        designRevisionRef: { recordId: revisionId, businessVersion: 3 },
      },
    ],
  });
  assert.equal(
    JSON.stringify(await loadSiteRfiResponseOptions("opaque-session", dependencies, contractId)).includes(
      "must-not-escape",
    ),
    false,
  );
  assert.deepEqual(
    await answerSiteRfi("opaque-session", dependencies, {
      contractId,
      rfiId,
      commandId,
      answerId,
      businessVersion: 4,
      answer: "Use detail A.",
      requiresReinspection: true,
      attachmentFileVersionIds: [fileVersionId],
    }),
    { status: "answered" },
  );

  assert.deepEqual(
    await answerSiteRfi(
      "opaque-session",
      { ...dependencies, requestSiteRfiAnswer: async () => projectsResponse(409, {}) },
      {
        contractId,
        rfiId,
        commandId,
        answerId,
        businessVersion: 4,
        answer: "Use detail A.",
        requiresReinspection: false,
        attachmentFileVersionIds: [],
      },
    ),
    { status: "conflict" },
  );
});

test("Design answer attachment adapter keeps the answer owner and exact opaque file version in the server session", async () => {
  const contractId = "00000000-0000-4000-8000-000000000151";
  const rfiId = "00000000-0000-4000-8000-000000000152";
  const answerId = "00000000-0000-4000-8000-000000000153";
  const commandId = "00000000-0000-4000-8000-000000000154";
  const file = new File(["pdf"], "response.pdf", { type: "application/pdf" });
  const result = await uploadSiteRfiAnswerAttachment(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestSiteRfiAnswerAttachment: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(input, { contractId, rfiId, answerId, commandId, file });
        return projectsResponse(201, { data: { file_version_id: fileVersionId, storageKey: "must-not-escape" } });
      },
    },
    { contractId, rfiId, answerId, commandId, file },
  );
  assert.deepEqual(result, { status: "uploaded", fileVersionId });
  assert.equal(JSON.stringify(result).includes("must-not-escape"), false);
});

test("Payment claim options allowlist exact Site facts and strip private evidence pins", async () => {
  const contractId = "00000000-0000-4000-8000-000000000171";
  const quantityId = "00000000-0000-4000-8000-000000000172";
  const decisionId = "00000000-0000-4000-8000-000000000173";
  const inspectionId = "00000000-0000-4000-8000-000000000174";
  const fileVersionId = "00000000-0000-4000-8000-000000000175";
  const result = await loadPaymentIpcClaimOptions(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPaymentIpcClaimOptions: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return projectsResponse(200, {
          items: [
            {
              acceptedQuantityRef: { recordType: "accepted-quantity", recordId: quantityId, businessVersion: 1 },
              gradeDecisionRef: { recordType: "inspection-grade", recordId: decisionId, businessVersion: 1 },
              inspectionRef: { recordType: "inspection-request", recordId: inspectionId, businessVersion: 2 },
              workItemRef: "00000000-0000-4000-8000-000000000177",
              workItemCode: "BOQ-12",
              grade: "B",
              acceptedQuantity: "12.500000000",
              alreadyClaimedQuantity: "4.000000000",
              remainingClaimableQuantity: "8.500000000",
              unit: "m3",
              conditions: [
                {
                  description: "Patch area",
                  responsibleCompanyId: "00000000-0000-4000-8000-000000000176",
                  status: "open",
                },
              ],
              evidenceFileVersionIds: [fileVersionId],
              objectVersionId: "private-object",
              evidenceRefs: [{ checksumSha256: "private-checksum" }],
            },
          ],
        });
      },
    },
    contractId,
  );
  assert.deepEqual(result, {
    status: "ready",
    items: [
      {
        acceptedQuantityRef: { recordId: quantityId, businessVersion: 1 },
        gradeDecisionRef: { recordId: decisionId, businessVersion: 1 },
        inspectionRef: { recordId: inspectionId, businessVersion: 2 },
        workItemRef: "00000000-0000-4000-8000-000000000177",
        workItemCode: "BOQ-12",
        grade: "B",
        acceptedQuantity: "12.500000000",
        alreadyClaimedQuantity: "4.000000000",
        remainingClaimableQuantity: "8.500000000",
        unit: "m3",
        conditions: [
          { description: "Patch area", responsibleCompanyId: "00000000-0000-4000-8000-000000000176", status: "open" },
        ],
        evidenceFileVersionIds: [fileVersionId],
      },
    ],
  });
});

test("Payment claim submission binds the server session and exact quantity lines", async () => {
  const contractId = "00000000-0000-4000-8000-000000000181";
  const commandId = "00000000-0000-4000-8000-000000000182";
  const acceptedQuantityId = "00000000-0000-4000-8000-000000000183";
  const result = await submitPaymentIpcClaim(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPaymentIpcClaimSubmission: async (token, input) => {
        assert.equal(token, "server-access-token");
        assert.deepEqual(input, {
          contractId,
          commandId,
          lines: [{ acceptedQuantityId, acceptedQuantityBusinessVersion: 1, claimedQuantity: "2.500000000" }],
        });
        return projectsResponse(201, { data: { state: "submitted", amount: "private/unexpected" } });
      },
    },
    {
      contractId,
      commandId,
      lines: [{ acceptedQuantityId, acceptedQuantityBusinessVersion: 1, claimedQuantity: "2.500000000" }],
    },
  );
  assert.deepEqual(result, { status: "submitted" });
});

test("QS queue and certification keep the server session, exact queue versions, and canonical decimal command", async () => {
  const contractId = "00000000-0000-4000-8000-000000000191";
  const claimId = "00000000-0000-4000-8000-000000000192";
  const commandId = "00000000-0000-4000-8000-000000000193";
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestPendingQsIpcClaims: async (token, id) => {
      assert.equal(token, "server-access-token");
      assert.equal(id, contractId);
      return projectsResponse(200, {
        data: [
          {
            claimId,
            businessVersion: 3,
            concurrencyVersion: 3,
            submittedAt: "2026-10-28T09:30:00.000Z",
            submittedQuantity: "9.000000000",
            lines: [
              {
                workItemId: "00000000-0000-4000-8000-000000000194",
                unit: "m3",
                submittedQuantity: "9.000000000",
                conditions: [
                  {
                    description: "Repair the exposed starter bars before the next pour.",
                    responsibleCompanyId: "00000000-0000-4000-8000-000000000195",
                    status: "open",
                    storageLocator: "must-not-escape",
                  },
                ],
              },
            ],
            contractorCompanyId: "must-not-escape",
            storageLocator: "must-not-escape",
          },
        ],
      });
    },
    requestPaymentIpcQsCertification: async (token, input) => {
      assert.equal(token, "server-access-token");
      assert.deepEqual(input, {
        contractId,
        claimId,
        commandId,
        expectedBusinessVersion: 3,
        expectedConcurrencyVersion: 3,
        qsQuantity: "8.000000000",
        reductionReason: "Measured quantity is eight units.",
      });
      return projectsResponse(201, {
        data: {
          state: "qs-certified",
          certifiedQuantity: "8.000000000",
          reductionReason: "Measured quantity is eight units.",
          paymentStatus: "must-not-escape",
        },
      });
    },
  };

  assert.deepEqual(await loadPendingQsIpcClaims("opaque-session", dependencies, contractId), {
    status: "ready",
    items: [
      {
        claimId,
        businessVersion: 3,
        concurrencyVersion: 3,
        submittedAt: "2026-10-28T09:30:00.000Z",
        submittedQuantity: "9.000000000",
        lines: [
          {
            workItemId: "00000000-0000-4000-8000-000000000194",
            unit: "m3",
            submittedQuantity: "9.000000000",
            conditions: [
              {
                description: "Repair the exposed starter bars before the next pour.",
                responsibleCompanyId: "00000000-0000-4000-8000-000000000195",
                status: "open",
              },
            ],
          },
        ],
      },
    ],
  });

  assert.deepEqual(
    await certifyPaymentIpcClaimQuantity("opaque-session", dependencies, {
      contractId,
      claimId,
      commandId,
      expectedBusinessVersion: 3,
      expectedConcurrencyVersion: 3,
      qsQuantity: "8.000000000",
      reductionReason: "Measured quantity is eight units.",
    }),
    {
      status: "certified",
      decision: { certifiedQuantity: "8.000000000", reductionReason: "Measured quantity is eight units." },
    },
  );
  assert.deepEqual(
    await certifyPaymentIpcClaimQuantity("opaque-session", dependencies, {
      contractId,
      claimId,
      commandId,
      expectedBusinessVersion: 3,
      expectedConcurrencyVersion: 3,
      qsQuantity: "8",
      reductionReason: null,
    }),
    { status: "invalid" },
  );
});

test("QS queue fails closed when an open Grade B condition snapshot is malformed", async () => {
  const result = await loadPendingQsIpcClaims(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestPendingQsIpcClaims: async () =>
        projectsResponse(200, {
          data: [
            {
              claimId: "00000000-0000-4000-8000-000000000196",
              businessVersion: 1,
              concurrencyVersion: 1,
              submittedAt: "2026-10-28T09:30:00.000Z",
              submittedQuantity: "9.000000000",
              lines: [
                {
                  workItemId: "00000000-0000-4000-8000-000000000197",
                  unit: "m3",
                  submittedQuantity: "9.000000000",
                  conditions: [
                    {
                      description: "Repair the exposed starter bars before the next pour.",
                      responsibleCompanyId: "00000000-0000-4000-8000-000000000198",
                      status: "closed",
                    },
                  ],
                },
              ],
            },
          ],
        }),
    },
    "00000000-0000-4000-8000-000000000199",
  );

  assert.deepEqual(result, { status: "unavailable" });
});

test("Tender setup catalog accepts active and inactive records and rejects malformed entries", async () => {
  const dependencies = {
    getSessionCredentials: async () => ({
      access_token: "server-access-token",
      access_token_expires_at: "2030-01-01T00:00:00Z",
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2026-10-28T00:00:00Z"),
    requestTenderSetupWorkFields: async (token) => {
      assert.equal(token, "server-access-token");
      return projectsResponse(200, {
        data: [
          { id: "00000000-0000-4000-8000-000000000301", code: "civil", label: "Civil", active: true },
          { id: "00000000-0000-4000-8000-000000000302", code: "electrical", label: "Electrical", active: false },
        ],
        meta: { data_as_of: "2026-10-28T00:00:00Z" },
      });
    },
  };

  assert.deepEqual(await loadTenderSetupWorkFields("opaque-session", dependencies), {
    status: "ready",
    workFields: [
      { id: "00000000-0000-4000-8000-000000000301", code: "civil", label: "Civil", active: true },
      { id: "00000000-0000-4000-8000-000000000302", code: "electrical", label: "Electrical", active: false },
    ],
  });

  dependencies.requestTenderSetupWorkFields = async () =>
    projectsResponse(200, {
      data: [{ id: "bad-id", code: "civil", label: "Civil", active: true }],
      meta: { data_as_of: "2026-10-28T00:00:00Z" },
    });
  assert.deepEqual(await loadTenderSetupWorkFields("opaque-session", dependencies), { status: "unavailable" });
});

test("Tender setup criteria history is bound to the exact Project and Work Field pair", async () => {
  const projectId = "00000000-0000-4000-8000-000000000311";
  const workFieldId = "00000000-0000-4000-8000-000000000312";
  const dependencies = {
    getSessionCredentials: async () => ({
      access_token: "server-access-token",
      access_token_expires_at: "2030-01-01T00:00:00Z",
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2026-10-28T00:00:00Z"),
    requestTenderSetupCriteriaVersions: async (token, requestedProjectId, requestedWorkFieldId) => {
      assert.equal(token, "server-access-token");
      assert.equal(requestedProjectId, projectId);
      assert.equal(requestedWorkFieldId, workFieldId);
      return projectsResponse(200, {
        data: {
          project_id: projectId,
          work_field_id: workFieldId,
          versions: [
            {
              id: "00000000-0000-4000-8000-000000000313",
              version: 1,
              standard_document: { qualifications: ["licensed"] },
              active: true,
            },
          ],
          active_version: { criteria_id: "00000000-0000-4000-8000-000000000313", criteria_version: 1 },
        },
        meta: { data_as_of: "2026-10-28T00:00:00Z" },
      });
    },
  };

  assert.deepEqual(await loadTenderSetupCriteriaVersions("opaque-session", dependencies, projectId, workFieldId), {
    status: "ready",
    projectId,
    workFieldId,
    versions: [
      {
        id: "00000000-0000-4000-8000-000000000313",
        version: 1,
        standardDocument: { qualifications: ["licensed"] },
        active: true,
      },
    ],
    activeVersion: { criteriaId: "00000000-0000-4000-8000-000000000313", criteriaVersion: 1 },
  });

  dependencies.requestTenderSetupCriteriaVersions = async () =>
    projectsResponse(200, {
      data: {
        project_id: "00000000-0000-4000-8000-000000000399",
        work_field_id: workFieldId,
        versions: [],
        active_version: null,
      },
      meta: { data_as_of: "2026-10-28T00:00:00Z" },
    });
  assert.deepEqual(await loadTenderSetupCriteriaVersions("opaque-session", dependencies, projectId, workFieldId), {
    status: "unavailable",
  });
});

test("Tender setup command preserves exact payload and idempotency while mapping permission denial", async () => {
  const command = {
    commandId: "setup-command-001",
    route: "/api/v1/tender-work-fields",
    method: "POST",
    payload: { code: "civil", label: "Civil works" },
  };
  const dependencies = {
    getSessionCredentials: async () => ({
      access_token: "server-access-token",
      access_token_expires_at: "2030-01-01T00:00:00Z",
    }),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    now: () => Date.parse("2026-10-28T00:00:00Z"),
    requestTenderSetupCommand: async (token, received) => {
      assert.equal(token, "server-access-token");
      assert.deepEqual(received, command);
      return projectsResponse(201, {
        data: { id: "00000000-0000-4000-8000-000000000321", code: "civil", label: "Civil works", active: true },
      });
    },
  };
  assert.deepEqual(await submitTenderSetupCommand("opaque-session", dependencies, command), { status: "saved" });
  dependencies.requestTenderSetupCommand = async () => projectsResponse(403, { error: { code: "FORBIDDEN" } });
  assert.deepEqual(await submitTenderSetupCommand("opaque-session", dependencies, command), { status: "denied" });
  assert.deepEqual(await submitTenderSetupCommand("opaque-session", dependencies, { ...command, commandId: "x" }), {
    status: "invalid",
  });
  assert.deepEqual(
    await submitTenderSetupCommand("opaque-session", dependencies, { ...command, route: "/api/v1/admin/grants" }),
    { status: "invalid" },
  );
  assert.deepEqual(await submitTenderSetupCommand("opaque-session", dependencies, { ...command, route: 42 }), {
    status: "invalid",
  });
});

test("loads technical assessment criteria and exact bid/team references without financial fields", async () => {
  const result = await loadTenderTechnicalReview(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderTechnicalReview: async (_token, id) =>
        projectsResponse(200, {
          data: {
            tender_id: id,
            package_version: 3,
            package_record_version: 4,
            configuration_version: 2,
            criteria: [
              {
                criterion_id: "capacity",
                label: "Capacity",
                weight: 60,
                minimum_score: 0,
                maximum_score: 5,
                evidence_required: true,
              },
            ],
            bids: [
              {
                bid_id: "00000000-0000-4000-8000-000000000211",
                company_id: "00000000-0000-4000-8000-000000000212",
                bid_version: 1,
                package_version: 3,
                technical_file_version_id: fileVersionId,
                team_members: [],
                assessment_version: null,
                weighted_score_percentage: null,
                scores: [],
                financial_envelope_id: "must-not-leak",
              },
            ],
          },
        }),
    },
    tenderId,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.workspace.criteria[0].criterionId, "capacity");
  assert.equal(JSON.stringify(result).includes("financial_envelope"), false);
});

test("loads a technical recommendation with exact bid and assessment versions while keeping awards absent", async () => {
  const tenderId = "a0000000-0000-4000-8000-000000000111";
  const bidId = "a0000000-0000-4000-8000-000000000112";
  const assessmentId = "a0000000-0000-4000-8000-000000000113";
  const recommendationId = "a0000000-0000-4000-8000-000000000114";
  const result = await loadTenderTechnicalRecommendation(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestTenderTechnicalRecommendation: async () =>
        projectsResponse(200, {
          data: {
            tender_id: tenderId,
            package_version: 2,
            configuration_version: 3,
            can_decide: true,
            recommendation: {
              recommendation_id: recommendationId,
              recommendation_version: 1,
              package_version: 2,
              configuration_version: 3,
              status: "pending-approval",
              award_created: false,
              decision_rationale: null,
              items: [
                {
                  bid_id: bidId,
                  bid_version: 4,
                  assessment_id: assessmentId,
                  assessment_version: 2,
                  position: 1,
                  disposition: "preferred",
                  rationale: "Strong technical evidence.",
                },
              ],
            },
          },
        }),
    },
    tenderId,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.workspace.canDecide, true);
  assert.equal(result.workspace.recommendation.items[0].bidVersion, 4);
  assert.equal(result.workspace.recommendation.awardCreated, false);
  assert.equal("financialEnvelopeId" in result.workspace.recommendation.items[0], false);
});

test("creates technical recommendations and approval decisions only through the current session", async () => {
  const input = {
    tenderId: "a0000000-0000-4000-8000-000000000121",
    recommendationId: "a0000000-0000-4000-8000-000000000122",
    commandId: "technical-recommendation-local-01",
    packageVersion: 1,
    configurationVersion: 1,
    items: [{ bidId: "a0000000-0000-4000-8000-000000000124" }],
    decision: "approved",
    rationale: "Technical recommendation approved.",
  };
  let createToken;
  const created = await createTenderTechnicalRecommendation(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestCreateTenderTechnicalRecommendation: async (token, command) => {
        createToken = token;
        assert.equal(command.tenderId, input.tenderId);
        return projectsResponse(201, { data: { recommendation_id: "a0000000-0000-4000-8000-000000000123" } });
      },
    },
    input,
  );
  assert.equal(createToken, "server-access-token");
  assert.deepEqual(created, { status: "created", recommendationId: "a0000000-0000-4000-8000-000000000123" });

  let decisionToken;
  const decided = await decideTenderTechnicalRecommendation(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestDecideTenderTechnicalRecommendation: async (token) => {
        decisionToken = token;
        return projectsResponse(200, { data: { status: "approved", award_created: false } });
      },
    },
    input,
  );
  assert.equal(decisionToken, "server-access-token");
  assert.deepEqual(decided, { status: "decided", decision: "approved" });
});

test("records only an exact technical assessment command and strips untrusted response metadata", async () => {
  const input = {
    tenderId,
    bidId: "00000000-0000-4000-8000-000000000211",
    commandId: "technical-assessment-001",
    packageVersion: 3,
    configurationVersion: 2,
    bidVersion: 1,
    scores: [
      { criterion_id: "capacity", score: 4, evidence_file_version_id: fileVersionId, rationale: "Evidence reviewed." },
    ],
  };
  const result = await recordTenderTechnicalAssessment(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestRecordTenderTechnicalAssessment: async (_token, command) => {
        assert.deepEqual(command, input);
        return projectsResponse(201, {
          data: {
            assessment_id: "00000000-0000-4000-8000-000000000213",
            assessment_version: 1,
            weighted_score_percentage: 80,
            financial_amount: "secret",
          },
        });
      },
    },
    input,
  );
  assert.deepEqual(result, {
    status: "recorded",
    assessmentId: "00000000-0000-4000-8000-000000000213",
    assessmentVersion: 1,
    weightedScorePercentage: 80,
  });
});

test("loads draft named-team members before sealed submission without exposing private file metadata", async () => {
  const result = await loadMySealedTenderBid(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestMySealedTenderBid: async () =>
        projectsResponse(200, {
          data: {
            tender_id: tenderId,
            package_business_version: 1,
            package_record_version: 2,
            draft_id: "00000000-0000-4000-8000-000000000214",
            status: "open",
            technical_file_version_id: fileVersionId,
            financial_envelope_id: "00000000-0000-4000-8000-000000000215",
            receipt: null,
            draft_team_members: [
              {
                member_id: "00000000-0000-4000-8000-000000000216",
                name: "Construction Manager",
                role: "Manager",
                cv_file_version_id: "00000000-0000-4000-8000-000000000217",
                cv_version: 1,
                object_version_id: "private",
              },
            ],
          },
        }),
    },
    tenderId,
  );
  assert.equal(result.status, "ready");
  assert.equal(result.bid.teamMembers[0].name, "Construction Manager");
  assert.equal(JSON.stringify(result).includes("object_version_id"), false);
});

test("uploads one exact named-team CV using only the current session", async () => {
  const memberId = "00000000-0000-4000-8000-000000000218";
  const result = await uploadSealedTenderBidEvidence(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestUploadSealedBidEvidence: async (_token, input) => {
        assert.equal(input.envelope, "team_cv");
        assert.equal(input.memberId, memberId);
        return projectsResponse(201, {
          data: {
            draft_id: tenderId,
            envelope: "team_cv",
            member_id: memberId,
            name: "Construction Manager",
            role: "Manager",
            cv_file_version_id: fileVersionId,
            cv_version: 1,
            storage_key: "private",
          },
        });
      },
    },
    {
      tenderId,
      commandId: "team-cv-upload-001",
      envelope: "team_cv",
      file: new Blob(["synthetic CV"]),
      memberId,
      name: "Construction Manager",
      role: "Manager",
    },
  );
  assert.deepEqual(result, {
    status: "uploaded",
    draftId: tenderId,
    memberId,
    name: "Construction Manager",
    role: "Manager",
    fileVersionId,
    cvVersion: 1,
    envelope: "team_cv",
  });
  assert.equal(JSON.stringify(result).includes("storage_key"), false);
});
