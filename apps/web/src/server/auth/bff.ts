import "server-only";

import * as bffCore from "./bff-core.js";
import {
  acknowledgeTenderAddendum as acknowledgeTenderAddendumCommand,
  answerSiteRfi as answerSiteRfiCommand,
  answerTenderClarification as answerTenderClarificationCommand,
  approveSiteContractorDrawing as approveSiteContractorDrawingCommand,
  assignSiteRfi as assignSiteRfiCommand,
  certifyPaymentIpcClaimAsRe as certifyPaymentIpcClaimAsReCommand,
  certifyPaymentIpcClaimQuantity as certifyPaymentIpcClaimQuantityCommand,
  checkInTenderOpening as checkInTenderOpeningCommand,
  claimSiteInspection as claimSiteInspectionCommand,
  completeSiteMeetingAction as completeSiteMeetingActionCommand,
  configureTenderOpening as configureTenderOpeningCommand,
  createContractSiteHandover as createContractSiteHandoverCommand,
  createTenderCommitteeClarificationRequest as createTenderCommitteeClarificationRequestCommand,
  createTenderTechnicalRecommendation as createTenderTechnicalRecommendationCommand,
  decideTenderTechnicalRecommendation as decideTenderTechnicalRecommendationCommand,
  disputeSiteInspectionGrade as disputeSiteInspectionGradeCommand,
  downloadDailyProgressReportPhoto as downloadDailyProgressReportPhotoResult,
  downloadGradeCCorrectionEvidence as downloadGradeCCorrectionEvidenceResult,
  downloadGradeDSiteNcrResponseEvidence as downloadGradeDSiteNcrResponseEvidenceResult,
  downloadIssuedTenderDocument,
  downloadManualSiteNcrEvidence as downloadManualSiteNcrEvidenceResult,
  downloadSiteInspectionEvidence as downloadSiteInspectionEvidenceResult,
  downloadSiteMeetingActionEvidence as downloadSiteMeetingActionEvidenceResult,
  downloadSiteRfiAttachment as downloadSiteRfiAttachmentResult,
  downloadTenderBidTeamCv as downloadTenderBidTeamCvResult,
  downloadTenderTechnicalBid as downloadTenderTechnicalBidResult,
  evaluateTenderPrequalification as evaluateTenderPrequalificationCommand,
  gradeSiteInspection as gradeSiteInspectionCommand,
  issueSiteMeetingFollowUp as issueSiteMeetingFollowUpCommand,
  issueSiteMeetingMinutes as issueSiteMeetingMinutesCommand,
  loadActiveTenderWorkFields,
  loadCompanySubscription,
  loadContractFieldDocuments,
  loadContractSiteHandover,
  loadContractSiteHandoverEligibleSigners,
  loadCurrentCustomer,
  loadDailyProgressReport,
  loadIssuedTenderDocuments,
  loadMySealedTenderBid,
  loadMySiteInspectionRequests,
  loadMyTenderEvaluations,
  loadMyTenderOpenings,
  loadMyTenderRegistrations,
  loadPaymentIpcClaimOptions,
  loadPendingQsIpcClaims,
  loadPendingReIpcClaims,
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
  loadSiteContractorDrawing,
  loadSiteContractorDrawingHistory,
  loadSiteContractorDrawingOptions,
  loadSiteContractorDrawingReviewQueue,
  loadSiteDailyProgressReports,
  loadSiteGradeDisputeContext,
  loadSiteGradeDisputeReceipts,
  loadSiteInspection,
  loadSiteInspectionQueue,
  loadSiteInspectionSubmissionOptions,
  loadSiteMeetingMinutes,
  loadSiteMeetingMinutesHistory,
  loadSiteNcrs,
  loadSiteNotifications as loadSiteNotificationsResult,
  loadSiteRfiHistory,
  loadSiteRfiResponseOptions,
  loadSiteRfiRoutingOptions,
  loadSiteRfiSubmissionOptions,
  loadTenderAddendumWorkspace,
  loadTenderClarifications,
  loadTenderCommitteeClarificationHistory,
  loadTenderCommitteeClarifications,
  loadTenderEvaluationQueue,
  loadTenderOpeningWorkspace,
  loadTenderOpportunities,
  loadTenderPrequalification,
  loadTenderSetupCriteriaVersions,
  loadTenderSetupWorkFields,
  loadTenderTechnicalRecommendation,
  loadTenderTechnicalReview,
  markAllSiteNotificationsRead as markAllSiteNotificationsReadResult,
  markSiteNotificationRead as markSiteNotificationReadResult,
  openSiteNotificationStream,
  publishTenderAddendum as publishTenderAddendumCommand,
  publishTenderPackage as publishTenderPackageCommand,
  raiseManualSiteNcr as raiseManualSiteNcrCommand,
  recordTenderTechnicalAssessment as recordTenderTechnicalAssessmentCommand,
  registerTenderInterest as registerTenderInterestCommand,
  respondToGradeDSiteNcr as respondToGradeDSiteNcrCommand,
  respondToManualSiteNcr as respondToManualSiteNcrCommand,
  resubmitSiteCorrection as resubmitSiteCorrectionCommand,
  retryDesignRevisionEvidenceAttach,
  reviewGradeDSiteNcr as reviewGradeDSiteNcrCommand,
  reviewManualSiteNcr as reviewManualSiteNcrCommand,
  reviseContractSiteHandover as reviseContractSiteHandoverCommand,
  reviseDailyProgressReport as reviseDailyProgressReportCommand,
  signContractSiteHandover as submitContractSiteHandoverSignature,
  submitDailyProgressReport as submitDailyProgressReportCommand,
  submitDesignCommentCommand,
  submitDesignDisciplineFreeze,
  submitDesignDisciplineUnfreeze,
  submitDesignRevisionDecision,
  submitDesignRevisionEvidence,
  submitDesignTransmittalReceipt,
  submitPaymentIpcClaim as submitPaymentIpcClaimCommand,
  submitSealedTenderBid as submitSealedTenderBidCommand,
  submitSiteContractorDrawing as submitSiteContractorDrawingCommand,
  submitSiteInspection as submitSiteInspectionCommand,
  submitSiteRfiQuestion as submitSiteRfiQuestionCommand,
  submitTenderClarification as submitTenderClarificationCommand,
  submitTenderCommitteeClarificationResponse as submitTenderCommitteeClarificationResponseCommand,
  submitTenderPrequalification as submitTenderPrequalificationCommand,
  submitTenderSetupCommand,
  updateSiteNotificationPreferences as updateSiteNotificationPreferencesResult,
  uploadContractSiteHandoverAttachment as uploadContractSiteHandoverAttachmentCommand,
  uploadDailyProgressReportPhoto as uploadDailyProgressReportPhotoCommand,
  uploadGradeDSiteNcrResponseEvidence as uploadGradeDSiteNcrResponseEvidenceCommand,
  uploadProjectDocument as uploadProjectDocumentCommand,
  uploadSealedTenderBidEvidence as uploadSealedTenderBidEvidenceCommand,
  uploadSiteContractorDrawingEvidence as uploadSiteContractorDrawingEvidenceCommand,
  uploadSiteCorrectionEvidence as uploadSiteCorrectionEvidenceCommand,
  uploadSiteInspectionEvidence as uploadSiteInspectionEvidenceCommand,
  uploadSiteInspectionPhoto as uploadSiteInspectionPhotoCommand,
  uploadSiteMeetingActionEvidence as uploadSiteMeetingActionEvidenceCommand,
  uploadSiteNcrEvidence as uploadSiteNcrEvidenceCommand,
  uploadSiteRfiAnswerAttachment as uploadSiteRfiAnswerAttachmentCommand,
  uploadSiteRfiQuestionAttachment as uploadSiteRfiQuestionAttachmentCommand,
  uploadTenderPrequalificationEvidence as uploadTenderPrequalificationEvidenceCommand,
} from "./dashboard-data.mjs";

const {
  AUTH_TRANSACTION_COOKIE,
  CSRF_COOKIE,
  SESSION_COOKIE,
  authorizationCodePayload,
  authorizationTransactionCookie,
  browserSessionPayload,
  clearedAuthorizationTransactionCookie,
  clearedSessionCookies,
  internalBffPath,
  newAuthorizationTransaction,
  newOpaqueValue,
  readAuthorizationTransaction,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  sessionCookies,
  statesMatch,
} = bffCore;

