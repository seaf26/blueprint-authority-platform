import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { paymentStepNoticeTarget } from "@/lib/notifications/payment-step-notices.mjs";
import { hasValidSiteQualitySeverityLabelLength } from '@/lib/site-quality-label-length.mjs';

import * as bffCore from "./bff-core.js";
import { clientAddressHeaders } from "./client-address";
import { rememberSession, shareRenewal } from "./session-renewal.mjs";
import {
  acknowledgeTenderAddendum as acknowledgeTenderAddendumCommand,
  answerSiteRfi as answerSiteRfiCommand,
  answerTenderClarification as answerTenderClarificationCommand,
  approvePaymentIpcClaimAsOwner as approvePaymentIpcClaimAsOwnerCommand,
  recordPaymentIpcOwnerDispute as recordPaymentIpcOwnerDisputeCommand,
  recordPaymentIpcOwnerDisputeReReview as recordPaymentIpcOwnerDisputeReReviewCommand,
  approveSiteContractorDrawing as approveSiteContractorDrawingCommand,
  assignSiteRfi as assignSiteRfiCommand,
  certifyPaymentIpcClaimAsRe as certifyPaymentIpcClaimAsReCommand,
  returnPaymentIpcClaimToQs as returnPaymentIpcClaimToQsCommand,
  certifyPaymentIpcClaimQuantity as certifyPaymentIpcClaimQuantityCommand,
  recordPaymentIpcQuantityDispute as recordPaymentIpcQuantityDisputeCommand,
  checkInTenderOpening as checkInTenderOpeningCommand,
  claimSiteInspection as claimSiteInspectionCommand,
  changeManualSiteNcrDeadline as changeManualSiteNcrDeadlineCommand,
  completeSiteMeetingAction as completeSiteMeetingActionCommand,
  configureTenderOpening as configureTenderOpeningCommand,
  configureTenderEvaluationCommand as configureTenderEvaluationCommand,
  amendTenderEvaluationCriteriaCommand as amendTenderEvaluationCriteriaCommand,
  createContractSiteHandover as createContractSiteHandoverCommand,
  createTenderCommitteeClarificationRequest as createTenderCommitteeClarificationRequestCommand,
  disputeSiteInspectionGrade as disputeSiteInspectionGradeCommand,
  downloadAssignedDesignTransmittalFile as downloadAssignedDesignTransmittalFileResult,
  downloadContractSiteHandoverAttachment as downloadContractSiteHandoverAttachmentResult,
  downloadCurrentSiteFieldDrawing as downloadCurrentSiteFieldDrawingResult,
  downloadIssuedPenaltyRulesSource as downloadIssuedPenaltyRulesSourceResult,
  downloadContractProgrammeSource as downloadContractProgrammeSourceResult,
  downloadContractCompletionEvidence as downloadContractCompletionEvidenceResult,
  downloadContractTerms as downloadContractTermsResult,
  downloadDailyProgressReportPhoto as downloadDailyProgressReportPhotoResult,
  downloadDesignDrawingRevisionEvidence as downloadDesignDrawingRevisionEvidenceResult,
  openDesignDrawingRevisionViewer as openDesignDrawingRevisionViewerResult,
  addDesignRevisionSiteNote as addDesignRevisionSiteNoteResult,
  addFieldDrawingSiteNote as addFieldDrawingSiteNoteResult,
  loadFieldDrawingSiteNotes as loadFieldDrawingSiteNotesResult,
  withdrawFieldDrawingSiteNote as withdrawFieldDrawingSiteNoteResult,
  loadDesignRevisionSiteNotes as loadDesignRevisionSiteNotesResult,
  withdrawDesignRevisionSiteNote as withdrawDesignRevisionSiteNoteResult,
  downloadDesignConceptFile as downloadDesignConceptFileResult,
  downloadGradeCCorrectionEvidence as downloadGradeCCorrectionEvidenceResult,
  downloadGradeDSiteNcrResponseEvidence as downloadGradeDSiteNcrResponseEvidenceResult,
  downloadIssuedTenderDocument,
  downloadManualSiteNcrEvidence as downloadManualSiteNcrEvidenceResult,
  downloadProjectDocumentVersion as downloadProjectDocumentVersionResult,
  downloadScopedEvidenceFileVersion as downloadScopedEvidenceFileVersionResult,
  downloadSiteInspectionEvidence as downloadSiteInspectionEvidenceResult,
  downloadSiteContractorDrawingEvidence as downloadSiteContractorDrawingEvidenceResult,
  downloadSiteContractorDrawingDisputeEvidence as downloadSiteContractorDrawingDisputeEvidenceResult,
  downloadSiteContractorDrawingSubmission as downloadSiteContractorDrawingSubmissionResult,
  downloadSiteMeetingActionEvidence as downloadSiteMeetingActionEvidenceResult,
  downloadReQsDecisionEvidence as downloadReQsDecisionEvidenceResult,
  downloadOwnerQsDecisionEvidence as downloadOwnerQsDecisionEvidenceResult,
  downloadIpcQuantityDisputeEvidence as downloadIpcQuantityDisputeEvidenceResult,
  downloadContractorIpcDisputeOptionEvidence as downloadContractorIpcDisputeOptionEvidenceResult,
  downloadQsClaimSourceEvidence as downloadQsClaimSourceEvidenceResult,
  downloadIpcPaymentEvidence as downloadIpcPaymentEvidenceResult,
  headIpcPaymentEvidence as headIpcPaymentEvidenceResult,
  downloadSiteRfiAttachment as downloadSiteRfiAttachmentResult,
  downloadTenderBidTeamCv as downloadTenderBidTeamCvResult,
  downloadTenderTechnicalBid as downloadTenderTechnicalBidResult,
  downloadOwnTenderBidDraftEvidence as downloadOwnTenderBidDraftEvidenceResult,
  evaluateTenderPrequalification as evaluateTenderPrequalificationCommand,
  extendTenderBidDeadline as extendTenderBidDeadlineCommand,
  gradeSiteInspection as gradeSiteInspectionCommand,
  issueDesignTransmittal as issueDesignTransmittalCommand,
  issueSiteMeetingFollowUp as issueSiteMeetingFollowUpCommand,
  issueSiteMeetingMinutes as issueSiteMeetingMinutesCommand,
  loadActiveTenderWorkFields,
  loadCompanySubscription,
  loadContractorIpcClaimHistory,
  loadConsultantSiteSlaBreaches,
  loadConsultantSlaPenaltyCandidates,
  loadContractFieldDocumentHistory,
  loadContractFieldDocuments,
  loadContractSiteHandover,
  loadContractSiteHandoverEligibleSigners,
  loadContractProgrammeWorkspace,
  loadContractCompletionWorkspace,
  submitContractCompletionCommand as submitContractCompletionCommandResult,
  loadCurrentCustomer,
  loadCurrentAccessGrants,
  loadManageableScopedAccessGrants as loadManageableScopedAccessGrantsCommand,
  issueScopedAccessGrant as issueScopedAccessGrantCommand,
  mutateScopedAccessGrant as mutateScopedAccessGrantCommand,
  changeScopedAccessGrantDisciplines as changeScopedAccessGrantDisciplinesCommand,
  loadDailyProgressReport,
  loadDraftContractSiteInspectionSlaConfiguration,
  loadIssuedTenderDocuments,
  loadMySealedTenderBid,
  loadMySiteInspectionRequests,
  loadNcrResponseDeadlineCandidates,
  loadMilestoneDateVarianceSources,
  loadShopDrawingRejectionCandidates,
  loadOwnerIpcQuantityDisputes as loadOwnerIpcQuantityDisputesCommand,
  loadActorIpcQuantityDisputes as loadActorIpcQuantityDisputesCommand,
  loadMyTenderEvaluations,
  loadMyTenderOpenings,
  loadMyTenderClarificationsToAnswer,
  loadMyTenderRegistrations,
  loadPaymentIpcClaimOptions,
  loadPaymentIpcClaimDrafts,
  loadVariationOrderHistory,
  submitVariationOrderCommand as submitVariationOrderCommandResult,
  discardPaymentIpcClaimDraft as discardPaymentIpcClaimDraftCommand,
  loadPaymentIpcStatusHistory,
  loadIpcPaymentPosition,
  recordIpcPaymentInstallment as recordIpcPaymentInstallmentCommand,
  confirmIpcPaymentReceipt as confirmIpcPaymentReceiptCommand,
  savePaymentIpcClaimDraft as savePaymentIpcClaimDraftCommand,
  loadPaymentIpcQsDecisionHistory,
  loadPaymentIpcReCertificationHistory,
  loadPendingQsIpcClaims,
  loadPendingOwnerIpcClaims,
  loadPendingOwnerIpcDisputes,
  loadOwnerIpcDisputeHistory,
  loadPendingReIpcClaims,
  loadPermittedProjects,
  loadProjectContracts,
  loadProjectDesignComment,
  loadProjectDesignComments,
  loadProjectDesignDependencies,
  loadDesignDependencyResponsibles,
  recordDesignDependency as recordDesignDependencyCommand,
  closeDesignDependency as closeDesignDependencyCommand,
  loadProjectDesignDrawingRevisions,
  loadProjectDesignDrawingRevisionsBatch,
  loadProjectDesignCeoDecisionQueue,
  loadProjectDesignDrawings,
  loadProjectDesignEligibleReviewers,
  loadProjectDesignReceiptInbox,
  loadProjectDesignReviewQueue,
  loadProjectNotifications,
  validatedTenderAddendumNotificationTarget,
  validatedTenderAlternativeDecisionNotificationTarget,
  validatedTenderClarificationNotificationTarget,
  validatedTenderPrequalificationNotificationTarget,
  validatedTenderEvaluationNotificationTarget,
  validatedPaymentVariationOrderNotificationTarget,
  validatedSiteRfiAnswerProjectNotificationTarget,
  validatedSiteMeetingActionProjectNotificationTarget,
  openProjectNotificationStream,
  loadProjectDesignTenderReadiness,
  loadProjectDesignConceptGate,
  loadProjectDesignConceptHistory,
  loadProjectDesignDrawingPrefix,
  loadProjectDetails,
  raiseDesignComment,
  createProject as createProjectCommand,
  loadProjectDocuments,
  loadSiteContractorDrawing,
  loadSiteContractorDrawingEscalations,
  loadSiteContractorDrawingHistory,
  submitSiteContractorDrawingDispute as submitSiteContractorDrawingDisputeCommand,
  loadSiteContractorDrawingOptions,
  loadSiteContractorDrawingReviewQueue,
  loadSiteDailyProgressReports,
  loadSiteGradeDisputeActionHistory,
  loadSiteGradeDisputeContext,
  loadSiteGradeDisputeReceipts,
  loadSiteInspection,
  loadSiteInspectionQueue,
  loadSiteInspectionSubmissionOptions,
  loadSiteMeetingMinutes,
  loadSiteMeetingMinutesHistory,
  loadMyDailyProgressReportDrafts,
  loadSiteNcrs,
  loadSiteNotifications as loadSiteNotificationsResult,
  loadSiteRfiHistory,
  loadScopedSiteRfi,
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
  loadTenderStatus,
  loadTenderTechnicalReview,
  loadTenderEvaluationConfigurationWorkspace,
  loadTenderAlternatives,
  commandTenderAlternative as commandTenderAlternativeResult,
  downloadTenderAlternativeEvidence as downloadTenderAlternativeEvidenceResult,
  markAllSiteNotificationsRead as markAllSiteNotificationsReadResult,
  markSiteNotificationRead as markSiteNotificationReadResult,
  markAllProjectNotificationsRead as markAllProjectNotificationsReadResult,
  markProjectNotificationRead as markProjectNotificationReadResult,
  openSiteNotificationStream,
  publishTenderAddendum as publishTenderAddendumCommand,
  publishTenderPackage as publishTenderPackageCommand,
  raiseManualSiteNcr as raiseManualSiteNcrCommand,
  reassignSiteInspection as reassignSiteInspectionCommand,
  recordSiteGradeDisputeAction as recordSiteGradeDisputeActionCommand,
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
  reviseSealedTenderBid as reviseSealedTenderBidCommand,
  setProjectRegionalSettings as setProjectRegionalSettingsCommand,
  setProjectUiLocale as setProjectUiLocaleCommand,
  signContractSiteHandover as submitContractSiteHandoverSignature,
  submitContractProgrammeCommand as submitContractProgrammeCommandResult,
  submitDailyProgressReport as submitDailyProgressReportCommand,
  submitDesignCommentCommand,
  submitProjectDesignConcept as submitProjectDesignConceptCommand,
  submitDesignDisciplineFreeze,
  configureProjectDesignConceptGate as configureProjectDesignConceptGateCommand,
  configureProjectSiteQualityAlertRuleCommand,
  decideProjectDesignConcept as decideProjectDesignConceptCommand,
  configureProjectDesignDrawingPrefix as configureProjectDesignDrawingPrefixCommand,
  submitDesignDisciplineUnfreeze,
  submitDesignDrawingRegistration,
  submitDesignDrawingSheetDetails,
  submitDesignRevisionDecision,
  submitDesignDrawingRevision,
  submitDesignRevisionEvidence,
  submitDesignRevisionReservation,
  submitDesignTransmittalDraft as submitDesignTransmittalDraftCommand,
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
  uploadDesignTransmittalCoverLetter as uploadDesignTransmittalCoverLetterCommand,
  uploadGradeDSiteNcrResponseEvidence as uploadGradeDSiteNcrResponseEvidenceCommand,
  uploadProjectDocument as uploadProjectDocumentCommand,
  uploadSealedTenderBidEvidence as uploadSealedTenderBidEvidenceCommand,
  uploadSiteContractorDrawingEvidence as uploadSiteContractorDrawingEvidenceCommand,
  uploadSiteCorrectionEvidence as uploadSiteCorrectionEvidenceCommand,
  uploadSiteInspectionEvidence as uploadSiteInspectionEvidenceCommand,
  uploadSiteInspectionPhoto as uploadSiteInspectionPhotoCommand,
  uploadSiteMeetingActionEvidence as uploadSiteMeetingActionEvidenceCommand,
  uploadPaymentIpcQuantityEvidence as uploadPaymentIpcQuantityEvidenceCommand,
  uploadIpcPaymentEvidence as uploadIpcPaymentEvidenceCommand,
  uploadSiteNcrEvidence as uploadSiteNcrEvidenceCommand,
  uploadSiteRfiAnswerAttachment as uploadSiteRfiAnswerAttachmentCommand,
  uploadSiteRfiQuestionAttachment as uploadSiteRfiQuestionAttachmentCommand,
  uploadSiteSystemOutageEvidence as uploadSiteSystemOutageEvidenceCommand,
  uploadTenderPrequalificationEvidence as uploadTenderPrequalificationEvidenceCommand,
  verifySiteSystemOutage as verifySiteSystemOutageCommand,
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

export type SignInStart =
  | { status: "no-code" }
  | { status: "code"; challengeId: string; expiresInSeconds: number; resendAfterSeconds: number }
  | { status: "rejected" }
  | { status: "rate-limited"; retryAfter: number }
  | { status: "unavailable" };

async function publicSignInStep(step: "start" | "verify", body: Record<string, string>, address: string | null): Promise<Response | null> {
  try {
    return await fetch(`${required("IDENTITY_API_BASE_URL")}/api/v1/auth/sign-in/${step}`, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...clientAddressHeaders(address) },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

/** Spec 349: checks the password and, when two-step applies, makes the API email a code. */
export async function startSignIn(email: string, password: string, address: string | null = null): Promise<SignInStart> {
  const response = await publicSignInStep("start", { email, password }, address);
  if (!response) return { status: "unavailable" };
  // An API that predates spec 349 has no such route. That is safe: a newer API enforces the code inside its own
  // password grant, so skipping this step can never let someone in without it.
  if (response.status === 404) return { status: "no-code" };
  if (response.status === 401 || response.status === 422) return { status: "rejected" };
  if (response.status === 429)
    return { status: "rate-limited", retryAfter: Number(response.headers.get("Retry-After")) || 60 };
  if (!response.ok) return { status: "unavailable" };
  const data = ((await response.json().catch(() => null)) as { data?: Record<string, unknown> } | null)?.data;
  if (data?.twoStep === false) return { status: "no-code" };
  if (data?.twoStep === true && typeof data.challengeId === "string") {
    return {
      status: "code",
      challengeId: data.challengeId,
      expiresInSeconds: Number(data.expiresInSeconds) || 600,
      resendAfterSeconds: Number(data.resendAfterSeconds) || 60,
    };
  }
  return { status: "unavailable" };
}

/** Returns "ok", "wrong" (code not accepted, for any reason) or "unavailable". */
export async function verifySignInCode(challengeId: string, code: string, address: string | null = null): Promise<"ok" | "wrong" | "unavailable"> {
  const response = await publicSignInStep("verify", { challengeId, code }, address);
  if (!response) return "unavailable";
  if (response.ok) return "ok";
  return response.status === 422 || response.status === 429 ? "wrong" : "unavailable";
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

/** The sessions read so far for the page being drawn. Never shared between people or requests. */
const pageSessions = cache((): Map<string, Promise<StoredSession | null>> => new Map());

/** One per server process: pages and API routes are separate bundles, so this cannot be a module variable. */
const renewalStore = globalThis as typeof globalThis & {
  blueprintSessionRenewals?: Map<string, Promise<PassportTokens | null>>;
};
renewalStore.blueprintSessionRenewals ??= new Map();
const shareTokenRenewal = shareRenewal<PassportTokens>(renewalStore.blueprintSessionRenewals);

export async function refreshTokens(refreshToken: string): Promise<PassportTokens | null> {
  const tokens = await shareTokenRenewal(refreshToken, () =>
    passportTokenRequest({
      grant_type: "refresh_token",
      client_id: required("PASSPORT_BFF_CLIENT_ID"),
      client_secret: required("PASSPORT_BFF_CLIENT_SECRET"),
      refresh_token: refreshToken,
    }),
  );
  // Another server may have renewed first: the caller reads the session again.
  if (!tokens) pageSessions().clear();
  return tokens;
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
  return rememberSession(pageSessions(), handle, async () => {
    // Next.js answers equal GET requests from memory while it draws a page, even with "no-store", so a
    // read after a renewal would get the used tokens back. A signal turns that off.
    const response = await api(`sessions/${encodeURIComponent(handle)}/credentials`, {
      signal: new AbortController().signal,
    });
    if (!response.ok) return null;
    return response.json() as Promise<StoredSession>;
  });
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
  pageSessions().delete(handle);
  return response.ok;
}

export async function deleteSession(handle: string): Promise<boolean> {
  return (await api(`sessions/${encodeURIComponent(handle)}`, { method: "DELETE" })).ok;
}

export async function changeCurrentUserPassword(
  handle: string,
  input: { current_password: string; password: string; password_confirmation: string },
): Promise<"changed" | "unauthenticated" | "invalid" | "rate_limited" | "unavailable"> {
  let credentialsResponse: Response;
  try {
    credentialsResponse = await api(`sessions/${encodeURIComponent(handle)}/credentials`);
  } catch {
    return "unavailable";
  }
  if (credentialsResponse.status === 404) return "unauthenticated";
  if (!credentialsResponse.ok) return "unavailable";

  let credentials: StoredSession;
  try {
    credentials = await credentialsResponse.json() as StoredSession;
  } catch {
    return "unavailable";
  }

  let response: Response;
  try {
    response = await fetch(new URL("/api/v1/me/password", required("IDENTITY_API_BASE_URL")), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${credentials.access_token}`,
      },
      body: JSON.stringify(input),
    });
  } catch {
    return "unavailable";
  }

  if (response.status === 204) {
    try {
      await deleteSession(handle);
    } catch {
      // OAuth tokens have already been revoked; the route also clears this browser's handle.
    }
    return "changed";
  }
  if (response.status === 401) return "unauthenticated";
  if (response.status === 422) return "invalid";
  if (response.status === 429) return "rate_limited";
  return "unavailable";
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

export async function currentAccessGrants(handle: string) {
  return loadCurrentAccessGrants(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestCurrentAccessGrants: async (accessToken) =>
      fetch(new URL("/api/v1/me/access-grants", required("IDENTITY_API_BASE_URL")), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  });
}

export async function manageableScopedAccessGrants(handle: string, after: string | null = null) {
  return loadManageableScopedAccessGrantsCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestManageableScopedAccessGrants: async (accessToken, cursor) => {
      const url = new URL("/api/v1/access-grants", required("IDENTITY_API_BASE_URL"));
      if (cursor) url.searchParams.set("after", cursor);
      return fetch(url, {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      });
    },
  }, after);
}

export async function issueScopedAccessGrant(handle: string, input: {
  commandId: string;
  targetAccountId: string;
  roleId: string;
  permissionIds: string[];
  scope: { kind: "company"; companyId: string } | { kind: "project"; projectId: string } | { kind: "tender"; projectId: string; tenderId: string } | { kind: "contract"; projectId: string; contractId: string };
  effectiveFrom: string;
  effectiveUntil: string;
  context: Record<string, unknown>;
  restrictions: Record<string, unknown>;
  reason: string;
}): Promise<{ status: "issued"; grantId: string; recordVersion: number } | { status: "unauthenticated" | "denied" | "conflict" | "invalid" | "unavailable" }> {
  return issueScopedAccessGrantCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestIssueScopedAccessGrant: async (accessToken, command, commandId) => fetch(
      new URL("/api/v1/access-grants", required("IDENTITY_API_BASE_URL")),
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
        body: JSON.stringify(command),
      },
    ),
  }, input);
}

export async function changeScopedAccessGrantDisciplines(handle: string, input: {
  grantId: string;
  expectedRecordVersion: number;
  disciplines: string[];
  reason: string;
}) {
  return changeScopedAccessGrantDisciplinesCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestChangeDisciplines: async (accessToken, command) => fetch(
      new URL(`/api/v1/access-grants/${encodeURIComponent(input.grantId)}:disciplines`, required("IDENTITY_API_BASE_URL")),
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(command),
      },
    ),
  }, input);
}

export async function mutateScopedAccessGrant(handle: string, input: {
  action: "narrow" | "revoke";
  grantId: string;
  expectedRecordVersion: number;
  permissionIds?: string[];
  effectiveFrom?: string;
  effectiveUntil?: string;
  reason: string;
}) {
  return mutateScopedAccessGrantCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestMutateScopedAccessGrant: async (accessToken, command) => fetch(
      new URL(`/api/v1/access-grants/${encodeURIComponent(input.grantId)}:${input.action}`, required("IDENTITY_API_BASE_URL")),
      {
        method: input.action === "narrow" ? "PATCH" : "POST",
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(command),
      },
    ),
  }, input);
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

export async function projectDesignDependencies(handle: string, projectId: string) {
  return loadProjectDesignDependencies(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDependencies: async (accessToken, id) =>
        fetch(projectDesignPath(id, "dependencies"), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function projectDesignDependencyResponsibles(
  handle: string,
  input: { projectId: string; upstreamDiscipline: string; blockedDiscipline: string },
) {
  return loadDesignDependencyResponsibles(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestResponsibles: (accessToken, request) => {
      const query = new URLSearchParams({
        upstream_discipline: request.upstreamDiscipline,
        blocked_discipline: request.blockedDiscipline,
      });
      const url = projectDesignPath(request.projectId, `dependencies/eligible-responsibles?${query.toString()}`);
      return fetch(url, {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      });
    },
  }, input);
}

export async function recordProjectDesignDependency(
  handle: string,
  input: {
    projectId: string;
    commandId: string;
    upstreamDiscipline: string;
    blockedDiscipline: string;
    reason: string;
    responsibleCustomerAccountId: string;
  },
) {
  return recordDesignDependencyCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestRecord: (accessToken, command) => fetch(projectDesignPath(command.projectId, "dependencies"), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        command_id: command.commandId,
        upstream_discipline: command.upstreamDiscipline,
        blocked_discipline: command.blockedDiscipline,
        reason: command.reason,
        responsible_customer_account_id: command.responsibleCustomerAccountId,
      }),
    }),
  }, input);
}

export async function closeProjectDesignDependency(
  handle: string,
  input: { projectId: string; dependencyId: string; commandId: string; expectedRecordVersion: number; resolution: string },
) {
  return closeDesignDependencyCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestClose: async (accessToken, command) => fetch(
      projectDesignPath(
        command.projectId,
        `dependencies/${encodeURIComponent(command.dependencyId)}/commands/close`,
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
          command_id: command.commandId,
          expected_record_version: command.expectedRecordVersion,
          resolution: command.resolution,
        }),
      },
    ),
  }, input);
}

export async function registerProjectDesignDrawing(
  handle: string,
  input: {
    projectId: string;
    commandId: string;
    discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
    drawingNumber: string;
    title: string;
    drawingType: string;
    scale: string | null;
    sheetSize?: string | null;
    projection?: "first-angle" | "third-angle" | null;
    cadReference?: string | null;
  },
) {
  return submitDesignDrawingRegistration(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRegister: async (accessToken, drawing) =>
        fetch(projectDesignPath(drawing.projectId, "drawings"), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            command_id: drawing.commandId,
            discipline: drawing.discipline,
            drawing_number: drawing.drawingNumber.trim(),
            title: drawing.title.trim(),
            drawing_type: drawing.drawingType.trim(),
            scale: drawing.scale?.trim() || null,
            // Sheet details go only when given, so an older API that does not know them still accepts the drawing.
            ...(drawing.sheetSize?.trim() ? { sheet_size: drawing.sheetSize.trim() } : {}),
            ...(drawing.projection ? { projection: drawing.projection } : {}),
            ...(drawing.cadReference?.trim() ? { cad_reference: drawing.cadReference.trim() } : {}),
          }),
        }),
    },
    input,
  );
}

export async function saveProjectDesignDrawingSheetDetails(
  handle: string,
  input: {
    projectId: string;
    drawingId: string;
    expectedRecordVersion: number;
    scale: string | null;
    sheetSize: string | null;
    projection: "first-angle" | "third-angle" | null;
    cadReference: string | null;
  },
) {
  return submitDesignDrawingSheetDetails(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSave: async (accessToken, details) =>
        fetch(projectDesignPath(details.projectId, `drawings/${encodeURIComponent(details.drawingId)}/sheet-details`), {
          method: "PUT",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            expected_record_version: details.expectedRecordVersion,
            scale: details.scale?.trim() || null,
            sheet_size: details.sheetSize?.trim() || null,
            projection: details.projection,
            cad_reference: details.cadReference?.trim() || null,
          }),
        }),
    },
    input,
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

export async function projectDesignConceptGate(handle: string, projectId: string) {
  return loadProjectDesignConceptGate(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestConceptGate: async (accessToken, id) =>
        fetch(new URL(`/api/v1/projects/${encodeURIComponent(id)}/design/concept-gate`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function projectDesignConceptHistory(handle: string, projectId: string) {
  return loadProjectDesignConceptHistory(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestConceptHistory: async (accessToken, id) => fetch(
      new URL(`/api/v1/projects/${encodeURIComponent(id)}/design/concepts`, required("IDENTITY_API_BASE_URL")),
      { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` } },
    ),
  }, projectId);
}

export async function submitProjectDesignConcept(handle: string, input: { projectId: string; commandId: string; file: File }) {
  return submitProjectDesignConceptCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestConceptSubmit: async (accessToken, command) => {
      const form = new FormData();
      form.set("command_id", command.commandId);
      form.set("file", command.file);
      return fetch(new URL(`/api/v1/projects/${encodeURIComponent(command.projectId)}/design/concepts`, required("IDENTITY_API_BASE_URL")), {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` }, body: form,
      });
    },
  }, input);
}

export async function decideProjectDesignConcept(handle: string, input: {
  projectId: string; conceptId: string; commandId: string; businessVersion: number; fileVersionId: string; decision: "approved" | "revise";
}) {
  return decideProjectDesignConceptCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestConceptDecision: async (accessToken, command) => fetch(
      new URL(`/api/v1/projects/${encodeURIComponent(command.projectId)}/design/concepts/${encodeURIComponent(command.conceptId)}/decisions`, required("IDENTITY_API_BASE_URL")),
      { method: "POST", cache: "no-store", redirect: "error", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ command_id: command.commandId, business_version: command.businessVersion, file_version_id: command.fileVersionId, decision: command.decision }) },
    ),
  }, input);
}

export async function configureProjectDesignConceptGate(
  handle: string,
  input: { projectId: string; enabled: boolean | null; expectedSettingsVersion: number; commandId: string },
) {
  return configureProjectDesignConceptGateCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestConceptGateUpdate: async (accessToken) =>
        fetch(new URL(`/api/v1/projects/${encodeURIComponent(input.projectId)}/design/concept-gate`, required("IDENTITY_API_BASE_URL")), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({
            enabled: input.enabled,
            expected_settings_version: input.expectedSettingsVersion,
            command_id: input.commandId,
          }),
        }),
    },
    input,
  );
}

export async function configureProjectSiteQualityAlertRule(
  handle: string,
  input: { projectId: string; commandId: string; expectedBusinessVersion: number; criticalSeverityLabels: string[] | null; alertAboveCount: number | null },
) {
  return configureProjectSiteQualityAlertRuleCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestQualityAlertRuleUpdate: (accessToken, value) => fetch(
      new URL(`/api/v1/projects/${encodeURIComponent(input.projectId)}/site/quality-alert-rules`, required("IDENTITY_API_BASE_URL")),
      {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          command_id: value.commandId,
          expected_business_version: value.expectedBusinessVersion,
          critical_severity_labels: value.criticalSeverityLabels,
          alert_above_count: value.alertAboveCount,
        }),
      },
    ),
  }, input);
}

export async function projectDesignDrawingPrefix(handle: string, projectId: string) {
  return loadProjectDesignDrawingPrefix(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestDrawingPrefix: (accessToken, id) =>
      fetch(new URL("/api/v1/projects/" + encodeURIComponent(id) + "/design/drawing-prefix", required("IDENTITY_API_BASE_URL")), {
        method: "GET", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", Authorization: "Bearer " + accessToken },
      }),
  }, projectId);
}

export async function configureProjectDesignDrawingPrefix(
  handle: string,
  input: { projectId: string; prefix: string | null; expectedSettingsVersion: number; commandId: string },
) {
  return configureProjectDesignDrawingPrefixCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestDrawingPrefixUpdate: (accessToken) =>
      fetch(new URL("/api/v1/projects/" + encodeURIComponent(input.projectId) + "/design/drawing-prefix", required("IDENTITY_API_BASE_URL")), {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ prefix: input.prefix, expected_settings_version: input.expectedSettingsVersion, command_id: input.commandId }),
      }),
  }, input);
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

export async function tenderStatus(handle: string, tenderId: string) {
  return loadTenderStatus(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestTenderStatus: async (accessToken: string, id: string) =>
        fetch(new URL(`/api/v1/tenders/${encodeURIComponent(id)}/status`, required("IDENTITY_API_BASE_URL")), {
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
              // The API accepts whole seconds only (Y-m-d\TH:i:sP, with an offset rather than Z); the form's ISO time carries milliseconds.
              openingAt: new Date(command.openingAt).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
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
          supersedesNumber?: number | null;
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
              supersedes_number: command.supersedesNumber ?? null,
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

export async function tenderEvaluationConfigurationWorkspace(handle: string, tenderId: string) {
  return loadTenderEvaluationConfigurationWorkspace(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestTenderEvaluationConfigurationWorkspace: async (accessToken, id) =>
      fetch(new URL(`/api/v1/tenders/${encodeURIComponent(id)}/evaluation-configuration`, required("IDENTITY_API_BASE_URL")), {
        method: "GET", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      }),
  }, tenderId);
}

export async function tenderAlternatives(handle: string, tenderId: string, bidId: string) {
  return loadTenderAlternatives(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestTenderAlternatives: async (accessToken, id, bid) => fetch(new URL(
      `/api/v1/tenders/${encodeURIComponent(id)}/bids/${encodeURIComponent(bid)}/alternatives`, required("IDENTITY_API_BASE_URL")), {
      method: "GET", cache: "no-store", redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
    }),
  }, tenderId, bidId);
}

export async function commandTenderAlternative(handle: string, input: {
  tenderId: string; bidId: string; alternativeId?: string; commandId: string; path: string;
  payload?: Record<string, unknown>; file?: Blob;
}) {
  return commandTenderAlternativeResult(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestTenderAlternativeCommand: async (accessToken, command) => {
      const base = `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/bids/${encodeURIComponent(command.bidId)}/alternatives`;
      const url = new URL(`${base}${command.alternativeId ? `/${encodeURIComponent(command.alternativeId)}` : ""}${command.path}`, required("IDENTITY_API_BASE_URL"));
      const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Idempotency-Key": command.commandId };
      let body: BodyInit;
      if (command.file) {
        const form = new FormData(); form.set("file", command.file); body = form;
      } else {
        headers["Content-Type"] = "application/json"; body = JSON.stringify(command.payload);
      }
      return fetch(url, { method: "POST", cache: "no-store", redirect: "error", headers, body });
    },
  }, input);
}

export async function downloadTenderAlternativeEvidence(handle: string, tenderId: string, bidId: string, alternativeId: string, fileVersionId: string) {
  return downloadTenderAlternativeEvidenceResult(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestTenderAlternativeEvidence: async (accessToken) => fetch(new URL(
      `/api/v1/tenders/${encodeURIComponent(tenderId)}/bids/${encodeURIComponent(bidId)}/alternatives/${encodeURIComponent(alternativeId)}/evidence/${encodeURIComponent(fileVersionId)}/content`, required("IDENTITY_API_BASE_URL")), {
      method: "GET", cache: "no-store", redirect: "error",
      headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
    }),
  }, { tenderId, bidId, alternativeId, fileVersionId });
}

export async function configureTenderEvaluation(handle: string, input: {
  tenderId: string; commandId: string; expectedVersion: number; packageVersion: number; amendmentAllowed: boolean;
  criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr?: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
  committeeAccountIds: string[]; approvalAccountIds: string[]; alternativeMinimumAssessments?: number | null; alternativeDecisionAuthorityAccountId?: string | null; technicalPassMarkPercentage?: number | null;
}) {
  return configureTenderEvaluationCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestConfigureTenderEvaluation: async (accessToken, command) =>
      fetch(new URL(`/api/v1/tenders/${encodeURIComponent(command.tenderId)}/evaluation-configurations`, required("IDENTITY_API_BASE_URL")), {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}`, "Idempotency-Key": command.commandId },
        body: JSON.stringify({
          commandId: command.commandId, expectedVersion: command.expectedVersion, packageVersion: command.packageVersion,
          amendmentAllowed: command.amendmentAllowed, criteria: command.criteria,
          committeeAccountIds: command.committeeAccountIds, approvalAccountIds: command.approvalAccountIds,
          alternativeMinimumAssessments: command.alternativeMinimumAssessments ?? null,
          alternativeDecisionAuthorityAccountId: command.alternativeDecisionAuthorityAccountId ?? null,
          technicalPassMarkPercentage: command.technicalPassMarkPercentage ?? null,
        }),
      }),
  }, input);
}

