import type { PaymentStepNoticeCode } from "../../lib/notifications/payment-step-notices.mjs";
import type { ProjectReach } from "../../navigation/sidebar/project-reach.mjs";

export type PermittedProject = {
  id: string;
  label: string;
  recordVersion: number;
  canVerifyInstallment: boolean;
  /** Project-wide when absent; a contract or tender when the person reaches the project only through that role. */
  reach?: ProjectReach;
};

export type ProjectRegionalSettings = {
  settingsVersion: number;
  timezone: string | null;
  currency: string | null;
  country: string | null;
  uiLocale: "en" | "ar" | null;
  canManage: boolean;
};

export type PermittedProjectDetails = PermittedProject & {
  settings: ProjectRegionalSettings;
};

export type CurrentCustomer = {
  id: string;
  label: string;
  companyId: string;
  companyTypes: Array<"Owner" | "Client" | "Consultant" | "Contractor" | "Platform">;
  recordVersion: number;
};

export type CurrentCustomerResult =
  | { status: "ready"; customer: CurrentCustomer }
  | { status: "unauthenticated" }
  | { status: "unsupported" }
  | { status: "unavailable" };

export type CurrentAccountAccessGrant = {
  grantId: string;
  roleId: string;
  permissionIds: string[];
  scope: { kind: "company" | "project" | "tender" | "contract"; companyId: string | null; projectId: string | null; tenderId: string | null; contractId: string | null };
  context: Record<string, unknown>;
  restrictions: Record<string, unknown>;
  effectiveFrom: string;
  effectiveUntil: string;
  recordVersion: number;
};

export type CurrentAccessGrantsResult =
  | { status: "ready"; grants: CurrentAccountAccessGrant[] }
  | { status: "unauthenticated" | "unsupported" | "unavailable" };

export type ManageableScopedAccessGrant = {
  grantId: string;
  targetAccountId: string;
  companyId: string;
  roleId: string;
  permissionIds: string[];
  scope: CurrentAccountAccessGrant["scope"];
  effectiveFrom: string;
  effectiveUntil: string;
  status: "active";
  recordVersion: number;
  restrictions: Record<string, unknown>;
};

export type ManageableScopedAccessGrantsResult =
  | { status: "ready"; grants: ManageableScopedAccessGrant[]; nextCursor: string | null }
  | { status: "unauthenticated" | "denied" | "invalid" | "unavailable" };

export function loadManageableScopedAccessGrants(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestManageableScopedAccessGrants: (accessToken: string, after: string | null) => Promise<Response>;
    now?: () => number;
  },
  after?: string | null,
): Promise<ManageableScopedAccessGrantsResult>;

export function loadCurrentAccessGrants(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestCurrentAccessGrants: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<CurrentAccessGrantsResult>;

export function issueScopedAccessGrant(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestIssueScopedAccessGrant: (accessToken: string, input: object, commandId: string) => Promise<Response>;
    now?: () => number;
  },
  input: {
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
  },
): Promise<{ status: "issued"; grantId: string; recordVersion: number } | { status: "unauthenticated" | "denied" | "conflict" | "invalid" | "unavailable" }>;

export function mutateScopedAccessGrant(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestMutateScopedAccessGrant: (accessToken: string, command: object) => Promise<Response>;
    now?: () => number;
  },
  input: { action: "narrow" | "revoke"; grantId: string; expectedRecordVersion: number; permissionIds?: string[]; effectiveFrom?: string; effectiveUntil?: string; reason: string },
): Promise<{ status: "narrowed" | "revoked"; grantId: string; recordVersion: number } | { status: "unauthenticated" | "denied" | "stale" | "invalid" | "unavailable" }>;

export type CompanySubscription = {
  subscriptionId: string;
  state: "draft" | "pending" | "active" | "expired" | "cancelled";
  mutationAccess: {
    status: "unentitled" | "not-started" | "active" | "grace" | "expired";
    allowsContractSiteMutation: boolean;
    accessUntil: string | null;
  };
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
  projectId: string;
  registrationId: string;
  registrationState: "registered";
  packageBusinessVersion: number;
  requirementsVersionId: string;
  resubmissionRule: "not_allowed" | "after_fail_until_deadline";
  registrationBusinessVersion: number;
  registrationRecordVersion: number;
  serverTime: string;
  deadlines: { initial: string; resubmission: string; bid: string };
  requiredEvidence: Array<{
    evidenceKind: string;
    acceptedMediaTypes: string[];
    expiryRequired: boolean;
  }>;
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
    requirementsVersionId: string | null;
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
  bidTeamOnly?: boolean;
  tenderId: string;
  projectId: string;
  registrationId: string;
  packageNumber: string;
  initialDeadline: string | null;
  packageBusinessVersion: number;
  registrationRecordVersion: number;
};

export type TenderOpportunity = {
  tenderId: string;
  projectId: string;
  projectLabel: string;
  packageNumber: string;
  scope: { kind: "full_project" | "sections"; sections: string[] };
  issuedAt: string | null;
  initialDeadline: string | null;
  resubmissionDeadline: string | null;
  bidDeadline: string | null;
  requiredEvidence: string[];
  acceptedEvidenceFormats: Record<string, string[]>;
  requiredEvidenceExpiry: Record<string, boolean>;
  businessVersion: number;
  recordVersion: number;
  registered: boolean;
  canRegister: boolean;
};

export type IssuedTenderDocumentPackage = {
  tenderId: string;
  projectId: string;
  packageBusinessVersion: number;
  packageRecordVersion: number;
  alternativesAllowed: boolean;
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
    supersedesNumber?: number;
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
    kind: "boq" | "conditions" | "specifications" | "penaltyRules";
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
  publishedAddenda: Array<{
    number: number;
    businessVersion: number;
    issuedAt: string;
    supersedesNumber: number | null;
  }>;
};
export type TenderOpeningWorkspace = {
  tenderId: string;
  projectId: string;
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
export type TenderStatusWorkspace =
  | {
      audience: "owner";
      packageId: string;
      projectId: string;
      packageBusinessVersion: number;
      bidDeadlineVersion: number;
      stage: "draft" | "published" | "closed";
      counts: {
        registered: number;
        qualified: number;
        disqualified: number;
        bidSubmitted: number;
        noBidQualified: number;
      };
      deadlines: { prequalification: string; bid: string; opening: string };
      pendingItems: Array<{
        kind: "clarification" | "addendum";
        recordId: string;
        accountableParty: "Design.ProjectDirector" | "Contractor";
        ageMinutes: number;
      }>;
    }
  | {
      audience: "contractor";
      packageId: string;
      projectId: string;
      stage: "draft" | "published" | "closed";
      packageBusinessVersion: number;
      bidDeadlineVersion: number;
      bidDeadline: string;
      registration: "none" | "registered";
      qualification: "none" | "Pass" | "Fail" | "not-current";
      acknowledgedAddendumNumbers: number[];
      bidStatus: "submitted" | "not-submitted" | "no-bid";
      clarificationIds: string[];
    };
export function loadTenderStatus(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderStatus: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<
  | { status: "ready"; workspace: TenderStatusWorkspace }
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
        supersedesNumber?: number | null;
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
    supersedesNumber?: number | null;
  },
): Promise<
  | { status: "published"; number: number; businessVersion: number; supersedesNumber: number | null }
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
  revision: null | {
    currentBidId: string;
    currentBidVersion: number;
    expectedConcurrencyVersion: number;
    deadlineAt: string;
    deadlineVersion: number;
  };
};

export type TenderTechnicalReview = {
  tenderId: string;
  projectId: string;
  packageVersion: number;
  packageRecordVersion: number;
  expectedVersion: number;
  configurationVersion: number;
  alternativeMinimumAssessments: number | null;
  alternativeDecisionAuthorityAccountId: string | null;
  criteria: Array<{
    criterionId: string;
    label: string;
    labelAr: string | null;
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
export type TenderEvaluationConfigurationWorkspace = {
  tenderId: string;
  projectId: string;
  packageVersion: number;
  packageRecordVersion: number;
  expectedVersion: number;
  configuration: null | {
    id: string;
    version: number;
    amendmentAllowed: boolean;
    criteriaAddendumId: string | null;
    criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
    committeeAccountIds: string[];
    approvalAccountIds: string[];
    alternativeMinimumAssessments: number | null;
    alternativeDecisionAuthorityAccountId: string | null;
    technicalPassMarkPercentage: number | null;
  };
  committeeCandidates: Array<{ accountId: string; label: string; roleReference: string }>;
  approvalCandidates: Array<{ accountId: string; label: string; roleReference: string }>;
  publishedAddenda: Array<{ number: number; businessVersion: number }>;
};
export function loadTenderEvaluationConfigurationWorkspace(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestTenderEvaluationConfigurationWorkspace: (accessToken: string, tenderId: string) => Promise<Response>;
  },
  tenderId: string,
): Promise<{ status: "ready"; workspace: TenderEvaluationConfigurationWorkspace } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;

export type TenderAlternativeAssessment = { assessmentVersion: number; assessorRole: string; decision: "compliant" | "non_compliant"; reason: string; recordedAt: string };
export type TenderAlternative = {
  alternativeId: string; title: string; rationale: string; status: string; businessVersion: number; packageVersion: number; bidVersion: number;
  evidence: Array<{ fileVersionId: string }>;
  referral: null | { configurationVersion: number; requestedAt: string };
  assessments: TenderAlternativeAssessment[];
  decision: null | { decision: "admissible" | "not_admissible"; reason: string; decidedAt: string; eligibleForFutureRecommendation: boolean };
  permissions: { canRefer: boolean; canAssess: boolean; canDecide: boolean };
};
export type TenderAlternativeList = { tenderId: string; packageVersion: number; bidId: string; bidVersion: number; alternatives: TenderAlternative[] };
export function loadTenderAlternatives(sessionHandle: string | null | undefined, dependencies: TenderCommandSessionDependencies & {
  requestTenderAlternatives: (accessToken: string, tenderId: string, bidId: string) => Promise<Response>;
}, tenderId: string, bidId: string): Promise<{ status: "ready"; list: TenderAlternativeList } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function commandTenderAlternative(sessionHandle: string | null | undefined, dependencies: TenderCommandSessionDependencies & {
  requestTenderAlternativeCommand: (accessToken: string, input: { tenderId: string; bidId: string; alternativeId?: string; commandId: string; path: string; payload?: Record<string, unknown>; file?: Blob }) => Promise<Response>;
}, input: { tenderId: string; bidId: string; alternativeId?: string; commandId: string; path: string; payload?: Record<string, unknown>; file?: Blob }): Promise<
  { status: "recorded"; alternativeId?: string; businessVersion?: number; alternativeStatus?: string; fileVersionId?: string; assessmentVersion?: number; decision?: "admissible" | "not_admissible" } |
  { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }>;
export function downloadTenderAlternativeEvidence(sessionHandle: string | null | undefined, dependencies: TenderCommandSessionDependencies & {
  requestTenderAlternativeEvidence: (accessToken: string, input: { tenderId: string; bidId: string; alternativeId: string; fileVersionId: string }) => Promise<Response>;
}, input: { tenderId: string; bidId: string; alternativeId: string; fileVersionId: string }): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function configureTenderEvaluationCommand(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestConfigureTenderEvaluation: (accessToken: string, input: {
      tenderId: string; commandId: string; expectedVersion: number; packageVersion: number; amendmentAllowed: boolean;
      criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr?: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
      committeeAccountIds: string[]; approvalAccountIds: string[]; alternativeMinimumAssessments?: number | null; alternativeDecisionAuthorityAccountId?: string | null; technicalPassMarkPercentage?: number | null;
    }) => Promise<Response>;
  },
  input: {
    tenderId: string; commandId: string; expectedVersion: number; packageVersion: number; amendmentAllowed: boolean;
    criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr?: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
    committeeAccountIds: string[]; approvalAccountIds: string[]; alternativeMinimumAssessments?: number | null; alternativeDecisionAuthorityAccountId?: string | null; technicalPassMarkPercentage?: number | null;
  },
): Promise<{ status: "submitted" } | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }>;
export function amendTenderEvaluationCriteriaCommand(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestAmendTenderEvaluationCriteria: (accessToken: string, input: {
      tenderId: string; commandId: string; expectedConfigurationVersion: number; packageVersion: number; addendumNumber: number; addendumVersion: number;
      criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr?: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
    }) => Promise<Response>;
  },
  input: {
    tenderId: string; commandId: string; expectedConfigurationVersion: number; packageVersion: number; addendumNumber: number; addendumVersion: number;
    criteria: Array<{ criterionId: string; category: "technical"; label: string; labelAr?: string | null; weight: number; minimumScore: number; maximumScore: number; evidenceRequired: boolean }>;
  },
): Promise<{ status: "submitted" } | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }>;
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
        envelope: "technical" | "financial" | "team_cv" | "revision_technical" | "revision_financial";
        file: Blob;
        memberId?: string;
        name?: string;
        role?: string;
        bidId?: string;
      },
    ) => Promise<Response>;
  },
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
): Promise<
  | { status: "uploaded"; draftId: string; fileVersionId: string; envelope: "technical" }
  | { status: "uploaded"; draftId: string; financialEnvelopeId: string; envelope: "financial" }
  | { status: "uploaded"; bidId: string; fileVersionId: string; envelope: "revision_technical" }
  | { status: "uploaded"; draftId: string; financialEnvelopeId: string; envelope: "revision_financial" }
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
        packageVersion: number;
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
    packageVersion: number;
    technicalFileVersionId: string;
    financialEnvelopeId: string;
    teamMembers?: Array<{ member_id: string; name: string; role: string; cv_file_version_id: string; cv_version: 1 }>;
  },
): Promise<
  | { status: "submitted"; receipt: { recordId: string; businessVersion: number; serverReceivedAt: string } }
  | {
      status:
        | "unauthenticated"
        | "denied"
        | "inaccessible"
        | "conflict"
        | "invalid"
        | "unavailable"
        | "addenda-unacknowledged";
    }