type PassportTokens = { access_token: string; refresh_token: string; expires_in: number };
type StoredSession = PassportTokens & {
  access_token_id: string;
  access_token_expires_at: string;
  refresh_token_expires_at: string | null;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be configured.`);
  return value;
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${required("IDENTITY_API_BASE_URL")}${internalBffPath(path)}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "X-Identity-Bff-Secret": required("IDENTITY_ACCESS_BFF_SHARED_SECRET"),
      ...init.headers,
    },
  });
}

async function passportTokenRequest(body: Record<string, string>): Promise<PassportTokens | null> {
  const response = await fetch(`${required("IDENTITY_API_BASE_URL")}/oauth/token`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) return null;
  return response.json() as Promise<PassportTokens>;
}

export async function passwordTokens(email: string, password: string): Promise<PassportTokens | null> {
  return passportTokenRequest({
    grant_type: "password",
    client_id: required("PASSPORT_BFF_CLIENT_ID"),
    client_secret: required("PASSPORT_BFF_CLIENT_SECRET"),
    username: email,
    password,
  });
}

export async function authorizationCodeTokens(code: string, verifier: string): Promise<PassportTokens | null> {
  return passportTokenRequest(
    authorizationCodePayload(required("PASSPORT_BFF_CLIENT_ID"), required("PASSPORT_BFF_REDIRECT_URI"), code, verifier),
  );
}

export async function refreshTokens(refreshToken: string): Promise<PassportTokens | null> {
  return passportTokenRequest({
    grant_type: "refresh_token",
    client_id: required("PASSPORT_BFF_CLIENT_ID"),
    client_secret: required("PASSPORT_BFF_CLIENT_SECRET"),
    refresh_token: refreshToken,
  });
}

export async function createSession(handle: string, tokens: PassportTokens): Promise<boolean> {
  const response = await api("sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    body: JSON.stringify({
      opaque_handle: handle,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    }),
  });
  return response.ok;
}

async function beginAuthorizationTransaction(handle: string, state: string, verifier: string): Promise<boolean> {
  const response = await api("authorization-transactions", {
    method: "POST",
    body: JSON.stringify({ opaque_handle: handle, state, verifier }),
  });

  return response.ok;
}

async function consumeAuthorizationTransaction(handle: string, state: string): Promise<string | null> {
  const response = await api(`authorization-transactions/${encodeURIComponent(handle)}/consume`, {
    method: "POST",
    body: JSON.stringify({ state }),
  });
  if (!response.ok) return null;

  const data = (await response.json()) as { verifier?: unknown };

  return typeof data.verifier === "string" ? data.verifier : null;
}

export async function getSessionCredentials(handle: string): Promise<StoredSession | null> {
  const response = await api(`sessions/${encodeURIComponent(handle)}/credentials`);
  if (!response.ok) return null;
  return response.json() as Promise<StoredSession>;
}

function accessTokenId(accessToken: string): string | null {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof parsed.jti === "string" ? parsed.jti : null;
  } catch {
    return null;
  }
}

export async function rotateSession(
  handle: string,
  expectedRefreshToken: string,
  tokens: PassportTokens,
): Promise<boolean> {
  const tokenId = accessTokenId(tokens.access_token);
  if (!tokenId) return false;
  const response = await api(`sessions/${encodeURIComponent(handle)}`, {
    method: "PUT",
    body: JSON.stringify({
      expected_refresh_token: expectedRefreshToken,
      access_token_id: tokenId,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    }),
  });
  return response.ok;
}

export async function deleteSession(handle: string): Promise<boolean> {
  return (await api(`sessions/${encodeURIComponent(handle)}`, { method: "DELETE" })).ok;
}
export async function hasSession(handle: string): Promise<boolean> {
  return (await api(`sessions/${encodeURIComponent(handle)}`)).ok;
}

export async function currentCustomer(handle: string) {
  return loadCurrentCustomer(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestCurrentCustomer: async (accessToken) =>
      fetch(new URL("/api/v1/me", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function changeCurrentPassword(
  handle: string,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<"updated" | "unauthenticated" | "current_password_invalid" | "password_invalid" | "unavailable"> {
  const session = await getSessionCredentials(handle);
  if (!session) return "unauthenticated";

  let accessToken = session.access_token;
  const expiresAt = Date.parse(session.access_token_expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() + 30_000) {
    const refreshed = await refreshTokens(session.refresh_token);
    if (!refreshed || !(await rotateSession(handle, session.refresh_token, refreshed))) return "unauthenticated";
    accessToken = refreshed.access_token;
  }

  const response = await fetch(new URL("/api/v1/me/password", required("IDENTITY_API_BASE_URL")), {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      current_password: currentPassword,
      password: newPassword,
      password_confirmation: confirmPassword,
    }),
  });

  if (response.status === 401) return "unauthenticated";
  if (response.status === 422) {
    const result = (await response.json().catch(() => null)) as {
      errors?: Record<string, unknown>;
    } | null;
    if (result?.errors && Object.hasOwn(result.errors, "current_password")) return "current_password_invalid";
    if (result?.errors && Object.hasOwn(result.errors, "password")) return "password_invalid";
    return "password_invalid";
  }
  return response.ok ? "updated" : "unavailable";
}

export async function companySubscription(handle: string) {
  return loadCompanySubscription(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestCompanySubscription: async (accessToken) =>
      fetch(new URL("/api/v1/billing/subscription", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

type ProjectSelectors = {
  phase?: "Design";
  designDiscipline?: "architectural" | "structural" | "mep" | "low-current" | "civil";
};

export async function permittedProjects(
  handle: string,
  cursor: string | null = null,
  selectors: ProjectSelectors = {},
) {
  return loadPermittedProjects(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProjects: async (accessToken, pageCursor, requestedSelectors) => {
        const url = new URL("/api/v1/projects", required("IDENTITY_API_BASE_URL"));
        if (pageCursor !== null) url.searchParams.set("cursor", pageCursor);
        if (requestedSelectors?.phase) url.searchParams.set("phase", requestedSelectors.phase);
        if (requestedSelectors?.designDiscipline)
          url.searchParams.set("design_discipline", requestedSelectors.designDiscipline);

        return fetch(url, {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        });
      },
    },
    cursor,
    selectors,
  );
}

export async function projectDesignDrawings(handle: string, projectId: string) {
  return loadProjectDesignDrawings(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDrawings: async (accessToken, id) =>
        fetch(
          new URL(`/api/v1/projects/${encodeURIComponent(id)}/design/drawings`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    projectId,
  );
}

export async function projectDocuments(handle: string, projectId: string) {
  return loadProjectDocuments(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProjectDocuments: async (accessToken, id) =>
        fetch(new URL(`/api/v1/projects/${encodeURIComponent(id)}/documents`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function uploadProjectDocument(
  handle: string,
  projectId: string,
  input: {
    commandId: string;
    documentId: string;
    kind: string;
    title: string;
    expectedVersion: number;
    file: File;
  },
) {
  return uploadProjectDocumentCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProjectDocumentUpload: async (accessToken, id, payload) => {
        const form = new FormData();
        form.set("commandId", payload.commandId);
        form.set("documentId", payload.documentId);
        form.set("kind", payload.kind);
        form.set("title", payload.title);
        form.set("expectedVersion", String(payload.expectedVersion));
        form.set("file", payload.file, payload.file.name);
        return fetch(
          new URL(`/api/v1/projects/${encodeURIComponent(id)}/documents`, required("IDENTITY_API_BASE_URL")),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
            body: form,
          },
        );
      },
    },
    projectId,
    input,
  );
}

export async function projectDesignTenderReadiness(handle: string, projectId: string) {
  return loadProjectDesignTenderReadiness(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderReadiness: async (accessToken, id) =>
        fetch(projectDesignPath(id, "tender-readiness"), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function tenderPrequalification(handle: string, tenderId: string) {
  return loadTenderPrequalification(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderPrequalification: async (accessToken, id) =>
        fetch(
          new URL(`/api/v1/tenders/${encodeURIComponent(id)}/prequalification`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function myTenderRegistrations(handle: string) {
  return loadMyTenderRegistrations(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestMyTenderRegistrations: async (accessToken) =>
      fetch(new URL("/api/v1/tenders/my-registrations", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function tenderOpportunities(handle: string) {
  return loadTenderOpportunities(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestTenderOpportunities: async (accessToken) =>
      fetch(new URL("/api/v1/tenders/opportunities", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function registerTenderInterest(
  handle: string,
  input: { tenderId: string; commandId: string; expectedConcurrencyVersion: number; businessVersion: number },
) {
  return registerTenderInterestCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRegisterTenderInterest: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/commands:register`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
            }),
          },
        ),
    },
    input,
  );
}

export async function issuedTenderDocuments(handle: string, tenderId: string) {
  return loadIssuedTenderDocuments(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestIssuedTenderDocuments: async (accessToken, id) =>
        fetch(new URL(`/api/v1/tenders/${encodeURIComponent(id)}/documents`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    tenderId,
  );
}

export async function tenderClarifications(handle: string, tenderId: string) {
  return loadTenderClarifications(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderClarifications: async (accessToken, id) =>
        fetch(new URL(`/api/v1/tenders/${encodeURIComponent(id)}/clarifications`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    tenderId,
  );
}

export async function tenderCommitteeClarifications(handle: string, tenderId: string) {
  return loadTenderCommitteeClarifications(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderCommitteeClarifications: async (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(id)}/committee-clarifications/mine`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function tenderAddendumWorkspace(handle: string, tenderId: string) {
  return loadTenderAddendumWorkspace(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderAddendumWorkspace: async (accessToken: string, id: string) =>
        fetch(
          new URL(`/api/v1/tenders/${encodeURIComponent(id)}/addenda/workspace`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function tenderOpeningWorkspace(handle: string, tenderId: string) {
  return loadTenderOpeningWorkspace(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderOpeningWorkspace: async (accessToken: string, id: string) =>
        fetch(new URL(`/api/v1/tenders/${encodeURIComponent(id)}/opening`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    tenderId,
  );
}

export async function checkInTenderOpening(handle: string, input: { tenderId: string; commandId: string }) {
  return checkInTenderOpeningCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCheckInTenderOpening: async (accessToken: string, command: { tenderId: string; commandId: string }) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/opening/attendance`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({ commandId: command.commandId }),
          },
        ),
    },
    input,
  );
}

export async function configureTenderOpening(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedVersion: number;
    chairAccountId: string;
    memberAccountIds: string[];
    requiredAttendance: number;
    openingAt: string;
  },
) {
  return configureTenderOpeningCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestConfigureTenderOpening: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/opening/configurations`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              commandId: command.commandId,
              expectedVersion: command.expectedVersion,
              chairAccountId: command.chairAccountId,
              memberAccountIds: command.memberAccountIds,
              requiredAttendance: command.requiredAttendance,
              openingAt: command.openingAt,
            }),
          },
        ),
    },
    input,
  );
}

export async function publishTenderAddendum(handle: string, input: Parameters<typeof publishTenderAddendumCommand>[2]) {
  return publishTenderAddendumCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPublishTenderAddendum: async (
        accessToken: string,
        command: {
          tenderId: string;
          commandId: string;
          expectedConcurrencyVersion: number;
          businessVersion: number;
          clarificationId: string;
          responseVersion: number;
          affectedFileVersionIds: string[];
        },
      ) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/addenda/commands:publish`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
              source_clarification_id: command.clarificationId,
              source_response_version: command.responseVersion,
              affected_file_version_ids: command.affectedFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function submitTenderClarification(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    sourceFileVersionId: string;
    questionText: string;
  },
) {
  return submitTenderClarificationCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSubmitClarification: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/clarifications`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
              source_file_version_id: command.sourceFileVersionId,
              question_text: command.questionText,
            }),
          },
        ),
    },
    input,
  );
}

export async function submitTenderCommitteeClarificationResponse(
  handle: string,
  input: { tenderId: string; requestId: string; commandId: string; responseText: string },
) {
  return submitTenderCommitteeClarificationResponseCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSubmitTenderCommitteeClarificationResponse: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/committee-clarifications/${encodeURIComponent(command.requestId)}/responses`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({ response_text: command.responseText }),
          },
        ),
    },
    input,
  );
}

export async function answerTenderClarification(
  handle: string,
  input: Parameters<typeof answerTenderClarificationCommand>[2],
) {
  return answerTenderClarificationCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestAnswerClarification: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/clarifications/${encodeURIComponent(command.clarificationId)}/commands:answer`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
              question_version: command.questionVersion,
              status: command.status,
              answer_text: command.answerText,
              reason: command.reason,
            }),
          },
        ),
    },
    input,
  );
}

export async function acknowledgeTenderAddendum(
  handle: string,
  input: {
    tenderId: string;
    number: number;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    addendumVersion: number;
  },
) {
  return acknowledgeTenderAddendumCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestAcknowledgeAddendum: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/addenda/${command.number}/commands:acknowledge`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
              addendum_version: command.addendumVersion,
            }),
          },
        ),
    },
    input,
  );
}