export async function amendTenderEvaluationCriteria(handle: string, input: {
  tenderId: string; commandId: string; expectedConfigurationVersion: number; packageVersion: number; addendumNumber: number; addendumVersion: number;
  criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr?: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
}) {
  return amendTenderEvaluationCriteriaCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestAmendTenderEvaluationCriteria: async (accessToken, command) =>
      fetch(new URL(`/api/v1/tenders/${encodeURIComponent(command.tenderId)}/evaluation-configurations/commands:amend`, required("IDENTITY_API_BASE_URL")), {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}`, "Idempotency-Key": command.commandId },
        body: JSON.stringify({
          expected_configuration_version: command.expectedConfigurationVersion,
          package_version: command.packageVersion,
          addendum_number: command.addendumNumber,
          addendum_version: command.addendumVersion,
          criteria: command.criteria.map((criterion) => ({
            criterion_id: criterion.criterionId, category: criterion.category, label: criterion.label,
            ...(criterion.labelAr != null ? { label_ar: criterion.labelAr } : {}), weight: criterion.weight,
            minimum_score: criterion.minimumScore, maximum_score: criterion.maximumScore, evidence_required: criterion.evidenceRequired,
          })),
        }),
      }),
  }, input);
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
    envelope: "technical" | "financial" | "team_cv" | "revision_technical" | "revision_financial";
    file: Blob;
    memberId?: string;
    name?: string;
    role?: string;
    bidId?: string;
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
        if (command.envelope === "revision_technical" || command.envelope === "revision_financial") form.set("bid_id", command.bidId ?? "");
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
    packageVersion: number;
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
              package_version: command.packageVersion,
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

export async function reviseSealedTenderBid(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    currentBidId: string;
    currentBidVersion: number;
    packageVersion: number;
    technicalFileVersionId: string;
    financialEnvelopeId: string;
  },
) {
  return reviseSealedTenderBidCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReviseSealedTenderBid: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/bid-revisions`,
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
              current_bid_id: command.currentBidId,
              current_bid_version: command.currentBidVersion,
              package_version: command.packageVersion,
              technical_file_version_id: command.technicalFileVersionId,
              financial_envelope_id: command.financialEnvelopeId,
            }),
          },
        ),
    },
    input,
  );
}