>;
export function reviseSealedTenderBid(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestReviseSealedTenderBid: (
      accessToken: string,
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
    ) => Promise<Response>;
  },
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
): Promise<
  | { status: "revised"; receipt: { recordId: string; businessVersion: number; serverReceivedAt: string } }
  | {
      status:
        | "unauthenticated"
        | "denied"
        | "inaccessible"
        | "conflict"
        | "invalid"
        | "unavailable"
        | "addenda-unacknowledged"
        | "window-closed";
    }
>;
export function extendTenderBidDeadline(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestExtendTenderBidDeadline: (
      accessToken: string,
      input: {
        tenderId: string;
        commandId: string;
        expectedConcurrencyVersion: number;
        businessVersion: number;
        deadlineAt: string;
        reason: string;
      },
    ) => Promise<Response>;
  },
  input: {
    tenderId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    businessVersion: number;
    deadlineAt: string;
    reason: string;
  },
): Promise<
  | { status: "extended"; deadlineAt: string; deadlineVersion: number }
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
  | { status: "ready"; requests: TenderCommitteeClarificationRequest[]; serverTime: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export type PrivateTenderDownloadResult =
  | { status: "ready"; response: Response }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

export function downloadDesignDrawingRevisionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestDesignDrawingRevisionEvidence: (
      accessToken: string,
      projectId: string,
      drawingId: string,
      revisionId: string,
    ) => Promise<Response>;
  },
  projectId: string,
  drawingId: string,
  revisionId: string,
): Promise<PrivateTenderDownloadResult>;

export type DesignSiteNoteCategory = "coordination" | "tolerance" | "sequence" | "safety" | "missing-information" | "other";

export type DesignSiteNote = {
  noteId: string;
  revisionId: string;
  category: DesignSiteNoteCategory;
  title: string;
  body: string;
  anchor: { x: number; y: number; z: number } | null;
  status: "active" | "withdrawn";
  createdByCustomerAccountId: string;
  createdAt: string;
  withdrawnAt: string | null;
  withdrawReason: string | null;
  recordVersion: number;
};

type DesignSiteNoteFailure = "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable";

export type DesignSiteNotesResult =
  | { status: "ok"; canManage: boolean; notes: DesignSiteNote[] }
  | { status: DesignSiteNoteFailure };

export type DesignSiteNoteCommandResult =
  | { status: "created" | "replayed" | "withdrawn"; note: DesignSiteNote }
  | { status: DesignSiteNoteFailure };

type DesignSiteNoteTarget = { projectId: string; drawingId: string; revisionId: string };

export function loadDesignRevisionSiteNotes(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestDesignSiteNotes: (accessToken: string, projectId: string, drawingId: string, revisionId: string) => Promise<Response>;
  },
  projectId: string,
  drawingId: string,
  revisionId: string,
): Promise<DesignSiteNotesResult>;

export function addDesignRevisionSiteNote(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestAddDesignSiteNote: (
      accessToken: string,
      projectId: string,
      drawingId: string,
      revisionId: string,
      body: Record<string, unknown>,
    ) => Promise<Response>;
  },
  input: DesignSiteNoteTarget & {
    commandId: string;
    category: DesignSiteNoteCategory;
    title: string;
    body: string;
    anchor?: { x: number; y: number; z: number } | null;
  },
): Promise<DesignSiteNoteCommandResult>;

export function withdrawDesignRevisionSiteNote(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestWithdrawDesignSiteNote: (
      accessToken: string,
      projectId: string,
      drawingId: string,
      revisionId: string,
      noteId: string,
      body: Record<string, unknown>,
    ) => Promise<Response>;
  },
  input: DesignSiteNoteTarget & { noteId: string; reason: string },
): Promise<DesignSiteNoteCommandResult>;

export function loadFieldDrawingSiteNotes(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestFieldDrawingSiteNotes: (accessToken: string, contractId: string, shopDrawingId: string) => Promise<Response>;
  },
  contractId: string,
  shopDrawingId: string,
): Promise<DesignSiteNotesResult>;

export function addFieldDrawingSiteNote(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestAddFieldDrawingSiteNote: (
      accessToken: string,
      contractId: string,
      shopDrawingId: string,
      body: Record<string, unknown>,
    ) => Promise<Response>;
  },
  input: { contractId: string; shopDrawingId: string; commandId: string; category: DesignSiteNoteCategory; title: string; body: string },
): Promise<DesignSiteNoteCommandResult>;

export function withdrawFieldDrawingSiteNote(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestWithdrawFieldDrawingSiteNote: (
      accessToken: string,
      contractId: string,
      shopDrawingId: string,
      noteId: string,
      body: Record<string, unknown>,
    ) => Promise<Response>;
  },
  input: { contractId: string; shopDrawingId: string; noteId: string; reason: string },
): Promise<DesignSiteNoteCommandResult>;

export type DesignRevisionViewerResult =
  | { status: "not-configured" | "unsupported" | "preparing" | "failed" | "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
  | { status: "ready"; viewer: { documentUrn: string; accessToken: string; expiresIn: number; region: "US" | "EMEA" } };

export function openDesignDrawingRevisionViewer(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestDesignDrawingRevisionViewer: (
      accessToken: string,
      projectId: string,
      drawingId: string,
      revisionId: string,
      retry: boolean,
    ) => Promise<Response>;
  },
  projectId: string,
  drawingId: string,
  revisionId: string,
  retry?: boolean,
): Promise<DesignRevisionViewerResult>;

export function downloadAssignedDesignTransmittalFile(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestAssignedDesignTransmittalFile: (
      accessToken: string,
      projectId: string,
      transmittalId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  projectId: string,
  transmittalId: string,
  fileVersionId: string,
): Promise<PrivateTenderDownloadResult>;

export function downloadDesignConceptFile(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestDesignConceptFile: (accessToken: string, projectId: string, conceptId: string, fileVersionId: string) => Promise<Response>;
  },
  projectId: string,
  conceptId: string,
  fileVersionId: string,
): Promise<PrivateTenderDownloadResult>;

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

export function downloadOwnTenderBidDraftEvidence(
  sessionHandle: string | null | undefined,
  dependencies: TenderCommandSessionDependencies & {
    requestOwnTenderBidEvidence: (accessToken: string, tenderId: string, fileVersionId: string) => Promise<Response>;
  },
  tenderId: string,
  fileVersionId: string,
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
  scope: { kind: "full_project" | "sections"; sectionRefs: string[] };
  boqFileVersionId: string;
  penaltyRulesFileVersionId?: string | null;
  specificationFileVersionIds: string[];
  conditionFileVersionIds: string[];
  proposedPenaltyText: string;
  bidBondRequired: boolean;
  bidBondRequirementText: string | null;
  requiredEvidenceFormats: Record<string, string[]>;
  requiredEvidenceExpiry: Record<string, boolean>;
  prequalification: {
    initialDeadline: string;
    resubmissionDeadline: string;
    resubmissionRule: "not_allowed" | "after_fail_until_deadline";
    clarificationDeadline?: string | null;
  };
  bidDeadline: string;
  openingAt: string;
  alternativesAllowed?: boolean;
};
export type TenderPublicationResult =
  | { status: "published"; tenderId: string; packageNumber: string }
  | { status: "blocked"; blockers: Array<{ type: string; discipline?: string; kind?: string; fileVersionId?: string }> }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };

export type TenderEvaluationQueue = {
  tenderId: string;
  projectId: string;
  requirementsVersionId: string;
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
  pendingCount?: number;
  tenderId: string;
  projectId: string;
  packageNumber: string;
  packageBusinessVersion: number;
  initialDeadline: string;
};

export type MyTenderClarificationsToAnswer = {
  tenderId: string;
  projectId: string;
  packageNumber: string;
  questions: number;
  waiting: number;
  oldestWaitingAt: string | null;
};

export function loadMyTenderClarificationsToAnswer(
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
    requestMyTenderClarificationsToAnswer: (accessToken: string) => Promise<Response>;
    now?: () => number;
  },
): Promise<
  { status: "ready"; tenders: MyTenderClarificationsToAnswer[] } | { status: "unauthenticated" | "denied" | "unavailable" }
>;