export async function mySealedTenderBid(handle: string, tenderId: string) {
  return loadMySealedTenderBid(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMySealedTenderBid: async (accessToken, id) =>
        fetch(new URL(`/api/v1/tenders/${encodeURIComponent(id)}/bids/my`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    tenderId,
  );
}

export async function tenderTechnicalReview(handle: string, tenderId: string) {
  return loadTenderTechnicalReview(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderTechnicalReview: async (accessToken, id) =>
        fetch(
          new URL(`/api/v1/tenders/${encodeURIComponent(id)}/technical-review`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function tenderTechnicalRecommendation(handle: string, tenderId: string) {
  return loadTenderTechnicalRecommendation(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderTechnicalRecommendation: async (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(id)}/technical-recommendations`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function createTenderTechnicalRecommendation(handle: string, input: Record<string, unknown>) {
  return createTenderTechnicalRecommendationCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCreateTenderTechnicalRecommendation: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(String(command.tenderId))}/technical-recommendations`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": String(command.commandId),
            },
            body: JSON.stringify({
              package_version: command.packageVersion,
              configuration_version: command.configurationVersion,
              items: command.items,
            }),
          },
        ),
    },
    input,
  );
}

export async function decideTenderTechnicalRecommendation(handle: string, input: Record<string, unknown>) {
  return decideTenderTechnicalRecommendationCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDecideTenderTechnicalRecommendation: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(String(command.tenderId))}/technical-recommendations/${encodeURIComponent(String(command.recommendationId))}/decision`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": String(command.commandId),
            },
            body: JSON.stringify({
              package_version: command.packageVersion,
              configuration_version: command.configurationVersion,
              decision: command.decision,
              rationale: command.rationale,
            }),
          },
        ),
    },
    input,
  );
}

export async function tenderCommitteeClarificationHistory(handle: string, tenderId: string) {
  return loadTenderCommitteeClarificationHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderCommitteeClarificationHistory: async (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(id)}/committee-clarifications/history`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function createTenderCommitteeClarificationRequest(
  handle: string,
  input: {
    tenderId: string;
    bidId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    packageVersion: number;
    bidVersion: number;
    recipient: string;
    content: string;
    responseDeadline: string | null;
  },
) {
  return createTenderCommitteeClarificationRequestCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCreateTenderCommitteeClarification: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/bids/${encodeURIComponent(command.bidId)}/committee-clarifications`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.packageVersion,
              bid_version: command.bidVersion,
              recipient: command.recipient,
              content: command.content,
              confirm_dispatch: true,
              response_deadline: command.responseDeadline,
            }),
          },
        ),
    },
    input,
  );
}

export async function recordTenderTechnicalAssessment(
  handle: string,
  input: {
    tenderId: string;
    bidId: string;
    commandId: string;
    packageVersion: number;
    configurationVersion: number;
    bidVersion: number;
    scores: Array<{
      criterion_id: string;
      score: number;
      evidence_file_version_id: string | null;
      rationale: string | null;
    }>;
  },
) {
  return recordTenderTechnicalAssessmentCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRecordTenderTechnicalAssessment: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/bids/${encodeURIComponent(command.bidId)}/technical-assessments`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              package_version: command.packageVersion,
              configuration_version: command.configurationVersion,
              bid_version: command.bidVersion,
              scores: command.scores,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadSealedTenderBidEvidence(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    envelope: "technical" | "financial" | "team_cv";
    file: Blob;
    memberId?: string;
    name?: string;
    role?: string;
  },
) {
  return uploadSealedTenderBidEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUploadSealedBidEvidence: async (accessToken, command) => {
        const form = new FormData();
        form.set("envelope", command.envelope);
        form.set("file", command.file);
        if (command.envelope === "team_cv") {
          form.set("member_id", command.memberId ?? "");
          form.set("name", command.name ?? "");
          form.set("role", command.role ?? "");
        }
        return fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/bids/draft/evidence`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body: form,
          },
        );
      },
    },
    input,
  );
}

export async function submitSealedTenderBid(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    technicalFileVersionId: string;
    financialEnvelopeId: string;
    teamMembers?: Array<{ member_id: string; name: string; role: string; cv_file_version_id: string; cv_version: 1 }>;
  },
) {
  return submitSealedTenderBidCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSubmitSealedBid: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/commands:submit-sealed-bid`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
              technical_file_version_id: command.technicalFileVersionId,
              financial_envelope_id: command.financialEnvelopeId,
              team_members: command.teamMembers ?? [],
            }),
          },
        ),
    },
    input,
  );
}

export async function downloadTenderDocument(handle: string, tenderId: string, fileVersionId: string) {
  return downloadIssuedTenderDocument(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderDocumentDownload: async (accessToken, id, versionId) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(id)}/documents/${encodeURIComponent(versionId)}/download`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
    fileVersionId,
  );
}

export async function downloadTenderBidTeamCv(handle: string, tenderId: string, bidId: string, memberId: string) {
  return downloadTenderBidTeamCvResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderBidTeamCv: async (accessToken, tender, bid, member) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(tender)}/bids/${encodeURIComponent(bid)}/team-members/${encodeURIComponent(member)}/cv`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
    bidId,
    memberId,
  );
}

export async function downloadTenderTechnicalBid(handle: string, tenderId: string, bidId: string) {
  return downloadTenderTechnicalBidResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderTechnicalBid: async (accessToken, tender, bid) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(tender)}/bids/${encodeURIComponent(bid)}/technical-document`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
    bidId,
  );
}

export async function downloadTenderPrequalificationEvidence(handle: string, tenderId: string, fileVersionId: string) {
  return downloadIssuedTenderDocument(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderDocumentDownload: async (accessToken, id, versionId) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(id)}/prequalification/evidence/${encodeURIComponent(versionId)}/download`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
    fileVersionId,
  );
}