export async function extendTenderBidDeadline(
  handle: string,
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    deadlineAt: string;
    reason: string;
  },
) {
  return extendTenderBidDeadlineCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestExtendTenderBidDeadline: async (accessToken, command) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(command.tenderId)}/commands:extend-deadline`,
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
              deadline_at: command.deadlineAt,
              reason: command.reason,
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

export async function downloadProjectDocumentContent(
  handle: string,
  projectId: string,
  documentId: string,
  businessVersion: number,
  fileVersionId: string,
) {
  return downloadProjectDocumentVersionResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProjectDocumentContent: async (accessToken, project, document, version, fileVersion) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(project)}/documents/${encodeURIComponent(document)}/versions/${version}/files/${encodeURIComponent(fileVersion)}/content`,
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
    projectId,
    documentId,
    businessVersion,
    fileVersionId,
  );
}

export async function downloadScopedEvidenceContent(
  handle: string,
  projectId: string,
  fileVersionId: string,
  owningRecordType: string,
  owningRecordId: string,
  businessVersion: number,
  contractId: string | null,
) {
  return downloadScopedEvidenceFileVersionResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestScopedEvidenceContent: async (accessToken, project, fileVersion, recordType, recordId, version, contract) => {
        const query = new URLSearchParams({ owningRecordType: recordType, owningRecordId: recordId, businessVersion: String(version) });
        if (contract) query.set("contractId", contract);
        return fetch(new URL(
          `/api/v1/projects/${encodeURIComponent(project)}/evidence/${encodeURIComponent(fileVersion)}/content?${query.toString()}`,
          required("IDENTITY_API_BASE_URL"),
        ), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` },
        });
      },
    },
    projectId,
    fileVersionId,
    owningRecordType,
    owningRecordId,
    businessVersion,
    contractId,
  );
}

export async function downloadContractSiteHandoverAttachment(
  handle: string,
  contractId: string,
  handoverId: string,
  businessVersion: number,
  fileVersionId: string,
) {
  return downloadContractSiteHandoverAttachmentResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestContractSiteHandoverAttachment: async (token, contract, handover, version, file) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/site-handovers/${encodeURIComponent(handover)}/versions/${version}/attachments/${encodeURIComponent(file)}/content`,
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
    handoverId,
    businessVersion,
    fileVersionId,
  );
}

export async function downloadCurrentSiteFieldDrawing(handle: string, contractId: string, shopDrawingId: string) {
  return downloadCurrentSiteFieldDrawingResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCurrentSiteFieldDrawing: async (token, contract, drawing) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(contract)}/field-documents/${encodeURIComponent(drawing)}/content`,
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
    shopDrawingId,
  );
}

export async function downloadIssuedPenaltyRulesSource(handle: string, contractId: string, fileVersionId: string) {
  return downloadIssuedPenaltyRulesSourceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestIssuedPenaltyRulesSource: async (token, contract, version) =>
        fetch(new URL(
          `/api/v1/contracts/${encodeURIComponent(contract)}/penalties/rules/${encodeURIComponent(version)}/content`,
          required("IDENTITY_API_BASE_URL"),
        ), {
          method: "GET", cache: "no-store", redirect: "error",
          headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
        }),
    },
    contractId,
    fileVersionId,
  );
}

export async function downloadDesignRevisionEvidence(
  handle: string,
  projectId: string,
  drawingId: string,
  revisionId: string,
) {
  return downloadDesignDrawingRevisionEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDesignDrawingRevisionEvidence: async (accessToken, project, drawing, revision) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(project)}/design/drawings/${encodeURIComponent(drawing)}/revisions/${encodeURIComponent(revision)}/evidence`,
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
    projectId,
    drawingId,
    revisionId,
  );
}

function designSiteNotesUrl(project: string, drawing: string, revision: string, suffix = ""): URL {
  return new URL(
    `/api/v1/projects/${encodeURIComponent(project)}/design/drawings/${encodeURIComponent(drawing)}/revisions/${encodeURIComponent(revision)}/site-notes${suffix}`,
    required("IDENTITY_API_BASE_URL"),
  );
}

const designSiteNoteSession = { getSessionCredentials, refreshTokens, rotateSession };