export type MyTenderOpening = {
  tenderId: string;
  projectId: string;
  packageNumber: string;
  openingAt: string;
  viewerRole: "owner-procurement-manager" | "owner-tender-committee-chair" | "owner-tender-committee-member";
  canReadStatus: boolean;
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
  options?: { requireProjectId?: boolean },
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
  requirementsVersionId: string;
  decision: "Pass" | "Fail";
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
  /** Optional sheet details (owner decision 10 Dec 2026); null when not given or when the API is older. */
  sheetSize: string | null;
  projection: DesignDrawingProjection | null;
  cadReference: string | null;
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

export type ProjectDesignDependency = {
  id: string;
  upstreamDiscipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  blockedDiscipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  reason: string;
  responsibleCustomerAccountId: string;
  recordedByCustomerAccountId: string;
  status: "open" | "closed";
  recordVersion: number;
  businessRevision: number;
  recordedAt: string;
  resolution: string | null;
  closedByCustomerAccountId: string | null;
  closedAt: string | null;
  canClose: boolean;
};

export type ProjectDesignDependenciesResult =
  | {
      status: "ready";
      dependencies: ProjectDesignDependency[];
      recordablePairs: Array<{
        upstreamDiscipline: ProjectDesignDependency["upstreamDiscipline"];
        blockedDiscipline: ProjectDesignDependency["blockedDiscipline"];
      }>;
    }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type ProjectDesignDependencyResponsiblesResult =
  | { status: "ready"; items: Array<{ customerAccountId: string; label: string }> }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type RecordDesignDependencyResult =
  | { status: "recorded" }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "inaccessible" }
  | { status: "ineligible" }
  | { status: "conflict" }
  | { status: "invalid" }
  | { status: "unavailable" };

export type CloseDesignDependencyResult =
  | { status: "closed" }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "inaccessible" }
  | { status: "stale" | "conflict" }
  | { status: "invalid" }
  | { status: "unavailable" };

export type ProjectDesignConceptGateResult =
  | {
      status: "ready";
      projectId: string;
      enabled: boolean | null;
      state: "unset" | "enabled" | "disabled";
      settingsVersion: number | null;
      businessRevision: number | null;
    }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type DesignConceptDecision = {
  id: string;
  fileVersionId: string;
  businessVersion: number;
  decision: "approved" | "revise";
  decidedByCustomerAccountId: string;
  decidedAt: string;
};

export type DesignConceptSubmission = {
  id: string;
  sequence: number;
  fileVersionId: string;
  businessVersion: number;
  filename: string;
  mediaType: string;
  submittedByCustomerAccountId: string;
  submittedAt: string;
  state: "pending-review" | "approved" | "revise";
  decision: DesignConceptDecision | null;
  linkedDrawings: DesignConceptLinkedDrawing[];
  linkedDrawingCount: number;
  linkedDrawingsTruncated: boolean;
};

export type DesignConceptLinkedDrawing = {
  drawingSubmissionId: string;
  drawingId: string;
  revisionId: string;
  fileVersionId: string;
  businessVersion: number;
  submittedAt: string;
};

export type ProjectDesignConceptHistoryResult =
  | { status: "ready"; projectId: string; items: DesignConceptSubmission[]; capabilities: { canSubmit: boolean; canDecide: boolean } }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };

export type DesignConceptCommandResult =
  | { status: "created" | "replayed" | "decided"; record: DesignConceptSubmission }
  | { status: "unauthenticated" | "forbidden" | "inaccessible" | "conflict" | "invalid" | "unavailable" };

export type ProjectDesignDrawingPrefixResult =
  | {
      status: "ready";
      projectId: string;
      prefix: string | null;
      state: "unset" | "configured";
      settingsVersion: number | null;
      businessRevision: number | null;
    }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };

export type DesignDrawingRegistrationInput = {
  projectId: string;
  commandId: string;
  discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  drawingNumber: string;
  title: string;
  drawingType: string;
  scale: string | null;
  sheetSize?: string | null;
  projection?: DesignDrawingProjection | null;
  cadReference?: string | null;
};

export type DesignDrawingProjection = "first-angle" | "third-angle";

export type DesignDrawingSheetDetailsInput = {
  projectId: string;
  drawingId: string;
  expectedRecordVersion: number;
  scale: string | null;
  sheetSize: string | null;
  projection: DesignDrawingProjection | null;
  cadReference: string | null;
};

export type DesignDrawingSheetDetailsResult =
  | {
      status: "saved";
      recordVersion: number;
      scale: string | null;
      sheetSize: string | null;
      projection: DesignDrawingProjection | null;
      cadReference: string | null;
    }
  | { status: "unauthenticated" | "forbidden" | "inaccessible" | "frozen" | "stale" | "invalid" | "unavailable" };

export function submitDesignDrawingSheetDetails(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestSave: (accessToken: string, input: DesignDrawingSheetDetailsInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignDrawingSheetDetailsInput,
): Promise<DesignDrawingSheetDetailsResult>;

export type DesignDrawingRegistrationResult =
  | { status: "created" | "replayed"; drawingId: string; drawingNumber: string; recordVersion: number }
  | {
      status:
        | "unauthenticated"
        | "forbidden"
        | "inaccessible"
        | "duplicate"
        | "frozen"
        | "conflict"
        | "invalid"
        | "unavailable";
    };

export type ProjectDesignTenderReadiness = {
  projectId: string;
  ready: boolean;
  missing: string[];
  blockers: Array<{
    discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
    reasons: Array<{
      type:
        | "package-missing"
        | "package-not-frozen"
        | "freeze-record-missing"
        | "freeze-conditions-blocked"
        | "freeze-snapshot-stale";
      blockers?: Array<
        | {
            type: "drawing-not-approved";
            drawingId: string;
            drawingNumber: string;
            currentRevisionId: string | null;
            currentRevisionStatus: "missing" | "draft" | "submitted" | "pending-ceo-approval" | "approved" | "rejected";
          }
        | {
            type: "major-comment-not-closed";
            drawingId: string;
            drawingNumber: string;
            commentId: string;
            commentState: "open" | "in-progress" | "responded" | "resolved" | "disputed" | "closed";
          }
      >;
      frozenSnapshot?: Array<{ drawingId: string; revisionId: string; businessVersion: number; fileVersionId: string }>;
      currentSnapshot?: Array<{ drawingId: string; revisionId: string; businessVersion: number; fileVersionId: string }>;
    }>;
  }>;
  freezeRefs: Array<{
    discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
    package: { recordType: "design.discipline-package"; recordId: string; businessVersion: number };
    includedRevisions: Array<{ drawingId: string; revisionId: string; businessVersion: number; fileVersionId: string }>;
  }>;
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

export function loadProjectDesignConceptGate(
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
    requestConceptGate: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignConceptGateResult>;

export function loadProjectDesignConceptHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestConceptHistory: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignConceptHistoryResult>;

export function submitProjectDesignConcept(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestConceptSubmit: (accessToken: string, input: { projectId: string; commandId: string; file: Blob }) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; commandId: string; file: Blob },
): Promise<DesignConceptCommandResult>;

export function decideProjectDesignConcept(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestConceptDecision: (accessToken: string, input: { projectId: string; conceptId: string; commandId: string; businessVersion: number; fileVersionId: string; decision: "approved" | "revise" }) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; conceptId: string; commandId: string; businessVersion: number; fileVersionId: string; decision: "approved" | "revise" },
): Promise<DesignConceptCommandResult>;

export function configureProjectDesignConceptGate(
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
    requestConceptGateUpdate: (accessToken: string, input: object) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; enabled: boolean | null; expectedSettingsVersion: number; commandId: string },
): Promise<
  | { status: "saved"; projectId: string; enabled: boolean | null; state: "unset" | "enabled" | "disabled"; settingsVersion: number | null; businessRevision: number | null; replayed: boolean }
  | { status: "unauthenticated" | "forbidden" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;
export function configureProjectSiteQualityAlertRuleCommand(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestQualityAlertRuleUpdate: (accessToken: string, input: { projectId: string; commandId: string; expectedBusinessVersion: number; criticalSeverityLabels: string[] | null; alertAboveCount: number | null }) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; commandId: string; expectedBusinessVersion: number; criticalSeverityLabels: string[] | null; alertAboveCount: number | null },
): Promise<{ status: string; [key: string]: unknown }>;

export function loadProjectDesignDrawingPrefix(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestDrawingPrefix: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignDrawingPrefixResult>;

export function configureProjectDesignDrawingPrefix(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestDrawingPrefixUpdate: (accessToken: string, input: object) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; prefix: string | null; expectedSettingsVersion: number; commandId: string },
): Promise<
  | { status: "saved"; projectId: string; prefix: string | null; state: "unset" | "configured"; settingsVersion: number | null; businessRevision: number | null; replayed: boolean }
  | { status: "unauthenticated" | "forbidden" | "inaccessible" | "conflict" | "invalid" | "unavailable" }
>;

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
  supersedesRevisionId: string | null;
  supersededBy: { revisionId: string; revisionCode: string } | null;
  status: "awaiting_evidence" | "draft" | "submitted" | "pending-ceo-approval" | "approved" | "rejected" | "frozen";
  fileVersionId: string | null;
  /** Present and true only when the Autodesk viewer is configured and the original is a supported CAD file. */
  viewerAvailable?: true;
  evidenceUploaderActorId: string | null;
  evidenceUploadedAt: string | null;
  submissionId: string | null;
  submittedAt: string | null;
  canRaiseComment: boolean;
  /** Only the assigned owner technical reviewer may record the technical sign-off. */
  canSignoff?: boolean;
  /** Owner Technical Reviewers assigned to this revision through a received transmittal. */
  assignedReviewers?: string[];
  canApproveCeo: boolean;
  canRejectCeo: boolean;
  recordVersion: number;
  businessVersion: number;
  decisionHistory: {
    technicalSignoff: null | { recordId: string; revisionId: string; signedByCustomerAccountId: string; sourceBusinessVersion: number; resultBusinessVersion: number; resultRecordVersion: number; recordedAt: string };
    ceoDecision: null | { recordId: string; revisionId: string; technicalSignerCustomerAccountId: string; decidedByCustomerAccountId: string; decision: "approved" | "rejected"; reason: string | null; sourceBusinessVersion: number; resultRecordVersion: number; decidedAt: string };
  };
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
  /** The spot on the drawing the comment is pinned to (the drawing viewer's own point); null when not pinned. */
  anchor?: DesignCommentAnchor | null;
};
/** Display labels for one comment: account id → name, revision id → code, and the drawing title. */
export type DesignCommentContext = { people: Record<string, string>; revisionCodes: Record<string, string>; drawingTitle: string | null };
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
      context: DesignCommentContext;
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

export type DesignCommentAnchor = { x: number; y: number; z: number };
export type DesignCommentRaiseInput = {
  projectId: string;
  revisionId: string;
  commandId: string;
  classification: "major" | "minor";
  text: string;
  anchor?: DesignCommentAnchor | null;
};
export type DesignCommentRaiseResult =
  | { status: "raised" | "replayed"; comment: { id: string; projectId: string; drawingId: string; revisionId: string; classification: "major" | "minor"; text: string; state: "open"; authorCustomerAccountId: string; recordedAt: string; anchor: DesignCommentAnchor | null } }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "frozen" | "conflict" | "invalid" | "unavailable" };
export function raiseDesignComment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestRaise: (accessToken: string, input: DesignCommentRaiseInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignCommentRaiseInput,
): Promise<DesignCommentRaiseResult>;

/** Names of the people who send, receive, sign off and approve a drawing (owner request 16 Dec 2026). */
export type DesignDrawingApprovers = { send: string[]; receive: string[]; technical: string[]; ceo: string[] };