export async function activeTenderWorkFields(handle: string) {
  return loadActiveTenderWorkFields(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestTenderWorkFields: async (accessToken) =>
      fetch(new URL("/api/v1/tender-work-fields", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function tenderSetupWorkFields(handle: string) {
  return loadTenderSetupWorkFields(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestTenderSetupWorkFields: async (accessToken) =>
      fetch(new URL("/api/v1/tender-setup/work-fields", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function tenderSetupCriteriaVersions(handle: string, projectId: string, workFieldId: string) {
  return loadTenderSetupCriteriaVersions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderSetupCriteriaVersions: async (accessToken, project, field) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(project)}/tender-work-fields/${encodeURIComponent(field)}/criteria-versions`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    projectId,
    workFieldId,
  );
}

export async function runTenderSetupCommand(
  handle: string,
  command: { commandId: string; route: string; method: "POST" | "PATCH" | "PUT"; payload: Record<string, unknown> },
) {
  return submitTenderSetupCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderSetupCommand: async (accessToken, input) =>
        fetch(new URL(input.route, required("IDENTITY_API_BASE_URL")), {
          method: input.method,
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Idempotency-Key": input.commandId,
          },
          body: JSON.stringify(input.payload),
        }),
    },
    command,
  );
}

export async function publishTenderPackage(
  handle: string,
  projectId: string,
  input: Parameters<typeof publishTenderPackageCommand>[3],
) {
  return publishTenderPackageCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPublishTenderPackage: async (accessToken, id, payload, commandId) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(id)}/tenders/commands/publish`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": commandId,
            },
            body: JSON.stringify(payload),
          },
        ),
    },
    projectId,
    input,
  );
}

export async function myTenderEvaluations(handle: string) {
  return loadMyTenderEvaluations(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestMyTenderEvaluations: async (accessToken) =>
      fetch(new URL("/api/v1/tenders/my-evaluation-tenders", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function myTenderTechnicalReviews(handle: string) {
  return loadMyTenderEvaluations(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestMyTenderEvaluations: async (accessToken) =>
      fetch(new URL("/api/v1/tenders/my-technical-review-tenders", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function myTenderOpenings(handle: string) {
  return loadMyTenderOpenings(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestMyTenderOpenings: async (accessToken) =>
      fetch(new URL("/api/v1/tenders/my-openings", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function tenderEvaluationQueue(handle: string, tenderId: string) {
  return loadTenderEvaluationQueue(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderEvaluationQueue: async (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(id)}/prequalification/evaluation`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    tenderId,
  );
}

export async function evaluateTenderPrequalification(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    attemptId: string;
    attemptVersion: number;
    criteriaId: string;
    criteriaVersion: number;
    decision: "Pass" | "Fail";
    score: number;
    reason: string | null;
  },
) {
  return evaluateTenderPrequalificationCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestEvaluatePrequalification: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/prequalification/commands:evaluate`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: command.expectedConcurrencyVersion,
              business_version: command.businessVersion,
              attempt_id: command.attemptId,
              attempt_version: command.attemptVersion,
              criteria_id: command.criteriaId,
              criteria_version: command.criteriaVersion,
              decision: command.decision,
              score: command.score,
              reason: command.reason,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadTenderEvidence(
  handle: string,
  input: {
    tenderId: string;
    registrationId: string;
    commandId: string;
    evidenceKind: string;
    expiresAt: string | null;
    file: File;
  },
) {
  return uploadTenderPrequalificationEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUploadEvidence: async (accessToken, upload) => {
        const body = new FormData();
        body.set("evidence_kind", upload.evidenceKind);
        if (upload.expiresAt !== null) body.set("expires_at", upload.expiresAt);
        body.set("file", upload.file);
        return fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(upload.tenderId)}/registrations/${encodeURIComponent(upload.registrationId)}/commands:upload-prequalification-evidence`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": upload.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function submitTenderPrequalification(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    evidenceFileVersionIds: string[];
  },
) {
  return submitTenderPrequalificationCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSubmitPrequalification: async (accessToken, submission) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(submission.tenderId)}/prequalification/commands:submit`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": submission.commandId,
            },
            body: JSON.stringify({
              expected_concurrency_version: submission.expectedConcurrencyVersion,
              business_version: submission.businessVersion,
              evidence_file_version_ids: submission.evidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function freezeProjectDesignDiscipline(
  handle: string,
  input: {
    projectId: string;
    discipline: string;
    recordId: string;
    businessVersion: number;
    concurrencyVersion: number;
    commandId: string;
  },
) {
  return submitDesignDisciplineFreeze(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestFreeze: async (accessToken, command) =>
        fetch(
          projectDesignPath(command.projectId, `disciplines/${encodeURIComponent(command.discipline)}/commands/freeze`),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              commandId: command.commandId,
              commandType: "design.discipline.freeze",
              target: {
                recordType: "design.discipline-package",
                recordId: command.recordId,
                businessVersion: command.businessVersion,
              },
              expectedConcurrencyVersion: command.concurrencyVersion,
              fileVersionIds: [],
            }),
          },
        ),
    },
    input,
  );
}

export async function unfreezeProjectDesignDiscipline(
  handle: string,
  input: {
    projectId: string;
    discipline: string;
    recordId: string;
    businessVersion: number;
    concurrencyVersion: number;
    commandId: string;
    reason: string;
  },
) {
  return submitDesignDisciplineUnfreeze(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUnfreeze: async (accessToken, command) =>
        fetch(
          projectDesignPath(
            command.projectId,
            `disciplines/${encodeURIComponent(command.discipline)}/commands/unfreeze`,
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              commandId: command.commandId,
              commandType: "design.discipline.unfreeze",
              target: {
                recordType: "design.discipline-package",
                recordId: command.recordId,
                businessVersion: command.businessVersion,
              },
              expectedConcurrencyVersion: command.concurrencyVersion,
              fileVersionIds: [],
              reason: command.reason,
            }),
          },
        ),
    },
    input,
  );
}

export async function projectDesignDrawingRevisions(handle: string, projectId: string, drawingId: string) {
  return loadProjectDesignDrawingRevisions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRevisions: async (accessToken, project, drawing) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(project)}/design/drawings/${encodeURIComponent(drawing)}/revisions`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    projectId,
    drawingId,
  );
}

export async function submitProjectDesignRevisionDecision(
  handle: string,
  input: {
    projectId: string;
    drawingId: string;
    revisionId: string;
    action: "signoff" | "approve" | "reject";
    commandId: string;
    businessVersion: number;
    concurrencyVersion: number;
    reason?: string;
  },
) {
  const commandType = input.action === "signoff" ? "design.signoff.record" : `design.ceo.${input.action}`;
  const pathAction = input.action === "signoff" ? "signoff" : `ceo-${input.action}`;
  const body: Record<string, unknown> = {
    commandId: input.commandId,
    commandType,
    target: {
      recordType: "design.drawing-revision",
      recordId: input.revisionId,
      businessVersion: input.businessVersion,
    },
    expectedConcurrencyVersion: input.concurrencyVersion,
    fileVersionIds: [],
    revisionId: input.revisionId,
  };
  if (input.action === "reject") body.reason = input.reason;

  return submitDesignRevisionDecision(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDecision: async (accessToken, command) =>
        fetch(
          projectDesignPath(
            command.projectId,
            `drawings/${encodeURIComponent(command.drawingId)}/commands/${pathAction}`,
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          },
        ),
    },
    input,
  );
}

function projectDesignPath(projectId: string, resource: string): URL {
  return new URL(
    `/api/v1/projects/${encodeURIComponent(projectId)}/design/${resource}`,
    required("IDENTITY_API_BASE_URL"),
  );
}

export async function projectDesignComments(
  handle: string,
  projectId: string,
  cursor: string | null = null,
  pageSize = 25,
) {
  return loadProjectDesignComments(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestComments: async (accessToken, id, requestedCursor, requestedSize) => {
        const url = projectDesignPath(id, "comments");
        url.searchParams.set("page_size", String(requestedSize));
        if (requestedCursor !== null) url.searchParams.set("cursor", requestedCursor);
        return fetch(url, {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        });
      },
    },
    projectId,
    cursor,
    pageSize,
  );
}

export async function projectDesignComment(handle: string, projectId: string, commentId: string) {
  return loadProjectDesignComment(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestComment: async (accessToken, project, comment) =>
        fetch(projectDesignPath(project, `comments/${encodeURIComponent(comment)}`), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
    commentId,
  );
}

export async function submitProjectDesignCommentCommand(
  handle: string,
  input: {
    projectId: string;
    commentId: string;
    action: "respond" | "resolve" | "close" | "dispute";
    commandId: string;
    expectedRecordVersion: number;
    expectedBusinessVersion: number;
    text?: string;
    correctingRevisionId?: string | null;
    fileVersionIds?: string[];
    explanation?: string;
  },
) {
  const paths = { respond: "respond", resolve: "resolve", close: "close", dispute: "dispute" } as const;
  const body: Record<string, unknown> = {
    commandId: input.commandId,
    commandType: `design.comment.${input.action}`,
    target: { recordType: "design.comment", recordId: input.commentId, businessVersion: input.expectedBusinessVersion },
    expectedConcurrencyVersion: input.expectedRecordVersion,
  };
  if (input.action === "respond") {
    body.text = input.text;
    body.correctingRevisionId = input.correctingRevisionId ?? null;
  } else if (input.action === "resolve") {
    body.fileVersionIds = input.fileVersionIds;
  } else if (input.action === "dispute") {
    body.explanation = input.explanation;
  }
  return submitDesignCommentCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCommand: async (accessToken, command) =>
        fetch(
          projectDesignPath(
            command.projectId,
            `comments/${encodeURIComponent(command.commentId)}/commands/${paths[command.action]}`,
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          },
        ),
    },
    input,
  );
}

export async function projectDesignReceiptInbox(handle: string, projectId: string) {
  return loadProjectDesignReceiptInbox(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReceiptInbox: async (accessToken, id) =>
        fetch(projectDesignPath(id, "transmittals/receipt-inbox"), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function projectDesignEligibleReviewers(handle: string, projectId: string) {
  return loadProjectDesignEligibleReviewers(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestEligibleReviewers: async (accessToken, id) =>
        fetch(projectDesignPath(id, "reviewers"), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function projectDesignReviewQueue(handle: string, projectId: string) {
  return loadProjectDesignReviewQueue(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReviewQueue: async (accessToken, id) =>
        fetch(projectDesignPath(id, "review-queue"), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function receiveProjectDesignTransmittal(
  handle: string,
  input: {
    projectId: string;
    transmittalId: string;
    commandId: string;
    businessVersion: number;
    concurrencyVersion: number;
    reviewerCustomerAccountIds: string[];
  },
) {
  return submitDesignTransmittalReceipt(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReceipt: async (accessToken, receipt) =>
        fetch(
          projectDesignPath(
            receipt.projectId,
            `transmittals/${encodeURIComponent(receipt.transmittalId)}/commands/receive`,
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              commandId: receipt.commandId,
              commandType: "design.transmittal.receive",
              target: {
                recordType: "design.transmittal",
                recordId: receipt.transmittalId,
                businessVersion: receipt.businessVersion,
              },
              expectedConcurrencyVersion: receipt.concurrencyVersion,
              fileVersionIds: [],
              reviewerCustomerAccountIds: receipt.reviewerCustomerAccountIds,
            }),
          },
        ),
    },
    input,
  );
}

function designEvidencePath(projectId: string, drawingId: string, revisionId: string, command: string): URL {
  return new URL(
    `/api/v1/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/commands/${command}`,
    required("IDENTITY_API_BASE_URL"),
  );
}

export async function submitProjectDesignRevisionEvidence(
  handle: string,
  input: {
    projectId: string;
    drawingId: string;
    revisionId: string;
    uploadCommandId: string;
    attachCommandId: string;
    file: File;
  },
) {
  const accessDependencies = {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
  };

  return submitDesignRevisionEvidence(
    handle,
    {
      ...accessDependencies,
      requestEvidenceUpload: async (accessToken, upload) => {
        const body = new FormData();
        body.set("command_id", upload.commandId);
        body.set("file", upload.file, upload.file.name);
        return fetch(designEvidencePath(upload.projectId, upload.drawingId, upload.revisionId, "upload-evidence"), {
          method: "POST",
          body,
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        });
      },
      requestEvidenceAttach: async (accessToken, attach) =>
        fetch(designEvidencePath(attach.projectId, attach.drawingId, attach.revisionId, "attach-evidence"), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ command_id: attach.commandId, file_version_id: attach.fileVersionId }),
        }),
    },
    input,
  );
}

export async function retryProjectDesignRevisionEvidenceAttach(
  handle: string,
  input: {
    projectId: string;
    drawingId: string;
    revisionId: string;
    attachCommandId: string;
    fileVersionId: string;
  },
) {
  return retryDesignRevisionEvidenceAttach(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestEvidenceAttach: async (accessToken, attach) =>
        fetch(designEvidencePath(attach.projectId, attach.drawingId, attach.revisionId, "attach-evidence"), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ command_id: attach.commandId, file_version_id: attach.fileVersionId }),
        }),
    },
    input,
  );
}

export async function permittedProjectDetails(handle: string, projectId: string, selectors: ProjectSelectors = {}) {
  return loadProjectDetails(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProject: async (accessToken, id, requestedSelectors) => {
        const url = new URL(`/api/v1/projects/${encodeURIComponent(id)}`, required("IDENTITY_API_BASE_URL"));
        if (requestedSelectors?.phase) url.searchParams.set("phase", requestedSelectors.phase);
        if (requestedSelectors?.designDiscipline)
          url.searchParams.set("design_discipline", requestedSelectors.designDiscipline);
        return fetch(url, {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        });
      },
    },
    projectId,
    selectors,
  );
}

export async function projectContracts(handle: string, projectId: string) {
  return loadProjectContracts(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestContracts: async (accessToken, id) =>
        fetch(new URL(`/api/v1/projects/${encodeURIComponent(id)}/contracts`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function contractFieldDocuments(handle: string, contractId: string) {
  return loadContractFieldDocuments(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestFieldDocuments: async (accessToken, id) =>
        fetch(
          new URL(`/api/v1/contracts/${encodeURIComponent(id)}/field-documents`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    contractId,
  );
}

export async function contractSiteHandover(handle: string, contractId: string) {
  return loadContractSiteHandover(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestContractSiteHandover: async (accessToken, id) =>
        fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site-handover`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    contractId,
  );
}

export async function siteInspectionQueue(handle: string, contractId: string) {
  return loadSiteInspectionQueue(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteQueue: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/inspections/queue`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

const SITE_TEAM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type SiteTeamChange = {
  id: string;
  member_id: string;
  team_version: number;
  name: string;
  role: string;
  cv_file_version_id: string;
  cv_version: number;
  change_type: "addition" | "replacement";
  replaces_member_id: string | null;
  reason: string;
  state: string;
  created_at: string;
  approval_id: string | null;
  approval_version: number | null;
  decision: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
};

export type SiteTeamRosterMember = {
  member_id: string;
  team_version: number;
  name: string;
  role: string;
  qualification: string | null;
  professional_body: string | null;
  registration_no: string | null;
  years_experience: number | null;
  project_experience: Array<{
    project: string;
    scope: string;
    role: string;
    completed_year: number;
  }>;
};

async function siteTeamRequest(handle: string, path: string, init: RequestInit = {}) {
  let credentials = await getSessionCredentials(handle);
  if (!credentials) return { status: "unauthenticated" as const };
  const send = (token: string) =>
    fetch(new URL(path, required("IDENTITY_API_BASE_URL")), {
      ...init,
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...init.headers },
    });
  let response: Response;
  try {
    response = await send(credentials.access_token);
  } catch {
    return { status: "unavailable" as const };
  }
  if (response.status === 401) {
    const refreshed = await refreshTokens(credentials.refresh_token);
    if (!refreshed || !(await rotateSession(handle, credentials.refresh_token, refreshed)))
      return { status: "unauthenticated" as const };
    credentials = { ...credentials, ...refreshed };
    try {
      response = await send(credentials.access_token);
    } catch {
      return { status: "unavailable" as const };
    }
  }
  if (response.status === 401) return { status: "unauthenticated" as const };
  if (response.status === 403) return { status: "denied" as const };
  if (response.status === 404) return { status: "inaccessible" as const };
  if (response.status === 409) return { status: "conflict" as const };
  if (response.status === 422) return { status: "invalid" as const };
  if (!response.ok) return { status: "unavailable" as const };
  try {
    return { status: "ready" as const, body: (await response.json()) as Record<string, unknown> };
  } catch {
    return { status: "unavailable" as const };
  }
}

export async function siteTeamContractSummary(handle: string, contractId: string) {
  if (!SITE_TEAM_UUID.test(contractId)) return { status: "inaccessible" as const };
  const result = await siteTeamRequest(handle, `/api/v1/contracts/${encodeURIComponent(contractId)}`);
  if (result.status !== "ready") return result;
  const data = result.body.data as
    | {
        contract_id?: unknown;
        business_version?: unknown;
        state?: unknown;
        programme_status?: unknown;
        site_activation?: unknown;
      }
    | undefined;
  if (
    data?.contract_id !== contractId ||
    !Number.isSafeInteger(data.business_version) ||
    typeof data.state !== "string" ||
    typeof data.programme_status !== "string" ||
    typeof data.site_activation !== "string"
  )
    return { status: "unavailable" as const };

  return {
    status: "ready" as const,
    contract: {
      id: data.contract_id,
      businessVersion: data.business_version as number,
    },
  };
}

export async function siteTeamChanges(handle: string, contractId: string) {
  if (!SITE_TEAM_UUID.test(contractId)) return { status: "inaccessible" as const };
  const result = await siteTeamRequest(handle, `/api/v1/contracts/${encodeURIComponent(contractId)}/site/team-changes`);
  if (result.status !== "ready") return result;
  const data = result.body.data as
    | { items?: unknown; current_team?: unknown; capabilities?: { can_request?: unknown; can_review?: unknown } }
    | undefined;
  const items = data?.items;
  const currentTeam = data?.current_team;
  if (
    !Array.isArray(items) ||
    !items.every((item) => item && typeof item === "object" && SITE_TEAM_UUID.test((item as SiteTeamChange).id))
  )
    return { status: "unavailable" as const };
  if (
    !Array.isArray(currentTeam) ||
    !currentTeam.every((item) => {
      if (!item || typeof item !== "object") return false;
      const member = item as SiteTeamRosterMember;
      return (
        SITE_TEAM_UUID.test(member.member_id) &&
        Number.isSafeInteger(member.team_version) &&
        typeof member.name === "string" &&
        typeof member.role === "string" &&
        (member.qualification === null || typeof member.qualification === "string") &&
        (member.professional_body === null || typeof member.professional_body === "string") &&
        (member.registration_no === null || typeof member.registration_no === "string") &&
        (member.years_experience === null || Number.isSafeInteger(member.years_experience)) &&
        Array.isArray(member.project_experience) &&
        member.project_experience.every(
          (experience) =>
            experience &&
            typeof experience.project === "string" &&
            typeof experience.scope === "string" &&
            typeof experience.role === "string" &&
            Number.isSafeInteger(experience.completed_year),
        )
      );
    })
  )
    return { status: "unavailable" as const };
  if (typeof data?.capabilities?.can_request !== "boolean" || typeof data.capabilities.can_review !== "boolean")
    return { status: "unavailable" as const };
  return {
    status: "ready" as const,
    items: items as SiteTeamChange[],
    currentTeam: currentTeam as SiteTeamRosterMember[],
    capabilities: { canRequest: data.capabilities.can_request, canReview: data.capabilities.can_review },
  };
}

export async function downloadSiteTeamCv(handle: string, contractId: string, changeId: string) {
  if (!SITE_TEAM_UUID.test(contractId) || !SITE_TEAM_UUID.test(changeId)) return { status: "inaccessible" as const };
  let credentials = await getSessionCredentials(handle);
  if (!credentials) return { status: "unauthenticated" as const };
  const url = new URL(
    `/api/v1/contracts/${encodeURIComponent(contractId)}/site/team-changes/${encodeURIComponent(changeId)}/cv`,
    required("IDENTITY_API_BASE_URL"),
  );
  const send = (token: string) =>
    fetch(url, { method: "GET", cache: "no-store", redirect: "error", headers: { Authorization: `Bearer ${token}` } });
  let response: Response;
  try {
    response = await send(credentials.access_token);
  } catch {
    return { status: "unavailable" as const };
  }
  if (response.status === 401) {
    const refreshed = await refreshTokens(credentials.refresh_token);
    if (!refreshed || !(await rotateSession(handle, credentials.refresh_token, refreshed)))
      return { status: "unauthenticated" as const };
    credentials = { ...credentials, ...refreshed };
    try {
      response = await send(credentials.access_token);
    } catch {
      return { status: "unavailable" as const };
    }
  }
  if (response.status === 401) return { status: "unauthenticated" as const };
  if (response.status === 403) return { status: "denied" as const };
  if (response.status === 404) return { status: "inaccessible" as const };
  if (!response.ok) return { status: "unavailable" as const };
  return {
    status: "ready" as const,
    bytes: await response.arrayBuffer(),
    contentDisposition: response.headers.get("content-disposition") ?? "attachment; filename=team-cv",
    contentType: response.headers.get("content-type") ?? "application/octet-stream",
  };
}

export async function uploadSiteTeamMemberCv(
  handle: string,
  input: { contractId: string; memberId: string; teamVersion: number; commandId: string; file: File },
) {
  if (
    !SITE_TEAM_UUID.test(input.contractId) ||
    !SITE_TEAM_UUID.test(input.memberId) ||
    !SITE_TEAM_UUID.test(input.commandId) ||
    !Number.isSafeInteger(input.teamVersion) ||
    input.teamVersion < 1
  )
    return { status: "invalid" as const };
  const form = new FormData();
  form.set("team_version", String(input.teamVersion));
  form.set("file", input.file);
  const result = await siteTeamRequest(
    handle,
    `/api/v1/contracts/${encodeURIComponent(input.contractId)}/site/team-members/${encodeURIComponent(input.memberId)}/cv`,
    { method: "POST", headers: { "Idempotency-Key": input.commandId }, body: form },
  );
  if (result.status !== "ready") return result;
  return { status: "uploaded" as const, data: result.body.data };
}

export async function requestSiteTeamChange(
  handle: string,
  input: {
    contractId: string;
    commandId: string;
    memberId: string;
    teamVersion: number;
    name: string;
    role: string;
    cvFileVersionId: string;
    cvVersion: number;
    reason: string;
    changeType: "addition" | "replacement";
    replacesMemberId: string | null;
  },
) {
  for (const id of [input.contractId, input.commandId, input.memberId, input.cvFileVersionId])
    if (!SITE_TEAM_UUID.test(id)) return { status: "invalid" as const };
  if (
    !["addition", "replacement"].includes(input.changeType) ||
    (input.changeType === "addition" && input.replacesMemberId !== null) ||
    (input.changeType === "replacement" &&
      (!input.replacesMemberId ||
        !SITE_TEAM_UUID.test(input.replacesMemberId) ||
        input.replacesMemberId === input.memberId))
  )
    return { status: "invalid" as const };
  const body = {
    member_id: input.memberId,
    team_version: input.teamVersion,
    name: input.name,
    role: input.role,
    cv_file_version_id: input.cvFileVersionId,
    cv_version: input.cvVersion,
    change_type: input.changeType,
    replaces_member_id: input.replacesMemberId,
    reason: input.reason,
  };
  const result = await siteTeamRequest(
    handle,
    `/api/v1/contracts/${encodeURIComponent(input.contractId)}/site/team-changes`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.commandId },
      body: JSON.stringify(body),
    },
  );
  return result.status === "ready" ? { status: "created" as const } : result;
}

export async function reviewSiteTeamChange(
  handle: string,
  input: {
    changeId: string;
    commandId: string;
    teamVersion: number;
    cvVersion: number;
    decision: "approved" | "rejected";
    reason: string;
  },
) {
  if (!SITE_TEAM_UUID.test(input.changeId) || !SITE_TEAM_UUID.test(input.commandId))
    return { status: "invalid" as const };
  const result = await siteTeamRequest(
    handle,
    `/api/v1/site/team-changes/${encodeURIComponent(input.changeId)}/commands:review`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.commandId },
      body: JSON.stringify({
        team_version: input.teamVersion,
        cv_version: input.cvVersion,
        decision: input.decision,
        reason: input.reason,
      }),
    },
  );
  return result.status === "ready" ? { status: "recorded" as const } : result;
}

export async function mySiteInspectionRequests(handle: string, contractId: string) {
  return loadMySiteInspectionRequests(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMySiteInspectionRequests: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/my-inspection-requests`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteInspectionSubmissionOptions(handle: string, contractId: string) {
  return loadSiteInspectionSubmissionOptions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteInspectionOptions: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/inspection-options`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteContractorDrawingOptions(handle: string, contractId: string) {
  return loadSiteContractorDrawingOptions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingOptions: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/contractor-drawing-options`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteContractorDrawingHistory(handle: string, contractId: string) {
  return loadSiteContractorDrawingHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingHistory: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/contractor-drawing-history`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteContractorDrawingReviewQueue(handle: string, contractId: string) {
  return loadSiteContractorDrawingReviewQueue(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingReviewQueue: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/contractor-drawings/review-queue`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteContractorDrawing(handle: string, input: { contractId: string; drawingId: string }) {
  return loadSiteContractorDrawing(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawing: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/contractor-drawings/${encodeURIComponent(value.drawingId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
}

export async function uploadSiteContractorDrawingEvidence(
  handle: string,
  input: {
    contractId: string;
    drawingId: string;
    commandId: string;
    designRevisionId: string;
    designRevisionBusinessVersion: number;
    discipline: "Architectural" | "Structural" | "Mechanical" | "Electrical" | "Plumbing";
    file: File;
  },
) {
  return uploadSiteContractorDrawingEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingEvidence: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        body.append("designRevisionId", value.designRevisionId);
        body.append("designRevisionBusinessVersion", String(value.designRevisionBusinessVersion));
        body.append("discipline", value.discipline);
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/contractor-drawings/${encodeURIComponent(value.drawingId)}/evidence`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function submitSiteContractorDrawing(
  handle: string,
  input: {
    contractId: string;
    drawingId: string;
    commandId: string;
    designRevisionId: string;
    designRevisionBusinessVersion: number;
    fileVersionId: string;
    discipline: "Architectural" | "Structural" | "Mechanical" | "Electrical" | "Plumbing";
    drawingNumber: string;
    title: string;
    parentReviewRef?: { recordType: "site-contractor-drawing-review"; recordId: string; businessVersion: 1 };
  },
) {
  return submitSiteContractorDrawingCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingSubmit: (token: string, value: typeof input) =>
        fetch(new URL("/api/v1/site/contractor-drawings", required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": value.commandId,
            "If-Match": '"1"',
          },
          body: JSON.stringify({
            target: { recordType: "shop-drawing", recordId: value.drawingId, businessVersion: 1 },
            contractId: value.contractId,
            designRevisionRef: {
              recordType: "design-drawing-revision",
              recordId: value.designRevisionId,
              businessVersion: value.designRevisionBusinessVersion,
            },
            fileVersionId: value.fileVersionId,
            discipline: value.discipline,
            drawingNumber: value.drawingNumber,
            title: value.title,
            ...(value.parentReviewRef
              ? {
                  parentReviewRef: {
                    recordType: value.parentReviewRef.recordType,
                    recordId: value.parentReviewRef.recordId,
                    businessVersion: value.parentReviewRef.businessVersion,
                  },
                }
              : {}),
          }),
        }),
    },
    input,
  );
}

export async function approveSiteContractorDrawing(
  handle: string,
  input: {
    drawingId: string;
    commandId: string;
    businessVersion: number;
    decision: "approved-for-field" | "rejected" | "revise-and-resubmit";
    reason: string;
  },
) {
  return approveSiteContractorDrawingCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingApproval: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/contractor-drawings/${encodeURIComponent(value.drawingId)}/commands:review`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "shop-drawing", recordId: value.drawingId, businessVersion: value.businessVersion },
              decision: value.decision,
              reason: value.reason,
            }),
          },
        ),
    },
    input,
  );
}

export async function siteRfiSubmissionOptions(handle: string, contractId: string) {
  return loadSiteRfiSubmissionOptions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiOptions: (token: string, id: string) =>
        fetch(
          new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site/rfi-options`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteRfiRoutingOptions(handle: string, contractId: string) {
  return loadSiteRfiRoutingOptions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiRoutingOptions: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/rfi-routing-options`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteRfiHistory(handle: string, contractId: string) {
  return loadSiteRfiHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiHistory: (token: string, id: string) =>
        fetch(
          new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site/rfi-history`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function paymentIpcClaimOptions(handle: string, contractId: string) {
  return loadPaymentIpcClaimOptions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcClaimOptions: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claim-options`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function pendingQsIpcClaims(handle: string, contractId: string) {
  return loadPendingQsIpcClaims(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPendingQsIpcClaims: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claims/qs-queue`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function pendingReIpcClaims(handle: string, contractId: string) {
  return loadPendingReIpcClaims(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPendingReIpcClaims: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claims/re-queue`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function submitPaymentIpcClaim(
  handle: string,
  input: {
    contractId: string;
    commandId: string;
    lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[];
  },
) {
  return submitPaymentIpcClaimCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcClaimSubmission: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claims`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({ lines: value.lines }),
          },
        ),
    },
    input,
  );
}

export async function certifyPaymentIpcClaimQuantity(
  handle: string,
  input: {
    contractId: string;
    claimId: string;
    commandId: string;
    expectedBusinessVersion: number;
    expectedConcurrencyVersion: number;
    qsQuantity: string;
    reductionReason: string | null;
  },
) {
  return certifyPaymentIpcClaimQuantityCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcQsCertification: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claims/${encodeURIComponent(value.claimId)}/commands:qs-certify`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({
              expectedBusinessVersion: value.expectedBusinessVersion,
              expectedConcurrencyVersion: value.expectedConcurrencyVersion,
              qsQuantity: value.qsQuantity,
              ...(value.reductionReason === null ? {} : { reductionReason: value.reductionReason }),
            }),
          },
        ),
    },
    input,
  );
}

export async function certifyPaymentIpcClaimAsRe(
  handle: string,
  input: {
    contractId: string;
    claimId: string;
    commandId: string;
    expectedBusinessVersion: number;
    expectedConcurrencyVersion: number;
  },
) {
  return certifyPaymentIpcClaimAsReCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcReCertification: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claims/${encodeURIComponent(value.claimId)}/commands:re-certify`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({
              expectedBusinessVersion: value.expectedBusinessVersion,
              expectedConcurrencyVersion: value.expectedConcurrencyVersion,
            }),
          },
        ),
    },
    input,
  );
}

export async function siteNcrs(handle: string, contractId: string) {
  return loadSiteNcrs(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteNcrs: (token: string, id: string) =>
        fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site/ncrs`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        }),
    },
    contractId,
  );
}

export async function siteDailyProgressReports(handle: string, contractId: string) {
  return loadSiteDailyProgressReports(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDailyReports: (token: string, id: string) =>
        fetch(
          new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site/daily-reports`, required("IDENTITY_API_BASE_URL")),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteNotifications(handle: string, contractId: string) {
  return loadSiteNotificationsResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteNotifications: (token, value) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value)}/site/notifications`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function siteNotificationStream(handle: string, contractId: string): Promise<Response | null> {
  const result = await openSiteNotificationStream(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteNotificationStream: (token, contract) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/notifications/stream`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "text/event-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
  return result.status === "response" && result.response.ok && result.response.body ? result.response : null;
}

export async function markSiteNotificationRead(handle: string, contractId: string, notificationId: string) {
  return markSiteNotificationReadResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMarkSiteNotificationRead: (token, contract, notification) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/notifications/${encodeURIComponent(notification)}/commands:read`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: "{}",
          },
        ),
    },
    contractId,
    notificationId,
  );
}

export async function markAllSiteNotificationsRead(handle: string, contractId: string) {
  return markAllSiteNotificationsReadResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMarkAllSiteNotificationsRead: (token, contract) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/notifications/commands:read-all`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: "{}",
          },
        ),
    },
    contractId,
  );
}

export async function updateSiteNotificationPreferences(handle: string, contractId: string, mutedCategories: string[]) {
  return updateSiteNotificationPreferencesResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUpdateSiteNotificationPreferences: (token, contract, categories) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/notification-preferences`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "PUT",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ mutedCategories: categories }),
          },
        ),
    },
    contractId,
    mutedCategories,
  );
}

export async function downloadManualSiteNcrEvidence(
  handle: string,
  contractId: string,
  ncrId: string,
  kind: "ncr" | "response" | "decision",
  fileVersionId: string,
) {
  return downloadManualSiteNcrEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestManualSiteNcrEvidence: (
        token: string,
        contract: string,
        ncr: string,
        evidenceKind: string,
        file: string,
      ) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/ncrs/${encodeURIComponent(ncr)}/evidence/${encodeURIComponent(evidenceKind)}/${encodeURIComponent(file)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    ncrId,
    kind,
    fileVersionId,
  );
}

export async function downloadGradeDSiteNcrResponseEvidence(
  handle: string,
  contractId: string,
  ncrId: string,
  responseId: string,
  fileVersionId: string,
) {
  return downloadGradeDSiteNcrResponseEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestGradeDSiteNcrResponseEvidence: (
        token: string,
        contract: string,
        ncr: string,
        response: string,
        file: string,
      ) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/grade-d-ncrs/${encodeURIComponent(ncr)}/responses/${encodeURIComponent(response)}/evidence/${encodeURIComponent(file)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    ncrId,
    responseId,
    fileVersionId,
  );
}

export async function uploadSiteNcrEvidence(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    kind: "ncr" | "response" | "decision";
    recordId: string;
    discipline?: string;
    commandId: string;
    file: File;
  },
) {
  return uploadSiteNcrEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteNcrEvidence: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        const query = value.kind === "ncr" ? `?discipline=${encodeURIComponent(value.discipline ?? "")}` : "";
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/ncrs/${encodeURIComponent(value.ncrId)}/evidence/${encodeURIComponent(value.kind)}/${encodeURIComponent(value.recordId)}${query}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function raiseManualSiteNcr(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    discipline: string;
    location: string;
    description: string;
    severity: string;
    correctiveAction: string;
    deadlineAt: string;
    evidenceFileVersionIds: string[];
  },
) {
  return raiseManualSiteNcrCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRaiseManualSiteNcr: (token: string, value: typeof input) =>
        fetch(new URL("/api/v1/site/ncrs", required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": value.commandId,
          },
          body: JSON.stringify({
            target: { recordType: "ncr", recordId: value.ncrId, businessVersion: 1 },
            contractId: value.contractId,
            discipline: value.discipline,
            location: value.location,
            description: value.description,
            severity: value.severity,
            correctiveAction: value.correctiveAction,
            deadlineAt: value.deadlineAt,
            evidenceFileVersionIds: value.evidenceFileVersionIds,
          }),
        }),
    },
    input,
  );
}