export async function loadDesignRevisionSiteNotes(handle: string, projectId: string, drawingId: string, revisionId: string) {
  return loadDesignRevisionSiteNotesResult(
    handle,
    {
      ...designSiteNoteSession,
      requestDesignSiteNotes: async (accessToken, project, drawing, revision) =>
        fetch(designSiteNotesUrl(project, drawing, revision), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
    drawingId,
    revisionId,
  );
}

export async function addDesignRevisionSiteNote(
  handle: string,
  input: Parameters<typeof addDesignRevisionSiteNoteResult>[2],
) {
  return addDesignRevisionSiteNoteResult(
    handle,
    {
      ...designSiteNoteSession,
      requestAddDesignSiteNote: async (accessToken, project, drawing, revision, body) =>
        fetch(designSiteNotesUrl(project, drawing, revision), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    },
    input,
  );
}

export async function withdrawDesignRevisionSiteNote(
  handle: string,
  input: Parameters<typeof withdrawDesignRevisionSiteNoteResult>[2],
) {
  return withdrawDesignRevisionSiteNoteResult(
    handle,
    {
      ...designSiteNoteSession,
      requestWithdrawDesignSiteNote: async (accessToken, project, drawing, revision, noteId, body) =>
        fetch(designSiteNotesUrl(project, drawing, revision, `/${encodeURIComponent(noteId)}/commands/withdraw`), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    },
    input,
  );
}

function fieldDrawingSiteNotesUrl(contract: string, shopDrawing: string, suffix = ""): URL {
  return new URL(
    `/api/v1/contracts/${encodeURIComponent(contract)}/field-documents/${encodeURIComponent(shopDrawing)}/site-notes${suffix}`,
    required("IDENTITY_API_BASE_URL"),
  );
}

export async function loadFieldDrawingSiteNotes(handle: string, contractId: string, shopDrawingId: string) {
  return loadFieldDrawingSiteNotesResult(
    handle,
    {
      ...designSiteNoteSession,
      requestFieldDrawingSiteNotes: async (accessToken, contract, shopDrawing) =>
        fetch(fieldDrawingSiteNotesUrl(contract, shopDrawing), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    contractId,
    shopDrawingId,
  );
}

export async function addFieldDrawingSiteNote(handle: string, input: Parameters<typeof addFieldDrawingSiteNoteResult>[2]) {
  return addFieldDrawingSiteNoteResult(
    handle,
    {
      ...designSiteNoteSession,
      requestAddFieldDrawingSiteNote: async (accessToken, contract, shopDrawing, body) =>
        fetch(fieldDrawingSiteNotesUrl(contract, shopDrawing), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    },
    input,
  );
}

export async function withdrawFieldDrawingSiteNote(handle: string, input: Parameters<typeof withdrawFieldDrawingSiteNoteResult>[2]) {
  return withdrawFieldDrawingSiteNoteResult(
    handle,
    {
      ...designSiteNoteSession,
      requestWithdrawFieldDrawingSiteNote: async (accessToken, contract, shopDrawing, noteId, body) =>
        fetch(fieldDrawingSiteNotesUrl(contract, shopDrawing, `/${encodeURIComponent(noteId)}/commands/withdraw`), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
    },
    input,
  );
}

export async function openDesignRevisionViewer(
  handle: string,
  projectId: string,
  drawingId: string,
  revisionId: string,
  retry = false,
) {
  return openDesignDrawingRevisionViewerResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDesignDrawingRevisionViewer: async (accessToken, project, drawing, revision, retryFailed) => {
        const url = new URL(
          `/api/v1/projects/${encodeURIComponent(project)}/design/drawings/${encodeURIComponent(drawing)}/revisions/${encodeURIComponent(revision)}/viewer`,
          required("IDENTITY_API_BASE_URL"),
        );
        if (retryFailed) url.searchParams.set("retry", "1");
        return fetch(url, {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        });
      },
    },
    projectId,
    drawingId,
    revisionId,
    retry,
  );
}

export async function downloadDesignTransmittalFile(
  handle: string,
  projectId: string,
  transmittalId: string,
  fileVersionId: string,
) {
  return downloadAssignedDesignTransmittalFileResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestAssignedDesignTransmittalFile: async (accessToken, project, transmittal, fileVersion) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(project)}/design/transmittals/${encodeURIComponent(transmittal)}/files/${encodeURIComponent(fileVersion)}/content`,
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
    projectId,
    transmittalId,
    fileVersionId,
  );
}

export async function downloadDesignConceptFile(handle: string, projectId: string, conceptId: string, fileVersionId: string) {
  return downloadDesignConceptFileResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestDesignConceptFile: async (accessToken, project, concept, fileVersion) => fetch(
      new URL(`/api/v1/projects/${encodeURIComponent(project)}/design/concepts/${encodeURIComponent(concept)}/files/${encodeURIComponent(fileVersion)}/content`, required("IDENTITY_API_BASE_URL")),
      { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` } },
    ),
  }, projectId, conceptId, fileVersionId);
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

export async function downloadOwnTenderBidDraftEvidence(handle: string, tenderId: string, fileVersionId: string) {
  return downloadOwnTenderBidDraftEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestOwnTenderBidEvidence: async (accessToken, tender, fileVersion) =>
        fetch(
          new URL(
            `/api/v1/tenders/${encodeURIComponent(tender)}/bids/my/evidence/${encodeURIComponent(fileVersion)}/download`,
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
  }, { requireProjectId: false });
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

/** Tenders whose bidder questions this consultant project director answers (owner request 11 Dec 2026). */
export async function myTenderClarificationsToAnswer(handle: string) {
  return loadMyTenderClarificationsToAnswer(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestMyTenderClarificationsToAnswer: async (accessToken) =>
      fetch(new URL("/api/v1/tenders/my-clarifications-to-answer", required("IDENTITY_API_BASE_URL")), {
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
    requirementsVersionId: string;
    decision: "Pass" | "Fail";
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
              requirements_version_id: command.requirementsVersionId,
              decision: command.decision,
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

/**
 * Revision histories for many drawings in one API call (per 200 drawings). Returns one result per drawing id,
 * each shaped exactly like projectDesignDrawingRevisions; if the whole call fails, every drawing gets that status.
 */
export async function projectDesignDrawingRevisionsMany(handle: string, projectId: string, drawingIds: string[]) {
  const result = await loadProjectDesignDrawingRevisionsBatch(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRevisionsBatch: async (accessToken, project, drawings) => {
        const url = new URL(
          `/api/v1/projects/${encodeURIComponent(project)}/design/drawing-revisions`,
          required("IDENTITY_API_BASE_URL"),
        );
        url.searchParams.set("drawing_ids", drawings.join(","));
        return fetch(url, {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        });
      },
    },
    projectId,
    drawingIds,
  );
  type One = Awaited<ReturnType<typeof projectDesignDrawingRevisions>>;
  const failed: One | null = result.status === "ready" ? null : { status: result.status };
  return new Map<string, One>(
    drawingIds.map((id) => [id, failed ?? (result.status === "ready" ? result.byDrawing.get(id) : undefined) ?? { status: "unavailable" }]),
  );
}

export async function projectDesignCeoDecisionQueue(handle: string, projectId: string) {
  return loadProjectDesignCeoDecisionQueue(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestQueue: async (accessToken, project) =>
        fetch(new URL(`/api/v1/projects/${encodeURIComponent(project)}/design/revision-decision-queue`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
        }),
    },
    projectId,
  );
}

export async function reserveProjectDesignRevision(
  handle: string,
  input: { projectId: string; drawingId: string; commandId: string; revisionCode: string; supersedesRevisionId?: string | null },
) {
  return submitDesignRevisionReservation(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestReserve: async (accessToken, reservation) =>
        fetch(
          new URL(
            `/api/v1/projects/${encodeURIComponent(reservation.projectId)}/design/drawings/${encodeURIComponent(reservation.drawingId)}/revisions`,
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
            },
            body: JSON.stringify({ command_id: reservation.commandId, revision_code: reservation.revisionCode.trim(), supersedes_revision_id: reservation.supersedesRevisionId ?? null }),
          },
        ),
    },
    input,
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

export async function submitProjectDesignDrawingRevision(
  handle: string,
  input: {
    projectId: string;
    drawingId: string;
    revisionId: string;
    commandId: string;
    businessVersion: number;
    concurrencyVersion: number;
  },
) {
  return submitDesignDrawingRevision(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSubmission: async (accessToken, command) =>
        fetch(
          projectDesignPath(
            command.projectId,
            `drawings/${encodeURIComponent(command.drawingId)}/commands/submit`,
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
              commandType: "design.drawing.submit",
              target: {
                recordType: "design.drawing-revision",
                recordId: command.revisionId,
                businessVersion: command.businessVersion,
              },
              expectedConcurrencyVersion: command.concurrencyVersion,
              fileVersionIds: [],
              revisionId: command.revisionId,
            }),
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

export function projectNotifications(handle: string, projectId: string) {
  return loadProjectNotifications(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestNotifications: (accessToken, id) => fetch(
      new URL(`/api/v1/projects/${encodeURIComponent(id)}/notifications`, required("IDENTITY_API_BASE_URL")),
      { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` } },
    ),
  }, projectId);
}

export async function projectNotificationStream(handle: string, projectId: string): Promise<Response | null> {
  const result = await openProjectNotificationStream(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestProjectNotificationStream: (accessToken, id) => fetch(
      new URL(`/api/v1/projects/${encodeURIComponent(id)}/notifications/stream`, required("IDENTITY_API_BASE_URL")),
      { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "text/event-stream", Authorization: `Bearer ${accessToken}` } },
    ),
  }, projectId);
  return result.status === "response" && result.response.ok && result.response.body ? result.response : null;
}

export async function markProjectNotificationRead(handle: string, projectId: string, notificationId: string) {
  return markProjectNotificationReadResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMarkNotificationRead: (accessToken, id, notification) => fetch(
        new URL(`/api/v1/projects/${encodeURIComponent(id)}/notifications/${encodeURIComponent(notification)}/commands:read`, required("IDENTITY_API_BASE_URL")),
        {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: "{}",
        },
      ),
    },
    projectId,
    notificationId,
  );
}

export async function markAllProjectNotificationsRead(handle: string, projectId: string) {
  return markAllProjectNotificationsReadResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMarkAllNotificationsRead: (accessToken, id) => fetch(
        new URL(`/api/v1/projects/${encodeURIComponent(id)}/notifications/commands:read-all`, required("IDENTITY_API_BASE_URL")),
        {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: "{}",
        },
      ),
    },
    projectId,
  );
}

export async function openProjectNotification(handle: string, projectId: string, notificationId: string) {
  const session = await getSessionCredentials(handle);
  if (!session) return { status: "unauthenticated" as const };
  let accessToken = session.access_token;
  const expiry = Date.parse(session.access_token_expires_at);
  if (!Number.isFinite(expiry) || expiry <= Date.now() + 30_000) {
    const refreshed = await refreshTokens(session.refresh_token);
    if (!refreshed || !(await rotateSession(handle, session.refresh_token, refreshed))) return { status: "unauthenticated" as const };
    accessToken = refreshed.access_token;
  }
  const response = await fetch(new URL(`/api/v1/projects/${encodeURIComponent(projectId)}/notifications/${encodeURIComponent(notificationId)}`, required("IDENTITY_API_BASE_URL")), {
    method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) return { status: "unauthenticated" as const };
  if (!response.ok) return { status: "inaccessible" as const };
  const body = await response.json().catch(() => null) as { data?: { item?: Record<string, unknown> } } | null;
  const item = body?.data?.item;
  if (!item || typeof item !== "object" || Array.isArray(item)) return { status: "unavailable" as const };
  const transmittalIdFromTarget = typeof item?.targetPath === "string"
    ? new URLSearchParams(item.targetPath.split("?")[1] ?? "").get("transmittalId")
    : null;
  const reviewTarget = item?.code === "design-transmittal-review-assigned"
    && typeof item.targetPath === "string"
    && transmittalIdFromTarget !== null
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(transmittalIdFromTarget)
    && new URLSearchParams(item.targetPath.split("?")[1] ?? "").size === 1
    && item.targetPath === `/dashboard/projects/${projectId}/design/review?transmittalId=${transmittalIdFromTarget}`;
  const conceptTargetParts = typeof item?.targetPath === "string"
    ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/design#design-concept-approvals$/i)
    : null;
  const conceptTarget = ["design-concept-approved", "design-concept-returned-for-revision"].includes(String(item?.code))
    && conceptTargetParts?.[1] === projectId
    && conceptTargetParts[0] === item.targetPath;
  const revisionDecisionTargetParts = typeof item?.targetPath === "string"
    ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/design\/drawings\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/revisions#revision-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
    : null;
  const revisionDecisionTarget = ["design-revision-ceo-approved", "design-revision-ceo-rejected"].includes(String(item?.code))
    && revisionDecisionTargetParts?.[1] === projectId
    && revisionDecisionTargetParts[0] === item.targetPath;
  const commentTargetParts = typeof item?.targetPath === "string"
    ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/design\/comments\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
    : null;
  const commentTarget = ["design-comment-assigned", "design-comment-ready-for-review", "design-comment-returned"].includes(String(item?.code))
    && commentTargetParts?.[1] === projectId
    && commentTargetParts[0] === item.targetPath;
  const programmeTargetParts = typeof item?.targetPath === "string"
    ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/contracts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/programme#programme-revision-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
    : null;
  const programmeTarget = ["contract-programme-approved", "contract-programme-returned"].includes(String(item?.code))
    && programmeTargetParts?.[1] === projectId
    && programmeTargetParts[0] === item.targetPath;
  const paymentTargetParts = typeof item?.targetPath === "string"
    ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/contracts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/payments#ipc-(claim|owner-dispute)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
    : null;
  const ownerDisputeNotice = item?.code === "payment-ipc-owner-dispute-reviewed";
  const paymentTarget = ["payment-ipc-quantity-reviewed", "payment-ipc-re-certified", "payment-ipc-returned-to-qs", "payment-ipc-owner-dispute-reviewed", "payment-ipc-owner-instruction-recorded"].includes(String(item?.code))
    && paymentTargetParts?.[1] === projectId
    && (paymentTargetParts?.[3] === "owner-dispute") === ownerDisputeNotice
    && paymentTargetParts[0] === item.targetPath;
  const variationOrderTargetPath = validatedPaymentVariationOrderNotificationTarget(item, projectId, notificationId);
  const paymentStepTargetPath = paymentStepNoticeTarget(item, projectId);
  const tenderClarificationTargetPath = validatedTenderClarificationNotificationTarget(item, projectId, notificationId);
  const tenderAddendumTargetPath = validatedTenderAddendumNotificationTarget(item, projectId, notificationId);
  const tenderAlternativeDecisionTargetPath = validatedTenderAlternativeDecisionNotificationTarget(item, projectId, notificationId);
  const tenderPrequalificationTargetPath = validatedTenderPrequalificationNotificationTarget(item, projectId, notificationId);
  const tenderEvaluationTargetPath = validatedTenderEvaluationNotificationTarget(item, projectId, notificationId);
  const siteRfiAnswerTargetPath = validatedSiteRfiAnswerProjectNotificationTarget(item, projectId, notificationId);
  const siteMeetingActionTargetPath = validatedSiteMeetingActionProjectNotificationTarget(item, projectId, notificationId);
  if (!item || item.id !== notificationId || (!reviewTarget && !conceptTarget && !revisionDecisionTarget && !commentTarget && !programmeTarget && !paymentTarget && paymentStepTargetPath === null && variationOrderTargetPath === null && tenderClarificationTargetPath === null && tenderAddendumTargetPath === null && tenderAlternativeDecisionTargetPath === null && tenderPrequalificationTargetPath === null && tenderEvaluationTargetPath === null && siteRfiAnswerTargetPath === null && siteMeetingActionTargetPath === null)) {
    return { status: "unavailable" as const };
  }
  return { status: "ready" as const, item: { targetPath: variationOrderTargetPath ?? tenderClarificationTargetPath ?? tenderAddendumTargetPath ?? tenderAlternativeDecisionTargetPath ?? tenderPrequalificationTargetPath ?? tenderEvaluationTargetPath ?? siteRfiAnswerTargetPath ?? siteMeetingActionTargetPath ?? item.targetPath as string } };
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

export async function raiseProjectDesignComment(
  handle: string,
  input: {
    projectId: string;
    revisionId: string;
    commandId: string;
    classification: "major" | "minor";
    text: string;
    anchor?: { x: number; y: number; z: number } | null;
  },
) {
  return raiseDesignComment(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestRaise: async (accessToken, command) =>
        fetch(projectDesignPath(command.projectId, `revisions/${encodeURIComponent(command.revisionId)}/comments`), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          // The spot on the drawing is sent only for a pinned comment, so the API sees unpinned comments as before.
          body: JSON.stringify({
            commandId: command.commandId,
            classification: command.classification,
            text: command.text.trim(),
            ...(command.anchor ? { anchor: command.anchor } : {}),
          }),
        }),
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

export async function createProjectDesignTransmittalDraft(
  handle: string,
  input: { projectId: string; commandId: string; includedRevisionIds: string[] },
) {
  return submitDesignTransmittalDraftCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestCreate: async (accessToken, draft) =>
        fetch(projectDesignPath(draft.projectId, "transmittals"), {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ commandId: draft.commandId, includedRevisionIds: draft.includedRevisionIds }),
        }),
    },
    input,
  );
}

export async function uploadProjectDesignTransmittalCoverLetter(
  handle: string,
  input: { projectId: string; transmittalId: string; commandId: string; file: File },
) {
  return uploadDesignTransmittalCoverLetterCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestUpload: async (accessToken, upload) => {
        const body = new FormData();
        body.set("commandId", upload.commandId);
        body.set("file", upload.file);
        return fetch(
          projectDesignPath(
            upload.projectId,
            `transmittals/${encodeURIComponent(upload.transmittalId)}/commands/upload-cover-letter`,
          ),
          {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
            body,
          },
        );
      },
    },
    input,
  );
}

export async function issueProjectDesignTransmittal(
  handle: string,
  input: {
    projectId: string;
    transmittalId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    fileVersionIds: string[];
  },
) {
  return issueDesignTransmittalCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestIssue: async (accessToken, issue) =>
        fetch(
          projectDesignPath(issue.projectId, `transmittals/${encodeURIComponent(issue.transmittalId)}/commands/issue`),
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
              commandId: issue.commandId,
              commandType: "design.transmittal.issue",
              target: { recordType: "design.transmittal", recordId: issue.transmittalId, businessVersion: 1 },
              expectedConcurrencyVersion: issue.expectedConcurrencyVersion,
              fileVersionIds: issue.fileVersionIds,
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

/**
 * `settings.uiLocale` is the language to read the project in: the language the viewer chose, or, when they have never
 * chosen one, the project's own setting. `settings.savedUiLocale` is the stored project setting, for the settings form.
 */
export async function permittedProjectDetails(handle: string, projectId: string, selectors: ProjectSelectors = {}) {
  const result = await loadProjectDetails(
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
  if (result.status !== "ready") return result;
  const chosen = (await cookies()).get("ba_locale")?.value;
  const settings = result.project.settings;
  const uiLocale = chosen === "en" || chosen === "ar" ? chosen : settings.uiLocale;
  return { ...result, project: { ...result.project, settings: { ...settings, uiLocale, savedUiLocale: settings.uiLocale } } };
}

export async function setProjectUiLocale(
  handle: string,
  projectId: string,
  expectedSettingsVersion: number,
  uiLocale: "en" | "ar" | null,
) {
  return setProjectUiLocaleCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProjectSettings: async (
        accessToken: string,
        id: string,
        input: { expectedSettingsVersion: number; uiLocale: "en" | "ar" | null },
      ) =>
        fetch(
          new URL(`/api/v1/projects/${encodeURIComponent(id)}/settings/locale`, required("IDENTITY_API_BASE_URL")),
          {
            method: "PUT",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              expected_settings_version: input.expectedSettingsVersion,
              ui_locale: input.uiLocale,
            }),
          },
        ),
    },
    projectId,
    { expectedSettingsVersion, uiLocale },
  );
}

export async function setProjectRegionalSettings(
  handle: string,
  projectId: string,
  expectedSettingsVersion: number,
  timezone: string | null,
  currency: string | null,
  country: string | null,
) {
  return setProjectRegionalSettingsCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestProjectRegionalSettings: async (
        accessToken: string,
        id: string,
        input: { expectedSettingsVersion: number; timezone: string | null; currency: string | null; country: string | null },
      ) =>
        fetch(
          new URL(`/api/v1/projects/${encodeURIComponent(id)}/settings/regional`, required("IDENTITY_API_BASE_URL")),
          {
            method: "PUT",
            cache: "no-store",
            redirect: "error",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              expected_settings_version: input.expectedSettingsVersion,
              timezone: input.timezone,
              currency: input.currency,
              country: input.country,
            }),
          },
        ),
    },
    projectId,
    { expectedSettingsVersion, timezone, currency, country },
  );
}

export async function createProject(
  handle: string,
  input: { label: string; uiLocale: "en" | "ar" | null; timezone: string | null; currency: string | null; country: string | null },
  idempotencyKey: string,
) {
  return createProjectCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestCreateProject: (accessToken: string, value: typeof input, key: string) => fetch(
      new URL("/api/v1/projects", required("IDENTITY_API_BASE_URL")),
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({ label: value.label, ui_locale: value.uiLocale, timezone: value.timezone, currency: value.currency, country: value.country }),
      },
    ),
  }, input, idempotencyKey);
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

export async function draftContractSiteInspectionSlaConfiguration(handle: string, contractId: string) {
  return loadDraftContractSiteInspectionSlaConfiguration(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestDraftContractSiteInspectionSlaConfiguration: (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/draft-site-inspection-sla-configuration`,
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

export async function contractFieldDocumentHistory(handle: string, contractId: string) {
  return loadContractFieldDocumentHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestFieldDocumentHistory: async (accessToken, id) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/field-documents/history`,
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

export async function contractProgrammeWorkspace(handle: string, contractId: string) {
  return loadContractProgrammeWorkspace(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractProgramme: (accessToken, id) => fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/programme`, required("IDENTITY_API_BASE_URL")), {
      method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
    }),
  }, contractId);
}

export async function contractCompletionWorkspace(handle: string, contractId: string) {
  return loadContractCompletionWorkspace(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractCompletionWorkspace: (accessToken, id) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(id)}/completion-workspace`,
      required("IDENTITY_API_BASE_URL"),
    ), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` } }),
  }, contractId);
}

export async function submitContractCompletionCommand(
  handle: string,
  input: { contractId: string; commandId: string; action: "configure" | "issue" | "countersign" | "report" | "correct" | "close"; resourceId?: string; body: Record<string, unknown> },
) {
  return submitContractCompletionCommandResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractCompletionCommand: (accessToken, command) => {
      const item = command as typeof input;
      const paths = {
        configure: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/completion`,
        issue: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/completion-certificates`,
        countersign: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/completion-certificates/${encodeURIComponent(item.resourceId ?? "")}/commands:countersign`,
        report: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/defects`,
        correct: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/defects/${encodeURIComponent(item.resourceId ?? "")}/commands:record-correction`,
        close: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/defects/${encodeURIComponent(item.resourceId ?? "")}/commands:decide-closure`,
      };
      return fetch(new URL(paths[item.action], required("IDENTITY_API_BASE_URL")), {
        method: item.action === "configure" ? "PUT" : "POST",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}`, "Idempotency-Key": item.commandId },
        body: JSON.stringify(item.body),
      });
    },
  }, input);
}

export async function downloadContractProgrammeSource(handle: string, contractId: string, programmeId: string, version: number, fileVersionId: string) {
  return downloadContractProgrammeSourceResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractProgrammeSource: (accessToken, contract, programme, businessVersion, fileVersion) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(contract)}/programme/${encodeURIComponent(programme)}/versions/${businessVersion}/source-file/${encodeURIComponent(fileVersion)}`,
      required("IDENTITY_API_BASE_URL"),
    ), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` } }),
  }, contractId, programmeId, version, fileVersionId);
}

export async function downloadContractCompletionEvidence(handle: string, contractId: string, fileVersionId: string) {
  return downloadContractCompletionEvidenceResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractCompletionEvidence: (accessToken, contract, fileVersion) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(contract)}/completion/evidence/${encodeURIComponent(fileVersion)}/content`,
      required("IDENTITY_API_BASE_URL"),
    ), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` } }),
  }, contractId, fileVersionId);
}

export async function downloadContractTerms(handle: string, contractId: string) {
  return downloadContractTermsResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractTerms: (accessToken, id) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(id)}/terms/content`,
      required("IDENTITY_API_BASE_URL"),
    ), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/octet-stream", Authorization: `Bearer ${accessToken}` } }),
  }, contractId);
}