export type ProjectDesignDrawingRevisionsResult =
  | { status: "ready"; projectId: string; drawingId: string; canSubmit: boolean; approvers: DesignDrawingApprovers; revisions: ProjectDesignDrawingRevision[] }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type ProjectDesignCeoDecisionQueueItem = {
  revisionId: string;
  drawingId: string;
  status: "pending-ceo-approval";
  discipline: "architectural" | "structural" | "mep" | "low-current" | "civil";
  drawingNumber: string;
  drawingTitle: string;
  revisionCode: string;
  businessVersion: number;
  concurrencyVersion: number;
  technicalSignoff: { recordId: string; signedByCustomerAccountId: string; sourceBusinessVersion: number; recordedAt: string };
  canApprove: boolean;
  canReject: boolean;
};
export type ProjectDesignCeoDecisionQueueResult =
  | { status: "ready"; projectId: string; items: ProjectDesignCeoDecisionQueueItem[] }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };
export function loadProjectDesignCeoDecisionQueue(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestQueue: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignCeoDecisionQueueResult>;

export type DesignRevisionReservationInput = {
  projectId: string;
  drawingId: string;
  commandId: string;
  revisionCode: string;
  supersedesRevisionId?: string | null;
};

export type DesignRevisionReservationResult =
  | { status: "created" | "replayed"; revisionId: string; revisionCode: string; supersedesRevisionId: string | null; recordVersion: number }
  | {
      status:
        | "unauthenticated"
        | "forbidden"
        | "inaccessible"
        | "duplicate"
        | "frozen"
        | "superseded"
        | "conflict"
        | "invalid"
        | "unavailable";
    };

export type DesignDrawingSubmissionInput = {
  projectId: string;
  drawingId: string;
  revisionId: string;
  commandId: string;
  businessVersion: number;
  concurrencyVersion: number;
};

export type DesignDrawingSubmissionResult =
  | { status: "submitted" | "replayed" }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" | "concept-gate-unconfigured" | "concept-approval-required" };

export function submitDesignDrawingRevision(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSubmission: (accessToken: string, input: DesignDrawingSubmissionInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignDrawingSubmissionInput,
): Promise<DesignDrawingSubmissionResult>;

export function submitDesignRevisionReservation(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestReserve: (accessToken: string, input: DesignRevisionReservationInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignRevisionReservationInput,
): Promise<DesignRevisionReservationResult>;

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
      items: Array<
        DesignReceiptInboxItem & {
          status: "under-review";
          receivedAt: string;
          reviewSlaDurationSeconds: number | null;
          reviewDueAt: string | null;
          reviewSlaStatus: "not-configured" | "within-sla" | "overdue";
          overdue: boolean | null;
        }
      >;
    }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type ProjectNotificationsResult =
  | { status: "ready"; items: Array<{ id: string; code: "design-transmittal-review-assigned" | "design-concept-approved" | "design-concept-returned-for-revision" | "design-revision-ceo-approved" | "design-revision-ceo-rejected" | "design-comment-assigned" | "design-comment-ready-for-review" | "design-comment-returned" | "contract-programme-approved" | "contract-programme-returned" | "payment-ipc-quantity-reviewed" | "payment-ipc-re-certified" | "payment-ipc-returned-to-qs" | "payment-ipc-owner-dispute-reviewed" | "payment-ipc-owner-instruction-recorded" | "payment-variation-order-decision-recorded" | PaymentStepNoticeCode | "tender-bid-deadline-extended" | "tender-addendum-issued" | "tender-clarification-answered" | "tender-prequalification-decision-recorded" | "tender-evaluation-committee-assigned" | "tender-alternative-decision-recorded" | "site-rfi-answer-issued" | "site-meeting-action-completed"; targetPath: string; readAt: string | null; occurredAt: string }> }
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

export type DesignTransmittalDraftResult =
  | {
      status: "created" | "replayed";
      transmittalId: string;
      revisionIds: string[];
      coverLetterFileVersionId: string | null;
      recordVersion: number;
    }
  | { status: "unauthenticated" | "inaccessible" | "conflict" | "invalid" | "unavailable" };

export type DesignTransmittalCoverLetterResult =
  | { status: "attached"; fileVersionId: string }
  | { status: "pending"; fileVersionId: string }
  | { status: "unauthenticated" | "inaccessible" | "conflict" | "invalid" | "unavailable" };

export type DesignTransmittalIssueResult =
  | { status: "issued"; issueNumber: string; businessVersion: number; concurrencyVersion: number }
  | { status: "conflict"; reason?: "concept-gate-unconfigured" | "concept-approval-required" }
  | { status: "unauthenticated" | "inaccessible" | "invalid" | "unavailable" };

export function submitDesignTransmittalDraft(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestCreate: (
      accessToken: string,
      input: { projectId: string; commandId: string; includedRevisionIds: string[] },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; commandId: string; includedRevisionIds: string[] },
): Promise<DesignTransmittalDraftResult>;

export function uploadDesignTransmittalCoverLetter(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestUpload: (
      accessToken: string,
      input: { projectId: string; transmittalId: string; commandId: string; file: File },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; transmittalId: string; commandId: string; file: File },
): Promise<DesignTransmittalCoverLetterResult>;

export function issueDesignTransmittal(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestIssue: (
      accessToken: string,
      input: {
        projectId: string;
        transmittalId: string;
        commandId: string;
        expectedConcurrencyVersion: number;
        fileVersionIds: string[];
      },
    ) => Promise<Response>;
    now?: () => number;
  },
  input: {
    projectId: string;
    transmittalId: string;
    commandId: string;
    expectedConcurrencyVersion: number;
    fileVersionIds: string[];
  },
): Promise<DesignTransmittalIssueResult>;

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
  | { status: "ready"; project: PermittedProjectDetails }
  | { status: "unauthenticated" }
  | { status: "inaccessible" }
  | { status: "unavailable" };

export type ProjectContract = {
  id: string;
  businessVersion: number;
  state: "Draft" | "Active";
  programmeStatus: "PendingApproval" | "BaselineLocked";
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

export function loadProjectDesignDependencies(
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
    requestDependencies: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectDesignDependenciesResult>;

export function loadDesignDependencyResponsibles(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestResponsibles: (accessToken: string, input: { projectId: string; upstreamDiscipline: string; blockedDiscipline: string }) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; upstreamDiscipline: string; blockedDiscipline: string },
): Promise<ProjectDesignDependencyResponsiblesResult>;

export function recordDesignDependency(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestRecord: (accessToken: string, input: { projectId: string; commandId: string; upstreamDiscipline: string; blockedDiscipline: string; reason: string; responsibleCustomerAccountId: string }) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; commandId: string; upstreamDiscipline: string; blockedDiscipline: string; reason: string; responsibleCustomerAccountId: string },
): Promise<RecordDesignDependencyResult>;

export function closeDesignDependency(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestClose: (accessToken: string, input: { projectId: string; dependencyId: string; commandId: string; expectedRecordVersion: number; resolution: string }) => Promise<Response>;
    now?: () => number;
  },
  input: { projectId: string; dependencyId: string; commandId: string; expectedRecordVersion: number; resolution: string },
): Promise<CloseDesignDependencyResult>;

export function submitDesignDrawingRegistration(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (
      token: string,
    ) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestRegister: (accessToken: string, input: DesignDrawingRegistrationInput) => Promise<Response>;
    now?: () => number;
  },
  input: DesignDrawingRegistrationInput,
): Promise<DesignDrawingRegistrationResult>;