export async function respondToManualSiteNcr(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    businessVersion: number;
    responseId: string;
    responseBusinessVersion: number;
    actionTaken: string;
    completedAt: string;
    evidenceFileVersionIds: string[];
  },
) {
  return respondToManualSiteNcrCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRespondToManualSiteNcr: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/ncrs/${encodeURIComponent(value.ncrId)}/commands:respond`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "ncr", recordId: value.ncrId, businessVersion: value.businessVersion },
              contractId: value.contractId,
              responseRef: {
                recordType: "ncr-response",
                recordId: value.responseId,
                businessVersion: value.responseBusinessVersion,
              },
              actionTaken: value.actionTaken,
              completedAt: value.completedAt,
              evidenceFileVersionIds: value.evidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadGradeDSiteNcrResponseEvidence(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    responseId: string;
    responseBusinessVersion: number;
    commandId: string;
    file: File;
  },
) {
  return uploadGradeDSiteNcrResponseEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestGradeDSiteNcrResponseEvidence: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        body.append("responseBusinessVersion", String(value.responseBusinessVersion));
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/grade-d-ncrs/${encodeURIComponent(value.ncrId)}/evidence/response/${encodeURIComponent(value.responseId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function respondToGradeDSiteNcr(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    businessVersion: number;
    responseId: string;
    responseBusinessVersion: number;
    actionTaken: string;
    completedAt: string;
    evidenceFileVersionIds: string[];
  },
) {
  return respondToGradeDSiteNcrCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRespondToGradeDSiteNcr: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/grade-d-ncrs/${encodeURIComponent(value.ncrId)}/commands:respond`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "ncr", recordId: value.ncrId, businessVersion: value.businessVersion },
              contractId: value.contractId,
              responseRef: {
                recordType: "ncr-response",
                recordId: value.responseId,
                businessVersion: value.responseBusinessVersion,
              },
              actionTaken: value.actionTaken,
              completedAt: value.completedAt,
              evidenceFileVersionIds: value.evidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function reviewGradeDSiteNcr(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    businessVersion: number;
    responseId: string;
    responseBusinessVersion: number;
    decisionId: string;
    decisionBusinessVersion: number;
    reason: string;
    decision: "further-instructions" | "closed";
    furtherInstructions: string | null;
    redoInspectionRef?: { recordId: string; businessVersion: number };
  },
) {
  return reviewGradeDSiteNcrCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReviewGradeDSiteNcr: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/grade-d-ncrs/${encodeURIComponent(value.ncrId)}/commands:review`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "ncr", recordId: value.ncrId, businessVersion: value.businessVersion },
              contractId: value.contractId,
              responseRef: {
                recordType: "ncr-response",
                recordId: value.responseId,
                businessVersion: value.responseBusinessVersion,
              },
              decisionRef: {
                recordType: "ncr-decision",
                recordId: value.decisionId,
                businessVersion: value.decisionBusinessVersion,
              },
              decision: value.decision,
              reason: value.reason,
              furtherInstructions: value.furtherInstructions,
              ...(value.redoInspectionRef
                ? { redoInspectionRef: { recordType: "inspection-request", ...value.redoInspectionRef } }
                : {}),
            }),
          },
        ),
    },
    input,
  );
}

export async function reviewManualSiteNcr(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    businessVersion: number;
    decisionId: string;
    responseId: string;
    responseBusinessVersion: number;
    decision: "closed" | "further-instructions";
    reason: string;
    furtherInstructions: string | null;
    evidenceFileVersionIds: string[];
  },
) {
  return reviewManualSiteNcrCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReviewManualSiteNcr: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/ncrs/${encodeURIComponent(value.ncrId)}/commands:review`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "ncr", recordId: value.ncrId, businessVersion: value.businessVersion },
              contractId: value.contractId,
              decisionRef: { recordType: "ncr-decision", recordId: value.decisionId, businessVersion: 1 },
              responseRef: {
                recordType: "ncr-response",
                recordId: value.responseId,
                businessVersion: value.responseBusinessVersion,
              },
              decision: value.decision,
              reason: value.reason,
              furtherInstructions: value.furtherInstructions,
              evidenceFileVersionIds: value.evidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function downloadSiteRfiAttachment(
  handle: string,
  contractId: string,
  rfiId: string,
  kind: "question" | "answer",
  fileVersionId: string,
) {
  return downloadSiteRfiAttachmentResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiAttachment: (token: string, contract: string, rfi: string, attachmentKind: string, file: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/rfis/${encodeURIComponent(rfi)}/attachments/${encodeURIComponent(attachmentKind)}/${encodeURIComponent(file)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    rfiId,
    kind,
    fileVersionId,
  );
}

export async function siteRfiResponseOptions(handle: string, contractId: string) {
  return loadSiteRfiResponseOptions(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiResponseOptions: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/rfi-response-options`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
  );
}

export async function answerSiteRfi(
  handle: string,
  input: {
    contractId: string;
    rfiId: string;
    commandId: string;
    answerId: string;
    businessVersion: number;
    answer: string;
    requiresReinspection: boolean;
    attachmentFileVersionIds: string[];
  },
) {
  return answerSiteRfiCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiAnswer: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/rfis/${encodeURIComponent(value.rfiId)}/commands:answer`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "site-rfi", recordId: value.rfiId, businessVersion: value.businessVersion },
              contractId: value.contractId,
              answerRef: { recordType: "site-rfi-answer", recordId: value.answerId, businessVersion: 1 },
              answer: value.answer,
              requiresReinspection: value.requiresReinspection,
              attachmentFileVersionIds: value.attachmentFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadSiteRfiAnswerAttachment(
  handle: string,
  input: { contractId: string; rfiId: string; answerId: string; commandId: string; file: File },
) {
  return uploadSiteRfiAnswerAttachmentCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiAnswerAttachment: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/rfis/${encodeURIComponent(value.rfiId)}/answers/${encodeURIComponent(value.answerId)}/attachments`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function assignSiteRfi(
  handle: string,
  input: {
    contractId: string;
    rfiId: string;
    commandId: string;
    businessVersion: number;
    assignedCustomerAccountId: string;
  },
) {
  return assignSiteRfiCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiAssign: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/rfis/${encodeURIComponent(value.rfiId)}/commands:assign`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: { recordType: "site-rfi", recordId: value.rfiId, businessVersion: value.businessVersion },
              contractId: value.contractId,
              assignedCustomerAccountId: value.assignedCustomerAccountId,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadSiteRfiQuestionAttachment(
  handle: string,
  input: { contractId: string; rfiId: string; commandId: string; file: File },
) {
  return uploadSiteRfiQuestionAttachmentCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiQuestionAttachment: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/rfis/${encodeURIComponent(value.rfiId)}/question-attachments`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function submitSiteRfiQuestion(
  handle: string,
  input: {
    contractId: string;
    rfiId: string;
    commandId: string;
    subject: string;
    question: string;
    drawingId: string;
    drawingBusinessVersion: number;
    attachmentFileVersionIds: string[];
  },
) {
  return submitSiteRfiQuestionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteRfiSubmit: (token: string, value: typeof input) =>
        fetch(new URL("/api/v1/site/rfis", required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": value.commandId,
            "If-Match": '"1"',
          },
          body: JSON.stringify({
            target: { recordType: "site-rfi", recordId: value.rfiId, businessVersion: 1 },
            contractId: value.contractId,
            subject: value.subject,
            question: value.question,
            drawingRefs: [
              { recordType: "shop-drawing", recordId: value.drawingId, businessVersion: value.drawingBusinessVersion },
            ],
            attachmentFileVersionIds: value.attachmentFileVersionIds,
          }),
        }),
    },
    input,
  );
}

export async function submitSiteInspection(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    workItemId: string;
    drawingId: string;
    drawingBusinessVersion: number;
    evidenceFileVersionIds: string[];
    locationGrid: string;
    activity: string;
    discipline: string;
    inspectionType: "standard" | "complex";
    ncrRef?: { id: string; businessVersion: number };
    rfiAnswerRef?: { id: string; businessVersion: number };
  },
) {
  return submitSiteInspectionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteSubmit: (token: string, value: typeof input) =>
        fetch(new URL("/api/v1/site/inspection-requests", required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": value.commandId,
            "If-Match": '"1"',
          },
          body: JSON.stringify({
            target: { recordType: "inspection-request", recordId: value.inspectionId, businessVersion: 1 },
            contractId: value.contractId,
            evidenceFileVersionIds: value.evidenceFileVersionIds,
            workItemRef: value.workItemId,
            locationGrid: value.locationGrid,
            activity: value.activity,
            discipline: value.discipline,
            inspectionType: value.inspectionType,
            drawingRef: {
              recordType: "shop-drawing",
              recordId: value.drawingId,
              businessVersion: value.drawingBusinessVersion,
            },
            ...(value.ncrRef
              ? {
                  ncrRef: {
                    recordType: "ncr",
                    recordId: value.ncrRef.id,
                    businessVersion: value.ncrRef.businessVersion,
                  },
                }
              : {}),
            ...(value.rfiAnswerRef
              ? {
                  rfiAnswerRef: {
                    recordType: "site-rfi-answer",
                    recordId: value.rfiAnswerRef.id,
                    businessVersion: value.rfiAnswerRef.businessVersion,
                  },
                }
              : {}),
          }),
        }),
    },
    input,
  );
}

export async function submitSiteRfiReinspection(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    workItemId: string;
    drawingId: string;
    drawingBusinessVersion: number;
    evidenceFileVersionIds: string[];
    locationGrid: string;
    activity: string;
    discipline: string;
    inspectionType: "standard" | "complex";
    ncrRef?: { id: string; businessVersion: number };
    rfiAnswerRef: { id: string; businessVersion: number };
  },
) {
  return submitSiteInspectionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteSubmit: (token, value) => {
        if (!value.rfiAnswerRef) throw new TypeError("An exact RFI answer is required for a reinspection follow-up.");
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/rfi-answers/${encodeURIComponent(value.rfiAnswerRef.id)}/commands:submit-reinspection`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": '"1"',
            },
            body: JSON.stringify({
              target: { recordType: "inspection-request", recordId: value.inspectionId, businessVersion: 1 },
              contractId: value.contractId,
              evidenceFileVersionIds: value.evidenceFileVersionIds,
              workItemRef: value.workItemId,
              locationGrid: value.locationGrid,
              activity: value.activity,
              discipline: value.discipline,
              inspectionType: value.inspectionType,
              drawingRef: {
                recordType: "shop-drawing",
                recordId: value.drawingId,
                businessVersion: value.drawingBusinessVersion,
              },
              ...(value.ncrRef
                ? {
                    ncrRef: {
                      recordType: "ncr",
                      recordId: value.ncrRef.id,
                      businessVersion: value.ncrRef.businessVersion,
                    },
                  }
                : {}),
              rfiAnswerRef: {
                recordType: "site-rfi-answer",
                recordId: value.rfiAnswerRef.id,
                businessVersion: value.rfiAnswerRef.businessVersion,
              },
            }),
          },
        );
      },
    },
    input,
  );
}