export async function submitContractProgrammeCommand(
  handle: string,
  input: { contractId: string; commandId: string; kind: "draft" | "submit" | "review" | "weekly" | "source"; programmeId?: string; version?: number; body?: Record<string, unknown>; file?: File },
) {
  return submitContractProgrammeCommandResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestContractProgrammeCommand: async (accessToken, command) => {
      const item = command as typeof input;
      const paths = {
        draft: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/programme/drafts`,
        submit: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/programme/${encodeURIComponent(item.programmeId ?? "")}/commands:submit`,
        review: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/programme/${encodeURIComponent(item.programmeId ?? "")}/commands:review`,
        weekly: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/weekly-progress`,
        source: `/api/v1/contracts/${encodeURIComponent(item.contractId)}/programme/${encodeURIComponent(item.programmeId ?? "")}/versions/${item.version ?? 0}/source-file`,
      };
      const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${accessToken}`, "Idempotency-Key": item.commandId };
      let body: BodyInit;
      if (item.kind === "source") {
        if (!item.file) throw new Error("Programme source file is missing.");
        const form = new FormData(); form.append("file", item.file, item.file.name); body = form;
      } else {
        headers["Content-Type"] = "application/json"; body = JSON.stringify(item.body ?? {});
      }
      return fetch(new URL(paths[item.kind], required("IDENTITY_API_BASE_URL")), { method: "POST", cache: "no-store", redirect: "error", headers, body });
    },
  }, input);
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

export async function consultantSiteSlaBreaches(handle: string, contractId: string, page = 1) {
  return loadConsultantSiteSlaBreaches(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestConsultantSiteSlaBreaches: (token: string, id: string, currentPage: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/consultant-sla/breaches?page=${currentPage}`,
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
    page,
  );
}

export async function consultantSlaPenaltyCandidates(handle: string, contractId: string, page = 1) {
  return loadConsultantSlaPenaltyCandidates(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestConsultantSlaPenaltyCandidates: (token: string, id: string, currentPage: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/penalties/consultant-sla-candidates?page=${currentPage}`,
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
    page,
  );
}

export async function ncrResponseDeadlineCandidates(handle: string, contractId: string, page = 1) {
  return loadNcrResponseDeadlineCandidates(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestNcrResponseDeadlineCandidates: (token: string, id: string, currentPage: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/penalties/ncr-response-deadline-candidates?page=${currentPage}`,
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
    page,
  );
}

export async function shopDrawingRejectionCandidates(handle: string, contractId: string) {
  return loadShopDrawingRejectionCandidates(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestShopDrawingRejectionCandidates: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/penalties/shop-drawing-rejection-candidates`,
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

export async function milestoneDateVarianceSources(handle: string, contractId: string, page = 1) {
  return loadMilestoneDateVarianceSources(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMilestoneDateVarianceSources: (token: string, id: string, currentPage: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/penalties/milestone-date-variance-sources?page=${currentPage}`,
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
    page,
  );
}

const SITE_TEAM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

export async function configureDraftContractSiteInspectionSla(
  handle: string,
  input: {
    contractId: string;
    commandId: string;
    expectedContractBusinessVersion: number;
    expectedContractRecordVersion: number;
    standardHours: number;
    complexHours: number;
    workItems: Array<{ workItemId: string; inspectionClass: "standard" | "complex" }>;
  },
) {
  if (
    !SITE_TEAM_UUID.test(input.contractId) ||
    typeof input.commandId !== "string" ||
    input.commandId.length < 3 ||
    input.commandId.length > 128 ||
    !Number.isSafeInteger(input.expectedContractBusinessVersion) ||
    input.expectedContractBusinessVersion < 1 ||
    !Number.isSafeInteger(input.expectedContractRecordVersion) ||
    input.expectedContractRecordVersion < 1 ||
    !Number.isFinite(input.standardHours) ||
    input.standardHours <= 0 ||
    !Number.isFinite(input.complexHours) ||
    input.complexHours <= 0 ||
    input.workItems.length === 0 ||
    new Set(input.workItems.map((item) => item.workItemId)).size !== input.workItems.length ||
    !input.workItems.every(
      (item) => SITE_TEAM_UUID.test(item.workItemId) && ["standard", "complex"].includes(item.inspectionClass),
    )
  )
    return { status: "invalid" as const };

  const result = await siteTeamRequest(
    handle,
    `/api/v1/contracts/${encodeURIComponent(input.contractId)}/commands:configure-site-inspection-sla`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.commandId },
      body: JSON.stringify({
        expected_contract_business_version: input.expectedContractBusinessVersion,
        expected_contract_record_version: input.expectedContractRecordVersion,
        standard_hours: input.standardHours,
        complex_hours: input.complexHours,
        work_items: input.workItems.map((item) => ({
          work_item_id: item.workItemId,
          inspection_class: item.inspectionClass,
        })),
      }),
    },
  );
  return result.status === "ready" ? { status: "configured" as const } : result;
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
    !["Draft", "Active"].includes(data.state as string) ||
    !["PendingApproval", "BaselineLocked"].includes(data.programme_status as string) ||
    !["Locked", "Available"].includes(data.site_activation as string)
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
  return downloadPrivateFile(
    handle,
    `/api/v1/contracts/${encodeURIComponent(contractId)}/site/team-changes/${encodeURIComponent(changeId)}/cv`,
    "team-cv",
  );
}

/** Spec 364: a supplier's own offer file. The caller has checked that all three are ids. */
export function downloadSupplierOffer(handle: string, contractId: string, priceRequestId: string, offerId: string) {
  return downloadPrivateFile(
    handle,
    `/api/v1/contracts/${contractId}/price-requests/${priceRequestId}/offers/${offerId}/file`,
    "supplier-offer",
  );
}