export type ProjectDocument = {
  id: string;
  kind: "boq" | "conditions" | "specifications" | "penaltyRules";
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

export function downloadProjectDocumentVersion(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<object | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestProjectDocumentContent: (
      accessToken: string,
      projectId: string,
      documentId: string,
      businessVersion: number,
      fileVersionId: string,
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  documentId: string,
  businessVersion: number,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export function downloadScopedEvidenceFileVersion(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<object | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestScopedEvidenceContent: (
      accessToken: string,
      projectId: string,
      fileVersionId: string,
      owningRecordType: string,
      owningRecordId: string,
      businessVersion: number,
      contractId: string | null,
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  fileVersionId: string,
  owningRecordType: string,
  owningRecordId: string,
  businessVersion: number,
  contractId?: string | null,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export function downloadContractSiteHandoverAttachment(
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
    requestContractSiteHandoverAttachment: (
      accessToken: string,
      contractId: string,
      handoverId: string,
      businessVersion: number,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  handoverId: string,
  businessVersion: number,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export function downloadCurrentSiteFieldDrawing(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (
      handle: string,
      expectedRefreshToken: string,
      tokens: { access_token: string; refresh_token: string; expires_in: number },
    ) => Promise<boolean>;
    requestCurrentSiteFieldDrawing: (accessToken: string, contractId: string, shopDrawingId: string) => Promise<Response>;
  },
  contractId: string,
  shopDrawingId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

export function downloadIssuedPenaltyRulesSource(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestIssuedPenaltyRulesSource: (accessToken: string, contractId: string, fileVersionId: string) => Promise<Response>;
  },
  contractId: string,
  fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;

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

export function loadProjectDesignDrawingRevisionsBatch(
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
    requestRevisionsBatch: (accessToken: string, projectId: string, drawingIds: string[]) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  drawingIds: string[],
): Promise<
  | { status: "ready"; byDrawing: Map<string, ProjectDesignDrawingRevisionsResult> }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" }
>;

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

export function loadProjectNotifications(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestNotifications: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<ProjectNotificationsResult>;

export function validatedTenderClarificationNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedTenderAddendumNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedTenderPrequalificationNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedTenderAlternativeDecisionNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedTenderEvaluationNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedPaymentVariationOrderNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedSiteRfiAnswerProjectNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;
export function validatedSiteMeetingActionProjectNotificationTarget(
  item: Record<string, unknown> | null | undefined,
  projectId: string,
  notificationId: string,
): string | null;

export function openProjectNotificationStream(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestProjectNotificationStream: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<{ status: "response"; response: Response } | { status: "unauthenticated" | "unavailable" | "inaccessible" }>;

export function markProjectNotificationRead(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestMarkNotificationRead: (accessToken: string, projectId: string, notificationId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  notificationId: string,
): Promise<{ status: "ready" } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;

export function markAllProjectNotificationsRead(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestMarkAllNotificationsRead: (accessToken: string, projectId: string) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
): Promise<
  | { status: "ready"; changedCount: number }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;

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

export function setProjectUiLocale(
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
    requestProjectSettings: (
      accessToken: string,
      projectId: string,
      input: { expectedSettingsVersion: number; uiLocale: "en" | "ar" | null },
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  input: { expectedSettingsVersion: number; uiLocale: "en" | "ar" | null },
): Promise<{
  status: "updated" | "unauthenticated" | "inaccessible" | "denied" | "conflict" | "invalid" | "unavailable";
}>;

export function setProjectRegionalSettings(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestProjectRegionalSettings: (
      accessToken: string,
      projectId: string,
      input: { expectedSettingsVersion: number; timezone: string | null; currency: string | null; country: string | null },
    ) => Promise<Response>;
    now?: () => number;
  },
  projectId: string,
  input: { expectedSettingsVersion: number; timezone: string | null; currency: string | null; country: string | null },
): Promise<{ status: "updated" | "unauthenticated" | "inaccessible" | "denied" | "conflict" | "invalid" | "unavailable" }>;

export function createProject(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestCreateProject: (accessToken: string, input: { label: string; uiLocale: "en" | "ar" | null; timezone: string | null; currency: string | null; country: string | null }, idempotencyKey: string) => Promise<Response>;
    now?: () => number;
  },
  input: { label: string; uiLocale: "en" | "ar" | null; timezone: string | null; currency: string | null; country: string | null },
  idempotencyKey: string,
): Promise<{ status: string; projectId?: string; label?: string }>;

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

export type DraftContractSiteInspectionSlaConfigurationResult =
  | {
      status: "ready";
      configuration: {
        contractId: string;
        businessVersion: number;
        recordVersion: number;
        workItems: Array<{ id: string; itemCode: string; label: string }>;
      };
    }
  | { status: "unauthenticated" | "inaccessible" | "not-draft" | "unavailable" };

export function loadDraftContractSiteInspectionSlaConfiguration(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestDraftContractSiteInspectionSlaConfiguration: (accessToken: string, contractId: string) => Promise<Response>;
    now?: () => number;
  },
  contractId: string,
): Promise<DraftContractSiteInspectionSlaConfigurationResult>;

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

export type ContractFieldDocumentHistoryResult =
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
        reason: "design-source-not-current" | "submitted" | "rejected" | "revise-and-resubmit";
      }>;
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export function loadContractFieldDocumentHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestFieldDocumentHistory: (accessToken: string, contractId: string) => Promise<Response>;
    now?: () => number;
  },
  contractId: string,
): Promise<ContractFieldDocumentHistoryResult>;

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
  signerNames: Record<string, string>;
  attachmentReady: boolean;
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
        state: "Draft" | "Active";
        programmeStatus: "PendingApproval" | "BaselineLocked";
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
  | {
      status: "signed";
      siteActivation: "Locked" | "Available";
      missingRoles: string[];
      programmeStatus: "PendingApproval" | "BaselineLocked";
    }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "blocked" | "attachment-required" | "invalid" | "unavailable" };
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
      programmeStatus: "PendingApproval" | "BaselineLocked";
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

export type ContractProgrammeWorkspaceResult =
  | { status: "ready"; workspace: { contract_id: string; contract_business_version: number; contract_record_version: number; programme_status: string; capabilities: { can_submit: boolean; can_review: boolean; can_override_date: boolean; can_report: boolean }; completion_date: string | null; completion_date_source_ref: object | null; approved_programme_ref: object | null; revisions: Array<Record<string, unknown>>; reviews: Array<Record<string, unknown>>; weekly_reports: Array<Record<string, unknown>> } }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export function loadContractProgrammeWorkspace(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractProgramme: (accessToken: string, contractId: string) => Promise<Response>; now?: () => number },
  contractId: string,
): Promise<ContractProgrammeWorkspaceResult>;
export type ContractCompletionWorkspace = {
  project_id: string;
  contract_id: string;
  versions: { contract_business_version: number; contract_record_version: number; certificate_version: number | null };
  capabilities: { can_configure: boolean; can_issue_certificate: boolean; can_countersign: boolean; can_report_defect: boolean; can_record_correction: boolean; can_decide_closure: boolean };
  configuration: { defects_liability_duration_days: number | null; defect_closure_authority_role_id: string | null; record_version: number } | null;
  certificate: { certificate_id: string; certificate_version: number; contract_record_version: number; effective_date: string; outstanding_items: string[]; evidence_file_version_ids: string[]; issued_by_customer_account_id: string; issued_at: string; owner_ceo_approval: Record<string, unknown> | null; effective: boolean; defects_liability_end_date: string | null } | null;
  defects: Array<{ defect_id: string; contract_id: string; certificate_id: string; certificate_version: number; description: string; responsible_party_reference: string; evidence_file_version_ids: string[]; reported_by_customer_account_id: string; reported_at: string; status: "open" | "closed"; can_record_correction: boolean; corrections: Array<{ correction_id: string; correction: string; evidence_file_version_ids: string[]; actor_customer_account_id: string; recorded_at: string }>; closure_decisions: Array<{ decision_id: string; decision: "accept" | "reject"; reason: string; actor_customer_account_id: string; role_reference: string; decided_at: string }> }>;
  meta: { correlation_id: string; data_as_of: string };
};
export type ContractCompletionWorkspaceResult =
  | { status: "ready"; workspace: ContractCompletionWorkspace }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };
export function loadContractCompletionWorkspace(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractCompletionWorkspace: (accessToken: string, contractId: string) => Promise<Response>; now?: () => number },
  contractId: string,
): Promise<ContractCompletionWorkspaceResult>;
export function submitContractCompletionCommand(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractCompletionCommand: (accessToken: string, input: object) => Promise<Response>; now?: () => number },
  input: { contractId: string; commandId: string; action: "configure" | "issue" | "countersign" | "report" | "correct" | "close"; resourceId?: string; body: Record<string, unknown> },
): Promise<{ status: "created" | "replayed"; data: Record<string, unknown> | null } | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }>;
export function downloadContractProgrammeSource(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractProgrammeSource: (accessToken: string, contractId: string, programmeId: string, version: number, fileVersionId: string) => Promise<Response>; now?: () => number },
  contractId: string,
  programmeId: string,
  version: number,
  fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadContractCompletionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractCompletionEvidence: (accessToken: string, contractId: string, fileVersionId: string) => Promise<Response>; now?: () => number },
  contractId: string,
  fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadContractTerms(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractTerms: (accessToken: string, contractId: string) => Promise<Response>; now?: () => number },
  contractId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export type ContractProgrammeCommandResult = { status: "saved"; data: Record<string, unknown> | null } | { status: "invalid"; code?: string } | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "unavailable" };
export function submitContractProgrammeCommand(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestContractProgrammeCommand: (accessToken: string, input: object) => Promise<Response>; now?: () => number },
  input: object,
): Promise<ContractProgrammeCommandResult>;

export function loadSiteInspectionQueue(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteQueue: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: object[]; serverTime?: string }>;
export type ConsultantSiteSlaBreachItem = {
  breach_ref: { recordId: string; businessVersion: number };
  inspection_ref: { recordId: string; businessVersion: number };
  inspection_number: number | null;
  inspection_state: string;
  responsible_company_id: string;
  responsible_customer_account_id: string | null;
  submitted_at: string;
  original_due_at: string;
  adjusted_due_at: string;
  escalation_due_at: string;
  recorded_at: string;
  grade_outcome: { grade: string; graded_at: string } | null;
};
export type ConsultantSiteSlaBreachesResult =
  | { status: "ready"; items: ConsultantSiteSlaBreachItem[]; page: number; hasMore: boolean }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "invalid" | "unavailable" };
export function loadConsultantSiteSlaBreaches(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestConsultantSiteSlaBreaches: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page?: number,
): Promise<ConsultantSiteSlaBreachesResult>;
export type ConsultantSlaPenaltyCandidateRef = {
  recordType: "consultant-sla-breach" | "inspection-request";
  recordId: string;
  businessVersion: number;
};
export type ConsultantSlaPenaltyCandidate = {
  source_ref: ConsultantSlaPenaltyCandidateRef;
  inspection_ref: ConsultantSlaPenaltyCandidateRef;
  inspection_number: number | null;
  recorded_at: string;
  original_due_at: string;
  adjusted_due_at: string;
  escalation_due_at: string;
  elapsed_hours_at_breach: number;
  verified_outage_hours: number;
  response_grade: "A" | "B" | "C" | "D" | null;
  response_at: string | null;
  elapsed_hours_until_response: number | null;
  status: "awaiting-rules-source" | "pending-review";
  penalty_rules_ref: {
    recordType: "penalty-rules";
    recordId: string;
    businessVersion: number;
    fileVersionId: string;
  } | null;
};
export type ConsultantSlaPenaltyCandidatesResult =
  | { status: "ready"; items: ConsultantSlaPenaltyCandidate[]; page: number; hasMore: boolean }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "invalid" | "unavailable" };
export function loadConsultantSlaPenaltyCandidates(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestConsultantSlaPenaltyCandidates: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page?: number,
): Promise<ConsultantSlaPenaltyCandidatesResult>;
export type NcrResponseDeadlineCandidate = {
  ncr_ref: { recordType: "ncr"; recordId: string; businessVersion: number };
  project_id: string;
  contract_id: string;
  contract_business_version: number;
  responsible_company_id: string;
  state: "open" | "closed";
  origin: string;
  severity: string;
  deadline_at: string;
  current_deadline_at: string;
  first_response_effective_deadline_at: string | null;
  deadline_revisions: Array<{
    revision_ref: { recordType: "ncr-deadline-revision"; recordId: string; businessVersion: number };
    previous_deadline_at: string;
    revised_deadline_at: string;
    reason: string;
    authority_role: "owner-administrator" | "owner-ceo" | "owner-project-manager" | "execution-resident-engineer";
    decided_by_customer_account_id: string;
    decided_by_company_id: string;
    decided_at: string;
  }>;
  response_history: Array<{
    response_ref: { recordType: "ncr-response"; recordId: string; businessVersion: number };
    submitted_at: string;
    effective_deadline_at: string;
    response_was_timely: boolean;
  }>;
  first_response_ref: { recordType: "ncr-response"; recordId: string; businessVersion: number } | null;
  first_response_submitted_at: string | null;
  response_was_timely: boolean;
  elapsed_seconds_after_deadline: number;
  event_status: "no-missed-response" | "awaiting-active-contract-rule";
  issued_penalty_rules_ref: { recordType: "penalty-rules"; recordId: string; businessVersion: number; fileVersionId: string } | null;
};
export type NcrResponseDeadlineCandidatesResult =
  | { status: "ready"; items: NcrResponseDeadlineCandidate[]; page: number; hasMore: boolean }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "invalid" | "unavailable" };
