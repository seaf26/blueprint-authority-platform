export type PermittedProject = {
  id: string;
  label: string;
  recordVersion: number;
};

export type CurrentCustomer = {
  id: string;
  label: string;
  companyId: string;
  recordVersion: number;
};

export type CurrentCustomerResult =
  | { status: "ready"; customer: CurrentCustomer }
  | { status: "unauthenticated" }
  | { status: "unsupported" }
  | { status: "unavailable" };

export type CompanySubscription = {
  subscriptionId: string;
  state: "draft" | "pending" | "active" | "expired" | "cancelled";
  acceptedPlan: {
    id: string;
    code: string;
    version: number;
    amountMinor: number;
    currency: string;
    intervalCount: number;
    intervalUnit: string;
    entitlements: Record<string, unknown>;
    acceptedAt: string;
  };
  currentPeriod: null | {
    id: string;
    state: "pending" | "verified" | "expired" | "cancelled";
    startsAt: string;
    endsAt: string;
  };
};

export type CompanySubscriptionResult =
  | { status: "ready"; subscription: CompanySubscription }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

export function loadCompanySubscription(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestCompanySubscription: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<CompanySubscriptionResult>;

export type TenderPrequalificationWorkspace = {
  tenderId: string;
  registrationId: string;
  registrationState: "registered";
  packageBusinessVersion: number;
  registrationBusinessVersion: number;
  registrationRecordVersion: number;
  deadlines: { initial: string; resubmission: string; bid: string };
  requiredEvidence: Array<{ evidenceKind: string; acceptedMediaTypes: string[] }>;
  evidenceVersions: Array<{
    fileVersionId: string;
    filename: string;
    mediaType: string;
    evidenceKind: string;
    serverRecordedAt: string;
    expiresAt: string | null;
  }>;
  attempts: Array<{
    id: string;
    attemptNumber: number;
    status: string;
    packageBusinessVersion: number;
    submittedAt: string;
    decision: "Pass" | "Fail" | null;
    score: number | null;
    criteriaId: string | null;
    criteriaVersion: number | null;
    reason: string | null;
    evaluatedAt: string | null;
  }>;
};

export type TenderPrequalificationResult =
  | { status: "ready"; workspace: TenderPrequalificationWorkspace }
  | { status: "unauthenticated" }
  | { status: "denied" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type MyTenderRegistration = {
  tenderId: string;
  registrationId: string;
  packageNumber: string;
  initialDeadline: string;
  packageBusinessVersion: number;
  registrationRecordVersion: number;
};

export type TenderOpportunity = {
  tenderId: string;
  projectId: string;
  projectLabel: string;
  packageNumber: string;
  scope: { kind: string; sections: unknown[] };
  issuedAt: string | null;
  initialDeadline: string | null;
  resubmissionDeadline: string | null;
  bidDeadline: string | null;
  requiredEvidence: unknown[];
  acceptedEvidenceFormats: Record<string, string[]>;
  businessVersion: number;
  recordVersion: number;
  registered: boolean;
  canRegister: boolean;
};

export type IssuedTenderDocumentPackage = {
  tenderId: string;
  packageBusinessVersion: number;
  packageRecordVersion: number;
  issuedAt: string;
  documents: Array<{
    kind: string;
    fileVersionId: string;
    source?: {
      designPackageId: string;
      designPackageVersion: number;
      drawingId: string;
      revisionId: string;
      revisionCode: string;
      revisionVersion: number;
    };
  }>;
  addenda: Array<{
    number: number;
    businessVersion: number;
    issuedAt: string;
    acknowledged: boolean;
    changedFileVersionIds: string[];
  }>;
};

export type TenderAddendumWorkspace = {
  tenderId: string;
  projectId: string;
  packageBusinessVersion: number;
  packageRecordVersion: number;
  bidDeadline: string | null;
  currentDocuments: Array<{
    projectDocumentId: string;
    kind: "boq" | "conditions" | "specifications";
    title: string;
    version: number;
    fileVersionId: string;
    filename: string;
    mediaType: string;
  }>;
  pendingScopeChanges: Array<{
    clarificationId: string;
    questionText: string;
    sourceFileVersionId: string;
    requesterCompanyId: string;
    askedAt: string;
    responseVersion: number;
    answerText: string;
    answeredAt: string;
  }>;
};
export type TenderOpeningWorkspace = {
  tenderId: string;
  viewer: { accountId: string; roleReference: string };
  eligibleMembers: Array<{
    accountId: string;
    label: string;
    roleReference: "owner-tender-committee-chair" | "owner-tender-committee-member";
  }>;
  configuration: null | {
    id: string;
    version: number;
    chairAccountId: string;
    openingAt: string;
    requiredAttendance: number;
    memberCount: number;
    members: Array<{
      accountId: string;
      label: string;
      roleReference: "owner-tender-committee-chair" | "owner-tender-committee-member";
      checkedIn: boolean;
      checkedInAt: string | null;
    }>;
  };
  attendance: { presentCount: number; requiredCount: number | null };
  readiness: {
    canOpen: false;
    timeReached: boolean;
    quorumMet: boolean;
    blockers: string[];
  };
  financialEnvelopeProtection: "unvalidated";
};
export function loadTenderOpeningWorkspace(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderOpeningWorkspace: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; workspace: TenderOpeningWorkspace }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function checkInTenderOpening(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestCheckInTenderOpening: (
      accessToken: string,
      input: { tenderId: string; commandId: string },
    ) => Promise<Response>;
  },
  input: { tenderId: string; commandId: string },
): Promise<
  | { status: "submitted" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function configureTenderOpening(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestConfigureTenderOpening: (
      accessToken: string,
      input: {
        tenderId: string;
        commandId: string;
        expectedVersion: number;
        chairAccountId: string;
        memberAccountIds: string[];
        requiredAttendance: number;
        openingAt: string;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    commandId: string;
    expectedVersion: number;
    chairAccountId: string;
    memberAccountIds: string[];
    requiredAttendance: number;
    openingAt: string;
  },
): Promise<
  | { status: "submitted" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function loadTenderAddendumWorkspace(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderAddendumWorkspace: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; workspace: TenderAddendumWorkspace }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function publishTenderAddendum(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestPublishTenderAddendum: (
      accessToken: string,
      input: {
        tenderId: string;
        clarificationId: string;
        responseVersion: number;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        affectedFileVersionIds: string[];
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    clarificationId: string;
    responseVersion: number;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    affectedFileVersionIds: string[];
  },
): Promise<
  | { status: "published"; number: number; businessVersion: number }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

type TenderCommandSessionDependencies = {
  getSessionCredentials: (handle: string) => Promise<object | null>;
  refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
  rotateSession: (
    handle: string,
    expectedRefreshToken: string,
    tokens: { access_token: string; refresh_token: string; expires_in: number },
  ) => Promise<boolean>;
  now?: () => number;
};
export function submitTenderClarification(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestSubmitClarification: (
      accessToken: string,
      input: {
        tenderId: string;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        sourceFileVersionId: string;
        questionText: string;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    sourceFileVersionId: string;
    questionText: string;
  },
): Promise<
  | { status: "submitted"; clarificationId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function submitTenderCommitteeClarificationResponse(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestSubmitTenderCommitteeClarificationResponse: (
      accessToken: string,
      input: { tenderId: string; requestId: string; commandId: string; responseText: string },
    ) => Promise<Response>;
  },
  input: { tenderId: string; requestId: string; commandId: string; responseText: string },
): Promise<
  | { status: "submitted"; responseId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function answerTenderClarification(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestAnswerClarification: (
      accessToken: string,
      input: {
        tenderId: string;
        clarificationId: string;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        questionVersion: number;
        status: "OutOfScope" | "ScopeChangePending" | "Answered";
        answerText: string;
        reason: string | null;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    clarificationId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    questionVersion: number;
    status: "OutOfScope" | "ScopeChangePending" | "Answered";
    answerText: string;
    reason: string | null;
  },
): Promise<{
  status: "answered" | "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable";
}>;
export function acknowledgeTenderAddendum(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestAcknowledgeAddendum: (
      accessToken: string,
      input: {
        tenderId: string;
        number: number;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        addendumVersion: number;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    number: number;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    addendumVersion: number;
  },
): Promise<
  | { status: "acknowledged" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

export type MySealedTenderBid = {
  tenderId: string;
  packageBusinessVersion: number;
  packageRecordVersion: number;
  draftId: string | null;
  status: "not-started" | "open" | "submitted";
  technicalFileVersionId: string | null;
  financialEnvelopeId: string | null;
  teamMembers: Array<{ memberId: string; name: string; role: string; cvFileVersionId: string; cvVersion: 1 }>;
  receipt: null | { recordId: string; businessVersion: number; serverReceivedAt: string };
};

export type TenderTechnicalReview = {
  tenderId: string;
  packageVersion: number;
  packageRecordVersion: number;
  configurationVersion: number;
  criteria: Array<{
    criterionId: string;
    label: string;
    weight: number;
    minimumScore: number;
    maximumScore: number;
    evidenceRequired: boolean;
  }>;
  bids: Array<{
    bidId: string;
    companyId: string;
    bidVersion: number;
    packageVersion: number;
    technicalFileVersionId: string;
    teamMembers: Array<{
      member_id: string;
      name: string;
      role: string;
      cv_file_version_id: string;
      cv_version: number;
    }>;
    assessmentVersion: number | null;
    assessmentId: string | null;
    weightedScorePercentage: number | null;
    scores: Array<{
      criterion_id: string;
      score: number;
      evidence_file_version_id: string | null;
      rationale: string | null;
    }>;
  }>;
};

export function loadTenderTechnicalReview(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderTechnicalReview: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; workspace: TenderTechnicalReview }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export type TenderTechnicalRecommendation = {
  tenderId: string;
  packageVersion: number;
  configurationVersion: number;
  canDecide: boolean;
  recommendation: null | {
    recommendationId: string;
    recommendationVersion: number;
    packageVersion: number;
    configurationVersion: number;
    status: "pending-approval" | "approved" | "returned" | "rejected";
    items: Array<{
      bidId: string;
      bidVersion: number;
      assessmentId: string;
      assessmentVersion: number;
      position: number;
      disposition: "preferred" | "alternative" | "clarification_required";
      rationale: string;
    }>;
    decisionRationale: string | null;
    awardCreated: false;
  };
};
export function loadTenderTechnicalRecommendation(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderTechnicalRecommendation: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; workspace: TenderTechnicalRecommendation }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function createTenderTechnicalRecommendation(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestCreateTenderTechnicalRecommendation: (
      accessToken: string,
      input: Record<string, unknown>,
    ) => Promise<Response>;
  },
  input: Record<string, unknown>,
): Promise<
  | { status: "created"; recommendationId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function decideTenderTechnicalRecommendation(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestDecideTenderTechnicalRecommendation: (
      accessToken: string,
      input: Record<string, unknown>,
    ) => Promise<Response>;
  },
  input: Record<string, unknown>,
): Promise<
  | { status: "decided"; decision: "approved" | "returned" | "rejected" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function recordTenderTechnicalAssessment(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestRecordTenderTechnicalAssessment: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<
  | { status: "recorded"; assessmentId: string; assessmentVersion: number; weightedScorePercentage: number }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function loadTenderCommitteeClarificationHistory(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderCommitteeClarificationHistory: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | {
      status: "ready";
      requests: Array<{
        requestId: string;
        bidId: string;
        bidVersion: number;
        packageVersion: number;
        recipient: string;
        content: string;
        responseDeadline: string | null;
        requestedAt: string;
        responses: Array<{ responseId: string; responseNumber: number; responseText: string; submittedAt: string }>;
      }>;
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function createTenderCommitteeClarificationRequest(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestCreateTenderCommitteeClarification: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<
  | { status: "recorded"; requestId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

export function loadMySealedTenderBid(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestMySealedTenderBid: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; bid: MySealedTenderBid }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export function uploadSealedTenderBidEvidence(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestUploadSealedBidEvidence: (
      accessToken: string,
      input: {
        tenderId: string;
        commandId: string;
        envelope: "technical" | "financial" | "team_cv";
        file: Blob;
        memberId?: string;
        name?: string;
        role?: string;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    commandId: string;
    envelope: "technical" | "financial" | "team_cv";
    file: Blob;
    memberId?: string;
    name?: string;
    role?: string;
  },
): Promise<
  | { status: "uploaded"; draftId: string; fileVersionId: string; envelope: "technical" }
  | { status: "uploaded"; draftId: string; financialEnvelopeId: string; envelope: "financial" }
  | {
      status: "uploaded";
      draftId: string;
      memberId: string;
      name: string;
      role: string;
      fileVersionId: string;
      cvVersion: 1;
      envelope: "team_cv";
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

export function submitSealedTenderBid(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestSubmitSealedBid: (
      accessToken: string,
      input: {
        tenderId: string;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        technicalFileVersionId: string;
        financialEnvelopeId: string;
        teamMembers?: Array<{
          member_id: string;
          name: string;
          role: string;
          cv_file_version_id: string;
          cv_version: 1;
        }>;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    technicalFileVersionId: string;
    financialEnvelopeId: string;
    teamMembers?: Array<{ member_id: string; name: string; role: string; cv_file_version_id: string; cv_version: 1 }>;
  },
): Promise<
  | { status: "submitted"; receipt: { recordId: string; businessVersion: number; serverReceivedAt: string } }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

export type IssuedTenderDocumentsResult =
  | { status: "ready"; package: IssuedTenderDocumentPackage }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

export type TenderCommitteeClarificationRequest = {
  requestId: string;
  bidId: string;
  bidVersion: number;
  packageVersion: number;
  content: string;
  responseDeadline: string | null;
  requestedAt: string;
  responses: Array<{ responseId: string; responseNumber: number; responseText: string; submittedAt: string }>;
};

export function loadTenderCommitteeClarifications(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderCommitteeClarifications: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; requests: TenderCommitteeClarificationRequest[] }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export type PrivateTenderDownloadResult =
  | { status: "ready"; response: Response }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

export function downloadTenderBidTeamCv(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderBidTeamCv: (
      accessToken: string,
      tenderId: string,
      bidId: string,
      memberId: string,
    ) => Promise<Response>;
  },
  tenderId: string,
  bidId: string,
  memberId: string,
): Promise<PrivateTenderDownloadResult>;
export function downloadTenderTechnicalBid(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderTechnicalBid: (accessToken: string, tenderId: string, bidId: string) => Promise<Response>;
  },
  tenderId: string,
  bidId: string,
): Promise<PrivateTenderDownloadResult>;

export function loadIssuedTenderDocuments(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestIssuedTenderDocuments: (accessToken: string, tenderId: string) => Promise<Response>;
    now?: () => number;
  },
  tenderId: string,
): Promise<IssuedTenderDocumentsResult>;

export function downloadIssuedTenderDocument(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderDocumentDownload: (accessToken: string, tenderId: string, fileVersionId: string) => Promise<Response>;
    now?: () => number;
  },
  tenderId: string,
  fileVersionId: string,
): Promise<PrivateTenderDownloadResult>;

export type TenderWorkField = { id: string; code: string; label: string };
export type TenderSetupWorkField = TenderWorkField & { active: boolean };
export type TenderCriteriaVersion = {
  id: string;
  version: number;
  standardDocument: Record<string, unknown>;
  active: boolean;
};
export type TenderCriteriaVersionList = {
  projectId: string;
  workFieldId: string;
  versions: TenderCriteriaVersion[];
  activeVersion: { criteriaId: string; criteriaVersion: number } | null;
};
export type TenderSetupReadResult<T> =
  | ({ status: "ready" } & T)
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export type TenderSetupCommandResult =
  | { status: "saved" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export type TenderWorkFieldsResult =
  | { status: "ready"; workFields: TenderWorkField[] }
  | { status: "unauthenticated" | "denied" | "unavailable" };
export type TenderPublicationInput = {
  commandId: string;
  workFieldId: string;
  boqFileVersionId: string;
  specificationFileVersionIds: string[];
  conditionFileVersionIds: string[];
  proposedPenaltyText: string;
  bidBondRequired: boolean;
  bidBondRequirementText: string | null;
  requiredEvidenceFormats: Record<string, string[]>;
  prequalification: { initialDeadline: string; resubmissionDeadline: string; clarificationDeadline?: string | null };
  bidDeadline: string;
  openingAt: string;
};
export type TenderPublicationResult =
  | { status: "published"; tenderId: string; packageNumber: string }
  | { status: "blocked"; blockers: Array<{ type: string; discipline?: string; kind?: string; fileVersionId?: string }> }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };

export type TenderEvaluationQueue = {
  tenderId: string;
  criteria: { id: string; version: number; document: Record<string, unknown> } | null;
  submissions: Array<{
    attemptId: string;
    registrationId: string;
    companyId: string;
    registrationBusinessVersion: number;
    registrationRecordVersion: number;
    attemptNumber: number;
    packageBusinessVersion: number;
    submittedAt: string;
    evidence: Array<{
      fileVersionId: string;
      filename: string;
      mediaType: string;
      evidenceKind: string;
      serverRecordedAt: string;
      expiresAt: string | null;
    }>;
  }>;
};

export type MyTenderEvaluation = {
  tenderId: string;
  packageNumber: string;
  packageBusinessVersion: number;
  initialDeadline: string;
};

export type MyTenderOpening = {
  tenderId: string;
  packageNumber: string;
  openingAt: string;
  viewerRole: "owner-procurement-manager" | "owner-tender-committee-chair" | "owner-tender-committee-member";
};

export function loadMyTenderOpenings(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestMyTenderOpenings: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<{ status: "ready"; openings: MyTenderOpening[] } | { status: "unauthenticated" | "denied" | "unavailable" }>;

export function loadMyTenderEvaluations(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestMyTenderEvaluations: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<
  { status: "ready"; tenders: MyTenderEvaluation[] } | { status: "unauthenticated" | "denied" | "unavailable" }
>;

export function loadTenderClarifications(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderClarifications: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | {
      status: "ready";
      inbox: {
        viewerRole: "requester" | "project-director";
        clarifications: Array<{
          id: string;
          sourceFileVersionId: string;
          questionText: string;
          status: string;
          businessVersion: number;
          recordVersion: number;
          askedAt: string;
          response: null | {
            version: number;
            status: string;
            answerText: string;
            reason: string | null;
            answeredAt: string;
          };
        }>;
      };
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export function loadTenderEvaluationQueue(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderEvaluationQueue: (accessToken: string, tenderId: string) => Promise<Response>;
    now?: () => number;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; queue: TenderEvaluationQueue }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export type TenderPrequalificationEvaluationCommand = {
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
};

export function evaluateTenderPrequalification(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestEvaluatePrequalification: (
      accessToken: string,
      input: TenderPrequalificationEvaluationCommand,
    ) => Promise<Response>;
  },
  input: TenderPrequalificationEvaluationCommand,
): Promise<Record<string, unknown>>;

export function loadMyTenderRegistrations(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestMyTenderRegistrations: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<
  { status: "ready"; registrations: MyTenderRegistration[] } | { status: "unauthenticated" | "denied" | "unavailable" }
>;

export function loadTenderOpportunities(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderOpportunities: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<
  { status: "ready"; opportunities: TenderOpportunity[] } | { status: "unauthenticated" | "denied" | "unavailable" }
>;

export function registerTenderInterest(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestRegisterTenderInterest: (
      accessToken: string,
      input: { tenderId: string; commandId: string; expectedConcurrencyVersion: number; businessVersion: number },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: { tenderId: string; commandId: string; expectedConcurrencyVersion: number; businessVersion: number },
): Promise<{
  status: "registered" | "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable";
}>;

export function loadTenderPrequalification(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderPrequalification: (accessToken: string, tenderId: string) => Promise<Response>;
    now?: () => number;
  },
  tenderId: string,
): Promise<TenderPrequalificationResult>;

export function loadActiveTenderWorkFields(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderWorkFields: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<TenderWorkFieldsResult>;

export function loadTenderSetupWorkFields(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderSetupWorkFields: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<TenderSetupReadResult<{ workFields: TenderSetupWorkField[] }>>;

export function loadTenderSetupCriteriaVersions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderSetupCriteriaVersions: (
      accessToken: string,
      projectId: string,
      workFieldId: string,
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  workFieldId: string,
): Promise<TenderSetupReadResult<TenderCriteriaVersionList>>;

export function submitTenderSetupCommand(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderSetupCommand: (
      accessToken: string,
      command: { commandId: string; route: string; method: string; payload: Record<string, unknown> },
    ) => Promise<Response>;
    now?: () => number;
  },
  command: { commandId: string; route: string; method: "POST" | "PATCH" | "PUT"; payload: Record<string, unknown> },
): Promise<TenderSetupCommandResult>;

export function publishTenderPackage(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestPublishTenderPackage: (
      accessToken: string,
      projectId: string,
      payload: Record<string, unknown>,
      commandId: string,
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  input: TenderPublicationInput,
): Promise<TenderPublicationResult | { status: "unavailable" }>;

export function uploadTenderPrequalificationEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestUploadEvidence: (
      accessToken: string,
      input: {
        tenderId: string;
        registrationId: string;
        commandId: string;
        evidenceKind: string;
        expiresAt: string | null;
        file: File;
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    tenderId: string;
    registrationId: string;
    commandId: string;
    evidenceKind: string;
    expiresAt: string | null;
    file: File;
  },
): Promise<Record<string, unknown>>;

export function submitTenderPrequalification(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestSubmitPrequalification: (
      accessToken: string,
      input: {
        tenderId: string;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        evidenceFileVersionIds: string[];
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    evidenceFileVersionIds: string[];
  },
): Promise<Record<string, unknown>>;

export type PassportTokens = { access_token: string; refresh_token: string; expires_in: number };

export function loadCurrentCustomer(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestCurrentCustomer: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<CurrentCustomerResult>;

export type PermittedProjectsResult =
  | { status: "ready"; projects: PermittedProject[]; nextCursor: string | null }
  | { status: "unauthenticated" }
  | { status: "unsupported" }
  | { status: "unavailable" };

export type ProjectDesignDrawing = {
  id: string;
  discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  drawingNumber: string;
  title: string;
  drawingType: string;
  scale: string | null;
  status: "draft";
  recordVersion: number;
  businessRevision: number;
  registeredAt: string;
};

export type ProjectDesignDrawingsResult =
  | { status: "ready"; drawings: ProjectDesignDrawing[] }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type ProjectDesignTenderReadiness = {
  projectId: string;
  ready: boolean;
  missing: string[];
  freezeRefs: Array<Record<string, unknown>>;
  packages: Array<{
    discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
    recordId: string | null;
    state: "draft" | "frozen" | null;
    businessVersion: number | null;
    concurrencyVersion: number | null;
  }>;
  freezeAllowedDisciplines: string[];
  unfreezeAllowedDisciplines: string[];
};

export type ProjectDesignTenderReadinessResult =
  | ({ status: "ready" } & ProjectDesignTenderReadiness)
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" }
  | { status: "unsupported" };

export type DesignFreezeBlocker =
  | { type: "drawing-not-approved"; drawingId: string; drawingNumber: string; status: string }
  | { type: "major-comment-not-closed"; drawingId: string; drawingNumber: string; commentId: string; status: string };

export function loadProjectDesignTenderReadiness(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestTenderReadiness: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignTenderReadinessResult>;

export function submitDesignDisciplineFreeze(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestFreeze: (
      accessToken: string,
      input: {
        projectId: string;
        discipline: string;
        recordId: string;
        businessVersion: number;
        concurrencyVersion: number;
        commandId: string;
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    projectId: string;
    discipline: string;
    recordId: string;
    businessVersion: number;
    concurrencyVersion: number;
    commandId: string;
  },
): Promise<
  | { status: "frozen" | "unauthenticated" | "inaccessible" | "conflict" | "invalid" | "unavailable" | "unsupported" }
  | { status: "blocked"; blockers: DesignFreezeBlocker[] }
>;

export function submitDesignDisciplineUnfreeze(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestUnfreeze: (
      accessToken: string,
      input: {
        projectId: string;
        discipline: string;
        recordId: string;
        businessVersion: number;
        concurrencyVersion: number;
        commandId: string;
        reason: string;
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    projectId: string;
    discipline: string;
    recordId: string;
    businessVersion: number;
    concurrencyVersion: number;
    commandId: string;
    reason: string;
  },
): Promise<{
  status: "unfrozen" | "unauthenticated" | "inaccessible" | "conflict" | "invalid" | "unavailable" | "unsupported";
}>;

export type ProjectDesignDrawingRevision = {
  revisionId: string;
  revisionCode: string;
  status: "awaiting_evidence" | "draft" | "pending-ceo-approval" | "approved" | "rejected";
  fileVersionId: string | null;
  evidenceUploaderActorId: string | null;
  evidenceUploadedAt: string | null;
  recordVersion: number;
  businessVersion: number;
  createdAt: string;
};

export type DesignCommentState = "open" | "in-progress" | "resolved" | "closed" | "disputed" | "on-hold";
export type DesignCommentAction =
  | "design.comment.respond"
  | "design.comment.resolve"
  | "design.comment.close"
  | "design.comment.dispute";
export type DesignCommentResponse = {
  cycleNumber: number;
  authorCustomerAccountId: string;
  text: string;
  correctingRevisionId: string | null;
  recordedAt: string;
};
export type DesignCommentHistoryEvent = {
  transition: string;
  fromState: DesignCommentState | null;
  toState: DesignCommentState;
  actorCustomerAccountId: string;
  explanation: string | null;
  occurredAt: string;
};
export type DesignComment = {
  id: string;
  projectId: string;
  drawingId: string;
  drawingNumber: string;
  discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  revisionId: string;
  latestCorrectingRevisionId: string | null;
  classification: "major" | "minor";
  text: string;
  state: DesignCommentState;
  assignedReviewerCustomerAccountId: string;
  assignedEngineerCustomerAccountId: string;
  viewerSide: "engineer" | "reviewer" | "workspace" | null;
  viewerActions: DesignCommentAction[];
  recordVersion: number;
  businessVersion: number;
  recordedAt: string;
  authorCustomerAccountId?: string;
  latestCorrectingFileVersionId?: string | null;
  eligibleCorrectionRevisions?: Array<{ revisionId: string; revisionCode: string; businessVersion: number }>;
  responses?: DesignCommentResponse[];
  history?: DesignCommentHistoryEvent[];
};
export type DesignCommentsResult =
  | { status: "ready"; comments: DesignComment[]; nextCursor: string | null }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };
export type DesignCommentResult =
  | {
      status: "ready";
      comment: DesignComment & {
        authorCustomerAccountId: string;
        latestCorrectingFileVersionId: string | null;
        eligibleCorrectionRevisions: Array<{ revisionId: string; revisionCode: string; businessVersion: number }>;
        responses: DesignCommentResponse[];
        history: DesignCommentHistoryEvent[];
      };
    }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };
export type DesignCommentCommandInput = {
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
};
export type DesignCommentCommandResult =
  | { status: "submitted"; recordVersion: number; state: DesignCommentState }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };

export function loadProjectDesignComments(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestComments: (
      accessToken: string,
      projectId: string,
      cursor: string | null,
      pageSize: number,
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  cursor?: string | null,
  pageSize?: number,
): Promise<DesignCommentsResult>;

export function loadProjectDesignComment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestComment: (accessToken: string, projectId: string, commentId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  commentId: string,
): Promise<DesignCommentResult>;

export function submitDesignCommentCommand(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestCommand: (accessToken: string, input: DesignCommentCommandInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignCommentCommandInput,
): Promise<DesignCommentCommandResult>;

export type ProjectDesignDrawingRevisionsResult =
  | { status: "ready"; projectId: string; drawingId: string; revisions: ProjectDesignDrawingRevision[] }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type DesignRevisionDecisionInput = {
  projectId: string;
  drawingId: string;
  revisionId: string;
  action: "signoff" | "approve" | "reject";
  commandId: string;
  businessVersion: number;
  concurrencyVersion: number;
  reason?: string;
};

export type DesignRevisionDecisionResult = {
  status: "submitted" | "unauthenticated" | "inaccessible" | "denied" | "conflict" | "invalid" | "unavailable";
};

export type DesignTransmittalRevisionReference = {
  revisionId: string;
  drawingId: string;
  discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  revisionCode: string;
  businessVersion: number;
  fileVersionId: string;
};

export type DesignReceiptInboxItem = {
  transmittalId: string;
  issueNumber: string;
  sentAt: string;
  sourceBusinessVersion: number;
  expectedConcurrencyVersion: number;
  coverLetterFileVersionId: string;
  includedRevisions: DesignTransmittalRevisionReference[];
};

export type DesignReceiptInboxResult =
  | { status: "ready"; items: DesignReceiptInboxItem[] }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type EligibleDesignReviewersResult =
  | { status: "ready"; reviewers: Array<{ customerAccountId: string; label: string }> }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type DesignReviewQueueResult =
  | {
      status: "ready";
      items: Array<DesignReceiptInboxItem & { status: "under-review"; receivedAt: string }>;
    }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type DesignTransmittalReceiptResult =
  | { status: "received"; receivedAt: string }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "conflict" }
  | { status: "invalid" }
  | { status: "unavailable" };

export type DesignEvidenceSubmissionResult =
  | { status: "attached"; revisionId: string; fileVersionId: string; revisionStatus: "draft"; recordVersion: number }
  | { status: "uploaded"; revisionId: string; fileVersionId: string; attachStatus: string }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "conflict" }
  | { status: "invalid" }
  | { status: "unavailable" };

export function submitDesignRevisionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestEvidenceUpload: (
      accessToken: string,
      input: {
        projectId: string;
        drawingId: string;
        revisionId: string;
        commandId: string;
        file: File;
      },
    ) => Promise<Response>;
    requestEvidenceAttach: (
      accessToken: string,
      input: {
        projectId: string;
        drawingId: string;
        revisionId: string;
        commandId: string;
        fileVersionId: string;
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    projectId: string;
    drawingId: string;
    revisionId: string;
    uploadCommandId: string;
    attachCommandId: string;
    file: File;
  },
): Promise<DesignEvidenceSubmissionResult>;

export function retryDesignRevisionEvidenceAttach(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestEvidenceAttach: (
      accessToken: string,
      input: {
        projectId: string;
        drawingId: string;
        revisionId: string;
        commandId: string;
        fileVersionId: string;
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    projectId: string;
    drawingId: string;
    revisionId: string;
    attachCommandId: string;
    fileVersionId: string;
  },
): Promise<DesignEvidenceSubmissionResult>;

export type PermittedProjectDetailsResult =
  | { status: "ready"; project: PermittedProject }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type ProjectContract = {
  id: string;
  businessVersion: number;
  state: string;
  programmeStatus: string;
  siteActivation: "Locked" | "Available";
};

export type ProjectContractsResult =
  | { status: "ready"; contracts: ProjectContract[] }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

export function loadPermittedProjects(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestProjects: (
      accessToken: string,
      cursor: string | null,
      selectors?: { phase?: string; designDiscipline?: string },
    ) => Promise<Response>;
    now?: () => number;
  },
  cursor?: string | null,
  selectors?: { phase?: string; designDiscipline?: string },
): Promise<PermittedProjectsResult>;

export function loadProjectDesignDrawings(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestDrawings: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignDrawingsResult>;

export type ProjectDocument = {
  id: string;
  kind: "boq" | "conditions" | "specifications";
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
  filename: string;
  mediaType: string;
};
export type ProjectDocumentsResult =
  | { status: "ready"; documents: ProjectDocument[] }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };
export function loadProjectDocuments(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<object | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestProjectDocuments: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDocumentsResult>;
export function uploadProjectDocument(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<object | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestProjectDocumentUpload: (
      accessToken: string,
      projectId: string,
      input: {
        commandId: string;
        documentId: string;
        kind: string;
        title: string;
        expectedVersion: number;
        file: File;
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  input: { commandId: string; documentId: string; kind: string; title: string; expectedVersion: number; file: File },
): Promise<
  | { status: "uploaded"; documentId: string; version: number; fileVersionId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

export function loadProjectDesignDrawingRevisions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestRevisions: (accessToken: string, projectId: string, drawingId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  drawingId: string,
): Promise<ProjectDesignDrawingRevisionsResult>;

export function submitDesignRevisionDecision(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestDecision: (accessToken: string, input: DesignRevisionDecisionInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignRevisionDecisionInput,
): Promise<DesignRevisionDecisionResult>;

export function loadProjectDesignReceiptInbox(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestReceiptInbox: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<DesignReceiptInboxResult>;

export function loadProjectDesignEligibleReviewers(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestEligibleReviewers: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<EligibleDesignReviewersResult>;

export function loadProjectDesignReviewQueue(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestReviewQueue: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<DesignReviewQueueResult>;

export function submitDesignTransmittalReceipt(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestReceipt: (
      accessToken: string,
      input: {
        projectId: string;
        transmittalId: string;
        commandId: string;
        businessVersion: number;
        concurrencyVersion: number;
        reviewerCustomerAccountIds: string[];
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    projectId: string;
    transmittalId: string;
    commandId: string;
    businessVersion: number;
    concurrencyVersion: number;
    reviewerCustomerAccountIds: string[];
  },
): Promise<DesignTransmittalReceiptResult>;

export function loadProjectDetails(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestProject: (
      accessToken: string,
      projectId: string,
      selectors?: { phase?: string; designDiscipline?: string },
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  selectors?: { phase?: string; designDiscipline?: string },
): Promise<PermittedProjectDetailsResult>;

export function loadProjectContracts(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestContracts: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectContractsResult>;

export type ContractFieldDocumentsResult =
  | {
      status: "ready";
      programmeStatus: "PendingApproval" | "BaselineLocked";
      documents: Array<{
        discipline: string;
        shopDrawingId: string;
        shopDrawingBusinessVersion: number;
        designRevisionId: string;
        designRevisionBusinessVersion: number;
        fileVersionId: string;
      }>;
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export function loadContractFieldDocuments(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestFieldDocuments: (accessToken: string, contractId: string) => Promise<Response>;
    now?: () => number;
  },
  contractId: string,
): Promise<ContractFieldDocumentsResult>;

export type ContractSiteHandover = {
  id: string;
  businessVersion: number;
  contractBusinessVersion: number;
  inspectionDate: string;
  effectiveDate: string;
  siteConditions: string;
  constraints: string;
  observations: string;
  designatedOwnerProjectManagerId: string;
  designatedContractorSiteManagerId: string;
  designatedResidentEngineerId: string;
  signatures: Array<{ roleId: string; actorCustomerAccountId: string; recordedAt: string }>;
  attachments: Array<{
    fileVersionId: string;
    filename: string;
    mediaType: string;
    uploaderCustomerAccountId: string;
    recordedAt: string;
  }>;
};
export type ContractSiteHandoverResult =
  | {
      status: "ready";
      contract: {
        id: string;
        recordVersion: number;
        state: string;
        programmeStatus: string;
        siteActivation: "Locked" | "Available";
      };
      handover: ContractSiteHandover | null;
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export function loadContractSiteHandover(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestContractSiteHandover: (accessToken: string, contractId: string) => Promise<Response>;
    now?: () => number;
  },
  contractId: string,
): Promise<ContractSiteHandoverResult>;

export type ContractHandoverEligibleSignersResult =
  | {
      status: "ready";
      signers: {
        ownerProjectManagers: Array<{ accountId: string; label: string }>;
        contractorSiteManagers: Array<{ accountId: string; label: string }>;
      };
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export function loadContractSiteHandoverEligibleSigners(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestEligibleSigners: (accessToken: string, contractId: string) => Promise<Response>;
    now?: () => number;
  },
  contractId: string,
): Promise<ContractHandoverEligibleSignersResult>;

export type CreateContractSiteHandoverResult =
  | { status: "created"; handoverId: string; businessVersion: 1; siteActivation: "Locked" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export function createContractSiteHandover(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestCreateContractSiteHandover: (
      accessToken: string,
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
    ) => Promise<Response>;
    now?: () => number;
  },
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
): Promise<CreateContractSiteHandoverResult>;

export type SignContractSiteHandoverResult =
  | { status: "signed"; siteActivation: "Locked" | "Available"; missingRoles: string[]; programmeStatus: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "blocked" | "invalid" | "unavailable" };
export function signContractSiteHandover(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSignContractSiteHandover: (
      accessToken: string,
      input: { contractId: string; handoverId: string; commandId: string; expectedHandoverVersion: number },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: { contractId: string; handoverId: string; commandId: string; expectedHandoverVersion: number },
): Promise<SignContractSiteHandoverResult>;

export type ReviseContractSiteHandoverResult =
  | {
      status: "revised";
      businessVersion: number;
      missingRoles: string[];
      siteActivation: "Locked";
      programmeStatus: string;
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export function reviseContractSiteHandover(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestReviseContractSiteHandover: (
      accessToken: string,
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
    ) => Promise<Response>;
    now?: () => number;
  },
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
): Promise<ReviseContractSiteHandoverResult>;

export type UploadContractSiteHandoverAttachmentResult =
  | {
      status: "uploaded";
      attachment: { fileVersionId: string; filename: string; mediaType: string; serverRecordedAt: string };
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export function uploadContractSiteHandoverAttachment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestUploadContractSiteHandoverAttachment: (
      accessToken: string,
      input: { contractId: string; handoverId: string; commandId: string; file: File },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: { contractId: string; handoverId: string; commandId: string; file: File },
): Promise<UploadContractSiteHandoverAttachmentResult>;

export function loadSiteInspectionQueue(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteQueue: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: object[] }>;
export function loadMySiteInspectionRequests(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestMySiteInspectionRequests: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: object[] }>;
export function loadMySiteInspectionRequests(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestMySiteInspectionRequests: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: object[] }>;
export type SiteInspectionSubmissionDrawing = {
  id: string;
  businessVersion: number;
  drawingNumber: string;
  title: string;
  discipline: string;
};
export type SiteInspectionRedoNcr = {
  id: string;
  businessVersion: number;
  workItemId: string;
  discipline: string;
  locationGrid: string;
  reason: string;
};
export type SiteInspectionRfiAnswer = {
  answerRef: { recordId: string; businessVersion: number };
  subject: string;
  issuedAt: string;
  requiresReinspection: boolean;
};
export type SiteInspectionSubmissionItem = {
  id: string;
  itemCode: string;
  description: string;
  discipline: string;
  unit: string | null;
  location: string | null;
  drawings: SiteInspectionSubmissionDrawing[];
};
export function loadSiteInspectionSubmissionOptions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteInspectionOptions: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{
  status: string;
  items?: SiteInspectionSubmissionItem[];
  redoNcrs?: SiteInspectionRedoNcr[];
  rfiAnswers?: SiteInspectionRfiAnswer[];
}>;
export type SiteContractorDrawingDiscipline = "Architectural" | "Structural" | "Mechanical" | "Electrical" | "Plumbing";
export type SiteContractorDrawingRef = {
  recordType: "shop-drawing" | "design-drawing-revision";
  recordId: string;
  businessVersion: number;
};
export type SiteContractorDrawing = {
  ref: SiteContractorDrawingRef & { recordType: "shop-drawing" };
  discipline: SiteContractorDrawingDiscipline;
  drawingNumber: string;
  title: string;
  designRevisionRef: SiteContractorDrawingRef & { recordType: "design-drawing-revision" };
};
export function loadSiteContractorDrawingOptions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingOptions: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  | {
      status: "ready";
      items: Array<{
        discipline: SiteContractorDrawingDiscipline;
        designRevisionRef: SiteContractorDrawingRef & { recordType: "design-drawing-revision" };
      }>;
      resubmissionOptions: SiteContractorDrawingResubmissionOption[];
    }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" }
>;
export function loadSiteContractorDrawingReviewQueue(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingReviewQueue: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  { status: "ready"; items: SiteContractorDrawing[] } | { status: "unauthenticated" | "inaccessible" | "unavailable" }
>;
export function loadSiteContractorDrawing(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawing: (
      accessToken: string,
      input: { contractId: string; drawingId: string },
    ) => Promise<Response>;
  },
  input: { contractId: string; drawingId: string },
): Promise<
  { status: "ready"; drawing: SiteContractorDrawing } | { status: "unauthenticated" | "inaccessible" | "unavailable" }
>;
export type SiteContractorDrawingUploadResult =
  | { status: "uploaded"; fileVersionId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export type SiteContractorDrawingDecision = "approved-for-field" | "rejected" | "revise-and-resubmit";
export type SiteContractorDrawingParentReviewRef = {
  recordType: "site-contractor-drawing-review";
  recordId: string;
  businessVersion: 1;
};
export type SiteContractorDrawingResubmissionOption = {
  parentReviewRef: SiteContractorDrawingParentReviewRef;
  decision: Exclude<SiteContractorDrawingDecision, "approved-for-field">;
  reason: string;
  discipline: SiteContractorDrawingDiscipline;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
};
export type SiteContractorDrawingHistoryItem = {
  drawingRef: SiteContractorDrawingRef & { recordType: "shop-drawing" };
  reviewRef: SiteContractorDrawingParentReviewRef;
  decision: Exclude<SiteContractorDrawingDecision, "approved-for-field">;
  reason: string;
  discipline: SiteContractorDrawingDiscipline;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
  decidedAt: string;
};
export function loadSiteContractorDrawingHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingHistory: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  | { status: "ready"; items: SiteContractorDrawingHistoryItem[] }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" }
>;
export function uploadSiteContractorDrawingEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingEvidence: (
      accessToken: string,
      input: {
        contractId: string;
        drawingId: string;
        commandId: string;
        designRevisionId: string;
        designRevisionBusinessVersion: number;
        discipline: SiteContractorDrawingDiscipline;
        file: File;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    drawingId: string;
    commandId: string;
    designRevisionId: string;
    designRevisionBusinessVersion: number;
    discipline: SiteContractorDrawingDiscipline;
    file: File;
  },
): Promise<SiteContractorDrawingUploadResult>;
export function submitSiteContractorDrawing(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingSubmit: (
      accessToken: string,
      input: {
        contractId: string;
        drawingId: string;
        commandId: string;
        designRevisionId: string;
        designRevisionBusinessVersion: number;
        fileVersionId: string;
        discipline: SiteContractorDrawingDiscipline;
        drawingNumber: string;
        title: string;
        parentReviewRef?: SiteContractorDrawingParentReviewRef;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    drawingId: string;
    commandId: string;
    designRevisionId: string;
    designRevisionBusinessVersion: number;
    fileVersionId: string;
    discipline: SiteContractorDrawingDiscipline;
    drawingNumber: string;
    title: string;
    parentReviewRef?: SiteContractorDrawingParentReviewRef;
  },
): Promise<
  | { status: "submitted" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function approveSiteContractorDrawing(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingApproval: (
      accessToken: string,
      input: {
        drawingId: string;
        commandId: string;
        businessVersion: number;
        decision: SiteContractorDrawingDecision;
        reason: string;
      },
    ) => Promise<Response>;
  },
  input: {
    drawingId: string;
    commandId: string;
    businessVersion: number;
    decision: SiteContractorDrawingDecision;
    reason: string;
  },
): Promise<
  | { status: "approved" }
  | { status: "reviewed" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export type SiteRfiSubmissionDrawing = {
  id: string;
  businessVersion: number;
  drawingNumber: string;
  title: string;
  discipline: string;
};
export function loadSiteRfiSubmissionOptions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiOptions: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: SiteRfiSubmissionDrawing[] }>;
export type SiteRfiRoutingItem = {
  id: string;
  businessVersion: number;
  subject: string;
  question: string;
  drawingRefs: { recordId: string; businessVersion: number }[];
  attachmentCount: number;
  submittedAt: string;
};
export type SiteRfiAssignableAccount = { id: string; label: string };
export function loadSiteRfiRoutingOptions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiRoutingOptions: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: SiteRfiRoutingItem[]; assignableAccounts?: SiteRfiAssignableAccount[] }>;
export type SiteRfiAttachment = { fileVersionId: string; filename: string };
export type SiteRfiHistoryItem = {
  id: string;
  businessVersion: number;
  state: "submitted" | "routed" | "answered";
  subject: string;
  question: string;
  submittedAt: string;
  drawingRefs: { recordId: string; businessVersion: number }[];
  attachments: SiteRfiAttachment[];
  answer: null | {
    answerRef: { recordId: string; businessVersion: number };
    text: string;
    requiresReinspection: boolean;
    reinspectionStatus: "not-required" | "required" | "request-submitted";
    followUpInspectionRef: null | { recordId: string; businessVersion: number };
    issuedAt: string;
    designRevisionRef: { recordId: string; businessVersion: number };
    attachments: SiteRfiAttachment[];
  };
};
export function loadSiteRfiHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiHistory: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: SiteRfiHistoryItem[] }>;
export type PaymentIpcClaimOption = {
  acceptedQuantityRef: { recordId: string; businessVersion: number };
  gradeDecisionRef: { recordId: string; businessVersion: number };
  inspectionRef: { recordId: string; businessVersion: number };
  workItemRef: string;
  workItemCode: string;
  grade: "A" | "B";
  acceptedQuantity: string;
  alreadyClaimedQuantity: string;
  remainingClaimableQuantity: string;
  unit: string;
  conditions: { description: string; responsibleCompanyId: string; status: "open" }[];
  evidenceFileVersionIds: string[];
};
export function loadPaymentIpcClaimOptions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcClaimOptions: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: PaymentIpcClaimOption[] }>;
export type PendingQsIpcClaim = {
  claimId: string;
  businessVersion: number;
  concurrencyVersion: number;
  submittedAt: string;
  submittedQuantity: string;
  lines: {
    workItemId: string;
    unit: string;
    submittedQuantity: string;
    conditions: { description: string; responsibleCompanyId: string; status: "open" }[];
  }[];
};
export function loadPendingQsIpcClaims(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPendingQsIpcClaims: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: PendingQsIpcClaim[] }>;
export type PendingReIpcClaim = {
  claimId: string;
  businessVersion: number;
  concurrencyVersion: number;
  submittedAt: string;
  submittedQuantity: string;
  certifiedQuantity: string;
  qsCertifiedAt: string;
  lines: {
    workItemId: string;
    unit: string;
    submittedQuantity: string;
    conditions: { description: string; responsibleCompanyId: string; status: "open" }[];
  }[];
};
export function loadPendingReIpcClaims(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPendingReIpcClaims: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: PendingReIpcClaim[] }>;
export function certifyPaymentIpcClaimAsRe(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcReCertification: (
      accessToken: string,
      input: {
        contractId: string;
        claimId: string;
        commandId: string;
        expectedBusinessVersion: number;
        expectedConcurrencyVersion: number;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    claimId: string;
    commandId: string;
    expectedBusinessVersion: number;
    expectedConcurrencyVersion: number;
  },
): Promise<{ status: string; certification?: { certifiedQuantity: string; clockStartedAt: string } }>;
export function downloadSiteRfiAttachment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestSiteRfiAttachment: (
      accessToken: string,
      contractId: string,
      rfiId: string,
      kind: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  rfiId: string,
  kind: "question" | "answer",
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadManualSiteNcrEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestManualSiteNcrEvidence: (
      accessToken: string,
      contractId: string,
      ncrId: string,
      kind: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  ncrId: string,
  kind: "ncr" | "response" | "decision",
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadGradeDSiteNcrResponseEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestGradeDSiteNcrResponseEvidence: (
      accessToken: string,
      contractId: string,
      ncrId: string,
      responseId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  ncrId: string,
  responseId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadSiteInspectionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteInspectionEvidence: (
      token: string,
      contractId: string,
      inspectionId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  inspectionId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadDailyProgressReportPhoto(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestDailyProgressReportPhoto: (
      token: string,
      contractId: string,
      reportId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  reportId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadGradeCCorrectionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestGradeCCorrectionEvidence: (
      token: string,
      contractId: string,
      inspectionId: string,
      correctionId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  inspectionId: string,
  correctionId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export type SiteNcrItem = {
  ref: { recordId: string; businessVersion: number };
  contractId: string;
  discipline: string;
  location: string;
  description: string;
  correctiveAction: string;
  severity: string;
  state: "open" | "closed";
  origin: "manual";
  responsibleCompanyId: string;
  issuedByAccountId: string;
  issuedAt: string;
  ageHours: number;
  deadlineAt: string;
  evidenceCount: number;
  evidence: Array<{ kind: "ncr" | "response" | "decision"; fileVersionId: string }>;
  latestResponseRef: null | { recordType: "ncr-response"; recordId: string; businessVersion: number };
};
export function loadSiteNcrs(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteNcrs: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: SiteNcrItem[] }>;
export function uploadSiteNcrEvidence(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string; fileVersionId?: string }>;
export function raiseManualSiteNcr(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string }>;
export function respondToManualSiteNcr(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string }>;
export function uploadGradeDSiteNcrResponseEvidence(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string; fileVersionId?: string }>;
export function respondToGradeDSiteNcr(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string }>;
export function reviewGradeDSiteNcr(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string }>;
export function reviewManualSiteNcr(
  sessionHandle: string | null | undefined,
  dependencies: object,
  input: object,
): Promise<{ status: string }>;
export type SiteRfiResponseItem = {
  id: string;
  state: "routed";
  businessVersion: number;
  subject: string;
  question: string;
  discipline: string;
  canAnswer: boolean;
  designRevisionRef: { recordId: string; businessVersion: number };
};
export function loadSiteRfiResponseOptions(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiResponseOptions: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: SiteRfiResponseItem[] }>;
export function answerSiteRfi(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiAnswer: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<{ status: string }>;
export function uploadSiteRfiAnswerAttachment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiAnswerAttachment: (
      accessToken: string,
      input: { contractId: string; rfiId: string; answerId: string; commandId: string; file: File },
    ) => Promise<Response>;
  },
  input: { contractId: string; rfiId: string; answerId: string; commandId: string; file: File },
): Promise<{ status: string; fileVersionId?: string }>;
export function assignSiteRfi(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiAssign: (
      accessToken: string,
      input: {
        contractId: string;
        rfiId: string;
        commandId: string;
        businessVersion: number;
        assignedCustomerAccountId: string;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    rfiId: string;
    commandId: string;
    businessVersion: number;
    assignedCustomerAccountId: string;
  },
): Promise<{ status: string }>;
export function uploadSiteRfiQuestionAttachment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiQuestionAttachment: (
      accessToken: string,
      input: { contractId: string; rfiId: string; commandId: string; file: File },
    ) => Promise<Response>;
  },
  input: { contractId: string; rfiId: string; commandId: string; file: File },
): Promise<{ status: string; fileVersionId?: string }>;
export function submitSiteRfiQuestion(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteRfiSubmit: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<{ status: string }>;
export function submitPaymentIpcClaim(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcClaimSubmission: (
      accessToken: string,
      input: {
        contractId: string;
        commandId: string;
        lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[];
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    commandId: string;
    lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[];
  },
): Promise<{ status: string }>;
export function certifyPaymentIpcClaimQuantity(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcQsCertification: (
      accessToken: string,
      input: {
        contractId: string;
        claimId: string;
        commandId: string;
        expectedBusinessVersion: number;
        expectedConcurrencyVersion: number;
        qsQuantity: string;
        reductionReason: string | null;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    claimId: string;
    commandId: string;
    expectedBusinessVersion: number;
    expectedConcurrencyVersion: number;
    qsQuantity: string;
    reductionReason: string | null;
  },
): Promise<{ status: string; decision?: { certifiedQuantity: string; reductionReason: string | null } }>;
export type SiteInspection = {
  ref: { recordId: string; businessVersion: number };
  scope: { projectId: string; contractId: string };
  workItemId: string;
  locationGrid: string;
  activity: string;
  inspectionType: string;
  discipline: string;
  state: "submitted" | "claimed" | "accepted" | "correction-required" | "rejected";
  drawingRef: { recordId: string; businessVersion: number };
  linkedNcrRef?: { recordId: string; businessVersion: number };
  linkedRfiAnswerRef?: { recordId: string; businessVersion: number };
  evidenceFileVersionIds: string[];
  correctionHistory: {
    ref: { recordId: string; businessVersion: number };
    predecessorRef: null | { recordId: string; businessVersion: number };
    state: "submitted" | "claimed" | "accepted" | "correction-required" | "rejected";
    gradeCDecision: null | {
      ref: { recordId: string; businessVersion: number };
      reason: string;
      evidenceFileVersionIds: string[];
    };
    gradeABOutcome: null | {
      ref: { recordId: string; businessVersion: number };
      grade: "A" | "B";
      outcomeState: "accepted" | "accepted-with-conditions";
      conditionDescription: string | null;
      conditionStatus: "open" | null;
      acceptedQuantity: {
        ref: { recordId: string; businessVersion: number };
        verifiedQuantity: string;
        unit: string;
      };
    };
    gradeDDecision: null | {
      ref: { recordId: string; businessVersion: number };
      reason: string;
      evidenceFileVersionIds: string[];
      linkedNcrRef: { recordId: string; businessVersion: number };
    };
  }[];
  claim?: { claimedAt: string; recordVersion: number };
  quantityLimit?: {
    contractedQuantity: string;
    previouslyAcceptedQuantity: string;
    remainingQuantity: string;
    unit: string;
  };
  gradeOutcome?: {
    ref: { recordId: string; businessVersion: number };
    grade: "A" | "B";
    outcomeState: "accepted" | "accepted-with-conditions";
    conditionDescription: string | null;
    conditionStatus: "open" | null;
    acceptedQuantity: { ref: { recordId: string; businessVersion: number }; verifiedQuantity: string; unit: string };
  };
  decision?: { reason: string; photoFileVersionIds: string[] };
  ncr?: {
    ref: { recordId: string; businessVersion: number };
    reason: string;
    photoFileVersionIds: string[];
    canRespond: boolean;
    responseRef: null | { recordId: string; businessVersion: number };
    responseEvidenceFileVersionIds: string[];
    nextResponseBusinessVersion: number | null;
    canReview: boolean;
    canClose: boolean;
    state: "open" | "closed";
    redoInspectionRef: null | { recordId: string; businessVersion: number };
    acceptedQuantityRef: null | { recordId: string; businessVersion: number };
    latestDecision: null | {
      ref: { recordId: string; businessVersion: number };
      responseRef: { recordId: string; businessVersion: number };
      decision: "further-instructions" | "closed";
      reason: string;
      furtherInstructions: string | null;
      redoInspectionRef: null | { recordId: string; businessVersion: number };
    };
  };
  correctionFollowUp?: {
    ref: { recordId: string; businessVersion: number };
    state: string;
    canResubmit: boolean;
    evidenceFileVersionIds: string[];
  };
};
export type SiteInspectionResult =
  | { status: "ready"; inspection: SiteInspection }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };
export type SiteGradeDisputeContext = {
  ref: { recordId: string; businessVersion: number };
  scope: { projectId: string; contractId: string };
  discipline: string;
  state: string;
  decision: {
    ref: { recordId: string; businessVersion: number };
    grade: "C" | "D";
    reason: string;
  };
  evidenceFileVersionIds: string[];
};
export type SiteGradeDisputeContextResult =
  | { status: "ready"; context: SiteGradeDisputeContext }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };
export type SiteGradeDisputeReceiptHistory = {
  inspectionRef: { recordId: string; businessVersion: number };
  scope: { projectId: string; contractId: string };
  items: Array<{
    ref: { recordId: string; businessVersion: number };
    status: "submitted";
    submittedAt: string;
    originalGrade: "C" | "D";
    originalDecisionRef: { recordId: string; businessVersion: number };
  }>;
};
export type SiteGradeDisputeReceiptHistoryResult =
  | { status: "ready"; history: SiteGradeDisputeReceiptHistory }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };
export function loadSiteGradeDisputeContext(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteGradeDisputeContext: (
      accessToken: string,
      input: { projectId: string; contractId: string; inspectionId: string },
    ) => Promise<Response>;
  },
  input: { projectId: string; contractId: string; inspectionId: string },
): Promise<SiteGradeDisputeContextResult>;
export function loadSiteGradeDisputeReceipts(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteGradeDisputeReceipts: (
      accessToken: string,
      input: { projectId: string; contractId: string; inspectionId: string },
    ) => Promise<Response>;
  },
  input: { projectId: string; contractId: string; inspectionId: string },
): Promise<SiteGradeDisputeReceiptHistoryResult>;
export function disputeSiteInspectionGrade(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteGradeDispute: (
      accessToken: string,
      input: {
        contractId: string;
        inspectionId: string;
        commandId: string;
        target: { recordType: "inspection-request"; recordId: string; businessVersion: number };
        originalDecisionRef: { recordType: "inspection-grade"; recordId: string; businessVersion: number };
        reason: string;
        evidenceFileVersionIds: string[];
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    target: { recordType: "inspection-request"; recordId: string; businessVersion: number };
    originalDecisionRef: { recordType: "inspection-grade"; recordId: string; businessVersion: number };
    reason: string;
    evidenceFileVersionIds: string[];
  },
): Promise<{ status: string }>;
export function loadSiteInspection(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteInspection: (
      accessToken: string,
      input: { projectId: string; contractId: string; inspectionId: string },
    ) => Promise<Response>;
  },
  input: { projectId: string; contractId: string; inspectionId: string },
): Promise<SiteInspectionResult>;
export function claimSiteInspection(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteClaim: (
      accessToken: string,
      input: { contractId: string; inspectionId: string; commandId: string },
    ) => Promise<Response>;
  },
  input: { contractId: string; inspectionId: string; commandId: string },
): Promise<{ status: string }>;
export function submitSiteInspection(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteSubmit: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<{ status: string }>;
export function gradeSiteInspection(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteGrade: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<{ status: string }>;
export function resubmitSiteCorrection(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteCorrectionResubmission: (
      accessToken: string,
      input: {
        contractId: string;
        inspectionId: string;
        commandId: string;
        businessVersion: number;
        evidenceFileVersionIds: string[];
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    businessVersion: number;
    evidenceFileVersionIds: string[];
  },
): Promise<{ status: string }>;
export type UploadSiteInspectionPhotoResult =
  | { status: "uploaded"; fileVersionId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export function uploadSiteInspectionPhoto(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteInspectionPhoto: (
      accessToken: string,
      input: { inspectionId: string; commandId: string; file: File },
    ) => Promise<Response>;
  },
  input: { inspectionId: string; commandId: string; file: File },
): Promise<UploadSiteInspectionPhotoResult>;
export function uploadSiteCorrectionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteCorrectionEvidence: (
      accessToken: string,
      input: { inspectionId: string; commandId: string; file: File },
    ) => Promise<Response>;
  },
  input: { inspectionId: string; commandId: string; file: File },
): Promise<UploadSiteInspectionPhotoResult>;
export function uploadSiteInspectionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteInspectionEvidence: (
      accessToken: string,
      input: {
        contractId: string;
        inspectionId: string;
        commandId: string;
        workItemId: string;
        drawingId: string;
        drawingBusinessVersion: number;
        file: File;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    workItemId: string;
    drawingId: string;
    drawingBusinessVersion: number;
    file: File;
  },
): Promise<UploadSiteInspectionPhotoResult>;
export function submitDailyProgressReport(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestDailyReportSubmit: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<{ status: string; missing?: string[] }>;
export function reviseDailyProgressReport(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestDailyReportRevision: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<{ status: string; recordRef?: { recordId: string; businessVersion: number } }>;
export function uploadDailyProgressReportPhoto(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestDailyReportPhoto: (
      accessToken: string,
      input: { contractId: string; reportId: string; commandId: string; businessVersion: number; file: File },
    ) => Promise<Response>;
  },
  input: { contractId: string; reportId: string; commandId: string; businessVersion: number; file: File },
): Promise<UploadSiteInspectionPhotoResult>;
export function loadDailyProgressReport(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestDailyReport: (
      accessToken: string,
      input: { projectId: string; contractId: string; reportId: string },
    ) => Promise<Response>;
  },
  input: { projectId: string; contractId: string; reportId: string },
): Promise<{ status: string; report?: unknown }>;
type SiteMeetingRef = { recordType: "site-meeting-minutes"; recordId: string; businessVersion: number };
type SiteMeetingActionRef = { recordType: "site-meeting-action"; recordId: string; businessVersion: number };
type SiteMeetingOpenActionSummary = {
  ref: SiteMeetingActionRef;
  title: string;
  ownerAccountId: string;
  dueDate: string;
  state: "open";
};
type SiteMeetingHistorySummary = {
  ref: SiteMeetingRef;
  meetingType: string;
  meetingDate: string;
  issuedAt: string;
  openActions: SiteMeetingOpenActionSummary[];
};
type SiteMeetingIssueInput = {
  commandId: string;
  meetingMinutesRef: SiteMeetingRef;
  contractId: string;
  meetingType: string;
  meetingDate: string;
  attendeeAccountIds: string[];
  agenda: string;
  decisions: string[];
  actions: { ref: SiteMeetingActionRef; title: string; ownerAccountId: string; dueDate: string }[];
  issuedFileVersionIds: string[];
  requiredSignatureAccountIds: string[];
};
type SiteMeetingDependencies = {
  getSessionCredentials: (handle: string) => Promise<object | null>;
  refreshTokens: (token: string) => Promise<PassportTokens | null>;
  rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
};
export function issueSiteMeetingMinutes(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestIssueSiteMeetingMinutes: (accessToken: string, input: SiteMeetingIssueInput) => Promise<Response>;
  },
  input: SiteMeetingIssueInput,
): Promise<{ status: string; data?: unknown }>;
export function issueSiteMeetingFollowUp(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestIssueSiteMeetingFollowUp: (
      accessToken: string,
      input: SiteMeetingIssueInput & { supersedesMinutesRef: SiteMeetingRef },
    ) => Promise<Response>;
  },
  input: SiteMeetingIssueInput & { supersedesMinutesRef: SiteMeetingRef },
): Promise<{ status: string; data?: unknown }>;
export function completeSiteMeetingAction(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestCompleteSiteMeetingAction: (
      accessToken: string,
      input: {
        commandId: string;
        meetingMinutesId: string;
        meetingMinutesBusinessVersion: number;
        actionId: string;
        actionBusinessVersion: number;
        completionEvidenceFileVersionIds: string[];
      },
    ) => Promise<Response>;
  },
  input: {
    commandId: string;
    meetingMinutesId: string;
    meetingMinutesBusinessVersion: number;
    actionId: string;
    actionBusinessVersion: number;
    completionEvidenceFileVersionIds: string[];
  },
): Promise<{ status: string; data?: unknown }>;
export function uploadSiteMeetingActionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestUploadSiteMeetingActionEvidence: (
      accessToken: string,
      input: { contractId: string; meetingMinutesId: string; actionId: string; commandId: string; file: File },
    ) => Promise<Response>;
  },
  input: { contractId: string; meetingMinutesId: string; actionId: string; commandId: string; file: File },
): Promise<{ status: string; fileVersionId?: string }>;
export function downloadSiteMeetingActionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestSiteMeetingActionEvidence: (
      accessToken: string,
      contractId: string,
      meetingMinutesId: string,
      actionId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  meetingMinutesId: string,
  actionId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function loadSiteMeetingMinutes(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestSiteMeetingMinutes: (accessToken: string, input: { meetingMinutesId: string }) => Promise<Response>;
  },
  input: { meetingMinutesId: string },
): Promise<{ status: string; item?: unknown }>;
export function loadSiteMeetingMinutesHistory(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestSiteMeetingMinutesHistory: (accessToken: string, input: { contractId: string }) => Promise<Response>;
  },
  input: { contractId: string },
): Promise<{ status: string; items?: SiteMeetingHistorySummary[] }>;
export function loadSiteDailyProgressReports(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestDailyReports: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  | {
      status: "ready";
      items: {
        ref: { recordType: "daily-report"; recordId: string; businessVersion: number };
        reportDate: string;
        state: "issued";
        submittedAt: string;
      }[];
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function loadSiteNotifications(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestSiteNotifications: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  | {
      status: "ready";
      unreadCount: number;
      mutedCategories: ("assigned" | "returned" | "approved" | "overdue")[];
      items: {
        id: string;
        category: "assigned" | "returned" | "approved" | "overdue";
        title: string;
        targetPath: string;
        readAt: string | null;
        occurredAt: string;
      }[];
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function openSiteNotificationStream(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestSiteNotificationStream: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: "response"; response: Response } | { status: "unauthenticated" | "unavailable" | "inaccessible" }>;
export function markSiteNotificationRead(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestMarkSiteNotificationRead: (
      accessToken: string,
      contractId: string,
      notificationId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  notificationId: string,
): Promise<{ status: "ready" } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function markAllSiteNotificationsRead(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestMarkAllSiteNotificationsRead: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  { status: "ready"; changedCount: number } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function updateSiteNotificationPreferences(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestUpdateSiteNotificationPreferences: (
      accessToken: string,
      contractId: string,
      categories: string[],
    ) => Promise<Response>;
  },
  contractId: string,
  mutedCategories: string[],
): Promise<
  | { status: "ready"; mutedCategories: string[] }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