async function downloadPrivateFile(handle: string, path: string, fallbackName: string) {
  const url = new URL(path, required("IDENTITY_API_BASE_URL"));
  let credentials = await getSessionCredentials(handle);
  if (!credentials) return { status: "unauthenticated" as const };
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
    contentDisposition: response.headers.get("content-disposition") ?? `attachment; filename=${fallbackName}`,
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

export async function siteInspectionCoordination(handle: string, projectId: string) {
  if (!SITE_TEAM_UUID.test(projectId)) return { status: 'inaccessible' as const };
  const result = await siteTeamRequest(
    handle,
    '/api/v1/projects/' + encodeURIComponent(projectId) + '/site/inspection-coordination',
  );
  if (result.status !== 'ready') return result;
  const data = result.body?.data;
  if (!data || typeof data !== 'object' || !Array.isArray((data as Record<string, unknown>).overlaps)
      || !Array.isArray((data as Record<string, unknown>).decisions)) {
    return { status: 'unavailable' as const };
  }
  const projection = data as { overlaps: unknown[]; decisions: unknown[] };
  if (!projection.overlaps.every(isSiteInspectionOverlap)
      || !projection.decisions.every(isSiteInspectionCoordinationDecision)) {
    return { status: 'unavailable' as const };
  }
  return { status: 'ready' as const, data: projection as unknown as Record<string, unknown> };
}

export async function projectSiteQualityDashboard(handle: string, projectId: string, from: string, to: string) {
  if (!SITE_TEAM_UUID.test(projectId) || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
    return { status: 'invalid' as const };
  const result = await siteTeamRequest(
    handle,
    `/api/v1/projects/${encodeURIComponent(projectId)}/site/quality-dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
  );
  if (result.status !== 'ready') return result;
  const data = result.body?.data as Record<string, unknown> | undefined;
  const meta = result.body?.meta as Record<string, unknown> | undefined;
  if (!data || Object.keys(data).sort().join(',') !== 'alertRule,alerts,consultantSla,counts,inspections,openNcrs,openNcrsBySeverity,period,projectId'
    || !meta || Object.keys(meta).sort().join(',') !== 'correlation_id,data_as_of'
    || typeof meta.correlation_id !== 'string' || !SITE_TEAM_UUID.test(meta.correlation_id)
    || !isProjectSiteQualityDataAsOf(meta.data_as_of)
    || data.projectId !== projectId || !isProjectSiteQualityPeriod(data.period)
    || !isProjectSiteQualityAlertRule(data.alertRule)
    || !Array.isArray(data.inspections) || !data.inspections.every(isProjectSiteQualityInspection)
    || !Array.isArray(data.openNcrs) || !data.openNcrs.every(isProjectSiteQualityNcr)
    || !isProjectSiteQualityCounts(data.counts, data.inspections)
    || !isProjectSiteConsultantSla(data.consultantSla, data.inspections)
    || !isProjectSiteOpenNcrCounts(data.openNcrsBySeverity, data.openNcrs)
    || !isProjectSiteQualityAlerts(data.alerts, data.inspections, data.alertRule, data.openNcrs))
    return { status: 'unavailable' as const };
  return { status: 'ready' as const, data: { ...data, dataAsOf: meta.data_as_of } };
}

function isProjectSiteQualityDataAsOf(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const date = value.slice(0, 10);
  const midnight = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === date && Number.isFinite(Date.parse(value));
}

function isProjectSiteQualityAlertRule(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rule = value as Record<string, unknown>;
  const labels = rule.criticalSeverityLabels;
  const normalizedLabels = Array.isArray(labels) ? labels.map((label) => typeof label === 'string' ? label.toLocaleLowerCase('en-US') : '') : [];
  const labelsValid = labels === null || (Array.isArray(labels) && labels.length > 0 && labels.length <= 20
    && labels.every((label) => typeof label === 'string' && label.trim() !== '' && label === label.trim() && hasValidSiteQualitySeverityLabelLength(label))
    && new Set(normalizedLabels).size === normalizedLabels.length);
  return Object.keys(rule).sort().join(',') === 'alertAboveCount,businessVersion,canManage,criticalSeverityLabels'
    && Number.isSafeInteger(rule.businessVersion) && Number(rule.businessVersion) >= 0
    && (Number(rule.businessVersion) > 0 || (labels === null && rule.alertAboveCount === null))
    && typeof rule.canManage === 'boolean' && labelsValid
    && (rule.alertAboveCount === null || (Number.isSafeInteger(rule.alertAboveCount) && Number(rule.alertAboveCount) >= 0 && Number(rule.alertAboveCount) <= 1_000_000))
    && ((labels === null) === (rule.alertAboveCount === null));
}

function isProjectSiteQualityAlerts(value: unknown, inspections: unknown[], alertRule: unknown, openNcrs: unknown[]): boolean {
  if (!Array.isArray(value)) return false;
  const byId = new Map(inspections.map((input) => {
    const item = input as Record<string, unknown>;
    const ref = item.ref as Record<string, unknown>;
    return [String(ref.recordId), item] as const;
  }));
  const ncrById = new Map(openNcrs.map((input) => {
    const item = input as Record<string, unknown>;
    const ref = item.ref as Record<string, unknown>;
    return [String(ref.recordId), item] as const;
  }));
  const ref = (input: unknown, recordType: string) => !!input && typeof input === 'object' && !Array.isArray(input)
    && Object.keys(input).sort().join(',') === 'businessVersion,recordId,recordType'
    && (input as Record<string, unknown>).recordType === recordType
    && SITE_TEAM_UUID.test(String((input as Record<string, unknown>).recordId ?? ''))
    && Number.isSafeInteger((input as Record<string, unknown>).businessVersion)
    && Number((input as Record<string, unknown>).businessVersion) > 0;
  const sourceInspection = (input: unknown) => {
    const source = input as Record<string, unknown>;
    const inspection = byId.get(String(source.recordId));
    const inspectionRef = inspection?.ref as Record<string, unknown> | undefined;
    return inspectionRef?.recordType === source.recordType
      && inspectionRef?.businessVersion === source.businessVersion ? inspection : undefined;
  };
  return value.every((alert) => {
    if (!alert || typeof alert !== 'object' || Array.isArray(alert)) return false;
    const item = alert as Record<string, unknown>;
    if (!Array.isArray(item.sourceRefs) || item.sourceRefs.length === 0) return false;
    if (item.code === 'grade-d') return Object.keys(item).sort().join(',') === 'code,sourceRefs' && item.sourceRefs.length === 1
      && item.sourceRefs.every((source) => ref(source, 'inspection-request'))
      && sourceInspection(item.sourceRefs[0])?.grade === 'D';
    const ratioAlert = item.code === 'consultant-sla-overdue-ratio'
      && Object.keys(item).sort().join(',') === 'code,inspectionCount,overdueCount,sourceRefs,thresholdPercent'
      && item.sourceRefs.every((source) => ref(source, 'inspection-request'))
      && Number.isSafeInteger(item.overdueCount) && Number(item.overdueCount) > 0
      && Number.isSafeInteger(item.inspectionCount) && Number(item.inspectionCount) > 0
      && Number.isSafeInteger(item.thresholdPercent) && item.thresholdPercent === 10
      && Number(item.overdueCount) * 10 > Number(item.inspectionCount)
      && item.inspectionCount === inspections.length
      && item.sourceRefs.length === item.overdueCount
      && new Set(item.sourceRefs.map((source) => String((source as Record<string, unknown>).recordId))).size === item.sourceRefs.length
      && item.sourceRefs.every((source) => sourceInspection(source)?.slaOutcome === 'overdue');
    if (ratioAlert) return true;
    const rule = alertRule as Record<string, unknown>;
    return item.code === 'critical-ncr-count'
      && Object.keys(item).sort().join(',') === 'alertAboveCount,code,openCount,sourceRefs'
      && rule.criticalSeverityLabels !== null && rule.alertAboveCount !== null
      && Number.isSafeInteger(item.openCount) && Number(item.openCount) > Number(rule.alertAboveCount)
      && item.alertAboveCount === rule.alertAboveCount
      && item.openCount === item.sourceRefs.length
      && new Set(item.sourceRefs.map((source) => String((source as Record<string, unknown>)?.recordId))).size === item.sourceRefs.length
      && item.sourceRefs.every((source) => {
        if (!ref(source, 'manual-site-ncr')) return false;
        const ncr = ncrById.get(String((source as Record<string, unknown>).recordId));
        const ncrRef = ncr?.ref as Record<string, unknown> | undefined;
        const labels = rule.criticalSeverityLabels as string[];
        const severity = ncr?.severity;
        return ncrRef?.recordType === 'manual-site-ncr'
          && ncrRef.recordId === (source as Record<string, unknown>).recordId
          && ncrRef.businessVersion === (source as Record<string, unknown>).businessVersion
          && ncr?.source === 'manual' && typeof severity === 'string'
          && labels.some((label) => label.toLocaleLowerCase('en-US') === severity.toLocaleLowerCase('en-US'));
      });
  });
}

function isProjectSiteQualityPeriod(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const period = value as Record<string, unknown>;
  const date = (input: unknown) => typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
    && Number.isFinite(Date.parse(`${input}T00:00:00Z`)) && new Date(`${input}T00:00:00Z`).toISOString().slice(0, 10) === input;
  return Object.keys(period).sort().join(',') === 'from,timeZone,to' && date(period.from) && date(period.to)
    && String(period.from) <= String(period.to) && typeof period.timeZone === 'string' && period.timeZone.length > 0;
}

function isProjectSiteQualityCounts(value: unknown, inspections: unknown[]): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const counts = value as Record<string, unknown>;
  if (Object.keys(counts).sort().join(',') !== 'gradeA,gradeB,gradeC,gradeD,graded,open'
    || !Object.values(counts).every((count) => Number.isSafeInteger(count) && Number(count) >= 0)) return false;
  const records = inspections as Array<Record<string, unknown>>;
  const expected = {
    open: records.filter((item) => item.state === 'open').length,
    graded: records.filter((item) => item.grade !== null).length,
    gradeA: records.filter((item) => item.grade === 'A').length,
    gradeB: records.filter((item) => item.grade === 'B').length,
    gradeC: records.filter((item) => item.grade === 'C').length,
    gradeD: records.filter((item) => item.grade === 'D').length,
  };
  return Object.entries(expected).every(([key, count]) => counts[key] === count);
}

function isProjectSiteConsultantSla(value: unknown, inspections: unknown[]): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const sla = value as Record<string, unknown>;
  if (Object.keys(sla).sort().join(',') !== 'configured,onTime,overdue,pending,unconfigured'
    || !Object.values(sla).every((count) => Number.isSafeInteger(count) && Number(count) >= 0)) return false;
  const outcomes = (inspections as Array<Record<string, unknown>>).map((item) => item.slaOutcome);
  const expected = {
    configured: outcomes.filter((outcome) => outcome !== 'unconfigured').length,
    onTime: outcomes.filter((outcome) => outcome === 'on-time').length,
    overdue: outcomes.filter((outcome) => outcome === 'overdue').length,
    pending: outcomes.filter((outcome) => outcome === 'pending').length,
    unconfigured: outcomes.filter((outcome) => outcome === 'unconfigured').length,
  };
  return Object.entries(expected).every(([key, count]) => sla[key] === count);
}

function isProjectSiteOpenNcrCounts(value: unknown, openNcrs: unknown[]): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const counts = value as Record<string, unknown>;
  if (!Object.entries(counts).every(([severity, count]) => severity.length > 0
    && severity.length <= 64 && Number.isSafeInteger(count) && Number(count) > 0)) return false;
  const expected = new Map<string, number>();
  for (const input of openNcrs as Array<Record<string, unknown>>) {
    const severity = typeof input.severity === 'string' ? input.severity : 'unassigned';
    expected.set(severity, (expected.get(severity) ?? 0) + 1);
  }
  return Object.keys(counts).sort().join(',') === [...expected.keys()].sort().join(',')
    && [...expected.entries()].every(([severity, count]) => counts[severity] === count);
}

function isProjectSiteQualityInspection(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const ref = (input: unknown) => !!input && typeof input === 'object' && !Array.isArray(input)
    && Object.keys(input).sort().join(',') === 'businessVersion,recordId,recordType'
    && (input as Record<string, unknown>).recordType === 'inspection-request'
    && SITE_TEAM_UUID.test(String((input as Record<string, unknown>).recordId ?? ''))
    && Number.isSafeInteger((input as Record<string, unknown>).businessVersion)
    && Number((input as Record<string, unknown>).businessVersion) > 0;
  const gradeRef = item.gradeDecisionRef;
  return Object.keys(item).sort().join(',') === 'contractId,contractorCompanyId,deadlineAt,grade,gradeDecisionRef,ref,respondedAt,slaOutcome,state,submittedAt'
    && ref(item.ref) && typeof item.contractId === 'string' && SITE_TEAM_UUID.test(item.contractId)
    && typeof item.contractorCompanyId === 'string' && SITE_TEAM_UUID.test(item.contractorCompanyId)
    && ['open', 'graded', 'submitted', 'claimed', 'accepted', 'correction-required', 'rejected'].includes(item.state as string)
    && (item.grade === null || ['A', 'B', 'C', 'D'].includes(item.grade as string))
    && (gradeRef === null || (!!gradeRef && typeof gradeRef === 'object' && !Array.isArray(gradeRef)
      && Object.keys(gradeRef).sort().join(',') === 'businessVersion,recordId,recordType'
      && (gradeRef as Record<string, unknown>).recordType === 'inspection-grade'
      && SITE_TEAM_UUID.test(String((gradeRef as Record<string, unknown>).recordId ?? ''))
      && Number.isSafeInteger((gradeRef as Record<string, unknown>).businessVersion)
      && Number((gradeRef as Record<string, unknown>).businessVersion) > 0))
    && typeof item.submittedAt === 'string' && Number.isFinite(Date.parse(item.submittedAt))
    && (item.deadlineAt === null || (typeof item.deadlineAt === 'string' && Number.isFinite(Date.parse(item.deadlineAt))))
    && (item.respondedAt === null || (typeof item.respondedAt === 'string' && Number.isFinite(Date.parse(item.respondedAt))))
    && ['on-time', 'overdue', 'pending', 'unconfigured'].includes(item.slaOutcome as string);
}

function isProjectSiteQualityNcr(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const ref = item.ref as Record<string, unknown> | null;
  return Object.keys(item).sort().join(',') === 'contractId,issuedAt,linkedInspectionId,ref,severity,source'
    && !!ref && Object.keys(ref).sort().join(',') === 'businessVersion,recordId,recordType'
    && ((item.source === 'manual' && ref.recordType === 'manual-site-ncr' && item.linkedInspectionId === null && typeof item.severity === 'string')
      || (item.source === 'grade-d' && ref.recordType === 'grade-d-site-ncr' && item.linkedInspectionId !== null && SITE_TEAM_UUID.test(String(item.linkedInspectionId)) && item.severity === null))
    && SITE_TEAM_UUID.test(String(ref.recordId ?? ''))
    && Number.isSafeInteger(ref.businessVersion) && Number(ref.businessVersion) > 0
    && typeof item.contractId === 'string' && SITE_TEAM_UUID.test(item.contractId)
    && (item.severity === null || (typeof item.severity === 'string' && item.severity.length > 0 && item.severity.length <= 64))
    && typeof item.issuedAt === 'string' && Number.isFinite(Date.parse(item.issuedAt));
}

function isSiteInspectionCoordinationItem(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const ref = item.inspectionRef as Record<string, unknown> | null;
  const window = item.inspectionWindow as Record<string, unknown> | null;
  const date = (input: unknown) => typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
    && Number.isFinite(Date.parse(`${input}T00:00:00Z`))
    && new Date(`${input}T00:00:00Z`).toISOString().slice(0, 10) === input;
  return Object.keys(item).sort().join(',') === 'contractBusinessVersion,contractId,contractorCompanyId,inspectionRef,inspectionWindow,locationGrid,state,submittedAt'
    && !!ref && ref.recordType === 'inspection-request' && typeof ref.recordId === 'string' && SITE_TEAM_UUID.test(ref.recordId)
    && Number.isSafeInteger(ref.businessVersion) && Number(ref.businessVersion) > 0
    && typeof item.contractId === 'string' && SITE_TEAM_UUID.test(item.contractId)
    && Number.isSafeInteger(item.contractBusinessVersion) && Number(item.contractBusinessVersion) > 0
    && typeof item.contractorCompanyId === 'string' && SITE_TEAM_UUID.test(item.contractorCompanyId)
    && ['submitted', 'claimed'].includes(item.state as string)
    && typeof item.locationGrid === 'string' && item.locationGrid.trim() !== ''
    && !!window && Object.keys(window).sort().join(',') === 'endDate,startDate'
    && date(window.startDate) && date(window.endDate) && String(window.startDate) <= String(window.endDate)
    && typeof item.submittedAt === 'string' && Number.isFinite(Date.parse(item.submittedAt));
}

function isSiteInspectionOverlap(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const overlap = value as Record<string, unknown>;
  return Object.keys(overlap).sort().join(',') === 'inspections,locationGrid'
    && typeof overlap.locationGrid === 'string'
    && Array.isArray(overlap.inspections) && overlap.inspections.length === 2
    && overlap.inspections.every(isSiteInspectionCoordinationItem)
    && (overlap.inspections[0] as Record<string, unknown>).locationGrid === overlap.locationGrid
    && (overlap.inspections[1] as Record<string, unknown>).locationGrid === overlap.locationGrid
    && (overlap.inspections[0] as Record<string, unknown>).contractorCompanyId !== (overlap.inspections[1] as Record<string, unknown>).contractorCompanyId;
}

function isSiteInspectionCoordinationDecision(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const decision = value as Record<string, unknown>;
  const ref = decision.ref as Record<string, unknown> | null;
  const instructions = decision.contractorInstructions;
  const companyIds = Array.isArray(decision.inspectionRefs)
    ? decision.inspectionRefs.map((item) => item && typeof item === 'object' && !Array.isArray(item)
      ? (item as Record<string, unknown>).contractorCompanyId : null).sort()
    : [];
  const instructionCompanyIds = instructions && typeof instructions === 'object' && !Array.isArray(instructions)
    ? Object.keys(instructions).sort()
    : [];
  return Object.keys(decision).sort().join(',') === 'contractorInstructions,coordinatorAccountId,decisionType,inspectionRefs,reason,recordedAt,ref'
    && !!ref && ref.recordType === 'site-ir-coordination' && typeof ref.recordId === 'string' && SITE_TEAM_UUID.test(ref.recordId)
    && Number(ref.businessVersion) === 1
    && ['sequence', 'joint-inspection', 'release-condition'].includes(decision.decisionType as string)
    && typeof decision.reason === 'string' && decision.reason.trim() !== ''
    && Array.isArray(decision.inspectionRefs) && decision.inspectionRefs.length === 2
    && decision.inspectionRefs.every(isSiteInspectionCoordinationItem)
    && companyIds.length === 2 && companyIds.every((companyId) => typeof companyId === 'string')
    && companyIds[0] !== companyIds[1]
    && !!instructions && typeof instructions === 'object' && !Array.isArray(instructions)
    && Object.entries(instructions).length === 2
    && companyIds.join(',') === instructionCompanyIds.join(',')
    && Object.entries(instructions).every(([companyId, instruction]) => SITE_TEAM_UUID.test(companyId)
      && typeof instruction === 'string' && instruction.trim() !== '' && instruction.length <= 2000)
    && typeof decision.coordinatorAccountId === 'string' && SITE_TEAM_UUID.test(decision.coordinatorAccountId)
    && typeof decision.recordedAt === 'string' && Number.isFinite(Date.parse(decision.recordedAt));
}

export async function recordSiteInspectionCoordination(
  handle: string,
  projectId: string,
  input: {
    commandId: string;
    decisionType: 'sequence' | 'joint-inspection' | 'release-condition';
    reason: string;
    inspectionRefs: Array<{ recordId: string; businessVersion: number }>;
    contractorInstructions: Record<string, string>;
  },
) {
  if (!SITE_TEAM_UUID.test(projectId) || !SITE_TEAM_UUID.test(input.commandId)) return { status: 'invalid' as const };
  const result = await siteTeamRequest(
    handle,
    '/api/v1/projects/' + encodeURIComponent(projectId) + '/site/inspection-coordination',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': input.commandId },
      body: JSON.stringify(input),
    },
  );
  if (result.status !== 'ready') return result;
  const data = result.body?.data;
  if (!data || typeof data !== 'object') return { status: 'unavailable' as const };
  return { status: 'recorded' as const, data: data as Record<string, unknown> };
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

export async function submitSiteContractorDrawingDispute(
  handle: string,
  input: { contractId: string; reviewId: string; commandId: string; reason: string; evidenceFileVersionIds: string[] },
) {
  return submitSiteContractorDrawingDisputeCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestSiteContractorDrawingDispute: (token: string, value: typeof input) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/contractor-drawing-reviews/${encodeURIComponent(value.reviewId)}/disputes`,
      required("IDENTITY_API_BASE_URL"),
    ), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "Idempotency-Key": value.commandId,
      },
      body: JSON.stringify({ reason: value.reason, evidenceFileVersionIds: value.evidenceFileVersionIds }),
    }),
  }, input);
}