export function loadNcrResponseDeadlineCandidates(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestNcrResponseDeadlineCandidates: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page?: number,
): Promise<NcrResponseDeadlineCandidatesResult>;
export type ShopDrawingRejectionPenaltyCandidate = {
  source_ref: { recordType: "site-contractor-drawing-review"; recordId: string; businessVersion: number };
  drawing_ref: { recordType: "shop-drawing"; recordId: string; businessVersion: number };
  rejection_number: number;
  decision: "rejected" | "revise-and-resubmit";
  reason: string;
  discipline: "Architectural" | "Structural" | "Mechanical" | "Electrical" | "Plumbing";
  drawing_number: string;
  title: string;
  series_revision: number;
  decided_at: string;
  history: Array<{
    source_ref: { recordType: "site-contractor-drawing-review"; recordId: string; businessVersion: number };
    drawing_ref: { recordType: "shop-drawing"; recordId: string; businessVersion: number };
    rejection_number: number;
    decision: "rejected" | "revise-and-resubmit";
    reason: string;
    decided_at: string;
  }>;
  status: "source-only-no-penalty-event";
  issued_penalty_rules_ref: { recordType: "penalty-rules"; recordId: string; businessVersion: number; fileVersionId: string } | null;
};
export function loadShopDrawingRejectionCandidates(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestShopDrawingRejectionCandidates: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: "ready"; items: ShopDrawingRejectionPenaltyCandidate[] } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export type MilestoneDateVarianceSource = {
  source_event_id: string;
  programme_ref: { recordType: "contract-programme"; recordId: string; businessVersion: number };
  report_ref: { recordType: "contract-weekly-progress-report"; recordId: string; businessVersion: number };
  activity_id: string;
  milestone_ref: string;
  planned_end: string;
  reported_actual_end: string;
  week_ending: string;
  correction_of_report_id: string | null;
  recorded_at: string;
  status: "source-only-no-penalty-event";
};
export function loadMilestoneDateVarianceSources(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestMilestoneDateVarianceSources: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page?: number,
): Promise<
  | { status: "ready"; items: MilestoneDateVarianceSource[]; page: number; hasMore: boolean }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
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
  sourceFileVersionId: string;
  submittedAt: string;
  designRevisionRef: SiteContractorDrawingRef & { recordType: "design-drawing-revision" };
};
export type SiteContractorDrawingDispute = {
  disputeRef: SiteContractorDrawingRef & { recordType: "site-contractor-drawing-dispute"; businessVersion: 1 };
  drawingRef: SiteContractorDrawingRef & { recordType: "shop-drawing" };
  reviewRef: SiteContractorDrawingRef & { recordType: "site-contractor-drawing-review"; businessVersion: 1 };
  decision: "rejected" | "revise-and-resubmit";
  discipline: SiteContractorDrawingDiscipline;
  drawingNumber: string;
  title: string;
  reason: string;
  evidenceFileVersionIds: string[];
  status: "submitted";
  submittedAt: string;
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
  { status: "ready"; items: SiteContractorDrawing[]; submittedDisputes: SiteContractorDrawingDispute[] } | { status: "unauthenticated" | "inaccessible" | "unavailable" }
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
export type SiteSystemOutageEvidenceUploadResult =
  | { status: "uploaded"; fileVersionId: string }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" };
export type SiteSystemOutageVerificationResult =
  | { status: "verified" }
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
  evidenceFileVersionId: string;
  reviewRef: SiteContractorDrawingParentReviewRef;
  disputeRef: (SiteRef & { recordType: "site-contractor-drawing-dispute" }) | null;
  disputeStatus: "submitted" | null;
  disputeSubmittedAt: string | null;
  decision: Exclude<SiteContractorDrawingDecision, "approved-for-field">;
  reason: string;
  discipline: SiteContractorDrawingDiscipline;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
  rejectionNumber: number;
  warningIssued: boolean;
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
export function submitSiteContractorDrawingDispute(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingDispute: (accessToken: string, input: { contractId: string; reviewId: string; commandId: string; reason: string; evidenceFileVersionIds: string[] }) => Promise<Response>;
  },
  input: { contractId: string; reviewId: string; commandId: string; reason: string; evidenceFileVersionIds: string[] },
): Promise<{ status: "submitted" | "unauthenticated" | "denied" | "inaccessible" | "conflict" | "invalid" | "unavailable" }>;
export type SiteContractorDrawingEscalation = {
  drawingRef: SiteContractorDrawingRef & { recordType: "shop-drawing" };
  reviewRef: SiteContractorDrawingParentReviewRef;
  decision: "rejected" | "revise-and-resubmit";
  reason: string;
  discipline: SiteContractorDrawingDiscipline;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
  rejectionNumber: number;
  warningIssued: boolean;
  decidedAt: string;
  history: SiteContractorDrawingHistoryItem[];
};
export function loadSiteContractorDrawingEscalations(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingEscalations: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  { status: "ready"; items: SiteContractorDrawingEscalation[] } | { status: "unauthenticated" | "inaccessible" | "unavailable" }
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
export function uploadSiteSystemOutageEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteSystemOutageEvidence: (
      accessToken: string,
      input: { contractId: string; outageId: string; commandId: string; file: File },
    ) => Promise<Response>;
  },
  input: { contractId: string; outageId: string; commandId: string; file: File },
): Promise<SiteSystemOutageEvidenceUploadResult>;
export function verifySiteSystemOutage(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteSystemOutageVerification: (
      accessToken: string,
      input: {
        contractId: string;
        outageId: string;
        commandId: string;
        startAt: string;
        endAt: string;
        evidenceFileVersionId: string;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    outageId: string;
    commandId: string;
    startAt: string;
    endAt: string;
    evidenceFileVersionId: string;
  },
): Promise<SiteSystemOutageVerificationResult>;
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
export function loadScopedSiteRfi(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestScopedSiteRfi: (accessToken: string, input: { projectId: string; contractId: string; rfiId: string }) => Promise<Response>;
  },
  input: { projectId: string; contractId: string; rfiId: string },
): Promise<{ status: string; rfi?: { id: string; businessVersion: number; scope: { projectId: string; contractId: string }; state: string; questionAttachments: SiteRfiAttachment[]; answerAttachments: SiteRfiAttachment[] } }>;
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
export type PaymentIpcClaimDraft = {
  draftId: string;
  workItemId: string;
  businessVersion: number;
  state: "active" | "discarded";
  lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[];
  recordedAt: string;
};
export function loadPaymentIpcClaimDrafts(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcClaimDrafts: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: PaymentIpcClaimDraft[] }>;
export function savePaymentIpcClaimDraft(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSavePaymentIpcClaimDraft: (accessToken: string, input: { contractId: string; workItemId: string; commandId: string; expectedVersion: number; lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[] }) => Promise<Response>;
  },
  input: { contractId: string; workItemId: string; commandId: string; expectedVersion: number; lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[] },
): Promise<{ status: string; draft?: PaymentIpcClaimDraft }>;
export function discardPaymentIpcClaimDraft(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestDiscardPaymentIpcClaimDraft: (accessToken: string, input: { contractId: string; workItemId: string; commandId: string; expectedVersion: number }) => Promise<Response>;
  },
  input: { contractId: string; workItemId: string; commandId: string; expectedVersion: number },
): Promise<{ status: string; draft?: PaymentIpcClaimDraft }>;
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
  revisionContext: null | {
    previousClaimId: string;
    previousBusinessVersion: number;
    returnComments: string;
    returnedAt: string;
  };
  lines: {
    claimLineId: string;
    workItemId: string;
    acceptedQuantityRef: { recordId: string; businessVersion: number };
    acceptedQuantity: string;
    unit: string;
    submittedQuantity: string;
    maximumSupportedQuantity: string;
    previouslyQsCertifiedQuantity: string;
    evidenceFileVersionIds: string[];
    contractBaseline: null | {
      itemCode: string;
      description: string;
      discipline: string;
      contractedQuantity: string | null;
      unit: string | null;
      termsFileVersionId: string;
    };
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
export function recordPaymentIpcQuantityDispute(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcQuantityDispute: (accessToken: string, input: Record<string, unknown>) => Promise<Response>;
  },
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
): Promise<{ status: string; data?: Record<string, unknown> }>;
export function loadOwnerIpcQuantityDisputes(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestOwnerIpcQuantityDisputes: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: { disputeId: string; claimRef: { recordId: string; businessVersion: number }; claimLineId: string; originalClaimedQuantity: string; qsQuantity: string; qsReductionReason: string; contractorEvidenceFileVersionIds: string[]; qsEvidenceFileVersionIds: string[]; contractorActorId: string; submittedAt: string; qsActorId: string; qsDecidedAt: string; reDecision: unknown; reEvidenceFileVersionIds: string[]; escalatedBy: string; escalatedAt: string; status: string; canResolve: boolean; ownerDecision: unknown }[] }>;
export function loadActorIpcQuantityDisputes(sessionHandle: string | null | undefined, dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestActorIpcQuantityDisputes: (accessToken: string, contractId: string, audience: string) => Promise<Response> }, contractId: string, audience: "contractor" | "re"): Promise<{ status: string; options?: object[]; items?: object[] }>;
export type PendingReIpcClaim = {
  claimId: string;
  businessVersion: number;
  concurrencyVersion: number;
  submittedAt: string;
  submittedQuantity: string;
  certifiedQuantity: string;
  qsCertifiedAt: string;
  lines: {
    claimLineId: string;
    workItemId: string;
    acceptedQuantityRef: { recordId: string; businessVersion: number };
    acceptedQuantity: string;
    unit: string;
    submittedQuantity: string;
    qsLineDecision: QsLineAssessment | null;
    conditions: { description: string; responsibleCompanyId: string; status: "open" }[];
    qsEvidenceFileVersionIds: string[];
  }[];
};
export type QsLineAssessment = { certifiedQuantity: string; measuredQuantity: string | null; reductionReason: string | null };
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
export type PendingOwnerIpcClaim = Omit<PendingReIpcClaim, "lines"> & {
  reCertifiedAt: string;
  lines: (PendingReIpcClaim["lines"][number] & {
    claimLineId: string;
    remainingClaimableQuantity: string;
    qsLineDecision: QsLineAssessment | null;
  })[];
};
export function loadPendingOwnerIpcClaims(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPendingOwnerIpcClaims: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: PendingOwnerIpcClaim[] }>;
export type OwnerIpcDisputeRef = { recordType: "ipc-version"; recordId: string; businessVersion: number };
export type PendingOwnerIpcDispute = {
  disputeId: string;
  claimRef: OwnerIpcDisputeRef;
  qsDecisionId: string;
  reCertificationId: string;
  ownerReason: string;
  ownerActorId: string;
  disputedAt: string;
  certifiedQuantity: string;
  reCertifiedAt: string;
};
export type OwnerIpcDisputeHistoryItem = Omit<PendingOwnerIpcDispute, "certifiedQuantity" | "reCertifiedAt"> & {
  reResponse: { reason: string; actorId: string; respondedAt: string } | null;
};
export function loadPendingOwnerIpcDisputes(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPendingOwnerIpcDisputes: (accessToken: string, contractId: string, cursor: string | null) => Promise<Response>;
  },
  contractId: string,
  cursor?: string | null,
): Promise<{ status: string; items?: PendingOwnerIpcDispute[]; nextCursor?: string | null }>;
export function loadOwnerIpcDisputeHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestOwnerIpcDisputeHistory: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: OwnerIpcDisputeHistoryItem[] }>;
export type PaymentIpcStatusHistoryItem = {
  instructionRef: { recordId: string; businessVersion: number };
  ipcVersionRef: { recordId: string; businessVersion: number };
  qsDecisionRef: { recordId: string; businessVersion: number };
  reCertificationRef: { recordId: string; businessVersion: number };
  issuedAt: string;
  status: "OwnerApproved";
  paymentStatus: "Unpaid" | "PartiallyPaid" | "Paid" | "Unavailable";
  paymentAvailability: { status: "Available" } | { status: "Unavailable"; missingSource: string };
};
export type IpcPaymentPosition = {
  ipcVersionRef: { recordId: string; businessVersion: number };
  recordVersion: number;
  ownerInstructionRef: { recordId: string; businessVersion: number } | null;
  status: "OwnerApproved" | "PartiallyPaid" | "Paid";
  paymentStatus: "Unpaid" | "PartiallyPaid" | "Paid";
  paymentAvailability: { status: "Available" } | { status: "Unavailable"; missingSource: string };
  approvedPayableMinor: number | null;
  approvedPayableEvidenceFileVersionId: string | null;
  currency: string | null;
  verifiedPaidMinor: number;
  balanceDueMinor: number | null;
  dueClockOrigin: string | null;
  dueDate: null;
  canVerifyInstallment: boolean;
  installments: Array<{
    installmentRef: { recordId: string; businessVersion: number };
    verifiedTransferId: string;
    eventId: string;
    transferReference: string;
    amountMinor: number;
    currency: string;
    transferredAt: string;
    verifiedAt: string;
    evidenceFileVersionIds: string[];
    receiptReceivedAt: string | null;
    canConfirmReceipt: boolean;
  }>;
};
export function loadIpcPaymentPosition(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestIpcPaymentPosition: (accessToken: string, contractId: string, ipcVersionId: string) => Promise<Response>;
  },
  contractId: string,
  ipcVersionId: string,
): Promise<{ status: string; position?: IpcPaymentPosition }>;
export function confirmIpcPaymentReceipt(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestIpcPaymentReceipt: (accessToken: string, input: { ipcVersionId: string; commandId: string; paymentEventId: string; businessVersion: number; expectedConcurrencyVersion: number; retryKey: string }) => Promise<Response>;
  },
  input: { ipcVersionId: string; commandId: string; paymentEventId: string; businessVersion: number; expectedConcurrencyVersion: number; retryKey: string },
): Promise<{ status: string; receipt?: Record<string, unknown> }>;
export function loadPaymentIpcStatusHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcStatusHistory: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<{ status: string; items?: PaymentIpcStatusHistoryItem[] }>;
export type ContractorIpcClaimHistoryItem = {
  claimRef: { recordId: string; businessVersion: number };
  contractBusinessVersion: number;
  state: "submitted";
  stage: "submitted" | "qs-certified" | "returned-to-qs" | "re-certified" | "owner-instructed";
  submittedAt: string;
  submittedQuantity: string;
  qsDecision: ({ recordId: string; businessVersion: number; certifiedQuantity: string; decidedAt: string; lines: { claimLineId: string; unit: string; claimedQuantity: string; certifiedQuantity: string; measuredQuantity: string | null; reductionReason: string | null }[] } | null);
  reCertification: ({ recordId: string; businessVersion: number; certifiedAt: string } | null);
  reReturn: ({ recordId: string; businessVersion: number; comments: string; returnedAt: string } | null);
  revisionOf: ({ recordId: string; businessVersion: number } | null);
  supersededBy: ({ recordId: string; businessVersion: number } | null);
  ownerInstruction: ({ recordId: string; businessVersion: number; issuedAt: string } | null);
};
export function loadContractorIpcClaimHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestContractorIpcClaimHistory: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page?: number,
): Promise<{ status: string; items?: ContractorIpcClaimHistoryItem[]; page?: number; pageSize?: number; hasNext?: boolean; hasPrevious?: boolean }>;
export type PaymentIpcQsDecisionHistoryItem = {
  decisionRef: { recordId: string; businessVersion: number };
  claimRef: { recordId: string; businessVersion: number };
  contractRef: { recordId: string; businessVersion: number };
  projectId: string;
  claimBusinessVersion: number;
  status: "qs-certified";
  certifiedQuantity: string;
  reductionReason: string | null;
  recordedAt: string;
  lines: {
    claimLineId: string;
    workItemId: string;
    acceptedQuantityRef: { recordId: string; businessVersion: number };
    acceptedQuantity: string;
    submittedQuantity: string;
    measuredQuantity: string | null;
    certifiedQuantity: string | null;
    reductionReason: string | null;
    unit: string;
  }[];
};
export function loadPaymentIpcQsDecisionHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcQsDecisionHistory: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page: number,
): Promise<{ status: string; items?: PaymentIpcQsDecisionHistoryItem[]; page?: number; pageSize?: number; hasNext?: boolean; hasPrevious?: boolean }>;
export type PaymentIpcReCertificationHistoryItem = {
  certificationRef: { recordId: string; businessVersion: number };
  claimRef: { recordId: string; businessVersion: number };
  claimBusinessVersion: number;
  contractRef: { recordId: string; businessVersion: number };
  projectId: string;
  qsDecisionRef: { recordId: string; businessVersion: number };
  state: "re-certified";
  certifiedQuantity: string;
  clockStartedAt: string;
  paymentAvailability: { status: "Unavailable"; missingSource: string };
};
export function loadPaymentIpcReCertificationHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcReCertificationHistory: (accessToken: string, contractId: string, page: number) => Promise<Response>;
  },
  contractId: string,
  page: number,
): Promise<{ status: string; items?: PaymentIpcReCertificationHistoryItem[]; page?: number; pageSize?: number; hasNext?: boolean; hasPrevious?: boolean }>;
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
export function returnPaymentIpcClaimToQs(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcReturnToQs: (accessToken: string, input: {
      contractId: string; claimId: string; commandId: string; expectedBusinessVersion: number;
      expectedConcurrencyVersion: number; comments: string;
    }) => Promise<Response>;
  },
  input: {
    contractId: string; claimId: string; commandId: string; expectedBusinessVersion: number;
    expectedConcurrencyVersion: number; comments: string;
  },
): Promise<{ status: string; returnRecord?: { reference: { recordId: string; businessVersion: number }; target: { recordId: string; businessVersion: number }; qsDecisionId: string; comments: string; returnedAt: string } }>;
export function approvePaymentIpcClaimAsOwner(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcOwnerApproval: (accessToken: string, input: {
      contractId: string;
      claimId: string;
      commandId: string;
      expectedBusinessVersion: number;
      expectedConcurrencyVersion: number;
      retryKey: string;
      approvedPayableMinor?: number;
      approvedPayableCurrency?: string;
      approvedPayableEvidenceFileVersionId?: string;
    }) => Promise<Response>;
  },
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
): Promise<{ status: string; instruction?: unknown }>;
export function uploadIpcPaymentEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestUploadIpcPaymentEvidence: (accessToken: string, input: { kind: "approved-payable" | "payment-transfer"; contractId: string; ipcVersionId: string; businessVersion: number; expectedConcurrencyVersion: number; commandId: string; file: File }) => Promise<Response>;
  },
  input: { kind: "approved-payable" | "payment-transfer"; contractId: string; ipcVersionId: string; businessVersion: number; expectedConcurrencyVersion: number; commandId: string; file: File },
): Promise<{ status: string; fileVersionId?: string }>;
export function recordIpcPaymentInstallment(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestRecordIpcPaymentInstallment: (accessToken: string, input: { contractId: string; ipcVersionId: string; commandId: string; businessVersion: number; expectedConcurrencyVersion: number; retryKey: string; transferReference: string; verifiedTransferId: string; amountMinor: number; currency: string; transferredAt: string; evidenceFileVersionIds: string[] }) => Promise<Response>;
  },
  input: { contractId: string; ipcVersionId: string; commandId: string; businessVersion: number; expectedConcurrencyVersion: number; retryKey: string; transferReference: string; verifiedTransferId: string; amountMinor: number; currency: string; transferredAt: string; evidenceFileVersionIds: string[] },
): Promise<{ status: string; installment?: Record<string, unknown> }>;
export function recordPaymentIpcOwnerDispute(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcOwnerDispute: (accessToken: string, input: { contractId: string; claimId: string; commandId: string; expectedBusinessVersion: number; expectedConcurrencyVersion: number; reason: string }) => Promise<Response>;
  },
  input: { contractId: string; claimId: string; commandId: string; expectedBusinessVersion: number; expectedConcurrencyVersion: number; reason: string },
): Promise<{ status: string; dispute?: unknown }>;
export function recordPaymentIpcOwnerDisputeReReview(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestPaymentIpcOwnerDisputeReReview: (accessToken: string, input: { contractId: string; disputeId: string; commandId: string; expectedBusinessVersion: number; expectedConcurrencyVersion: number; responseReason: string }) => Promise<Response>;
  },
  input: { contractId: string; disputeId: string; commandId: string; expectedBusinessVersion: number; expectedConcurrencyVersion: number; responseReason: string },
): Promise<{ status: string; response?: unknown }>;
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
export function downloadSiteContractorDrawingEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingEvidence: (token: string, contractId: string, reviewId: string, fileVersionId: string) => Promise<Response>;
  },
  contractId: string,
  reviewId: string,
  fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadSiteContractorDrawingDisputeEvidence(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingDisputeEvidence: (accessToken: string, contractId: string, disputeId: string, fileVersionId: string) => Promise<Response>;
  },
  contractId: string,
  disputeId: string,
  fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadSiteContractorDrawingSubmission(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteContractorDrawingSubmission: (token: string, contractId: string, drawingId: string, fileVersionId: string) => Promise<Response>;
  },
  contractId: string,
  drawingId: string,
  fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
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
  originalDeadlineAt: string;
  deadlineAt: string;
  canChangeDeadline: boolean;
  deadlineRevisions: Array<{
    ref: { recordId: string; businessVersion: number };
    previousDeadlineAt: string;
    revisedDeadlineAt: string;
    reason: string;
    authorityRole: "owner-administrator" | "owner-ceo" | "owner-project-manager" | "execution-resident-engineer";
    decidedByAccountId: string;
    decidedAt: string;
  }>;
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
    requestSiteNcrs: (accessToken: string, contractId: string, cursor: string | null) => Promise<Response>;
  },
  contractId: string,
  cursor?: string | null,
): Promise<{ status: string; items?: SiteNcrItem[]; nextCursor?: string | null }>;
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
export function changeManualSiteNcrDeadline(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestChangeManualSiteNcrDeadline: (accessToken: string, input: {
      contractId: string;
      ncrId: string;
      commandId: string;
      businessVersion: number;
      revisionId: string;
      deadlineAt: string;
      reason: string;
    }) => Promise<Response>;
  },
  input: {
    contractId: string;
    ncrId: string;
    commandId: string;
    businessVersion: number;
    revisionId: string;
    deadlineAt: string;
    reason: string;
  },
): Promise<{ status: string; revisionId?: string }>;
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
        draftId?: string;
        draftBusinessVersion?: number;
        revisesClaimId?: string;
        expectedRevisionBusinessVersion?: number;
        lines: { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string }[];
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    commandId: string;
    draftId?: string;
    draftBusinessVersion?: number;
    revisesClaimId?: string;
    expectedRevisionBusinessVersion?: number;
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
        lineDecisions?: { claimLineId: string; certifiedQuantity: string; measuredQuantity?: string | null; reductionReason: string | null; evidenceFileVersionIds: string[] }[];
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
    lineDecisions?: { claimLineId: string; certifiedQuantity: string; measuredQuantity?: string | null; reductionReason: string | null; evidenceFileVersionIds: string[] }[];
  },
): Promise<{ status: string; decision?: { certifiedQuantity: string; reductionReason: string | null } }>;
export type SiteInspection = {
  ref: { recordId: string; businessVersion: number };
  inspectionNumber: number | null;
  scope: { projectId: string; contractId: string };
  workItemId: string;
  locationGrid: string;
  inspectionWindow: null | { startDate: string; endDate: string };
  activity: string;
  inspectionType: string;
  discipline: string;
  state: "submitted" | "claimed" | "accepted" | "correction-required" | "rejected";
  submittedAt: string;
  dueAt: string | null;
  originalDueAt?: string | null;
  adjustedDueAt?: string | null;
  drawingRef: { recordId: string; businessVersion: number };
  linkedNcrRef?: { recordId: string; businessVersion: number };
  linkedRfiAnswerRef?: { recordId: string; businessVersion: number };
  evidenceFileVersionIds: string[];
  correctionHistory: {
    ref: { recordId: string; businessVersion: number };
    inspectionNumber: number | null;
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
    responseHistory: {
      ref: { recordId: string; businessVersion: number };
      actionTaken: string;
      completedAt: string;
      submittedAt: string;
      evidenceFileVersionIds: string[];
    }[];
    decisionHistory: {
      ref: { recordId: string; businessVersion: number };
      responseRef: { recordId: string; businessVersion: number };
      decision: "further-instructions" | "closed";
      reason: string;
      furtherInstructions: string | null;
      decidedAt: string;
      evidenceFileVersionIds: string[];
      redoInspectionRef: null | { recordId: string; businessVersion: number };
    }[];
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
  | { status: "ready"; inspection: SiteInspection; serverTime?: string }
  | { status: "unauthenticated" | "inaccessible" | "unavailable" };
export type SiteGradeDisputeContext = {
  ref: { recordId: string; businessVersion: number };
  scope: { projectId: string; contractId: string };
  disputeRef: { recordId: string; businessVersion: number } | null;
  allowedActions: { submit: boolean; review: boolean; escalate: boolean; decide: boolean; release: boolean };
  dependentInspections: Array<{ ref: { recordId: string; businessVersion: number }; state: string }>;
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
export type SiteGradeDisputeActionHistory = {
  disputeRef: { recordId: string; businessVersion: number };
  inspectionRef: { recordId: string; businessVersion: number };
  originalGrade: "C" | "D";
  originalDecisionRef: { recordId: string; businessVersion: number };
  operativeDecisionRef: { recordType: "inspection-grade" | "site-grade-dispute-action"; recordId: string; businessVersion: number };
  items: Array<{
    ref: { recordId: string; businessVersion: number };
    action: "decision" | "escalate" | "release";
    decisionLevel: string | null;
    outcome: string | null;
    sequence: number;
    isFinal: boolean;
    sourceRef: { recordType: string; recordId: string; businessVersion: number };
    priorActionRef: { recordId: string; businessVersion: number } | null;
    dependentInspectionRef: { recordId: string; businessVersion: number } | null;
    reason: string;
    evidenceRefs: Array<{ fileVersionId: string }>;
    recordedAt: string;
  }>;
};
export type SiteGradeDisputeActionHistoryResult =
  | { status: "ready"; history: SiteGradeDisputeActionHistory }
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
export function loadSiteGradeDisputeActionHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestHistory: (
      accessToken: string,
      input: { projectId: string; contractId: string; disputeId: string },
    ) => Promise<Response>;
  },
  input: { projectId: string; contractId: string; disputeId: string },
): Promise<SiteGradeDisputeActionHistoryResult>;
export function recordSiteGradeDisputeAction(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestAction: (
      accessToken: string,
      input: {
        contractId: string;
        disputeId: string;
        action: "review" | "escalate" | "decide" | "release";
        commandId: string;
        payload: Record<string, unknown>;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    disputeId: string;
    action: "review" | "escalate" | "decide" | "release";
    commandId: string;
    payload: Record<string, unknown>;
  },
): Promise<{ status: string; result?: unknown }>;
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
export function reassignSiteInspection(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>;
    requestSiteReassign: (
      accessToken: string,
      input: {
        contractId: string;
        inspectionId: string;
        commandId: string;
        targetAccountId: string;
        recordVersion: number;
      },
    ) => Promise<Response>;
  },
  input: {
    contractId: string;
    inspectionId: string;
    commandId: string;
    targetAccountId: string;
    recordVersion: number;
  },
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
        inspectionWindow?: { startDate: string; endDate: string };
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
    inspectionWindow?: { startDate: string; endDate: string };
    ncrRef?: { id: string; businessVersion: number };
    rfiAnswerRef?: { id: string; businessVersion: number };
  },
): Promise<{ status: string; inspectionNumber?: number | null }>;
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
export function uploadPaymentIpcQuantityEvidence(
  sessionHandle: string | null | undefined,
  dependencies: { getSessionCredentials: (handle: string) => Promise<object | null>; refreshTokens: (token: string) => Promise<PassportTokens | null>; rotateSession: (handle: string, expected: string, tokens: PassportTokens) => Promise<boolean>; requestUploadPaymentIpcQuantityEvidence: (accessToken: string, input: Record<string, unknown>) => Promise<Response> },
  input: { kind: "qs" | "re"; contractId: string; targetId: string; lineId?: string; commandId: string; file: File },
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
export function downloadReQsDecisionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestReQsDecisionEvidence: (
      accessToken: string,
      contractId: string,
      claimId: string,
      lineId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  claimId: string,
  lineId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadOwnerQsDecisionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestOwnerQsDecisionEvidence: (
      accessToken: string,
      contractId: string,
      claimId: string,
      lineId: string,
      fileVersionId: string,
    ) => Promise<Response>;
  },
  contractId: string,
  claimId: string,
  lineId: string,
  fileVersionId: string,
): Promise<
  { status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function downloadIpcQuantityDisputeEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestIpcQuantityDisputeEvidence: (accessToken: string, contractId: string, audience: "re" | "owner", disputeId: string, source: "contractor" | "qs" | "re", fileVersionId: string) => Promise<Response>;
  },
  contractId: string, audience: "re" | "owner", disputeId: string,
  source: "contractor" | "qs" | "re", fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadContractorIpcDisputeOptionEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestContractorIpcDisputeOptionEvidence: (accessToken: string, contractId: string, claimId: string, lineId: string, source: "contractor" | "qs", fileVersionId: string) => Promise<Response>;
  },
  contractId: string, claimId: string, lineId: string, source: "contractor" | "qs", fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadQsClaimSourceEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestQsClaimSourceEvidence: (accessToken: string, contractId: string, claimId: string, lineId: string, fileVersionId: string) => Promise<Response>;
  },
  contractId: string, claimId: string, lineId: string, fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function downloadIpcPaymentEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestIpcPaymentEvidence: (accessToken: string, contractId: string, ipcVersionId: string, evidenceKind: "approved-payable" | "payment-transfer", fileVersionId: string, method: "GET" | "HEAD") => Promise<Response>;
  },
  contractId: string, ipcVersionId: string, evidenceKind: "approved-payable" | "payment-transfer", fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