export async function uploadSiteInspectionEvidence(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    workItemId: string;
    drawingId: string;
    drawingBusinessVersion: number;
    file: File;
  },
) {
  return uploadSiteInspectionEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteInspectionEvidence: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        body.append("workItemId", value.workItemId);
        body.append("drawingId", value.drawingId);
        body.append("drawingBusinessVersion", String(value.drawingBusinessVersion));
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/inspection-requests/${encodeURIComponent(value.inspectionId)}/evidence`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function submitDailyProgressReport(
  handle: string,
  input: {
    contractId: string;
    reportId: string;
    commandId: string;
    reportDate: string;
    weather: string;
    labourCount: number | null;
    equipment: string[];
    completedActivities: string[];
    ongoingActivities: string[];
    issues: string[];
    delays: string[];
    photoFileVersionIds: string[];
  },
) {
  return submitDailyProgressReportCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDailyReportSubmit: (token: string, value: typeof input) =>
        fetch(new URL("/api/v1/site/daily-reports", required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": value.commandId,
          },
          body: JSON.stringify({
            reportId: value.reportId,
            contractId: value.contractId,
            reportDate: value.reportDate,
            weather: value.weather,
            labourCount: value.labourCount,
            equipment: value.equipment,
            completedActivities: value.completedActivities,
            ongoingActivities: value.ongoingActivities,
            issues: value.issues,
            delays: value.delays,
            photoFileVersionIds: value.photoFileVersionIds,
            issue: true,
          }),
        }),
    },
    input,
  );
}

export async function reviseDailyProgressReport(
  handle: string,
  input: {
    contractId: string;
    sourceReportId: string;
    reportId: string;
    commandId: string;
    reportDate: string;
    weather: string;
    labourCount: number;
    equipment: string[];
    completedActivities: string[];
    ongoingActivities: string[];
    issues: string[];
    delays: string[];
    photoFileVersionIds: string[];
    correctionReason: string;
  },
) {
  return reviseDailyProgressReportCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDailyReportRevision: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/daily-reports/${encodeURIComponent(value.sourceReportId)}/commands:revise`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({
              reportId: value.reportId,
              contractId: value.contractId,
              reportDate: value.reportDate,
              weather: value.weather,
              labourCount: value.labourCount,
              equipment: value.equipment,
              completedActivities: value.completedActivities,
              ongoingActivities: value.ongoingActivities,
              issues: value.issues,
              delays: value.delays,
              photoFileVersionIds: value.photoFileVersionIds,
              issue: true,
              correctionReason: value.correctionReason,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadDailyProgressReportPhoto(
  handle: string,
  input: { contractId: string; reportId: string; commandId: string; businessVersion: number; file: File },
) {
  return uploadDailyProgressReportPhotoCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDailyReportPhoto: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        body.append("businessVersion", String(value.businessVersion));
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/daily-reports/${encodeURIComponent(value.reportId)}/photos`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function dailyProgressReport(
  handle: string,
  input: { projectId: string; contractId: string; reportId: string },
) {
  return loadDailyProgressReport(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDailyReport: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/daily-reports/${encodeURIComponent(value.reportId)}?projectId=${encodeURIComponent(value.projectId)}&contractId=${encodeURIComponent(value.contractId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
}

type MeetingRef = { recordType: "site-meeting-minutes"; recordId: string; businessVersion: number };
type MeetingActionRef = { recordType: "site-meeting-action"; recordId: string; businessVersion: number };
type MeetingAction = { ref: MeetingActionRef; title: string; ownerAccountId: string; dueDate: string };
type IssueMeetingInput = {
  commandId: string;
  meetingMinutesRef: MeetingRef;
  contractId: string;
  meetingType: string;
  meetingDate: string;
  attendeeAccountIds: string[];
  agenda: string;
  decisions: string[];
  actions: MeetingAction[];
  issuedFileVersionIds: string[];
  requiredSignatureAccountIds: string[];
};

export async function issueSiteMeetingMinutes(handle: string, input: IssueMeetingInput) {
  return issueSiteMeetingMinutesCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestIssueSiteMeetingMinutes: (token: string, value: IssueMeetingInput) =>
        fetch(new URL("/api/v1/site/meeting-minutes", required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            "Idempotency-Key": value.commandId,
          },
          body: JSON.stringify({ commandType: "site.meeting.issue", ...value }),
        }),
    },
    input,
  );
}

export async function issueSiteMeetingFollowUp(
  handle: string,
  input: IssueMeetingInput & { supersedesMinutesRef: MeetingRef },
) {
  return issueSiteMeetingFollowUpCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestIssueSiteMeetingFollowUp: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/meeting-minutes/${encodeURIComponent(value.supersedesMinutesRef.recordId)}/follow-ups`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({ commandType: "site.meeting.followup.issue", ...value }),
          },
        ),
    },
    input,
  );
}