export async function siteContractorDrawingEscalations(handle: string, contractId: string) {
  return loadSiteContractorDrawingEscalations(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingEscalations: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/site/contractor-drawing-escalations`,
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

export async function uploadSiteSystemOutageEvidence(
  handle: string,
  input: { contractId: string; outageId: string; commandId: string; file: File },
) {
  return uploadSiteSystemOutageEvidenceCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteSystemOutageEvidence: (token: string, value: typeof input) => {
        const body = new FormData();
        body.append("file", value.file, value.file.name);
        return fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/outages/${encodeURIComponent(value.outageId)}/evidence`,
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

export async function verifySiteSystemOutage(
  handle: string,
  input: {
    contractId: string;
    outageId: string;
    commandId: string;
    startAt: string;
    endAt: string;
    evidenceFileVersionId: string;
  },
) {
  return verifySiteSystemOutageCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteSystemOutageVerification: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/commands:verify-outage`,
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
              "Idempotency-Key": value.commandId,
              "If-Match": '"1"',
            },
            body: JSON.stringify({
              target: { recordType: "system-outage", recordId: value.outageId, businessVersion: 1 },
              startAt: value.startAt,
              endAt: value.endAt,
              evidenceFileVersionId: value.evidenceFileVersionId,
            }),
          },
        ),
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

export async function readScopedSiteRfi(
  handle: string,
  input: { projectId: string; contractId: string; rfiId: string },
) {
  return loadScopedSiteRfi(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestScopedSiteRfi: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/rfis/${encodeURIComponent(value.rfiId)}?projectId=${encodeURIComponent(value.projectId)}&contractId=${encodeURIComponent(value.contractId)}`,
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

export async function paymentIpcClaimDrafts(handle: string, contractId: string) {
  return loadPaymentIpcClaimDrafts(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestPaymentIpcClaimDrafts: (token: string, id: string) => fetch(
      new URL(`/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claim-drafts`, required("IDENTITY_API_BASE_URL")),
      { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } },
    ),
  }, contractId);
}

export async function savePaymentIpcClaimDraft(handle: string, input: {
  contractId: string;
  workItemId: string;
  commandId: string;
  expectedVersion: number;
  lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[];
}) {
  return savePaymentIpcClaimDraftCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestSavePaymentIpcClaimDraft: (token: string, value: typeof input) => fetch(
      new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claim-drafts/${encodeURIComponent(value.workItemId)}`, required("IDENTITY_API_BASE_URL")),
      {
        method: "PUT", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
        body: JSON.stringify({ expectedVersion: value.expectedVersion, lines: value.lines }),
      },
    ),
  }, input);
}

export async function discardPaymentIpcClaimDraft(handle: string, input: {
  contractId: string;
  workItemId: string;
  commandId: string;
  expectedVersion: number;
}) {
  return discardPaymentIpcClaimDraftCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestDiscardPaymentIpcClaimDraft: (token: string, value: typeof input) => fetch(
      new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claim-drafts/${encodeURIComponent(value.workItemId)}/commands:discard`, required("IDENTITY_API_BASE_URL")),
      {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
        body: JSON.stringify({ expectedVersion: value.expectedVersion }),
      },
    ),
  }, input);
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

export async function downloadReQsDecisionEvidence(
  handle: string,
  contractId: string,
  claimId: string,
  lineId: string,
  fileVersionId: string,
) {
  return downloadReQsDecisionEvidenceResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestReQsDecisionEvidence: (token: string, contract: string, claim: string, line: string, file: string) =>
      fetch(new URL(
        `/api/v1/contracts/${encodeURIComponent(contract)}/payment-ipc-claims/${encodeURIComponent(claim)}/lines/${encodeURIComponent(line)}/evidence/${encodeURIComponent(file)}`,
        required("IDENTITY_API_BASE_URL"),
      ), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
      }),
  }, contractId, claimId, lineId, fileVersionId);
}

export async function downloadOwnerQsDecisionEvidence(
  handle: string,
  contractId: string,
  claimId: string,
  lineId: string,
  fileVersionId: string,
) {
  return downloadOwnerQsDecisionEvidenceResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestOwnerQsDecisionEvidence: (token: string, contract: string, claim: string, line: string, file: string) =>
      fetch(new URL(
        `/api/v1/contracts/${encodeURIComponent(contract)}/payment-ipc-claims/owner-queue/${encodeURIComponent(claim)}/lines/${encodeURIComponent(line)}/evidence/${encodeURIComponent(file)}`,
        required("IDENTITY_API_BASE_URL"),
      ), {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
      }),
  }, contractId, claimId, lineId, fileVersionId);
}

export async function downloadIpcQuantityDisputeEvidence(
  handle: string, contractId: string, audience: "re" | "owner", disputeId: string,
  source: "contractor" | "qs" | "re", fileVersionId: string,
) {
  return downloadIpcQuantityDisputeEvidenceResult(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestIpcQuantityDisputeEvidence: (token: string, contract: string, role: string, dispute: string, kind: string, file: string) =>
      fetch(new URL(`/api/v1/contracts/${encodeURIComponent(contract)}/payment-ipc-quantity-disputes/${encodeURIComponent(role)}/${encodeURIComponent(dispute)}/evidence/${encodeURIComponent(kind)}/${encodeURIComponent(file)}`, required("IDENTITY_API_BASE_URL")), {
        method: "GET", cache: "no-store", redirect: "error",
        headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
      }),
  }, contractId, audience, disputeId, source, fileVersionId);
}

export async function downloadContractorIpcDisputeOptionEvidence(
  handle: string, contractId: string, claimId: string, lineId: string,
  source: "contractor" | "qs", fileVersionId: string,
) {
  return downloadContractorIpcDisputeOptionEvidenceResult(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestContractorIpcDisputeOptionEvidence: (token: string, contract: string, claim: string, line: string, kind: string, file: string) =>
      fetch(new URL(`/api/v1/contracts/${encodeURIComponent(contract)}/payment-ipc-quantity-disputes/contractor-options/${encodeURIComponent(claim)}/lines/${encodeURIComponent(line)}/evidence/${encodeURIComponent(kind)}/${encodeURIComponent(file)}`, required("IDENTITY_API_BASE_URL")), {
        method: "GET", cache: "no-store", redirect: "error",
        headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
      }),
  }, contractId, claimId, lineId, source, fileVersionId);
}

export async function downloadQsClaimSourceEvidence(handle: string, contractId: string, claimId: string, lineId: string, fileVersionId: string) {
  return downloadQsClaimSourceEvidenceResult(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestQsClaimSourceEvidence: (token: string, contract: string, claim: string, line: string, file: string) =>
      fetch(new URL(`/api/v1/contracts/${encodeURIComponent(contract)}/payment-ipc-claims/qs-queue/${encodeURIComponent(claim)}/lines/${encodeURIComponent(line)}/source-evidence/${encodeURIComponent(file)}`, required("IDENTITY_API_BASE_URL")), {
        method: "GET", cache: "no-store", redirect: "error",
        headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
      }),
  }, contractId, claimId, lineId, fileVersionId);
}

function ipcPaymentEvidenceRequestDependencies() {
  return {
    getSessionCredentials, refreshTokens, rotateSession,
    requestIpcPaymentEvidence: (token: string, contract: string, ipc: string, kind: string, file: string, method: "GET" | "HEAD") =>
      fetch(new URL(`/api/v1/contracts/${encodeURIComponent(contract)}/ipc-versions/${encodeURIComponent(ipc)}/evidence/${encodeURIComponent(kind)}/${encodeURIComponent(file)}`, required("IDENTITY_API_BASE_URL")), {
        method, cache: "no-store", redirect: "error",
        headers: { Accept: "application/pdf, image/jpeg, image/png", Authorization: `Bearer ${token}` },
      }),
  };
}

export async function downloadIpcPaymentEvidence(handle: string, contractId: string, ipcVersionId: string, evidenceKind: "approved-payable" | "payment-transfer", fileVersionId: string) {
  return downloadIpcPaymentEvidenceResult(handle, ipcPaymentEvidenceRequestDependencies(), contractId, ipcVersionId, evidenceKind, fileVersionId);
}

export async function headIpcPaymentEvidence(handle: string, contractId: string, ipcVersionId: string, evidenceKind: "approved-payable" | "payment-transfer", fileVersionId: string) {
  return headIpcPaymentEvidenceResult(handle, ipcPaymentEvidenceRequestDependencies(), contractId, ipcVersionId, evidenceKind, fileVersionId);
}

export async function pendingOwnerIpcClaims(handle: string, contractId: string) {
  return loadPendingOwnerIpcClaims(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPendingOwnerIpcClaims: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claims/owner-queue`,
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

export async function pendingOwnerIpcDisputes(handle: string, contractId: string, cursor: string | null = null) {
  return loadPendingOwnerIpcDisputes(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestPendingOwnerIpcDisputes: (token: string, id: string, nextCursor: string | null) => {
      const url = new URL(`/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-owner-disputes/re-queue`, required("IDENTITY_API_BASE_URL"));
      if (nextCursor !== null) url.searchParams.set("cursor", nextCursor);
      return fetch(url, {
        method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      });
    },
  }, contractId, cursor);
}

export async function ownerIpcDisputeHistory(handle: string, contractId: string) {
  return loadOwnerIpcDisputeHistory(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestOwnerIpcDisputeHistory: (token: string, id: string) => fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-owner-disputes`, required("IDENTITY_API_BASE_URL")), {
      method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  }, contractId);
}

export async function ownerEscalatedIpcQuantityDisputes(handle: string, contractId: string) {
  return loadOwnerIpcQuantityDisputesCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestOwnerIpcQuantityDisputes: (token: string, id: string) => fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-quantity-disputes`, required("IDENTITY_API_BASE_URL")), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }),
  }, contractId);
}

export async function actorIpcQuantityDisputes(handle: string, contractId: string, audience: "contractor" | "re") {
  return loadActorIpcQuantityDisputesCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestActorIpcQuantityDisputes: (token: string, id: string, role: string) => fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-quantity-disputes/${role}-queue`, required("IDENTITY_API_BASE_URL")), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }),
  }, contractId, audience);
}

export async function paymentIpcStatusHistory(handle: string, contractId: string) {
  return loadPaymentIpcStatusHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcStatusHistory: (token: string, id: string) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-status-history`,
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

export async function ipcPaymentPosition(handle: string, contractId: string, ipcVersionId: string) {
  return loadIpcPaymentPosition(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestIpcPaymentPosition: (token: string, contract: string, ipcVersion: string) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(contract)}/ipc-versions/${encodeURIComponent(ipcVersion)}/payment-position`,
      required("IDENTITY_API_BASE_URL"),
    ), { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }),
  }, contractId, ipcVersionId);
}

export async function uploadIpcPaymentEvidence(handle: string, input: { kind: "approved-payable" | "payment-transfer"; contractId: string; ipcVersionId: string; businessVersion: number; expectedConcurrencyVersion: number; commandId: string; file: File }) {
  return uploadIpcPaymentEvidenceCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestUploadIpcPaymentEvidence: (token: string, value: typeof input) => {
      const endpoint = value.kind === "approved-payable" ? "approved-payable" : "payment-transfer";
      const form = new FormData();
      form.append("businessVersion", String(value.businessVersion));
      form.append("expectedConcurrencyVersion", String(value.expectedConcurrencyVersion));
      form.append("file", value.file, value.file.name);
      return fetch(new URL(
        `/api/v1/contracts/${encodeURIComponent(value.contractId)}/ipc-versions/${encodeURIComponent(value.ipcVersionId)}/evidence/${endpoint}`,
        required("IDENTITY_API_BASE_URL"),
      ), { method: "POST", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId }, body: form });
    },
  }, input);
}

export async function recordIpcPaymentInstallment(handle: string, input: { contractId: string; ipcVersionId: string; commandId: string; businessVersion: number; expectedConcurrencyVersion: number; retryKey: string; transferReference: string; verifiedTransferId: string; amountMinor: number; currency: string; transferredAt: string; evidenceFileVersionIds: string[] }) {
  return recordIpcPaymentInstallmentCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestRecordIpcPaymentInstallment: (token: string, value: typeof input) => fetch(new URL(
      `/api/v1/contracts/${encodeURIComponent(value.contractId)}/ipc-versions/${encodeURIComponent(value.ipcVersionId)}/commands/record-verified-payment`,
      required("IDENTITY_API_BASE_URL"),
    ), {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
      body: JSON.stringify({ command: {
        commandId: value.commandId, commandType: "ipc.payment-record",
        target: { recordType: "ipc-version", recordId: value.ipcVersionId, businessVersion: value.businessVersion },
        businessVersion: { recordType: "ipc-version", recordId: value.ipcVersionId, businessVersion: value.businessVersion },
        expectedConcurrencyVersion: value.expectedConcurrencyVersion, retryKey: value.retryKey,
        transferReference: value.transferReference, verifiedTransferId: value.verifiedTransferId,
        amountMinor: value.amountMinor, currency: value.currency, transferredAt: value.transferredAt,
        evidenceFileVersionIds: value.evidenceFileVersionIds,
      } }),
    }),
  }, input);
}