export function headIpcPaymentEvidence(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestIpcPaymentEvidence: (accessToken: string, contractId: string, ipcVersionId: string, evidenceKind: "approved-payable" | "payment-transfer", fileVersionId: string, method: "GET" | "HEAD") => Promise<Response>;
  },
  contractId: string, ipcVersionId: string, evidenceKind: "approved-payable" | "payment-transfer", fileVersionId: string,
): Promise<{ status: "ready"; response: Response } | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }>;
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
export function loadMyDailyProgressReportDrafts(
  sessionHandle: string | null | undefined,
  dependencies: SiteMeetingDependencies & {
    requestMyDailyReportDrafts: (accessToken: string, contractId: string) => Promise<Response>;
  },
  contractId: string,
): Promise<
  | {
      status: "ready";
      items: {
        ref: { recordType: "daily-report"; recordId: string; businessVersion: number };
        reportDate: string;
        state: "draft";
        projectId: string;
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

export type VariationOrderDecision = {
  decisionRole: "re-scope" | "owner-value";
  decision: "approved" | "rejected";
  targetBusinessVersion: number;
  contractBusinessVersion: number;
  rationale: string;
  decidedAt: string;
};
export type VariationOrderVersion = {
  businessVersion: number;
  contractBusinessVersion: number;
  workItem: { id: string; sourceFileVersionId: string; itemCode: string };
  origin: string;
  reason: string;
  changedScope: string;
  estimatedValue: string;
  currency: string;
  timeImpact: string;
  evidenceFileVersionIds: string[];
  decisions: VariationOrderDecision[];
  state: "proposed" | "rejected" | "re-scope-approved" | "owner-value-approved" | "approvals-recorded-work-start-unverified";
  paymentEligibility: "unavailable-work-start-source-not-configured";
};
export function loadVariationOrderHistory(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<{ access_token: string; refresh_token: string; access_token_id: string; access_token_expires_at: string; refresh_token_expires_at: string | null; expires_in: number } | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expected: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestVariationOrderHistory: (accessToken: string, contractId: string) => Promise<Response>;
    now?: () => number;
  },
  contractId: string,
): Promise<
  | { status: "ready"; projectId: string; contractId: string; paymentEligibility: "unavailable-work-start-source-not-configured"; workItems: { id: string; itemCode: string; description: string }[]; items: { variationOrderId: string; contractBusinessVersion: number; currentBusinessVersion: number; state: VariationOrderVersion["state"]; versions: VariationOrderVersion[] }[] }
  | { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" }
>;
export function submitVariationOrderCommand(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<{ access_token: string; refresh_token: string; access_token_id: string; access_token_expires_at: string; refresh_token_expires_at: string | null; expires_in: number } | null>;
    refreshTokens: (token: string) => Promise<{ access_token: string; refresh_token: string; expires_in: number } | null>;
    rotateSession: (handle: string, expected: string, tokens: { access_token: string; refresh_token: string; expires_in: number }) => Promise<boolean>;
    requestVariationOrderCommand: (accessToken: string, input: { action: "raise" | "revise" | "re-scope" | "owner-value"; contractId: string; variationOrderId?: string; commandId: string; command: Record<string, unknown> }) => Promise<Response>;
    now?: () => number;
  },
  input: { action: "raise" | "revise" | "re-scope" | "owner-value"; contractId: string; variationOrderId?: string; commandId: string; command: Record<string, unknown> },
): Promise<
  | { status: "committed" | "replayed"; data: { outcome: "committed" | "historical-result"; state: string; reference: { recordType: "variation-order" | "variation-order-decision"; recordId: string; businessVersion: number }; eventId: string } }
  | { status: "invalid" | "unauthenticated" | "denied" | "inaccessible" | "conflict" | "unavailable" }
>;

export type SessionRequestResult =
  | { status: "unauthenticated" }
  | { status: "unavailable" }
  | { status: "response"; response: Response };

export function requestWithCurrentSession(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<object | null>;
    rotateSession: (handle: string, expected: string, tokens: never) => Promise<boolean>;
    now?: () => number;
  },
  request: (accessToken: string) => Promise<Response>,
): Promise<SessionRequestResult>;


export function changeScopedAccessGrantDisciplines(
  sessionHandle: string | null | undefined,
  dependencies: {
    getSessionCredentials: (handle: string) => Promise<object | null>;
    refreshTokens: (token: string) => Promise<PassportTokens | null>;
    rotateSession: (handle: string, expectedRefreshToken: string, tokens: PassportTokens) => Promise<boolean>;
    requestChangeDisciplines: (accessToken: string, command: object) => Promise<Response>;
    now?: () => number;
  },
  input: { grantId: string; expectedRecordVersion: number; disciplines: string[]; reason: string },
): Promise<{ status: "changed"; grantId: string; recordVersion: number } | { status: "unauthenticated" | "denied" | "invalid" | "unavailable" }>;