export async function completeSiteMeetingAction(
  handle: string,
  input: {
    commandId: string;
    meetingMinutesId: string;
    meetingMinutesBusinessVersion: number;
    actionId: string;
    actionBusinessVersion: number;
    completionEvidenceFileVersionIds: string[];
  },
) {
  return completeSiteMeetingActionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCompleteSiteMeetingAction: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/meeting-minutes/${encodeURIComponent(value.meetingMinutesId)}/actions/${encodeURIComponent(value.actionId)}/commands:complete`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({
              commandType: "site.meeting.action.complete",
              commandId: value.commandId,
              meetingMinutesRef: {
                recordType: "site-meeting-minutes",
                recordId: value.meetingMinutesId,
                businessVersion: value.meetingMinutesBusinessVersion,
              },
              actionRef: {
                recordType: "site-meeting-action",
                recordId: value.actionId,
                businessVersion: value.actionBusinessVersion,
              },
              completionEvidenceFileVersionIds: value.completionEvidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadSiteMeetingActionEvidence(
  handle: string,
  input: { contractId: string; meetingMinutesId: string; actionId: string; commandId: string; file: File },
) {
  return uploadSiteMeetingActionEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUploadSiteMeetingActionEvidence: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/meeting-minutes/${encodeURIComponent(value.meetingMinutesId)}/actions/${encodeURIComponent(value.actionId)}/evidence`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function downloadSiteMeetingActionEvidence(
  handle: string,
  contractId: string,
  meetingMinutesId: string,
  actionId: string,
  fileVersionId: string,
) {
  return downloadSiteMeetingActionEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteMeetingActionEvidence: (
        token: string,
        contract: string,
        minutes: string,
        action: string,
        file: string,
      ) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/meeting-minutes/${encodeURIComponent(minutes)}/actions/${encodeURIComponent(action)}/evidence/${encodeURIComponent(file)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    meetingMinutesId,
    actionId,
    fileVersionId,
  );
}

export async function siteMeetingMinutes(handle: string, input: { contractId: string; meetingMinutesId: string }) {
  const result = await loadSiteMeetingMinutes(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteMeetingMinutes: (token: string, value: { meetingMinutesId: string }) =>
        fetch(
          new URL(
            `/api/v1/site/meeting-minutes/${encodeURIComponent(value.meetingMinutesId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
  if (
    result.status === "ready" &&
    (!result.item ||
      typeof result.item !== "object" ||
      (result.item as { contractId?: unknown }).contractId !== input.contractId)
  )
    return { status: "inaccessible" };
  return result;
}

export async function siteMeetingMinutesHistory(handle: string, input: { contractId: string }) {
  return loadSiteMeetingMinutesHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteMeetingMinutesHistory: (token: string, value: { contractId: string }) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/meeting-minutes`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
}

export async function siteInspection(
  handle: string,
  input: { projectId: string; contractId: string; inspectionId: string },
) {
  return loadSiteInspection(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteInspection: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(value.inspectionId)}?projectId=${encodeURIComponent(value.projectId)}&contractId=${encodeURIComponent(value.contractId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
}

export async function siteGradeDisputeContext(
  handle: string,
  input: { projectId: string; contractId: string; inspectionId: string },
) {
  return loadSiteGradeDisputeContext(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteGradeDisputeContext: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(value.inspectionId)}/dispute-context?projectId=${encodeURIComponent(value.projectId)}&contractId=${encodeURIComponent(value.contractId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
}

export async function siteGradeDisputeReceipts(
  handle: string,
  input: { projectId: string; contractId: string; inspectionId: string },
) {
  return loadSiteGradeDisputeReceipts(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteGradeDisputeReceipts: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(value.inspectionId)}/dispute-receipts?projectId=${encodeURIComponent(value.projectId)}&contractId=${encodeURIComponent(value.contractId)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
          },
        ),
    },
    input,
  );
}

export async function disputeSiteInspectionGrade(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    target: { recordType: "inspection-request"; recordId: string; businessVersion: number };
    originalDecisionRef: { recordType: "inspection-grade"; recordId: string; businessVersion: number };
    reason: string;
    evidenceFileVersionIds: string[];
  },
) {
  return disputeSiteInspectionGradeCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteGradeDispute: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(value.inspectionId)}/commands:dispute-grade`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
            },
            body: JSON.stringify({
              target: value.target,
              contractId: value.contractId,
              originalDecisionRef: value.originalDecisionRef,
              reason: value.reason,
              evidenceFileVersionIds: value.evidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function downloadSiteInspectionEvidence(
  handle: string,
  contractId: string,
  inspectionId: string,
  fileVersionId: string,
) {
  return downloadSiteInspectionEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteInspectionEvidence: (token, contract, inspection, version) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/inspections/${encodeURIComponent(inspection)}/evidence/${encodeURIComponent(version)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    inspectionId,
    fileVersionId,
  );
}

export async function downloadDailyProgressReportPhoto(
  handle: string,
  contractId: string,
  reportId: string,
  fileVersionId: string,
) {
  return downloadDailyProgressReportPhotoResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDailyProgressReportPhoto: (token, contract, report, version) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/daily-reports/${encodeURIComponent(report)}/photos/${encodeURIComponent(version)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    reportId,
    fileVersionId,
  );
}

export async function downloadGradeCCorrectionEvidence(
  handle: string,
  contractId: string,
  inspectionId: string,
  correctionId: string,
  fileVersionId: string,
) {
  return downloadGradeCCorrectionEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestGradeCCorrectionEvidence: (token, contract, inspection, correction, version) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site/inspections/${encodeURIComponent(inspection)}/correction-follow-ups/${encodeURIComponent(correction)}/evidence/${encodeURIComponent(version)}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
          },
        ),
    },
    contractId,
    inspectionId,
    correctionId,
    fileVersionId,
  );
}

export async function claimSiteInspection(
  handle: string,
  input: { contractId: string; inspectionId: string; commandId: string },
) {
  return claimSiteInspectionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteClaim: (token: string, command: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(command.contractId)}/site/inspections/${encodeURIComponent(command.inspectionId)}/commands:claim`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": command.commandId,
            },
            body: "{}",
          },
        ),
    },
    input,
  );
}
export async function gradeSiteInspection(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    businessVersion: number;
    drawingId: string;
    drawingBusinessVersion: number;
    grade: "A" | "B" | "C" | "D";
    reason?: string;
    verifiedQuantity?: string;
    inspectionPhotoFileVersionIds: string[];
  },
) {
  return gradeSiteInspectionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteGrade: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(value.inspectionId)}/grades`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": value.commandId,
              "If-Match": `"${value.businessVersion}"`,
            },
            body: JSON.stringify({
              target: {
                recordType: "inspection-request",
                recordId: value.inspectionId,
                businessVersion: value.businessVersion,
              },
              contractId: value.contractId,
              drawingRef: {
                recordType: "shop-drawing",
                recordId: value.drawingId,
                businessVersion: value.drawingBusinessVersion,
              },
              inspectionPhotoFileVersionIds: value.inspectionPhotoFileVersionIds,
              grade: value.grade,
              ...(value.reason === undefined ? {} : { reason: value.reason }),
              ...(value.verifiedQuantity === undefined ? {} : { verifiedQuantity: value.verifiedQuantity }),
            }),
          },
        ),
    },
    input,
  );
}

export async function resubmitSiteCorrection(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    businessVersion: number;
    evidenceFileVersionIds: string[];
  },
) {
  return resubmitSiteCorrectionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteCorrectionResubmission: (token, command) =>
        fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(command.inspectionId)}/commands:resubmit-correction`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
              "Idempotency-Key": command.commandId,
              "If-Match": `"${command.businessVersion}"`,
            },
            body: JSON.stringify({
              target: {
                recordType: "inspection-request",
                recordId: command.inspectionId,
                businessVersion: command.businessVersion,
              },
              contractId: command.contractId,
              evidenceFileVersionIds: command.evidenceFileVersionIds,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadSiteInspectionPhoto(
  handle: string,
  input: { inspectionId: string; commandId: string; file: File },
) {
  return uploadSiteInspectionPhotoCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteInspectionPhoto: async (accessToken, command) => {
        const body = new FormData();
        body.append("file", command.file, command.file.name);
        return fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(command.inspectionId)}/inspection-photos`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function uploadSiteCorrectionEvidence(
  handle: string,
  input: { inspectionId: string; commandId: string; file: File },
) {
  return uploadSiteCorrectionEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteCorrectionEvidence: async (accessToken, command) => {
        const body = new FormData();
        body.append("file", command.file, command.file.name);
        return fetch(
          new URL(
            `/api/v1/site/inspection-requests/${encodeURIComponent(command.inspectionId)}/correction-evidence`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function contractSiteHandoverEligibleSigners(handle: string, contractId: string) {
  return loadContractSiteHandoverEligibleSigners(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestEligibleSigners: async (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site-handover/eligible-signers`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "GET",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
          },
        ),
    },
    contractId,
  );
}