export async function confirmIpcPaymentReceipt(handle: string, input: { ipcVersionId: string; commandId: string; paymentEventId: string; businessVersion: number; expectedConcurrencyVersion: number; retryKey: string }) {
  return confirmIpcPaymentReceiptCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestIpcPaymentReceipt: (token: string, value) => fetch(new URL(
      `/api/v1/ipc-versions/${encodeURIComponent(value.ipcVersionId)}/commands/confirm-receipt`,
      required("IDENTITY_API_BASE_URL"),
    ), {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
      body: JSON.stringify({ command: {
        commandId: value.commandId, commandType: "ipc.receipt-confirm",
        target: { recordType: "ipc-version", recordId: value.ipcVersionId, businessVersion: value.businessVersion },
        businessVersion: { recordType: "ipc-version", recordId: value.ipcVersionId, businessVersion: value.businessVersion },
        expectedConcurrencyVersion: value.expectedConcurrencyVersion, retryKey: value.retryKey,
        evidenceFileVersionIds: [], verifiedPaymentEventId: value.paymentEventId,
      } }),
    }),
  }, input);
}

export async function paymentIpcClaimHistory(handle: string, contractId: string, page: number) {
  return loadContractorIpcClaimHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestContractorIpcClaimHistory: (token: string, id: string, pageNumber: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claims/contractor-history?page=${encodeURIComponent(String(pageNumber))}`,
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

export async function paymentIpcQsDecisionHistory(handle: string, contractId: string, page: number) {
  return loadPaymentIpcQsDecisionHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcQsDecisionHistory: (token: string, id: string, pageNumber: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-claims/qs-history?page=${encodeURIComponent(String(pageNumber))}`,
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
    page,
  );
}

export async function paymentIpcReCertificationHistory(handle: string, contractId: string, page: number) {
  return loadPaymentIpcReCertificationHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcReCertificationHistory: (token: string, id: string, pageNumber: number) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(id)}/payment-ipc-re-certification-history?page=${encodeURIComponent(String(pageNumber))}`,
            required("IDENTITY_API_BASE_URL"),
          ),
          { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } },
        ),
    },
    contractId,
    page,
  );
}

export async function submitPaymentIpcClaim(
  handle: string,
  input: {
    contractId: string;
    commandId: string;
    draftId?: string;
    draftBusinessVersion?: number;
    revisesClaimId?: string;
    expectedRevisionBusinessVersion?: number;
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
            body: JSON.stringify({
              ...(value.draftId && value.draftBusinessVersion ? { draftId: value.draftId, draftBusinessVersion: value.draftBusinessVersion } : {}),
              ...(value.revisesClaimId && value.expectedRevisionBusinessVersion ? { revisesClaimId: value.revisesClaimId, expectedRevisionBusinessVersion: value.expectedRevisionBusinessVersion } : {}),
              lines: value.lines,
            }),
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
    lineDecisions?: { claimLineId: string; certifiedQuantity: string; reductionReason: string | null; evidenceFileVersionIds: string[] }[];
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
              ...(value.lineDecisions === undefined ? {} : { lineDecisions: value.lineDecisions }),
            }),
          },
        ),
    },
    input,
  );
}

export async function recordPaymentIpcQuantityDispute(
  handle: string,
  input: {
    action: "submit" | "re-review" | "escalate" | "resolve";
    contractId: string;
    commandId: string;
    expectedBusinessVersion: number;
    claimId?: string;
    claimLineId?: string;
    disputeId?: string;
    evidenceFileVersionIds?: string[];
    supportedQuantity?: string;
    rationale?: string;
  },
) {
  return recordPaymentIpcQuantityDisputeCommand(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestPaymentIpcQuantityDispute: (token: string, _value: Record<string, unknown>) => {
      const value = input;
      const suffix = value.action === "submit" ? "" : `/${encodeURIComponent(value.disputeId ?? "")}/${value.action === "re-review" ? "re-review" : value.action === "resolve" ? "resolve" : "escalate"}`;
      const body = value.action === "submit"
        ? { claimId: value.claimId, claimLineId: value.claimLineId, expectedBusinessVersion: value.expectedBusinessVersion, evidenceFileVersionIds: value.evidenceFileVersionIds }
        : value.action === "escalate"
          ? { expectedBusinessVersion: value.expectedBusinessVersion }
          : { expectedBusinessVersion: value.expectedBusinessVersion, supportedQuantity: value.supportedQuantity, rationale: value.rationale };
      return fetch(new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-quantity-disputes${suffix}`, required("IDENTITY_API_BASE_URL")), {
        method: "POST", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
        body: JSON.stringify(body),
      });
    },
  }, input);
}

export async function uploadPaymentIpcQuantityEvidence(handle: string, input: { kind: "qs" | "re"; contractId: string; targetId: string; lineId?: string; commandId: string; file: File }) {
  return uploadPaymentIpcQuantityEvidenceCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestUploadPaymentIpcQuantityEvidence: (token: string, _value: Record<string, unknown>) => {
      const value = input;
      const path = value.kind === "qs"
        ? `/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claims/${encodeURIComponent(value.targetId)}/lines/${encodeURIComponent(value.lineId ?? "")}/qs-evidence`
        : `/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-quantity-disputes/${encodeURIComponent(value.targetId)}/re-evidence`;
      const body = new FormData(); body.append("file", value.file, value.file.name);
      return fetch(new URL(path, required("IDENTITY_API_BASE_URL")), { method: "POST", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId }, body });
    },
  }, input);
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

export async function returnPaymentIpcClaimToQs(handle: string, input: {
  contractId: string; claimId: string; commandId: string; expectedBusinessVersion: number;
  expectedConcurrencyVersion: number; comments: string;
}) {
  return returnPaymentIpcClaimToQsCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestPaymentIpcReturnToQs: (token: string, value: typeof input) => fetch(
      new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claims/${encodeURIComponent(value.claimId)}/commands:return-to-qs`, required("IDENTITY_API_BASE_URL")),
      { method: "POST", cache: "no-store", redirect: "error", headers: {
        Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId,
      }, body: JSON.stringify({ comments: value.comments, expectedBusinessVersion: value.expectedBusinessVersion, expectedConcurrencyVersion: value.expectedConcurrencyVersion }) },
    ),
  }, input);
}

export async function approvePaymentIpcClaimAsOwner(
  handle: string,
  input: {
    contractId: string;
    claimId: string;
    commandId: string;
    expectedBusinessVersion: number;
    expectedConcurrencyVersion: number;
    retryKey: string;
    approvedPayableMinor?: number;
    approvedPayableCurrency?: string;
    approvedPayableEvidenceFileVersionId?: string;
  },
) {
  return approvePaymentIpcClaimAsOwnerCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestPaymentIpcOwnerApproval: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/ipc-versions/${encodeURIComponent(value.claimId)}/commands/owner-approve`,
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
              command: {
                commandId: value.commandId,
                commandType: "ipc.owner-approve",
                target: { recordType: "ipc-version", recordId: value.claimId, businessVersion: value.expectedBusinessVersion },
                businessVersion: { recordType: "ipc-version", recordId: value.claimId, businessVersion: value.expectedBusinessVersion },
                expectedConcurrencyVersion: value.expectedConcurrencyVersion,
                evidenceFileVersionIds: [],
                retryKey: value.retryKey,
                ...(value.approvedPayableMinor === undefined ? {} : {
                  approvedPayableMinor: value.approvedPayableMinor,
                  approvedPayableCurrency: value.approvedPayableCurrency,
                  approvedPayableEvidenceFileVersionId: value.approvedPayableEvidenceFileVersionId,
                }),
              },
            }),
          },
        ),
    },
    input,
  );
}

export async function recordPaymentIpcOwnerDispute(handle: string, input: { contractId: string; claimId: string; commandId: string; expectedBusinessVersion: number; expectedConcurrencyVersion: number; reason: string }) {
  return recordPaymentIpcOwnerDisputeCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestPaymentIpcOwnerDispute: (token: string, value: typeof input) => fetch(new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-claims/${encodeURIComponent(value.claimId)}/owner-dispute`, required("IDENTITY_API_BASE_URL")), {
      method: "POST", cache: "no-store", redirect: "error", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
      body: JSON.stringify({ expectedBusinessVersion: value.expectedBusinessVersion, expectedConcurrencyVersion: value.expectedConcurrencyVersion, reason: value.reason }),
    }),
  }, input);
}

export async function recordPaymentIpcOwnerDisputeReReview(handle: string, input: { contractId: string; disputeId: string; commandId: string; expectedBusinessVersion: number; expectedConcurrencyVersion: number; responseReason: string }) {
  return recordPaymentIpcOwnerDisputeReReviewCommand(handle, {
    getSessionCredentials, refreshTokens, rotateSession,
    requestPaymentIpcOwnerDisputeReReview: (token: string, value: typeof input) => fetch(new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/payment-ipc-owner-disputes/${encodeURIComponent(value.disputeId)}/re-review`, required("IDENTITY_API_BASE_URL")), {
      method: "POST", cache: "no-store", redirect: "error", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
      body: JSON.stringify({ expectedBusinessVersion: value.expectedBusinessVersion, expectedConcurrencyVersion: value.expectedConcurrencyVersion, responseReason: value.responseReason }),
    }),
  }, input);
}

export async function siteNcrs(handle: string, contractId: string, cursor: string | null = null) {
  return loadSiteNcrs(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteNcrs: (token: string, id: string, nextCursor: string | null) =>
        fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site/ncrs${nextCursor === null ? "" : `?${new URLSearchParams({ cursor: nextCursor }).toString()}`}`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        }),
    },
    contractId,
    cursor,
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

export async function myDailyProgressReportDrafts(handle: string, contractId: string) {
  return loadMyDailyProgressReportDrafts(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestMyDailyReportDrafts: (token: string, id: string) =>
        fetch(new URL(`/api/v1/contracts/${encodeURIComponent(id)}/site/daily-report-drafts`, required("IDENTITY_API_BASE_URL")), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        }),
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
    redoInspectionRef?: { recordType?: "inspection-request"; recordId: string; businessVersion: number };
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

export async function changeManualSiteNcrDeadline(
  handle: string,
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    businessVersion: number;
    revisionId: string;
    deadlineAt: string;
    reason: string;
  },
) {
  return changeManualSiteNcrDeadlineCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestChangeManualSiteNcrDeadline: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(value.contractId)}/site/ncrs/${encodeURIComponent(value.ncrId)}/commands:change-deadline`,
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
              revisionRef: { recordType: "ncr-deadline-revision", recordId: value.revisionId, businessVersion: value.businessVersion + 1 },
              deadlineAt: value.deadlineAt,
              reason: value.reason,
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
    inspectionWindow?: { startDate: string; endDate: string };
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
            ...(value.inspectionWindow ? { inspectionWindow: value.inspectionWindow } : {}),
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
    inspectionWindow?: { startDate: string; endDate: string };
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
              ...(value.inspectionWindow ? { inspectionWindow: value.inspectionWindow } : {}),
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

export async function siteGradeDisputeActionHistory(
  handle: string,
  input: { projectId: string; contractId: string; disputeId: string },
) {
  return loadSiteGradeDisputeActionHistory(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestHistory: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/grade-disputes/${encodeURIComponent(value.disputeId)}/history?projectId=${encodeURIComponent(value.projectId)}&contractId=${encodeURIComponent(value.contractId)}`,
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

export async function recordSiteGradeDisputeAction(
  handle: string,
  input: {
    contractId: string;
    disputeId: string;
    action: "review" | "escalate" | "decide" | "release";
    commandId: string;
    payload: Record<string, unknown>;
  },
) {
  return recordSiteGradeDisputeActionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestAction: (token: string, value: typeof input) =>
        fetch(
          new URL(
            `/api/v1/site/grade-disputes/${encodeURIComponent(value.disputeId)}/commands:${value.action}`,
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
            body: JSON.stringify(value.payload),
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

export async function downloadSiteContractorDrawingEvidence(handle: string, contractId: string, reviewId: string, fileVersionId: string) {
  return downloadSiteContractorDrawingEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingEvidence: (token: string, contract: string, review: string, version: string) =>
        fetch(new URL(
          `/api/v1/contracts/${encodeURIComponent(contract)}/site/contractor-drawing-reviews/${encodeURIComponent(review)}/evidence/${encodeURIComponent(version)}/content`,
          required("IDENTITY_API_BASE_URL"),
        ), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
        }),
    },
    contractId,
    reviewId,
    fileVersionId,
  );
}

export async function downloadSiteContractorDrawingDisputeEvidence(handle: string, contractId: string, disputeId: string, fileVersionId: string) {
  return downloadSiteContractorDrawingDisputeEvidenceResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingDisputeEvidence: (token: string, contract: string, dispute: string, version: string) =>
        fetch(new URL(
          `/api/v1/contracts/${encodeURIComponent(contract)}/site/contractor-drawing-disputes/${encodeURIComponent(dispute)}/evidence/${encodeURIComponent(version)}/content`,
          required("IDENTITY_API_BASE_URL"),
        ), {
          method: "GET",
          cache: "no-store",
          redirect: "error",
          headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
        }),
    },
    contractId,
    disputeId,
    fileVersionId,
  );
}

export async function downloadSiteContractorDrawingSubmission(handle: string, contractId: string, drawingId: string, fileVersionId: string) {
  return downloadSiteContractorDrawingSubmissionResult(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteContractorDrawingSubmission: (token: string, contract: string, drawing: string, version: string) =>
        fetch(new URL(
          `/api/v1/contracts/${encodeURIComponent(contract)}/site/contractor-drawings/${encodeURIComponent(drawing)}/source/${encodeURIComponent(version)}/content`,
          required("IDENTITY_API_BASE_URL"),
        ), {
          method: "GET", cache: "no-store", redirect: "error",
          headers: { Accept: "application/octet-stream", Authorization: `Bearer ${token}` },
        }),
    },
    contractId,
    drawingId,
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

export async function reassignSiteInspection(
  handle: string,
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    targetAccountId: string;
    recordVersion: number;
  },
) {
  return reassignSiteInspectionCommand(
    handle,
    {
      getSessionCredentials,
      refreshTokens,
      rotateSession,
      requestSiteReassign: (token: string, command: typeof input) =>
        fetch(
          new URL(
            `/api/v1/contracts/${encodeURIComponent(command.contractId)}/site/inspections/${encodeURIComponent(command.inspectionId)}/commands:reassign`,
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
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ targetAccountId: command.targetAccountId, recordVersion: command.recordVersion }),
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

export async function variationOrderHistory(handle: string, contractId: string) {
  return loadVariationOrderHistory(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestVariationOrderHistory: (token, id) => fetch(
      new URL(`/api/v1/contracts/${encodeURIComponent(id)}/variation-orders`, required("IDENTITY_API_BASE_URL")),
      { method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } },
    ),
  }, contractId);
}

export async function submitVariationOrderCommand(handle: string, input: {
  action: "raise" | "revise" | "re-scope" | "owner-value";
  contractId: string;
  variationOrderId?: string;
  commandId: string;
  command: Record<string, unknown>;
}) {
  return submitVariationOrderCommandResult(handle, {
    getSessionCredentials,
    refreshTokens,
    rotateSession,
    requestVariationOrderCommand: (token, value) => {
      const suffix = value.action === "raise" ? "variation-orders"
        : `variation-orders/${encodeURIComponent(value.variationOrderId ?? "")}/commands:${value.action === "revise" ? "revise" : value.action}`;
      return fetch(
        new URL(`/api/v1/contracts/${encodeURIComponent(value.contractId)}/${suffix}`, required("IDENTITY_API_BASE_URL")),
        {
          method: "POST", cache: "no-store", redirect: "error",
          headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": value.commandId },
          body: JSON.stringify({ command: value.command }),
        },
      );
    },
  }, input);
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