export async function createContractSiteHandover(
  handle: string,
  input: {
    contractId: string;
    commandId: string;
    expectedContractRecordVersion: number;
    contractBusinessVersion: number;
    inspectionDate: string;
    effectiveDate: string;
    siteConditions: string;
    constraints: string;
    observations: string;
    designatedOwnerProjectManagerId: string;
    designatedContractorSiteManagerId: string;
  },
) {
  return createContractSiteHandoverCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCreateContractSiteHandover: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(command.contractId)}/site-handovers`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({
              expected_contract_record_version: command.expectedContractRecordVersion,
              contract_business_version: command.contractBusinessVersion,
              inspection_date: command.inspectionDate,
              effective_date: command.effectiveDate,
              site_conditions: command.siteConditions,
              constraints: command.constraints,
              observations: command.observations,
              designated_owner_project_manager_id: command.designatedOwnerProjectManagerId,
              designated_contractor_site_manager_id: command.designatedContractorSiteManagerId,
            }),
          },
        ),
    },
    input,
  );
}

export async function signContractSiteHandover(
  handle: string,
  input: { contractId: string; handoverId: string; commandId: string; expectedHandoverVersion: number },
) {
  return submitContractSiteHandoverSignature(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSignContractSiteHandover: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(command.contractId)}/site-handovers/${encodeURIComponent(command.handoverId)}/commands:sign`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": command.commandId,
            },
            body: JSON.stringify({ expected_handover_version: command.expectedHandoverVersion }),
          },
        ),
    },
    input,
  );
}

export async function reviseContractSiteHandover(
  handle: string,
  input: {
    contractId: string;
    handoverId: string;
    commandId: string;
    expectedContractRecordVersion: number;
    contractBusinessVersion: number;
    expectedHandoverVersion: number;
    inspectionDate: string;
    effectiveDate: string;
    siteConditions: string;
    constraints: string;
    observations: string;
  },
) {
  return reviseContractSiteHandoverCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReviseContractSiteHandover: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(input.contractId)}/site-handovers/${encodeURIComponent(input.handoverId)}/commands:revise`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": input.commandId,
            },
            body: JSON.stringify({
              expected_contract_record_version: command.expectedContractRecordVersion,
              contract_business_version: command.contractBusinessVersion,
              expected_handover_version: command.expectedHandoverVersion,
              inspection_date: command.inspectionDate,
              effective_date: command.effectiveDate,
              site_conditions: command.siteConditions,
              constraints: command.constraints,
              observations: command.observations,
            }),
          },
        ),
    },
    input,
  );
}

export async function uploadContractSiteHandoverAttachment(
  handle: string,
  input: { contractId: string; handoverId: string; commandId: string; file: File },
) {
  return uploadContractSiteHandoverAttachmentCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUploadContractSiteHandoverAttachment: async (accessToken, command) => {
        const body = new FormData();
        body.append("file", command.file, command.file.name);
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(command.contractId)}/site-handovers/${encodeURIComponent(command.handoverId)}/attachments`,
            required("IDENTITY_API_BASE_URL"),
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Idempotency-Key": command.commandId,
            },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function authorizationRequest(request: Request): Promise<{
  cookie: ReturnType<typeof authorizationTransactionCookie>;
  url: URL;
}> {
  const redirectUri = required("PASSPORT_BFF_REDIRECT_URI");
  if (new URL(redirectUri).origin !== new URL(request.url).origin)
    throw new Error("PASSPORT_BFF_REDIRECT_URI must use the BFF origin.");
  const transaction = newAuthorizationTransaction();
  if (!(await beginAuthorizationTransaction(transaction.handle, transaction.state, transaction.verifier)))
    throw new Error("Authorization transaction is unavailable.");
  const params = new URLSearchParams({
    client_id: required("PASSPORT_BFF_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    state: transaction.state,
    code_challenge: transaction.challenge,
    code_challenge_method: "S256",
  });
  return {
    cookie: authorizationTransactionCookie(transaction.handle),
    url: new URL(`/oauth/authorize?${params.toString()}`, required("IDENTITY_API_BASE_URL")),
  };
}

export function authorizationTransactionFrom(request: Request): string | null {
  return readAuthorizationTransaction(readCookie(request.headers.get("cookie"), AUTH_TRANSACTION_COOKIE));
}

export async function consumeAuthorizationTransactionForCallback(
  handle: string,
  state: string,
): Promise<string | null> {
  return consumeAuthorizationTransaction(handle, state);
}

export {
  AUTH_TRANSACTION_COOKIE,
  browserSessionPayload,
  CSRF_COOKIE,
  clearedAuthorizationTransactionCookie,
  clearedSessionCookies,
  newOpaqueValue,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  sessionCookies,
  statesMatch,
};
