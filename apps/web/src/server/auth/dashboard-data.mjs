import { paymentStepNoticeTarget } from "../../lib/notifications/payment-step-notices.mjs";
import { parseSiteNotificationInbox } from "../../lib/site-notification-inbox.mjs";
import { parseProjectReach } from "../../navigation/sidebar/project-reach.mjs";
import { hasValidSiteQualitySeverityLabelLength } from "../../lib/site-quality-label-length.mjs";

const TOKEN_EXPIRY_SKEW_MS = 30_000;
const CONTRACT_STATES = ["Draft", "Active"];
const CONTRACT_PROGRAMME_STATUSES = ["PendingApproval", "BaselineLocked"];
const CONTRACT_SITE_ACTIVATIONS = ["Locked", "Available"];

function accessTokenIsFresh(session, now) {
  if (typeof session?.access_token !== "string" || session.access_token.length === 0) return false;
  if (typeof session.access_token_expires_at !== "string") return false;
  const expiresAt = Date.parse(session.access_token_expires_at);
  return Number.isFinite(expiresAt) && expiresAt > now + TOKEN_EXPIRY_SKEW_MS;
}

function isUniqueUuidList(value, maximum = 20) {
  return Array.isArray(value) && value.length <= maximum && value.every((id) => typeof id === "string" && UUID_PATTERN.test(id)) && new Set(value).size === value.length;
}

async function currentCredentials(handle, dependencies) {
  return dependencies.getSessionCredentials(handle);
}

async function refreshCredentials(handle, session, dependencies) {
  if (typeof session?.refresh_token !== "string" || session.refresh_token.length === 0) return null;

  let tokens = null;
  try {
    tokens = await dependencies.refreshTokens(session.refresh_token);
  } catch {
    tokens = null;
  }

  if (
    tokens &&
    typeof tokens.access_token === "string" &&
    tokens.access_token.length > 0 &&
    typeof tokens.refresh_token === "string" &&
    tokens.refresh_token.length > 0 &&
    Number.isFinite(tokens.expires_in) &&
    tokens.expires_in > 0
  ) {
    let rotated = false;
    try {
      rotated = await dependencies.rotateSession(handle, session.refresh_token, tokens);
    } catch {
      rotated = false;
    }

    if (rotated) {
      return {
        ...session,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        access_token_expires_at: new Date(dependencies.now() + tokens.expires_in * 1000).toISOString(),
      };
    }
  }

  // Another dashboard request may have rotated this refresh token first.
  try {
    const latest = await currentCredentials(handle, dependencies);
    return accessTokenIsFresh(latest, dependencies.now()) ? latest : null;
  } catch {
    return null;
  }
}

function parseProjectResponse(body) {
  if (
    !body ||
    typeof body !== "object" ||
    !Array.isArray(body.data) ||
    !body.page ||
    typeof body.page !== "object" ||
    !(
      body.page.next_cursor === null ||
      (typeof body.page.next_cursor === "string" &&
        body.page.next_cursor.length <= 512 &&
        /^c1_[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(body.page.next_cursor))
    )
  ) {
    return null;
  }

  const projects = [];
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id) ||
      typeof item.label !== "string" ||
      item.label.trim().length === 0 ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1
    ) {
      return null;
    }
    // How the person reaches it: project-wide, or only through one contract or tender (owner decision 2026-12-09).
    const reach = parseProjectReach(item.reach);
    if (reach === null) return null;
    projects.push({ id: item.id, label: item.label, recordVersion: item.record_version, reach });
  }

  return { projects, nextCursor: body.page.next_cursor };
}

function parseCurrentCustomerResponse(body) {
  const item = body?.data;
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.id !== "string" ||
    !UUID_PATTERN.test(item.id) ||
    typeof item.label !== "string" ||
    item.label.trim().length === 0 ||
    typeof item.company_id !== "string" ||
    !UUID_PATTERN.test(item.company_id) ||
    !Array.isArray(item.company_types) ||
    item.company_types.length === 0 ||
    item.company_types.some((type) => !["Owner", "Client", "Consultant", "Contractor", "Platform"].includes(type)) ||
    !Number.isSafeInteger(item.record_version) ||
    item.record_version < 1
  ) {
    return null;
  }

  return {
    id: item.id,
    label: item.label.trim(),
    companyId: item.company_id,
    companyTypes: [...new Set(item.company_types)],
    recordVersion: item.record_version,
  };
}

function isCurrentGrantScope(scope) {
  if (
    !hasExactKeys(scope, ["kind", "companyId", "projectId", "tenderId", "contractId"]) ||
    ["companyId", "projectId", "tenderId", "contractId"].some(
      (key) => scope[key] !== null && (typeof scope[key] !== "string" || !UUID_PATTERN.test(scope[key])),
    )
  ) {
    return false;
  }

  switch (scope.kind) {
    case "company":
      return scope.companyId !== null && scope.projectId === null && scope.tenderId === null && scope.contractId === null;
    case "project":
      return scope.companyId === null && scope.projectId !== null && scope.tenderId === null && scope.contractId === null;
    case "tender":
      return scope.companyId === null && scope.projectId !== null && scope.tenderId !== null && scope.contractId === null;
    case "contract":
      return scope.companyId === null && scope.projectId !== null && scope.tenderId === null && scope.contractId !== null;
    default:
      return false;
  }
}

function parseCurrentAccessGrant(item) {
  const scope = item?.scope;
  const validObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const effectiveFrom = typeof item?.effectiveFrom === "string" ? Date.parse(item.effectiveFrom) : Number.NaN;
  const effectiveUntil = typeof item?.effectiveUntil === "string" ? Date.parse(item.effectiveUntil) : Number.NaN;
  if (
    !hasExactKeys(item, ["grantId", "roleId", "permissionIds", "scope", "context", "restrictions", "effectiveFrom", "effectiveUntil", "recordVersion"]) ||
    !UUID_PATTERN.test(item.grantId) ||
    typeof item.roleId !== "string" || item.roleId.trim() === "" ||
    !Array.isArray(item.permissionIds) || item.permissionIds.length === 0 ||
    item.permissionIds.some((permission) => typeof permission !== "string" || permission.trim() === "") ||
    new Set(item.permissionIds).size !== item.permissionIds.length ||
    !isCurrentGrantScope(scope) ||
    !validObject(item.context) || !validObject(item.restrictions) ||
    !Number.isFinite(effectiveFrom) || !Number.isFinite(effectiveUntil) || effectiveFrom >= effectiveUntil ||
    !Number.isSafeInteger(item.recordVersion) || item.recordVersion < 1
  ) return null;

  return {
    grantId: item.grantId,
    roleId: item.roleId,
    permissionIds: [...item.permissionIds],
    scope: { ...scope },
    context: { ...item.context },
    restrictions: { ...item.restrictions },
    effectiveFrom: item.effectiveFrom,
    effectiveUntil: item.effectiveUntil,
    recordVersion: item.recordVersion,
  };
}

function parseCurrentAccessGrantsResponse(body) {
  const items = body?.data?.items;
  if (!Array.isArray(items)) return null;
  const grants = items.map(parseCurrentAccessGrant);
  return grants.some((grant) => grant === null) ? null : grants;
}

function parseCompanySubscriptionResponse(body) {
  const item = body?.data;
  const plan = item?.accepted_plan;
  const period = item?.current_period;
  const mutationAccess = item?.mutation_access;
  const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
  const validRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const validEntitlementValue = (value) => {
    if (typeof value === "number") return Number.isFinite(value);
    if (Array.isArray(value)) return value.every(validEntitlementValue);
    if (validRecord(value)) return Object.values(value).every(validEntitlementValue);
    return value === null || typeof value === "string" || typeof value === "boolean";
  };
  const mutationAccessAllowed = mutationAccess && ["active", "grace"].includes(mutationAccess.status);
  const validMutationAccess =
    validRecord(mutationAccess) &&
    ["unentitled", "not-started", "active", "grace", "expired"].includes(mutationAccess.status) &&
    typeof mutationAccess.allows_contract_site_mutation === "boolean" &&
    mutationAccess.allows_contract_site_mutation === mutationAccessAllowed &&
    (mutationAccessAllowed
      ? validDateTime(mutationAccess.access_until)
      : mutationAccess.access_until === null);
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.subscription_id !== "string" ||
    !UUID_PATTERN.test(item.subscription_id) ||
    !["draft", "pending", "active", "expired", "cancelled"].includes(item.state) ||
    !validMutationAccess ||
    !plan ||
    typeof plan !== "object" ||
    typeof plan.id !== "string" ||
    !UUID_PATTERN.test(plan.id) ||
    typeof plan.code !== "string" ||
    plan.code.trim().length === 0 ||
    !Number.isSafeInteger(plan.version) ||
    plan.version < 1 ||
    !Number.isSafeInteger(plan.amount_minor) ||
    plan.amount_minor < 0 ||
    typeof plan.currency !== "string" ||
    !/^[A-Z]{3}$/.test(plan.currency) ||
    !Number.isSafeInteger(plan.interval_count) ||
    plan.interval_count < 1 ||
    typeof plan.interval_unit !== "string" ||
    plan.interval_unit.trim().length === 0 ||
    !validRecord(plan.entitlements) ||
    !validEntitlementValue(plan.entitlements) ||
    !validDateTime(plan.accepted_at) ||
    !(
      period === null ||
      (period &&
        typeof period === "object" &&
        typeof period.id === "string" &&
        UUID_PATTERN.test(period.id) &&
        ["pending", "verified", "expired", "cancelled"].includes(period.state) &&
        validDateTime(period.starts_at) &&
        validDateTime(period.ends_at) &&
        Date.parse(period.starts_at) < Date.parse(period.ends_at))
    )
  )
    return null;

  return {
    subscriptionId: item.subscription_id,
    state: item.state,
    mutationAccess: {
      status: item.mutation_access.status,
      allowsContractSiteMutation: item.mutation_access.allows_contract_site_mutation,
      accessUntil: item.mutation_access.access_until,
    },
    acceptedPlan: {
      id: plan.id,
      code: plan.code.trim(),
      version: plan.version,
      amountMinor: plan.amount_minor,
      currency: plan.currency,
      intervalCount: plan.interval_count,
      intervalUnit: plan.interval_unit,
      entitlements: plan.entitlements,
      acceptedAt: plan.accepted_at,
    },
    currentPeriod:
      period === null
        ? null
        : {
            id: period.id,
            state: period.state,
            startsAt: period.starts_at,
            endsAt: period.ends_at,
          },
  };
}

function parseTenderPrequalificationResponse(body, tenderId) {
  const item = body?.data;
  const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
  if (
    !item ||
    typeof item !== "object" ||
    item.tender_id !== tenderId ||
    !UUID_PATTERN.test(item.project_id ?? "") ||
    typeof item.registration_id !== "string" ||
    !UUID_PATTERN.test(item.registration_id) ||
    item.registration_state !== "registered" ||
    !Number.isSafeInteger(item.package_business_version) ||
    item.package_business_version < 1 ||
    typeof item.requirements_version_id !== "string" ||
    !UUID_PATTERN.test(item.requirements_version_id) ||
    !Number.isSafeInteger(item.registration_business_version) ||
    item.registration_business_version < 1 ||
    !Number.isSafeInteger(item.registration_record_version) ||
    item.registration_record_version < 1 ||
    !validDateTime(item.server_time) ||
    !item.deadlines ||
    !validDateTime(item.deadlines.initial) ||
    !validDateTime(item.deadlines.resubmission) ||
    !validDateTime(item.deadlines.bid) ||
    !["not_allowed", "after_fail_until_deadline"].includes(item.resubmission_rule) ||
    !Array.isArray(item.required_evidence) ||
    item.required_evidence.length < 1 ||
    item.required_evidence.length > 20 ||
    !Array.isArray(item.evidence_versions) ||
    !Array.isArray(item.attempts) ||
    item.attempts.length > 2
  ) {
    return null;
  }

  const requiredEvidence = [];
  for (const requirement of item.required_evidence) {
    if (
      !requirement ||
      typeof requirement.evidence_kind !== "string" ||
      requirement.evidence_kind.length === 0 ||
      typeof requirement.expiry_required !== "boolean" ||
      !Array.isArray(requirement.accepted_media_types) ||
      requirement.accepted_media_types.length === 0 ||
      requirement.accepted_media_types.some((type) => typeof type !== "string" || type.length === 0)
    )
      return null;
    requiredEvidence.push({
      evidenceKind: requirement.evidence_kind,
      acceptedMediaTypes: [...requirement.accepted_media_types],
      expiryRequired: requirement.expiry_required,
    });
  }
  if (new Set(requiredEvidence.map((item) => item.evidenceKind)).size !== requiredEvidence.length) return null;

  const evidenceVersions = [];
  for (const version of item.evidence_versions) {
    if (
      !version ||
      typeof version.file_version_id !== "string" ||
      !UUID_PATTERN.test(version.file_version_id) ||
      typeof version.filename !== "string" ||
      version.filename.length === 0 ||
      typeof version.media_type !== "string" ||
      typeof version.evidence_kind !== "string" ||
      !validDateTime(version.server_recorded_at) ||
      !(
        version.expires_at === null ||
        (typeof version.expires_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(version.expires_at))
      )
    )
      return null;
    evidenceVersions.push({
      fileVersionId: version.file_version_id,
      filename: version.filename,
      mediaType: version.media_type,
      evidenceKind: version.evidence_kind,
      serverRecordedAt: version.server_recorded_at,
      expiresAt: version.expires_at,
    });
  }

  const attempts = [];
  for (const attempt of item.attempts) {
    if (
      !attempt ||
      typeof attempt.id !== "string" ||
      !UUID_PATTERN.test(attempt.id) ||
      !Number.isSafeInteger(attempt.attempt_number) ||
      attempt.attempt_number < 1 ||
      attempt.attempt_number > 2 ||
      typeof attempt.status !== "string" ||
      !Number.isSafeInteger(attempt.package_business_version) ||
      !validDateTime(attempt.submitted_at) ||
      !(attempt.decision === null || ["Pass", "Fail"].includes(attempt.decision)) ||
      !(
        attempt.requirements_version_id === null ||
        (typeof attempt.requirements_version_id === "string" && UUID_PATTERN.test(attempt.requirements_version_id))
      ) ||
      !(attempt.reason === null || typeof attempt.reason === "string") ||
      !(attempt.evaluated_at === null || validDateTime(attempt.evaluated_at))
    )
      return null;
    attempts.push({
      id: attempt.id,
      attemptNumber: attempt.attempt_number,
      status: attempt.status,
      packageBusinessVersion: attempt.package_business_version,
      submittedAt: attempt.submitted_at,
      decision: attempt.decision,
      requirementsVersionId: attempt.requirements_version_id,
      reason: attempt.reason,
      evaluatedAt: attempt.evaluated_at,
    });
  }

  return {
    tenderId,
    projectId: item.project_id,
    registrationId: item.registration_id,
    registrationState: item.registration_state,
    packageBusinessVersion: item.package_business_version,
    requirementsVersionId: item.requirements_version_id,
    registrationBusinessVersion: item.registration_business_version,
    registrationRecordVersion: item.registration_record_version,
    serverTime: item.server_time,
    deadlines: { initial: item.deadlines.initial, resubmission: item.deadlines.resubmission, bid: item.deadlines.bid },
    resubmissionRule: item.resubmission_rule,
    requiredEvidence,
    evidenceVersions,
    attempts,
  };
}

function parseMyTenderRegistrationsResponse(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.data)) return null;
  const items = [];
  const tenderIds = new Set();
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.tender_id !== "string" ||
      !UUID_PATTERN.test(item.tender_id) ||
      !UUID_PATTERN.test(item.project_id ?? "") ||
      typeof item.registration_id !== "string" ||
      !UUID_PATTERN.test(item.registration_id) ||
      typeof item.package_number !== "string" ||
      item.package_number.trim().length === 0 ||
      !(
        item.initial_deadline === null ||
        (typeof item.initial_deadline === "string" && Number.isFinite(Date.parse(item.initial_deadline)))
      ) ||
      !Number.isSafeInteger(item.package_business_version) ||
      item.package_business_version < 1 ||
      !Number.isSafeInteger(item.registration_record_version) ||
      item.registration_record_version < 1 ||
      tenderIds.has(item.tender_id)
    )
      return null;
    tenderIds.add(item.tender_id);
    const registration = {
      tenderId: item.tender_id,
      projectId: item.project_id,
      registrationId: item.registration_id,
      packageNumber: item.package_number.trim(),
      initialDeadline: item.initial_deadline,
      packageBusinessVersion: item.package_business_version,
      registrationRecordVersion: item.registration_record_version,
    };
    if (item.bid_team_only === true) registration.bidTeamOnly = true;
    items.push(registration);
  }
  return items;
}

function parseIssuedTenderDocumentsResponse(body, tenderId) {
  const item = body?.data;
  if (
    !item ||
    typeof item !== "object" ||
    item.package_id !== tenderId ||
    !UUID_PATTERN.test(item.project_id ?? "") ||
    !Number.isSafeInteger(item.package_business_version) ||
    item.package_business_version < 1 ||
    !Number.isSafeInteger(item.package_record_version) ||
    item.package_record_version < 1 ||
    !(item.alternatives_allowed === undefined || typeof item.alternatives_allowed === "boolean") ||
    typeof item.issued_at !== "string" ||
    !Number.isFinite(Date.parse(item.issued_at)) ||
    !Array.isArray(item.documents) ||
    item.documents.length < 3 ||
    !Array.isArray(item.addenda)
  )
    return null;

  const documents = [];
  const fileVersionIds = new Set();
  const kinds = new Set();
  for (const document of item.documents) {
    if (
      !document ||
      typeof document !== "object" ||
      !["boq", "conditions", "specifications", "drawings", "bidBondRules", "penaltyRules"].includes(document.kind) ||
      typeof document.file_version_id !== "string" ||
      !UUID_PATTERN.test(document.file_version_id) ||
      fileVersionIds.has(document.file_version_id)
    )
      return null;
    const parsed = { kind: document.kind, fileVersionId: document.file_version_id };
    if (document.kind === "drawings") {
      const source = document.source;
      if (
        !source ||
        typeof source !== "object" ||
        !UUID_PATTERN.test(source.design_package_id ?? "") ||
        !Number.isSafeInteger(source.design_package_version) ||
        source.design_package_version < 1 ||
        !UUID_PATTERN.test(source.drawing_id ?? "") ||
        !UUID_PATTERN.test(source.revision_id ?? "") ||
        typeof source.revision_code !== "string" ||
        source.revision_code.trim() === "" ||
        !Number.isSafeInteger(source.revision_version) ||
        source.revision_version < 1
      )
        return null;
      parsed.source = {
        designPackageId: source.design_package_id,
        designPackageVersion: source.design_package_version,
        drawingId: source.drawing_id,
        revisionId: source.revision_id,
        revisionCode: source.revision_code.trim(),
        revisionVersion: source.revision_version,
      };
    } else if (Object.hasOwn(document, "source")) return null;
    fileVersionIds.add(document.file_version_id);
    kinds.add(document.kind);
    documents.push(parsed);
  }
  if (!["boq", "conditions", "specifications"].every((kind) => kinds.has(kind))) return null;

  const addenda = [];
  let previousNumber = 0;
  for (const addendum of item.addenda) {
    if (
      !addendum ||
      typeof addendum !== "object" ||
      !Number.isSafeInteger(addendum.number) ||
      addendum.number <= previousNumber ||
      !Number.isSafeInteger(addendum.business_version) ||
      addendum.business_version < 1 ||
      typeof addendum.acknowledged !== "boolean" ||
      typeof addendum.issued_at !== "string" ||
      !Number.isFinite(Date.parse(addendum.issued_at)) ||
      !Array.isArray(addendum.changed_file_version_ids) ||
      addendum.changed_file_version_ids.length === 0 ||
      addendum.changed_file_version_ids.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))
    )
      return null;
    if (
      addendum.supersedes_number !== undefined && addendum.supersedes_number !== null &&
      (!Number.isSafeInteger(addendum.supersedes_number) || addendum.supersedes_number < 1)
    )
      return null;
    addenda.push({
      number: addendum.number,
      businessVersion: addendum.business_version,
      issuedAt: addendum.issued_at,
      acknowledged: addendum.acknowledged,
      ...(Number.isSafeInteger(addendum.supersedes_number) ? { supersedesNumber: addendum.supersedes_number } : {}),
      changedFileVersionIds: [...addendum.changed_file_version_ids],
    });
    previousNumber = addendum.number;
  }

  return {
    packageId: item.package_id,
    projectId: item.project_id,
    packageBusinessVersion: item.package_business_version,
    packageRecordVersion: item.package_record_version,
    alternativesAllowed: item.alternatives_allowed === true,
    issuedAt: item.issued_at,
    documents,
    addenda,
  };
}

function parseTenderWorkFieldsResponse(body) {
  if (!Array.isArray(body?.data)) return null;
  const fields = [];
  const ids = new Set();
  const codes = new Set();
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      !UUID_PATTERN.test(item.id ?? "") ||
      typeof item.code !== "string" ||
      item.code.trim().length === 0 ||
      item.code.length > 64 ||
      typeof item.label !== "string" ||
      item.label.trim().length === 0 ||
      item.label.length > 160
    )
      return null;
    if (ids.has(item.id) || codes.has(item.code.trim())) return null;
    ids.add(item.id);
    codes.add(item.code.trim());
    fields.push({ id: item.id, code: item.code.trim(), label: item.label.trim() });
  }
  return fields;
}

function parseTenderPublicationBlockers(body) {
  const items = body?.error?.blockers;
  if (!Array.isArray(items)) return null;
  const blockers = [];
  for (const item of items) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.type !== "string" ||
      item.type.length === 0 ||
      item.type.length > 80
    )
      return null;
    const blocker = { type: item.type };
    if (typeof item.discipline === "string") blocker.discipline = item.discipline;
    if (typeof item.kind === "string") blocker.kind = item.kind;
    if (typeof item.fileVersionId === "string" && UUID_PATTERN.test(item.fileVersionId))
      blocker.fileVersionId = item.fileVersionId;
    blockers.push(blocker);
  }
  return blockers;
}

const MIME_TYPE_PATTERN = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/;
const EVIDENCE_KIND_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;

function tenderPublicationPayloadIsValid(projectId, input) {
  const allowedKeys = [
    "commandId",
    "workFieldId",
    "scope",
    "boqFileVersionId",
    "penaltyRulesFileVersionId",
    "specificationFileVersionIds",
    "conditionFileVersionIds",
    "proposedPenaltyText",
    "bidBondRequired",
    "bidBondRequirementText",
    "requiredEvidenceFormats",
    "requiredEvidenceExpiry",
    "prequalification",
    "bidDeadline",
    "openingAt",
    "alternativesAllowed",
  ].sort();
  if (
    !UUID_PATTERN.test(projectId ?? "") ||
    !input ||
    typeof input !== "object" ||
    ![
      JSON.stringify(Object.keys(input).sort()) === JSON.stringify(allowedKeys.filter((key) => key !== "penaltyRulesFileVersionId")),
      JSON.stringify(Object.keys(input).sort()) === JSON.stringify(allowedKeys),
      JSON.stringify(Object.keys(input).sort()) === JSON.stringify(allowedKeys.filter((key) => key !== "penaltyRulesFileVersionId" && key !== "alternativesAllowed")),
      JSON.stringify(Object.keys(input).sort()) === JSON.stringify(allowedKeys.filter((key) => key !== "alternativesAllowed")),
    ].some(Boolean) ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !UUID_PATTERN.test(input.workFieldId ?? "") ||
    !input.scope ||
    typeof input.scope !== "object" ||
    Array.isArray(input.scope) ||
    JSON.stringify(Object.keys(input.scope).sort()) !== JSON.stringify(["kind", "sectionRefs"]) ||
    !["full_project", "sections"].includes(input.scope.kind) ||
    !Array.isArray(input.scope.sectionRefs) ||
    input.scope.sectionRefs.some(
      (reference) =>
        typeof reference !== "string" ||
        reference.trim().length === 0 ||
        reference.length > 128 ||
        reference !== reference.trim(),
    ) ||
    new Set(input.scope.sectionRefs).size !== input.scope.sectionRefs.length ||
    (input.scope.kind === "sections" && input.scope.sectionRefs.length !== 1) ||
    (input.scope.kind === "full_project" && input.scope.sectionRefs.length !== 0) ||
    !UUID_PATTERN.test(input.boqFileVersionId ?? "") ||
    (input.penaltyRulesFileVersionId !== undefined &&
      input.penaltyRulesFileVersionId !== null &&
      !UUID_PATTERN.test(input.penaltyRulesFileVersionId)) ||
    !Array.isArray(input.specificationFileVersionIds) ||
    input.specificationFileVersionIds.length === 0 ||
    input.specificationFileVersionIds.length > 20 ||
    input.specificationFileVersionIds.some((id) => !UUID_PATTERN.test(id)) ||
    new Set(input.specificationFileVersionIds).size !== input.specificationFileVersionIds.length ||
    !Array.isArray(input.conditionFileVersionIds) ||
    input.conditionFileVersionIds.length === 0 ||
    input.conditionFileVersionIds.length > 20 ||
    input.conditionFileVersionIds.some((id) => !UUID_PATTERN.test(id)) ||
    new Set(input.conditionFileVersionIds).size !== input.conditionFileVersionIds.length ||
    typeof input.proposedPenaltyText !== "string" ||
    input.proposedPenaltyText.trim().length === 0 ||
    input.proposedPenaltyText.length > 10000 ||
    typeof input.bidBondRequired !== "boolean" ||
    !(input.alternativesAllowed === undefined || typeof input.alternativesAllowed === "boolean") ||
    (input.bidBondRequired
      ? typeof input.bidBondRequirementText !== "string" ||
        input.bidBondRequirementText.trim().length === 0 ||
        input.bidBondRequirementText.length > 10000
      : input.bidBondRequirementText !== null) ||
    !input.requiredEvidenceFormats ||
    typeof input.requiredEvidenceFormats !== "object" ||
    Array.isArray(input.requiredEvidenceFormats) ||
    !input.requiredEvidenceExpiry ||
    typeof input.requiredEvidenceExpiry !== "object" ||
    Array.isArray(input.requiredEvidenceExpiry) ||
    !input.prequalification ||
    typeof input.prequalification !== "object" ||
    Array.isArray(input.prequalification) ||
    ![
      JSON.stringify(Object.keys(input.prequalification).sort()) ===
        JSON.stringify(["initialDeadline", "resubmissionDeadline", "resubmissionRule"]),
      JSON.stringify(Object.keys(input.prequalification).sort()) ===
        JSON.stringify(["clarificationDeadline", "initialDeadline", "resubmissionDeadline", "resubmissionRule"]),
    ].some(Boolean) ||
    !(
      input.prequalification.clarificationDeadline === undefined ||
      input.prequalification.clarificationDeadline === null ||
      (typeof input.prequalification.clarificationDeadline === "string" &&
        Number.isFinite(Date.parse(input.prequalification.clarificationDeadline)))
    ) ||
    !["not_allowed", "after_fail_until_deadline"].includes(input.prequalification.resubmissionRule) ||
    ![
      input.prequalification.initialDeadline,
      input.prequalification.resubmissionDeadline,
      input.bidDeadline,
      input.openingAt,
    ].every((date) => typeof date === "string" && Number.isFinite(Date.parse(date)))
  )
    return false;
  const formatKinds = Object.keys(input.requiredEvidenceFormats);
  const expiryKinds = Object.keys(input.requiredEvidenceExpiry);
  return (
    formatKinds.length > 0 &&
    formatKinds.length <= 20 &&
    formatKinds.length === expiryKinds.length &&
    formatKinds.every((kind) => Object.hasOwn(input.requiredEvidenceExpiry, kind)) &&
    formatKinds.every(
      (kind) =>
        EVIDENCE_KIND_PATTERN.test(kind) &&
        Array.isArray(input.requiredEvidenceFormats[kind]) &&
        input.requiredEvidenceFormats[kind].length > 0 &&
        input.requiredEvidenceFormats[kind].length <= 10 &&
        input.requiredEvidenceFormats[kind].every(
          (format) => typeof format === "string" && MIME_TYPE_PATTERN.test(format),
        ) &&
        new Set(input.requiredEvidenceFormats[kind]).size === input.requiredEvidenceFormats[kind].length,
    ) &&
    expiryKinds.every(
      (kind) => EVIDENCE_KIND_PATTERN.test(kind) && typeof input.requiredEvidenceExpiry[kind] === "boolean",
    )
  );
}

function parseMyTenderEvaluationsResponse(body, { requireProjectId = true } = {}) {
  if (!body || typeof body !== "object" || !Array.isArray(body.data)) return null;
  const items = [];
  const tenderIds = new Set();
  for (const item of body.data) {
    const hasProjectId = typeof item?.project_id === "string" && UUID_PATTERN.test(item.project_id);
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.tender_id !== "string" ||
      !UUID_PATTERN.test(item.tender_id) ||
      (requireProjectId && !hasProjectId) ||
      (item.project_id !== undefined && !hasProjectId) ||
      typeof item.package_number !== "string" ||
      item.package_number.trim() === "" ||
      !Number.isSafeInteger(item.package_business_version) ||
      item.package_business_version < 1 ||
      typeof item.initial_deadline !== "string" ||
      !Number.isFinite(Date.parse(item.initial_deadline)) ||
      tenderIds.has(item.tender_id)
    )
      return null;
    tenderIds.add(item.tender_id);
    const tender = {
      tenderId: item.tender_id,
      packageNumber: item.package_number.trim(),
      packageBusinessVersion: item.package_business_version,
      initialDeadline: item.initial_deadline,
    };
    if (hasProjectId) tender.projectId = item.project_id;
    if (Number.isSafeInteger(item.pending_count)) tender.pendingCount = item.pending_count;
    items.push(tender);
  }
  return items;
}

function parseMyTenderOpeningsResponse(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.data)) return null;
  const openings = [];
  const tenderIds = new Set();
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.tender_id !== "string" ||
      !UUID_PATTERN.test(item.tender_id) ||
      !UUID_PATTERN.test(item.project_id ?? "") ||
      tenderIds.has(item.tender_id) ||
      typeof item.package_number !== "string" ||
      item.package_number.trim().length === 0 ||
      typeof item.opening_at !== "string" ||
      !Number.isFinite(Date.parse(item.opening_at)) ||
      typeof item.can_read_status !== "boolean" ||
      !["owner-procurement-manager", "owner-tender-committee-chair", "owner-tender-committee-member"].includes(
        item.viewer_role,
      )
    )
      return null;
    tenderIds.add(item.tender_id);
    openings.push({
      tenderId: item.tender_id,
      projectId: item.project_id,
      packageNumber: item.package_number.trim(),
      openingAt: item.opening_at,
      viewerRole: item.viewer_role,
      canReadStatus: item.can_read_status,
    });
  }
  return openings;
}

function parseTenderEvaluationQueueResponse(body, tenderId) {
  if (
    !body?.data ||
    typeof body.data !== "object" ||
    body.data.tender_id !== tenderId ||
    !UUID_PATTERN.test(body.data.project_id ?? "") ||
    typeof body.data.requirements_version_id !== "string" ||
    !UUID_PATTERN.test(body.data.requirements_version_id) ||
    !Array.isArray(body.data.submissions)
  )
    return null;
  const submissions = [];
  const attemptIds = new Set();
  for (const item of body.data.submissions) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.attempt_id !== "string" ||
      !UUID_PATTERN.test(item.attempt_id) ||
      attemptIds.has(item.attempt_id) ||
      typeof item.registration_id !== "string" ||
      !UUID_PATTERN.test(item.registration_id) ||
      typeof item.company_id !== "string" ||
      !UUID_PATTERN.test(item.company_id) ||
      !Number.isSafeInteger(item.registration_business_version) ||
      item.registration_business_version < 1 ||
      !Number.isSafeInteger(item.registration_record_version) ||
      item.registration_record_version < 1 ||
      !Number.isSafeInteger(item.attempt_number) ||
      item.attempt_number < 1 ||
      item.attempt_number > 2 ||
      !Number.isSafeInteger(item.package_business_version) ||
      item.package_business_version < 1 ||
      typeof item.submitted_at !== "string" ||
      !Number.isFinite(Date.parse(item.submitted_at)) ||
      !Array.isArray(item.evidence) ||
      item.evidence.length === 0
    )
      return null;
    attemptIds.add(item.attempt_id);
    const evidence = [];
    const fileIds = new Set();
    for (const version of item.evidence) {
      if (
        !version ||
        typeof version !== "object" ||
        typeof version.file_version_id !== "string" ||
        !UUID_PATTERN.test(version.file_version_id) ||
        fileIds.has(version.file_version_id) ||
        typeof version.filename !== "string" ||
        version.filename.length === 0 ||
        typeof version.media_type !== "string" ||
        version.media_type.length === 0 ||
        typeof version.evidence_kind !== "string" ||
        version.evidence_kind.length === 0 ||
        typeof version.server_recorded_at !== "string" ||
        !Number.isFinite(Date.parse(version.server_recorded_at)) ||
        !(
          version.expires_at === null ||
          (typeof version.expires_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(version.expires_at))
        )
      )
        return null;
      fileIds.add(version.file_version_id);
      evidence.push({
        fileVersionId: version.file_version_id,
        filename: version.filename,
        mediaType: version.media_type,
        evidenceKind: version.evidence_kind,
        serverRecordedAt: version.server_recorded_at,
        expiresAt: version.expires_at,
      });
    }
    submissions.push({
      attemptId: item.attempt_id,
      registrationId: item.registration_id,
      companyId: item.company_id,
      registrationBusinessVersion: item.registration_business_version,
      registrationRecordVersion: item.registration_record_version,
      attemptNumber: item.attempt_number,
      packageBusinessVersion: item.package_business_version,
      submittedAt: item.submitted_at,
      evidence,
    });
  }
  return { tenderId, projectId: body.data.project_id, requirementsVersionId: body.data.requirements_version_id, submissions };
}

async function decodeProjects(response) {
  if (response.status === 403) return { status: "unsupported" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const parsed = parseProjectResponse(await response.json());
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

async function decodeCurrentCustomer(response) {
  if (response.status === 403) return { status: "unsupported" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const customer = parseCurrentCustomerResponse(await response.json());
    return customer === null ? { status: "unavailable" } : { status: "ready", customer };
  } catch {
    return { status: "unavailable" };
  }
}

export async function requestWithCurrentSession(sessionHandle, dependencies, request) {
  if (typeof sessionHandle !== "string" || sessionHandle.length === 0) return { status: "unauthenticated" };

  const now = dependencies.now ?? Date.now;
  const deps = { ...dependencies, now };
  let session;
  try {
    session = await currentCredentials(sessionHandle, deps);
  } catch {
    return { status: "unavailable" };
  }
  if (!session) return { status: "unauthenticated" };

  if (!accessTokenIsFresh(session, now())) {
    try {
      session = await refreshCredentials(sessionHandle, session, deps);
    } catch {
      return { status: "unavailable" };
    }
    if (!session) return { status: "unauthenticated" };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response;
    try {
      response = await request(session.access_token);
    } catch {
      return { status: "unavailable" };
    }

    if (response.status !== 401) return { status: "response", response };
    if (attempt > 0) return { status: "unauthenticated" };

    session = await refreshCredentials(sessionHandle, session, deps);
    if (!session) return { status: "unauthenticated" };
  }

  return { status: "unauthenticated" };
}

async function companySubscriptionRequired(response) {
  if (response.status !== 403) return false;
  try {
    const problem = await response.clone().json();
    return problem?.error?.code === "COMPANY_SUBSCRIPTION_REQUIRED";
  } catch {
    return false;
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestProjects:(accessToken:string,cursor:string|null,selectors?:object)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string|null} cursor
 * @param {{phase?:string,designDiscipline?:string}} selectors
 */
export async function loadPermittedProjects(sessionHandle, dependencies, cursor = null, selectors = {}) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjects(token, cursor, selectors),
  );
  return result.status === "response" ? decodeProjects(result.response) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestCurrentCustomer:(accessToken:string)=>Promise<Response>, now?:()=>number}} dependencies
 */
export async function loadCurrentCustomer(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCurrentCustomer(token),
  );
  return result.status === "response" ? decodeCurrentCustomer(result.response) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestCurrentAccessGrants:(accessToken:string)=>Promise<Response>, now?:()=>number}} dependencies
 */
export async function loadCurrentAccessGrants(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCurrentAccessGrants(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 403) return { status: "unsupported" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const grants = parseCurrentAccessGrantsResponse(await result.response.json());
    return grants === null ? { status: "unavailable" } : { status: "ready", grants };
  } catch {
    return { status: "unavailable" };
  }
}

function parseManageableScopedGrant(item) {
  const rawScope = item?.scope;
  let scope = null;
  if (rawScope?.kind === "company" && hasExactKeys(rawScope, ["kind", "company_id"])) {
    scope = { kind: "company", companyId: rawScope.company_id, projectId: null, tenderId: null, contractId: null };
  } else if (rawScope?.kind === "project" && hasExactKeys(rawScope, ["kind", "project_id"])) {
    scope = { kind: "project", companyId: null, projectId: rawScope.project_id, tenderId: null, contractId: null };
  } else if (rawScope?.kind === "tender" && hasExactKeys(rawScope, ["kind", "project_id", "tender_id"])) {
    scope = { kind: "tender", companyId: null, projectId: rawScope.project_id, tenderId: rawScope.tender_id, contractId: null };
  } else if (rawScope?.kind === "contract" && hasExactKeys(rawScope, ["kind", "project_id", "contract_id"])) {
    scope = { kind: "contract", companyId: null, projectId: rawScope.project_id, tenderId: null, contractId: rawScope.contract_id };
  }
  const effectiveFrom = typeof item?.effective_from === "string" ? Date.parse(item.effective_from) : Number.NaN;
  const effectiveUntil = typeof item?.effective_until === "string" ? Date.parse(item.effective_until) : Number.NaN;
  if (
    !(hasExactKeys(item, ["id", "target_account_id", "company_id", "role_id", "permission_ids", "scope", "effective_from", "effective_until", "status", "record_version"]) ||
      hasExactKeys(item, ["id", "target_account_id", "company_id", "role_id", "permission_ids", "restrictions", "scope", "effective_from", "effective_until", "status", "record_version"])) ||
    (Object.hasOwn(item, "restrictions") && (item.restrictions === null || typeof item.restrictions !== "object" || Array.isArray(item.restrictions))) ||
    !UUID_PATTERN.test(item.id) || !UUID_PATTERN.test(item.target_account_id) || !UUID_PATTERN.test(item.company_id) ||
    typeof item.role_id !== "string" || !item.role_id.trim() ||
    !Array.isArray(item.permission_ids) || item.permission_ids.length === 0 ||
    item.permission_ids.some((permission) => typeof permission !== "string" || !permission.trim()) ||
    new Set(item.permission_ids).size !== item.permission_ids.length || item.status !== "active" ||
    !Number.isFinite(effectiveFrom) || !Number.isFinite(effectiveUntil) || effectiveFrom >= effectiveUntil ||
    !Number.isSafeInteger(item.record_version) || item.record_version < 1 || !isCurrentGrantScope(scope)
  ) return null;
  return {
    grantId: item.id,
    targetAccountId: item.target_account_id,
    companyId: item.company_id,
    roleId: item.role_id,
    permissionIds: [...item.permission_ids],
    scope,
    effectiveFrom: item.effective_from,
    effectiveUntil: item.effective_until,
    status: item.status,
    recordVersion: item.record_version,
    restrictions: item.restrictions ? { ...item.restrictions } : {},
  };
}

export async function loadManageableScopedAccessGrants(sessionHandle, dependencies, after = null) {
  if (after !== null && !UUID_PATTERN.test(after)) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestManageableScopedAccessGrants(token, after),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const items = body?.data?.items;
    const nextCursor = body?.page?.next_cursor;
    const grants = Array.isArray(items) ? items.map(parseManageableScopedGrant) : null;
    const meta = body?.meta;
    if (!hasExactKeys(body, ["data", "page", "meta"]) || !hasExactKeys(body.data, ["items"]) ||
      !hasExactKeys(body.page, ["next_cursor"]) || !hasExactKeys(meta, ["correlation_id", "data_as_of", "source_version"]) ||
      !UUID_PATTERN.test(meta.correlation_id ?? "") || typeof meta.data_as_of !== "string" || !Number.isFinite(Date.parse(meta.data_as_of)) ||
      !Number.isSafeInteger(meta.source_version) || meta.source_version < 1 || !grants || grants.length > 50 || grants.some((grant) => grant === null) ||
      !(nextCursor === null || (typeof nextCursor === "string" && UUID_PATTERN.test(nextCursor)))) return { status: "unavailable" };
    return { status: "ready", grants, nextCursor };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestIssueScopedAccessGrant:(accessToken:string,input:object,commandId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{commandId:string,targetAccountId:string,roleId:string,permissionIds:string[],scope:object,effectiveFrom:string,effectiveUntil:string,context:object,restrictions:object,reason:string}} input
 */
export async function issueScopedAccessGrant(sessionHandle, dependencies, input) {
  const exactKeys = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
  const validObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const scopeKeys = {
    company: ["kind", "companyId"],
    project: ["kind", "projectId"],
    tender: ["kind", "projectId", "tenderId"],
    contract: ["kind", "projectId", "contractId"],
  };
  const scopeIds = { companyId: "company_id", projectId: "project_id", tenderId: "tender_id", contractId: "contract_id" };
  const allowedScopeKeys = scopeKeys[input?.scope?.kind];
  const from = Date.parse(input?.effectiveFrom ?? "");
  const until = Date.parse(input?.effectiveUntil ?? "");
  if (
    !exactKeys(input, ["commandId", "targetAccountId", "roleId", "permissionIds", "scope", "effectiveFrom", "effectiveUntil", "context", "restrictions", "reason"]) ||
    !UUID_PATTERN.test(input.commandId) || !UUID_PATTERN.test(input.targetAccountId) ||
    typeof input.roleId !== "string" || input.roleId.trim() === "" || input.roleId.length > 96 ||
    !Array.isArray(input.permissionIds) || input.permissionIds.length === 0 ||
    input.permissionIds.some((permission) => typeof permission !== "string" || permission.trim() === "" || permission.length > 128) ||
    new Set(input.permissionIds).size !== input.permissionIds.length ||
    !allowedScopeKeys || !exactKeys(input.scope, allowedScopeKeys) ||
    allowedScopeKeys.slice(1).some((key) => !UUID_PATTERN.test(input.scope[key] ?? "")) ||
    !Number.isFinite(from) || !Number.isFinite(until) || from >= until ||
    !validObject(input.context) || !validObject(input.restrictions) ||
    typeof input.reason !== "string" || input.reason.trim() === "" || input.reason.length > 1000
  ) return { status: "invalid" };

  const scope = { kind: input.scope.kind };
  for (const key of allowedScopeKeys.slice(1)) scope[scopeIds[key]] = input.scope[key];
  const command = {
    target_account_id: input.targetAccountId,
    role_id: input.roleId.trim(),
    permission_ids: [...input.permissionIds],
    scope,
    effective_from: new Date(from).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    effective_until: new Date(until).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    context: input.context,
    restrictions: input.restrictions,
    reason: input.reason.trim(),
  };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIssueScopedAccessGrant(token, command, input.commandId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "denied" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 201) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const actualPermissions = body?.data?.permission_ids;
    const expectedPermissions = [...command.permission_ids];
    const actualScope = body?.data?.scope;
    const expectedScope = command.scope;
    const scopeMatches = validObject(actualScope) &&
      Object.keys(actualScope).sort().join(",") === Object.keys(expectedScope).sort().join(",") &&
      Object.entries(expectedScope).every(([key, value]) => actualScope[key] === value);
    if (!UUID_PATTERN.test(body?.data?.id ?? "") || !Number.isSafeInteger(body?.data?.record_version) || body.data.record_version < 1 ||
      body.data.target_account_id !== input.targetAccountId ||
      body.data.role_id !== input.roleId.trim() || !Array.isArray(actualPermissions) ||
      actualPermissions.length !== expectedPermissions.length ||
      expectedPermissions.some((permission) => !actualPermissions.includes(permission)) || !scopeMatches ||
      !Number.isSafeInteger(body?.meta?.source_version) || body.meta.source_version < 1) return { status: "unavailable" };
    return { status: "issued", grantId: body.data.id, recordVersion: body.data.record_version };
  } catch {
    return { status: "unavailable" };
  }
}

const SITE_DISCIPLINE_NAMES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];

/**
 * Owner request 20 Dec 2026: change the disciplines of a site engineer's role in one step.
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestChangeDisciplines:(accessToken:string,command:object)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{grantId:string,expectedRecordVersion:number,disciplines:string[],reason:string}} input
 */
export async function changeScopedAccessGrantDisciplines(sessionHandle, dependencies, input) {
  if (!UUID_PATTERN.test(input?.grantId ?? "") || !Number.isSafeInteger(input?.expectedRecordVersion) || input.expectedRecordVersion < 1 ||
    !Array.isArray(input?.disciplines) || input.disciplines.length === 0 || new Set(input.disciplines).size !== input.disciplines.length ||
    input.disciplines.some((name) => !SITE_DISCIPLINE_NAMES.includes(name)) ||
    typeof input?.reason !== "string" || input.reason.trim() === "" || input.reason.length > 1000) return { status: "invalid" };
  const command = { expected_record_version: input.expectedRecordVersion, disciplines: [...input.disciplines], reason: input.reason.trim() };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestChangeDisciplines(token, command));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "denied" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (!UUID_PATTERN.test(body?.data?.id ?? "") || !Number.isSafeInteger(body?.data?.record_version) || body.data.status !== "active") return { status: "unavailable" };
    return { status: "changed", grantId: body.data.id, recordVersion: body.data.record_version };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestMutateScopedAccessGrant:(accessToken:string,command:object)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{action:"narrow"|"revoke",grantId:string,expectedRecordVersion:number,permissionIds?:string[],effectiveFrom?:string,effectiveUntil?:string,reason:string}} input
 */
export async function mutateScopedAccessGrant(sessionHandle, dependencies, input) {
  const narrow = input?.action === "narrow";
  const from = Date.parse(input?.effectiveFrom ?? "");
  const until = Date.parse(input?.effectiveUntil ?? "");
  if ((input?.action !== "narrow" && input?.action !== "revoke") || !UUID_PATTERN.test(input?.grantId ?? "") || !Number.isSafeInteger(input?.expectedRecordVersion) || input.expectedRecordVersion < 1 ||
    typeof input?.reason !== "string" || input.reason.trim() === "" || input.reason.length > 1000 ||
    (narrow && (!Array.isArray(input.permissionIds) || input.permissionIds.length === 0 ||
      input.permissionIds.some((permission) => typeof permission !== "string" || permission.trim() === "" || permission.length > 128) ||
      new Set(input.permissionIds).size !== input.permissionIds.length || !Number.isFinite(from) || !Number.isFinite(until) || from >= until))) {
    return { status: "invalid" };
  }
  const command = narrow ? {
    expected_record_version: input.expectedRecordVersion,
    permission_ids: [...(input.permissionIds ?? [])],
    effective_from: new Date(from).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    effective_until: new Date(until).toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    reason: input.reason.trim(),
  } : { expected_record_version: input.expectedRecordVersion, reason: input.reason.trim() };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMutateScopedAccessGrant(token, command),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "denied" };
  if (result.response.status === 409) return { status: "stale" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (body?.data?.id !== input.grantId || !Number.isSafeInteger(body?.data?.record_version) || body.data.record_version < 1 ||
      (narrow && body.data.status === "revoked") || (!narrow && body.data.status !== "revoked")) return { status: "unavailable" };
    return { status: narrow ? "narrowed" : "revoked", grantId: input.grantId, recordVersion: body.data.record_version };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestCompanySubscription:(accessToken:string)=>Promise<Response>, now?:()=>number}} dependencies
 */
export async function loadCompanySubscription(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCompanySubscription(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 422) {
    const body = await result.response.json().catch(() => null);
    return body?.error?.code === "INVALID_COUNTRY" ? { status: "invalid-country" } : { status: "invalid" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const subscription = parseCompanySubscriptionResponse(await result.response.json());
    return subscription === null ? { status: "unavailable" } : { status: "ready", subscription };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestTenderPrequalification:(accessToken:string,tenderId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} tenderId
 */
export async function loadTenderPrequalification(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderPrequalification(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workspace = parseTenderPrequalificationResponse(await result.response.json(), tenderId);
    return workspace === null ? { status: "unavailable" } : { status: "ready", workspace };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadMyTenderRegistrations(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMyTenderRegistrations(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = parseMyTenderRegistrationsResponse(await result.response.json());
    return items === null ? { status: "unavailable" } : { status: "ready", registrations: items };
  } catch {
    return { status: "unavailable" };
  }
}

function parseTenderOpportunitiesResponse(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.data)) return null;
  const items = [];
  const ids = new Set();
  for (const item of body.data) {
    const formats = item?.accepted_evidence_formats;
    const expiry = item?.required_evidence_expiry;
    const formatsAreValid =
      formats &&
      typeof formats === "object" &&
      !Array.isArray(formats) &&
      Object.values(formats).every(
        (value) => Array.isArray(value) && value.every((format) => typeof format === "string"),
      );
    const expiryIsValid =
      expiry &&
      typeof expiry === "object" &&
      !Array.isArray(expiry) &&
      Array.isArray(item?.required_evidence) &&
      Object.keys(expiry).length === item.required_evidence.length &&
      item.required_evidence.every((kind) => typeof kind === "string" && typeof expiry[kind] === "boolean");
    if (
      !item ||
      typeof item !== "object" ||
      !UUID_PATTERN.test(item.tender_id ?? "") ||
      !UUID_PATTERN.test(item.project_id ?? "") ||
      typeof item.package_number !== "string" ||
      item.package_number.trim() === "" ||
      typeof item.project_label !== "string" ||
      !Number.isSafeInteger(item.business_version) ||
      item.business_version < 1 ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      typeof item.registered !== "boolean" ||
      typeof item.can_register !== "boolean" ||
      !item.scope ||
      typeof item.scope !== "object" ||
      !["full_project", "sections"].includes(item.scope.kind) ||
      !Array.isArray(item.scope.sections) ||
      !item.scope.sections.every((section) => typeof section === "string" && section.trim() !== "") ||
      (item.scope.kind === "full_project" && item.scope.sections.length !== 0) ||
      (item.scope.kind === "sections" && item.scope.sections.length !== 1) ||
      !Array.isArray(item.required_evidence) ||
      !item.required_evidence.every((kind) => typeof kind === "string") ||
      item.required_evidence.length === 0 ||
      new Set(item.required_evidence).size !== item.required_evidence.length ||
      Object.keys(formats ?? {}).sort().join("\u0000") !== [...item.required_evidence].sort().join("\u0000") ||
      !item.accepted_evidence_formats ||
      Array.isArray(item.accepted_evidence_formats) ||
      typeof item.accepted_evidence_formats !== "object" ||
      !formatsAreValid ||
      !expiryIsValid ||
      ids.has(item.tender_id)
    )
      return null;
    for (const date of [item.issued_at, item.initial_deadline, item.resubmission_deadline, item.bid_deadline]) {
      if (date !== null && date !== undefined && (typeof date !== "string" || !Number.isFinite(Date.parse(date))))
        return null;
    }
    ids.add(item.tender_id);
    items.push({
      tenderId: item.tender_id,
      projectId: item.project_id,
      projectLabel: item.project_label,
      packageNumber: item.package_number.trim(),
      scope: { kind: item.scope.kind, sections: item.scope.sections.map((section) => section.trim()) },
      issuedAt: item.issued_at ?? null,
      initialDeadline: item.initial_deadline ?? null,
      resubmissionDeadline: item.resubmission_deadline ?? null,
      bidDeadline: item.bid_deadline ?? null,
      requiredEvidence: item.required_evidence,
      acceptedEvidenceFormats: formats,
      requiredEvidenceExpiry: expiry,
      businessVersion: item.business_version,
      recordVersion: item.record_version,
      registered: item.registered,
      canRegister: item.can_register,
    });
  }
  return items;
}

export async function loadTenderOpportunities(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderOpportunities(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = parseTenderOpportunitiesResponse(await result.response.json());
    return items === null ? { status: "unavailable" } : { status: "ready", opportunities: items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function registerTenderInterest(sessionHandle, dependencies, input) {
  if (
    !input ||
    typeof input !== "object" ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRegisterTenderInterest(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const resultId = (await result.response.json())?.data?.result_id;
    return typeof resultId === "string" && UUID_PATTERN.test(resultId)
      ? { status: "registered" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadIssuedTenderDocuments(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIssuedTenderDocuments(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const packageData = parseIssuedTenderDocumentsResponse(await result.response.json(), tenderId);
    return packageData === null ? { status: "unavailable" } : { status: "ready", package: packageData };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadTenderClarifications(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderClarifications(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json()).data;
    if (!data || !["requester", "project-director"].includes(data.viewer_role) || !Array.isArray(data.clarifications))
      return { status: "unavailable" };
    const clarifications = data.clarifications.map((item) => {
      if (
        !item ||
        typeof item !== "object" ||
        !UUID_PATTERN.test(item.id) ||
        !UUID_PATTERN.test(item.source_file_version_id) ||
        typeof item.question_text !== "string" ||
        !["submitted", "answered", "out_of_scope", "scope_change_pending"].includes(item.status) ||
        !Number.isSafeInteger(item.business_version) ||
        item.business_version < 1 ||
        !Number.isSafeInteger(item.record_version) ||
        item.record_version < 1 ||
        typeof item.asked_at !== "string"
      )
        throw new Error("invalid clarification");
      if (
        item.response !== null &&
        (typeof item.response !== "object" ||
          !Number.isSafeInteger(item.response.version) ||
          item.response.version < 1 ||
          !["answered", "out_of_scope", "scope_change_pending"].includes(item.response.status) ||
          typeof item.response.answer_text !== "string" ||
          !(item.response.reason === null || typeof item.response.reason === "string") ||
          typeof item.response.answered_at !== "string")
      )
        throw new Error("invalid response");
      return {
        id: item.id,
        sourceFileVersionId: item.source_file_version_id,
        questionText: item.question_text,
        status: item.status,
        businessVersion: item.business_version,
        recordVersion: item.record_version,
        askedAt: item.asked_at,
        response:
          item.response === null
            ? null
            : {
                version: item.response.version,
                status: item.response.status,
                answerText: item.response.answer_text,
                reason: item.response.reason,
                answeredAt: item.response.answered_at,
              },
      };
    });
    return { status: "ready", inbox: { viewerRole: data.viewer_role, clarifications } };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadTenderCommitteeClarifications(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderCommitteeClarifications(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const data = body?.data;
    const meta = body?.meta;
    const serverTime = meta?.data_as_of;
    const validDateTime = (value) => typeof value === "string"
      && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
      && Number.isFinite(Date.parse(value));
    const validServerTime = validDateTime(serverTime);
    if (!Array.isArray(data) || !UUID_PATTERN.test(meta?.correlation_id ?? "") || !validServerTime) {
      return { status: "unavailable" };
    }
    const requests = data.map((item) => {
      if (
        !item ||
        !UUID_PATTERN.test(item.request_id ?? "") ||
        !UUID_PATTERN.test(item.bid_id ?? "") ||
        !Number.isSafeInteger(item.bid_version) ||
        item.bid_version < 1 ||
        !Number.isSafeInteger(item.package_version) ||
        item.package_version < 1 ||
        typeof item.content !== "string" ||
        !validDateTime(item.requested_at) ||
        !(item.response_deadline === null || validDateTime(item.response_deadline)) ||
        !Array.isArray(item.responses)
      )
        throw new Error("invalid committee clarification request");
      const responses = item.responses.map((response) => {
        if (
          !response ||
          !UUID_PATTERN.test(response.response_id ?? "") ||
          !Number.isSafeInteger(response.response_number) ||
          response.response_number < 1 ||
          typeof response.response_text !== "string" ||
          !validDateTime(response.submitted_at)
        )
          throw new Error("invalid committee clarification response");
        return {
          responseId: response.response_id,
          responseNumber: response.response_number,
          responseText: response.response_text,
          submittedAt: response.submitted_at,
        };
      });
      return {
        requestId: item.request_id,
        bidId: item.bid_id,
        bidVersion: item.bid_version,
        packageVersion: item.package_version,
        content: item.content,
        responseDeadline: item.response_deadline,
        requestedAt: item.requested_at,
        responses,
      };
    });
    return { status: "ready", requests, serverTime };
  } catch {
    return { status: "unavailable" };
  }
}

function parseTenderAddendumWorkspace(body, tenderId) {
  const item = body?.data;
  if (
    !item ||
    item.tender_id !== tenderId ||
    !UUID_PATTERN.test(item.project_id ?? "") ||
    !Number.isSafeInteger(item.package_business_version) ||
    item.package_business_version < 1 ||
    !Number.isSafeInteger(item.package_record_version) ||
    item.package_record_version < 1 ||
    !(
      item.bid_deadline === null ||
      (typeof item.bid_deadline === "string" && Number.isFinite(Date.parse(item.bid_deadline)))
    ) ||
    !Array.isArray(item.current_documents) ||
    !Array.isArray(item.pending_scope_changes) ||
    !Array.isArray(item.published_addenda)
  )
    return null;
  const documents = [];
  const documentIds = new Set();
  for (const document of item.current_documents) {
    if (
      !document ||
      !["boq", "conditions", "specifications"].includes(document.kind) ||
      !UUID_PATTERN.test(document.project_document_id ?? "") ||
      !UUID_PATTERN.test(document.file_version_id ?? "") ||
      !Number.isSafeInteger(document.version) ||
      document.version < 1 ||
      typeof document.title !== "string" ||
      typeof document.filename !== "string" ||
      typeof document.media_type !== "string" ||
      documentIds.has(document.project_document_id)
    )
      return null;
    documentIds.add(document.project_document_id);
    documents.push({
      projectDocumentId: document.project_document_id,
      kind: document.kind,
      title: document.title,
      version: document.version,
      fileVersionId: document.file_version_id,
      filename: document.filename,
      mediaType: document.media_type,
    });
  }
  const changes = [];
  for (const change of item.pending_scope_changes) {
    if (
      !change ||
      !UUID_PATTERN.test(change.clarification_id ?? "") ||
      !UUID_PATTERN.test(change.source_file_version_id ?? "") ||
      !UUID_PATTERN.test(change.requester_company_id ?? "") ||
      !Number.isSafeInteger(change.response_version) ||
      change.response_version < 1 ||
      typeof change.question_text !== "string" ||
      typeof change.answer_text !== "string" ||
      typeof change.asked_at !== "string" ||
      !Number.isFinite(Date.parse(change.asked_at)) ||
      typeof change.answered_at !== "string" ||
      !Number.isFinite(Date.parse(change.answered_at))
    )
      return null;
    changes.push({
      clarificationId: change.clarification_id,
      questionText: change.question_text,
      sourceFileVersionId: change.source_file_version_id,
      requesterCompanyId: change.requester_company_id,
      askedAt: change.asked_at,
      responseVersion: change.response_version,
      answerText: change.answer_text,
      answeredAt: change.answered_at,
    });
  }
  const publishedAddenda = [];
  const addendumNumbers = new Set();
  for (const addendum of item.published_addenda) {
    if (
      !addendum ||
      !Number.isSafeInteger(addendum.number) || addendum.number < 1 ||
      !Number.isSafeInteger(addendum.business_version) || addendum.business_version < 1 ||
      typeof addendum.issued_at !== "string" || !Number.isFinite(Date.parse(addendum.issued_at)) ||
      !(addendum.supersedes_number === null || (Number.isSafeInteger(addendum.supersedes_number) && addendum.supersedes_number > 0)) ||
      addendumNumbers.has(addendum.number)
    ) return null;
    addendumNumbers.add(addendum.number);
    publishedAddenda.push({
      number: addendum.number,
      businessVersion: addendum.business_version,
      issuedAt: addendum.issued_at,
      supersedesNumber: addendum.supersedes_number,
    });
  }
  return {
    tenderId,
    projectId: item.project_id,
    packageBusinessVersion: item.package_business_version,
    packageRecordVersion: item.package_record_version,
    bidDeadline: item.bid_deadline,
    currentDocuments: documents,
    pendingScopeChanges: changes,
    publishedAddenda,
  };
}

function parseTenderOpeningWorkspace(body, tenderId) {
  const item = body?.data;
  if (
    !item ||
    item.tender_id !== tenderId ||
    !UUID_PATTERN.test(item.project_id ?? "") ||
    !Array.isArray(item.eligible_members) ||
    typeof item.viewer_account_id !== "string" ||
    !UUID_PATTERN.test(item.viewer_account_id) ||
    !["owner-procurement-manager", "owner-tender-committee-chair", "owner-tender-committee-member"].includes(
      item.viewer_role,
    ) ||
    !["unvalidated"].includes(item.financial_envelope_protection) ||
    !item.attendance ||
    !Number.isSafeInteger(item.attendance.present_count) ||
    item.attendance.present_count < 0 ||
    !(item.attendance.required_count === null || Number.isSafeInteger(item.attendance.required_count)) ||
    !item.readiness ||
    item.readiness.can_open !== false ||
    typeof item.readiness.time_reached !== "boolean" ||
    typeof item.readiness.quorum_met !== "boolean" ||
    !Array.isArray(item.readiness.blockers)
  )
    return null;

  const blockerKinds = [
    "committee-configuration-missing",
    "opening-before-current-bid-deadline",
    "scheduled-time-not-reached",
    "attendance-threshold-not-met",
    "financial-envelope-protection-unvalidated",
  ];
  if (item.readiness.blockers.some((blocker) => !blockerKinds.includes(blocker))) return null;

  const eligibleMembers = [];
  const eligibleIds = new Set();
  for (const candidate of item.eligible_members) {
    if (
      !candidate ||
      !UUID_PATTERN.test(candidate.account_id ?? "") ||
      eligibleIds.has(candidate.account_id) ||
      typeof candidate.label !== "string" ||
      candidate.label.trim().length === 0 ||
      !["owner-tender-committee-chair", "owner-tender-committee-member"].includes(candidate.role_reference)
    )
      return null;
    eligibleIds.add(candidate.account_id);
    eligibleMembers.push({
      accountId: candidate.account_id,
      label: candidate.label.trim(),
      roleReference: candidate.role_reference,
    });
  }

  let configuration = null;
  if (item.configuration !== null) {
    const config = item.configuration;
    if (
      !config ||
      !UUID_PATTERN.test(config.id ?? "") ||
      !Number.isSafeInteger(config.version) ||
      config.version < 1 ||
      !UUID_PATTERN.test(config.chair_account_id ?? "") ||
      typeof config.opening_at !== "string" ||
      !Number.isFinite(Date.parse(config.opening_at)) ||
      !Number.isSafeInteger(config.required_attendance) ||
      config.required_attendance < 1 ||
      !Number.isSafeInteger(config.member_count) ||
      !Array.isArray(config.members) ||
      config.member_count !== config.members.length
    )
      return null;
    const ids = new Set();
    const members = [];
    for (const member of config.members) {
      if (
        !member ||
        !UUID_PATTERN.test(member.customer_account_id ?? "") ||
        ids.has(member.customer_account_id) ||
        typeof member.label !== "string" ||
        !["owner-tender-committee-chair", "owner-tender-committee-member"].includes(member.role_reference) ||
        typeof member.checked_in !== "boolean" ||
        !(
          member.checked_in_at === null ||
          (typeof member.checked_in_at === "string" && Number.isFinite(Date.parse(member.checked_in_at)))
        ) ||
        member.checked_in !== (member.checked_in_at !== null)
      )
        return null;
      ids.add(member.customer_account_id);
      members.push({
        accountId: member.customer_account_id,
        label: member.label,
        roleReference: member.role_reference,
        checkedIn: member.checked_in,
        checkedInAt: member.checked_in_at,
      });
    }
    configuration = {
      id: config.id,
      version: config.version,
      chairAccountId: config.chair_account_id,
      openingAt: config.opening_at,
      requiredAttendance: config.required_attendance,
      memberCount: config.member_count,
      members,
    };
  }

  return {
    tenderId,
    projectId: item.project_id,
    viewer: { accountId: item.viewer_account_id, roleReference: item.viewer_role },
    eligibleMembers,
    configuration,
    attendance: { presentCount: item.attendance.present_count, requiredCount: item.attendance.required_count },
    readiness: {
      canOpen: false,
      timeReached: item.readiness.time_reached,
      quorumMet: item.readiness.quorum_met,
      blockers: [...item.readiness.blockers],
    },
    financialEnvelopeProtection: item.financial_envelope_protection,
  };
}

export async function loadTenderOpeningWorkspace(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderOpeningWorkspace(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workspace = parseTenderOpeningWorkspace(await result.response.json(), tenderId);
    return workspace === null ? { status: "unavailable" } : { status: "ready", workspace };
  } catch {
    return { status: "unavailable" };
  }
}

function hasExactKeys(value, keys) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function parseTenderStatus(body, tenderId) {
  const item = body?.data;
  if (!item || item.packageId !== tenderId || !UUID_PATTERN.test(item.packageId) || !UUID_PATTERN.test(item.projectId ?? "")) return null;
  if (item.audience === "owner") {
    const counts = item.counts;
    const deadlines = item.deadlines;
    if (
      !hasExactKeys(item, [
        "audience",
        "packageId",
        "projectId",
        "packageBusinessVersion",
        "bidDeadlineVersion",
        "stage",
        "counts",
        "deadlines",
        "pendingItems",
      ]) ||
      !Number.isSafeInteger(item.packageBusinessVersion) ||
      item.packageBusinessVersion < 1 ||
      !Number.isSafeInteger(item.bidDeadlineVersion) ||
      item.bidDeadlineVersion < 1 ||
      !hasExactKeys(counts, ["registered", "qualified", "disqualified", "bidSubmitted", "noBidQualified"]) ||
      !hasExactKeys(deadlines, ["prequalification", "bid", "opening"]) ||
      !["draft", "published", "closed"].includes(item.stage) ||
      !counts ||
      !["registered", "qualified", "disqualified", "bidSubmitted", "noBidQualified"].every(
        (key) => Number.isSafeInteger(counts[key]) && counts[key] >= 0,
      ) ||
      !deadlines ||
      !["prequalification", "bid", "opening"].every(
        (key) => typeof deadlines[key] === "string" && Number.isFinite(Date.parse(deadlines[key])),
      ) ||
      !Array.isArray(item.pendingItems)
    )
      return null;
    const pendingItems = [];
    for (const pending of item.pendingItems) {
      if (
        !pending ||
        !["clarification", "addendum"].includes(pending.kind) ||
        !UUID_PATTERN.test(pending.recordId ?? "") ||
        !hasExactKeys(pending, ["kind", "recordId", "accountableParty", "ageMinutes"]) ||
        !["Design.ProjectDirector", "Contractor"].includes(pending.accountableParty) ||
        !Number.isSafeInteger(pending.ageMinutes) ||
        pending.ageMinutes < 0
      )
        return null;
      pendingItems.push({
        kind: pending.kind,
        recordId: pending.recordId,
        accountableParty: pending.accountableParty,
        ageMinutes: pending.ageMinutes,
      });
    }
    return {
      audience: "owner",
      packageId: item.packageId,
      projectId: item.projectId,
      packageBusinessVersion: item.packageBusinessVersion,
      bidDeadlineVersion: item.bidDeadlineVersion,
      stage: item.stage,
      counts: {
        registered: counts.registered,
        qualified: counts.qualified,
        disqualified: counts.disqualified,
        bidSubmitted: counts.bidSubmitted,
        noBidQualified: counts.noBidQualified,
      },
      deadlines: { prequalification: deadlines.prequalification, bid: deadlines.bid, opening: deadlines.opening },
      pendingItems,
    };
  }
  if (
    !hasExactKeys(item, [
      "audience",
      "packageId",
      "projectId",
      "stage",
      "packageBusinessVersion",
      "bidDeadlineVersion",
      "bidDeadline",
      "registration",
      "qualification",
      "acknowledgedAddendumNumbers",
      "bidStatus",
      "clarificationIds",
    ]) ||
    item.audience !== "contractor" ||
    !["draft", "published", "closed"].includes(item.stage) ||
    !Number.isSafeInteger(item.packageBusinessVersion) ||
    item.packageBusinessVersion < 1 ||
    !Number.isSafeInteger(item.bidDeadlineVersion) ||
    item.bidDeadlineVersion < 1 ||
    typeof item.bidDeadline !== "string" ||
    !Number.isFinite(Date.parse(item.bidDeadline)) ||
    !["none", "registered"].includes(item.registration) ||
    !["none", "Pass", "Fail", "not-current"].includes(item.qualification) ||
    !Array.isArray(item.acknowledgedAddendumNumbers) ||
    item.acknowledgedAddendumNumbers.some((n) => !Number.isSafeInteger(n) || n < 1) ||
    !["submitted", "not-submitted", "no-bid"].includes(item.bidStatus) ||
    !Array.isArray(item.clarificationIds) ||
    item.clarificationIds.some((id) => !UUID_PATTERN.test(id))
  )
    return null;
  return {
    audience: "contractor",
    packageId: item.packageId,
    projectId: item.projectId,
    stage: item.stage,
    packageBusinessVersion: item.packageBusinessVersion,
    bidDeadlineVersion: item.bidDeadlineVersion,
    bidDeadline: item.bidDeadline,
    registration: item.registration,
    qualification: item.qualification,
    acknowledgedAddendumNumbers: [...item.acknowledgedAddendumNumbers],
    bidStatus: item.bidStatus,
    clarificationIds: [...item.clarificationIds],
  };
}

export async function loadTenderStatus(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderStatus(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workspace = parseTenderStatus(await result.response.json(), tenderId);
    return workspace === null ? { status: "unavailable" } : { status: "ready", workspace };
  } catch {
    return { status: "unavailable" };
  }
}

export async function checkInTenderOpening(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCheckInTenderOpening(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200 && result.response.status !== 201) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    return body?.data?.status === "checked-in" ? { status: "submitted" } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function configureTenderOpening(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 0 ||
    !UUID_PATTERN.test(input.chairAccountId ?? "") ||
    !Array.isArray(input.memberAccountIds) ||
    input.memberAccountIds.length < 1 ||
    input.memberAccountIds.some((id) => !UUID_PATTERN.test(id)) ||
    new Set(input.memberAccountIds).size !== input.memberAccountIds.length ||
    !input.memberAccountIds.includes(input.chairAccountId) ||
    !Number.isSafeInteger(input.requiredAttendance) ||
    input.requiredAttendance < 1 ||
    input.requiredAttendance > input.memberAccountIds.length ||
    typeof input.openingAt !== "string" ||
    !Number.isFinite(Date.parse(input.openingAt))
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestConfigureTenderOpening(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200 && result.response.status !== 201) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    return UUID_PATTERN.test(body?.data?.id ?? "") && Number.isSafeInteger(body?.data?.version)
      ? { status: "submitted" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function configureTenderEvaluationCommand(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.tenderId ?? "") || typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) || !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 0 || !Number.isSafeInteger(input.packageVersion) || input.packageVersion < 1 ||
    typeof input.amendmentAllowed !== "boolean" || !Array.isArray(input.criteria) || input.criteria.length < 2 ||
    !Array.isArray(input.committeeAccountIds) || input.committeeAccountIds.length < 1 ||
    input.committeeAccountIds.some((id) => !UUID_PATTERN.test(id)) || new Set(input.committeeAccountIds).size !== input.committeeAccountIds.length ||
    !Array.isArray(input.approvalAccountIds) || input.approvalAccountIds.length < 1 ||
    input.approvalAccountIds.some((id) => !UUID_PATTERN.test(id)) || new Set(input.approvalAccountIds).size !== input.approvalAccountIds.length ||
    input.criteria.some((item) => !item || typeof item.criterionId !== "string" || item.criterionId.trim() === "" ||
      item.category !== "technical" || typeof item.label !== "string" || item.label.trim() === "" ||
      (item.labelAr != null && (typeof item.labelAr !== "string" || item.labelAr.trim() === "")) ||
      typeof item.weight !== "number" || item.weight < 0 || item.weight > 100 ||
      typeof item.minimumScore !== "number" || typeof item.maximumScore !== "number" || item.minimumScore >= item.maximumScore ||
      typeof item.evidenceRequired !== "boolean") ||
    input.criteria.reduce((sum, item) => sum + (typeof item?.weight === "number" ? item.weight : 0), 0) <= 0 ||
    new Set(input.criteria.map((item) => item.criterionId)).size !== input.criteria.length) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestConfigureTenderEvaluation(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200 && result.response.status !== 201) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    return UUID_PATTERN.test(body?.data?.id ?? "") && Number.isSafeInteger(body?.data?.version)
      ? { status: "submitted" }
      : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

export async function amendTenderEvaluationCriteriaCommand(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.tenderId ?? "") || typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) || !Number.isSafeInteger(input.expectedConfigurationVersion) || input.expectedConfigurationVersion < 1 ||
    !Number.isSafeInteger(input.packageVersion) || input.packageVersion < 1 || !Number.isSafeInteger(input.addendumNumber) || input.addendumNumber < 1 ||
    !Number.isSafeInteger(input.addendumVersion) || input.addendumVersion < 1 || !Array.isArray(input.criteria) || input.criteria.length < 2 ||
    input.criteria.some((item) => !item || typeof item.criterionId !== "string" || item.criterionId.trim() === "" || item.category !== "technical" ||
      typeof item.label !== "string" || item.label.trim() === "" || (item.labelAr != null && (typeof item.labelAr !== "string" || item.labelAr.trim() === "")) ||
      typeof item.weight !== "number" || item.weight < 0 || item.weight > 100 || typeof item.minimumScore !== "number" ||
      typeof item.maximumScore !== "number" || item.minimumScore >= item.maximumScore || typeof item.evidenceRequired !== "boolean") ||
    input.criteria.reduce((sum, item) => sum + (typeof item?.weight === "number" ? item.weight : 0), 0) <= 0 ||
    new Set(input.criteria.map((item) => item.criterionId)).size !== input.criteria.length) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestAmendTenderEvaluationCriteria(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200 && result.response.status !== 201) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    return UUID_PATTERN.test(body?.data?.id ?? "") && Number.isSafeInteger(body?.data?.version) ? { status: "submitted" } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

export async function loadTenderAddendumWorkspace(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderAddendumWorkspace(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workspace = parseTenderAddendumWorkspace(await result.response.json(), tenderId);
    return workspace === null ? { status: "unavailable" } : { status: "ready", workspace };
  } catch {
    return { status: "unavailable" };
  }
}

export async function publishTenderAddendum(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !UUID_PATTERN.test(input.clarificationId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.responseVersion) ||
    input.responseVersion < 1 ||
    !Array.isArray(input.affectedFileVersionIds) ||
    input.affectedFileVersionIds.length < 1 ||
    input.affectedFileVersionIds.some((id) => !UUID_PATTERN.test(id)) ||
    new Set(input.affectedFileVersionIds).size !== input.affectedFileVersionIds.length ||
    !(input.supersedesNumber === undefined || input.supersedesNumber === null || (Number.isSafeInteger(input.supersedesNumber) && input.supersedesNumber > 0))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPublishTenderAddendum(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const record = body?.data;
    return Number.isSafeInteger(record?.number) && Number.isSafeInteger(record?.business_version)
      ? { status: "published", number: record.number, businessVersion: record.business_version, supersedesNumber: record.supersedes_number ?? null }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function downloadIssuedTenderDocument(sessionHandle, dependencies, tenderId, fileVersionId) {
  if (
    typeof tenderId !== "string" ||
    !UUID_PATTERN.test(tenderId) ||
    typeof fileVersionId !== "string" ||
    !UUID_PATTERN.test(fileVersionId)
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderDocumentDownload(token, tenderId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const contentDisposition = result.response.headers.get("content-disposition");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !contentDisposition?.startsWith("attachment;") ||
    /[\r\n]/.test(contentDisposition) ||
    !/private/.test(result.response.headers.get("cache-control") ?? "") ||
    !/no-store/.test(result.response.headers.get("cache-control") ?? "") ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadProjectDocumentVersion(
  sessionHandle,
  dependencies,
  projectId,
  documentId,
  businessVersion,
  fileVersionId,
) {
  if (
    ![projectId, documentId, fileVersionId].every((id) => typeof id === "string" && UUID_PATTERN.test(id)) ||
    !Number.isSafeInteger(businessVersion) ||
    businessVersion < 1
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjectDocumentContent(token, projectId, documentId, businessVersion, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const contentDisposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !contentDisposition?.startsWith("attachment;") ||
    /[\r\n]/.test(contentDisposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadScopedEvidenceFileVersion(
  sessionHandle,
  dependencies,
  projectId,
  fileVersionId,
  owningRecordType,
  owningRecordId,
  businessVersion,
  contractId = null,
) {
  if (
    ![projectId, fileVersionId, owningRecordId].every((id) => typeof id === "string" && UUID_PATTERN.test(id)) ||
    typeof owningRecordType !== "string" || !/^[a-z][a-z0-9.-]{1,63}$/.test(owningRecordType) ||
    !Number.isSafeInteger(businessVersion) || businessVersion < 1 || businessVersion > 2147483647 ||
    (contractId !== null && (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)))
  ) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestScopedEvidenceContent(token, projectId, fileVersionId, owningRecordType, owningRecordId, businessVersion, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const contentDisposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !contentDisposition?.startsWith("attachment;") || /[\r\n]/.test(contentDisposition) ||
    !/private/i.test(cache) || !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  ) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadContractSiteHandoverAttachment(
  sessionHandle,
  dependencies,
  contractId,
  handoverId,
  businessVersion,
  fileVersionId,
) {
  if (
    ![contractId, handoverId, fileVersionId].every((id) => typeof id === "string" && UUID_PATTERN.test(id)) ||
    !Number.isSafeInteger(businessVersion) ||
    businessVersion < 1
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestContractSiteHandoverAttachment(token, contractId, handoverId, businessVersion, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    (length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadCurrentSiteFieldDrawing(sessionHandle, dependencies, contractId, shopDrawingId) {
  if (![contractId, shopDrawingId].every((id) => typeof id === "string" && UUID_PATTERN.test(id)))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCurrentSiteFieldDrawing(token, contractId, shopDrawingId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    length === null ||
    !/^\d+$/.test(length) ||
    !Number.isSafeInteger(Number(length)) ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadIssuedPenaltyRulesSource(sessionHandle, dependencies, contractId, fileVersionId) {
  if (![contractId, fileVersionId].every((id) => typeof id === "string" && UUID_PATTERN.test(id)))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIssuedPenaltyRulesSource(token, contractId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) || !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    length === null || !/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)) || !result.response.body
  ) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadDesignDrawingRevisionEvidence(
  sessionHandle,
  dependencies,
  projectId,
  drawingId,
  revisionId,
) {
  if (![projectId, drawingId, revisionId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDesignDrawingRevisionEvidence(token, projectId, drawingId, revisionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

// Spec 300: asks the Design API to open one exact revision in the Autodesk viewer. Only the UUID tuple is
// forwarded; the viewer token in a ready response is passed to the browser once and never stored here.
export async function openDesignDrawingRevisionViewer(
  sessionHandle,
  dependencies,
  projectId,
  drawingId,
  revisionId,
  retry = false,
) {
  if (![projectId, drawingId, revisionId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDesignDrawingRevisionViewer(token, projectId, drawingId, revisionId, retry === true),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status !== 200) return { status: "unavailable" };

  let body;
  try {
    body = await result.response.json();
  } catch {
    return { status: "unavailable" };
  }
  const data = body?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return { status: "unavailable" };
  if (!["not-configured", "unsupported", "preparing", "failed", "ready"].includes(data.status)) {
    return { status: "unavailable" };
  }
  if (data.status !== "ready") return { status: data.status };

  const viewer = data.viewer;
  if (
    !viewer ||
    typeof viewer !== "object" ||
    typeof viewer.document_urn !== "string" ||
    viewer.document_urn.length === 0 ||
    typeof viewer.access_token !== "string" ||
    viewer.access_token.length === 0 ||
    !Number.isSafeInteger(viewer.expires_in) ||
    viewer.expires_in < 1 ||
    !["US", "EMEA"].includes(viewer.region)
  ) {
    return { status: "unavailable" };
  }
  return {
    status: "ready",
    viewer: {
      documentUrn: viewer.document_urn,
      accessToken: viewer.access_token,
      expiresIn: viewer.expires_in,
      region: viewer.region,
    },
  };
}

// Spec 300 phase 2: site-attention notes pinned to one exact Design revision.
const SITE_NOTE_CATEGORIES = ["coordination", "tolerance", "sequence", "safety", "missing-information", "other"];

function parseDesignSiteNote(item) {
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.note_id !== "string" || !UUID_PATTERN.test(item.note_id) ||
    typeof item.revision_id !== "string" || !UUID_PATTERN.test(item.revision_id) ||
    !SITE_NOTE_CATEGORIES.includes(item.category) ||
    typeof item.title !== "string" || item.title.length === 0 ||
    typeof item.body !== "string" || item.body.length === 0 ||
    !["active", "withdrawn"].includes(item.status) ||
    typeof item.created_by_customer_account_id !== "string" || !UUID_PATTERN.test(item.created_by_customer_account_id) ||
    typeof item.created_at !== "string" || !Number.isFinite(Date.parse(item.created_at)) ||
    !(item.withdrawn_at === null || (typeof item.withdrawn_at === "string" && Number.isFinite(Date.parse(item.withdrawn_at)))) ||
    !(item.withdraw_reason === null || typeof item.withdraw_reason === "string") ||
    (item.status === "withdrawn") !== (item.withdrawn_at !== null) ||
    !Number.isSafeInteger(item.record_version) || item.record_version < 1
  ) {
    return null;
  }
  const anchor = item.anchor;
  if (
    anchor !== null &&
    !(anchor && typeof anchor === "object" && ["x", "y", "z"].every((axis) => Number.isFinite(anchor[axis])))
  ) {
    return null;
  }
  return {
    noteId: item.note_id,
    revisionId: item.revision_id,
    category: item.category,
    title: item.title,
    body: item.body,
    anchor: anchor === null ? null : { x: anchor.x, y: anchor.y, z: anchor.z },
    status: item.status,
    createdByCustomerAccountId: item.created_by_customer_account_id,
    createdAt: item.created_at,
    withdrawnAt: item.withdrawn_at,
    withdrawReason: item.withdraw_reason,
    recordVersion: item.record_version,
  };
}

async function siteNoteResponseStatus(response) {
  if (response.status === 401) return "unauthenticated";
  if (response.status === 403) return "denied";
  if (response.status === 404) return "inaccessible";
  if (response.status === 409) return "conflict";
  if (response.status === 422) return "invalid";
  return response.ok ? null : "unavailable";
}

async function readSiteNoteJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function loadDesignRevisionSiteNotes(sessionHandle, dependencies, projectId, drawingId, revisionId) {
  if (![projectId, drawingId, revisionId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDesignSiteNotes(token, projectId, drawingId, revisionId),
  );
  if (result.status !== "response") return result;
  const failure = await siteNoteResponseStatus(result.response);
  if (failure) return { status: failure };

  const body = await readSiteNoteJson(result.response);
  const data = body?.data;
  if (!data || typeof data.can_manage !== "boolean" || !Array.isArray(data.notes)) return { status: "unavailable" };
  const notes = data.notes.map(parseDesignSiteNote);
  if (notes.some((note) => note === null || note.revisionId !== revisionId)) return { status: "unavailable" };
  return { status: "ok", canManage: data.can_manage, notes };
}

async function siteNoteCommandResult(result, revisionId, successStatuses) {
  if (result.status !== "response") return result;
  const failure = await siteNoteResponseStatus(result.response);
  if (failure) return { status: failure };

  const body = await readSiteNoteJson(result.response);
  const note = parseDesignSiteNote(body?.data?.note);
  if (!note || (revisionId !== null && note.revisionId !== revisionId)) return { status: "unavailable" };
  return { status: successStatuses[result.response.status] ?? "unavailable", note };
}

// The same notes seen from a contract's current field drawing (Resident Engineer and site readers).
// The note belongs to the Design revision behind that drawing, which this caller does not name.
export async function loadFieldDrawingSiteNotes(sessionHandle, dependencies, contractId, shopDrawingId) {
  if (![contractId, shopDrawingId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestFieldDrawingSiteNotes(token, contractId, shopDrawingId),
  );
  if (result.status !== "response") return result;
  const failure = await siteNoteResponseStatus(result.response);
  if (failure) return { status: failure };

  const body = await readSiteNoteJson(result.response);
  const data = body?.data;
  if (!data || typeof data.can_manage !== "boolean" || !Array.isArray(data.notes)) return { status: "unavailable" };
  const notes = data.notes.map(parseDesignSiteNote);
  if (notes.some((note) => note === null) || new Set(notes.map((note) => note.revisionId)).size > 1) {
    return { status: "unavailable" };
  }
  return { status: "ok", canManage: data.can_manage, notes };
}

export async function addFieldDrawingSiteNote(sessionHandle, dependencies, input) {
  const { contractId, shopDrawingId } = input;
  if (![contractId, shopDrawingId, input.commandId].every((id) => UUID_PATTERN.test(id ?? ""))) {
    return { status: "invalid" };
  }
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestAddFieldDrawingSiteNote(token, contractId, shopDrawingId, {
      command_id: input.commandId,
      category: input.category,
      title: input.title,
      body: input.body,
    }),
  );
  return siteNoteCommandResult(result, null, { 201: "created", 200: "replayed" });
}

export async function withdrawFieldDrawingSiteNote(sessionHandle, dependencies, input) {
  const { contractId, shopDrawingId, noteId } = input;
  if (![contractId, shopDrawingId, noteId].every((id) => UUID_PATTERN.test(id ?? ""))) {
    return { status: "invalid" };
  }
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestWithdrawFieldDrawingSiteNote(token, contractId, shopDrawingId, noteId, { reason: input.reason }),
  );
  return siteNoteCommandResult(result, null, { 200: "withdrawn" });
}

export async function addDesignRevisionSiteNote(sessionHandle, dependencies, input) {
  const { projectId, drawingId, revisionId } = input;
  if (![projectId, drawingId, revisionId, input.commandId].every((id) => UUID_PATTERN.test(id ?? ""))) {
    return { status: "invalid" };
  }
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestAddDesignSiteNote(token, projectId, drawingId, revisionId, {
      command_id: input.commandId,
      category: input.category,
      title: input.title,
      body: input.body,
      anchor: input.anchor ?? null,
    }),
  );
  return siteNoteCommandResult(result, revisionId, { 201: "created", 200: "replayed" });
}

export async function withdrawDesignRevisionSiteNote(sessionHandle, dependencies, input) {
  const { projectId, drawingId, revisionId, noteId } = input;
  if (![projectId, drawingId, revisionId, noteId].every((id) => UUID_PATTERN.test(id ?? ""))) {
    return { status: "invalid" };
  }
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestWithdrawDesignSiteNote(token, projectId, drawingId, revisionId, noteId, { reason: input.reason }),
  );
  return siteNoteCommandResult(result, revisionId, { 200: "withdrawn" });
}

export async function downloadAssignedDesignTransmittalFile(
  sessionHandle,
  dependencies,
  projectId,
  transmittalId,
  fileVersionId,
) {
  if (![projectId, transmittalId, fileVersionId].every((id) => UUID_PATTERN.test(id ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestAssignedDesignTransmittalFile(token, projectId, transmittalId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const cache = result.response.headers.get("cache-control") ?? "";
  const disposition = result.response.headers.get("content-disposition");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadDesignConceptFile(sessionHandle, dependencies, projectId, conceptId, fileVersionId) {
  if (![projectId, conceptId, fileVersionId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDesignConceptFile(token, projectId, conceptId, fileVersionId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  const mediaType = result.response.headers.get("content-type") ?? "";
  if (!result.response.ok || !/^[-\w.+]+\/[-\w.+]+(?:;\s*charset=[-\w]+)?$/i.test(mediaType) ||
      !disposition?.startsWith("inline;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) || !/no-store/i.test(cache) ||
      result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
      !/^\d+$/.test(length ?? "") || !Number.isSafeInteger(Number(length)) || !result.response.body) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadTenderBidTeamCv(sessionHandle, dependencies, tenderId, bidId, memberId) {
  if (![tenderId, bidId, memberId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderBidTeamCv(token, tenderId, bidId, memberId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const cache = result.response.headers.get("cache-control") ?? "";
  const disposition = result.response.headers.get("content-disposition");
  return result.response.ok &&
    result.response.headers.get("content-type") === "application/octet-stream" &&
    disposition?.startsWith("attachment;") &&
    !/[\r\n]/.test(disposition) &&
    /private/.test(cache) &&
    /no-store/.test(cache) &&
    result.response.headers.get("x-content-type-options")?.toLowerCase() === "nosniff" &&
    result.response.body
    ? { status: "ready", response: result.response }
    : { status: "unavailable" };
}

export async function downloadTenderTechnicalBid(sessionHandle, dependencies, tenderId, bidId) {
  if (![tenderId, bidId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderTechnicalBid(token, tenderId, bidId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const cache = result.response.headers.get("cache-control") ?? "";
  const disposition = result.response.headers.get("content-disposition");
  return result.response.ok &&
    result.response.headers.get("content-type") === "application/octet-stream" &&
    disposition?.startsWith("attachment;") &&
    !/[\r\n]/.test(disposition) &&
    /private/.test(cache) &&
    /no-store/.test(cache) &&
    result.response.headers.get("x-content-type-options")?.toLowerCase() === "nosniff" &&
    result.response.body
    ? { status: "ready", response: result.response }
    : { status: "unavailable" };
}

export async function downloadOwnTenderBidDraftEvidence(sessionHandle, dependencies, tenderId, fileVersionId) {
  if (![tenderId, fileVersionId].every((id) => UUID_PATTERN.test(id ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestOwnTenderBidEvidence(token, tenderId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const cache = result.response.headers.get("cache-control") ?? "";
  const disposition = result.response.headers.get("content-disposition");
  return result.response.ok &&
    result.response.headers.get("content-type") === "application/octet-stream" &&
    disposition?.startsWith("attachment;") &&
    !/[\r\n]/.test(disposition) &&
    /private/i.test(cache) &&
    /no-store/i.test(cache) &&
    result.response.headers.get("x-content-type-options")?.toLowerCase() === "nosniff" &&
    result.response.body
    ? { status: "ready", response: result.response }
    : { status: "unavailable" };
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {object} dependencies
 * @param {{requireProjectId?:boolean}} [options]
 */
export async function loadMyTenderEvaluations(sessionHandle, dependencies, { requireProjectId = true } = {}) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMyTenderEvaluations(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = parseMyTenderEvaluationsResponse(await result.response.json(), { requireProjectId });
    return items === null ? { status: "unavailable" } : { status: "ready", tenders: items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadMyTenderOpenings(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMyTenderOpenings(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const openings = parseMyTenderOpeningsResponse(await result.response.json());
    return openings === null ? { status: "unavailable" } : { status: "ready", openings };
  } catch {
    return { status: "unavailable" };
  }
}

/** Owner request 11 Dec 2026 (UX plan): tenders whose bidder questions the consultant project director answers. */
export async function loadMyTenderClarificationsToAnswer(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMyTenderClarificationsToAnswer(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  // 404: a server older than this list; Home then simply shows no bidder-question row.
  if (result.response.status === 403 || result.response.status === 404) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const tenders = parseMyTenderClarificationsToAnswerResponse(await result.response.json());
    return tenders === null ? { status: "unavailable" } : { status: "ready", tenders };
  } catch {
    return { status: "unavailable" };
  }
}

function parseMyTenderClarificationsToAnswerResponse(body) {
  if (!Array.isArray(body?.data)) return null;
  const tenders = [];
  for (const item of body.data) {
    if (
      !isRecord(item) ||
      typeof item.tender_id !== "string" ||
      !UUID_PATTERN.test(item.tender_id) ||
      typeof item.project_id !== "string" ||
      !UUID_PATTERN.test(item.project_id) ||
      typeof item.package_number !== "string" ||
      !Number.isInteger(item.questions) ||
      !Number.isInteger(item.waiting) ||
      item.waiting < 0 ||
      item.waiting > item.questions ||
      !(item.oldest_waiting_at === null || typeof item.oldest_waiting_at === "string")
    )
      return null;
    tenders.push({
      tenderId: item.tender_id,
      projectId: item.project_id,
      packageNumber: item.package_number,
      questions: item.questions,
      waiting: item.waiting,
      oldestWaitingAt: item.oldest_waiting_at,
    });
  }
  return tenders;
}

export async function loadActiveTenderWorkFields(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderWorkFields(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workFields = parseTenderWorkFieldsResponse(await result.response.json());
    return workFields === null ? { status: "unavailable" } : { status: "ready", workFields };
  } catch {
    return { status: "unavailable" };
  }
}

function parseTenderSetupWorkFields(body) {
  if (
    !Array.isArray(body?.data) ||
    !isRecord(body.meta) ||
    typeof body.meta.data_as_of !== "string" ||
    !Number.isFinite(Date.parse(body.meta.data_as_of))
  )
    return null;
  const ids = new Set();
  const codes = new Set();
  const workFields = [];
  for (const item of body.data) {
    if (
      !item ||
      !UUID_PATTERN.test(item.id ?? "") ||
      typeof item.code !== "string" ||
      item.code.trim().length === 0 ||
      item.code.length > 64 ||
      typeof item.label !== "string" ||
      item.label.trim().length === 0 ||
      item.label.length > 160 ||
      typeof item.active !== "boolean" ||
      ids.has(item.id) ||
      codes.has(item.code.trim())
    )
      return null;
    ids.add(item.id);
    codes.add(item.code.trim());
    workFields.push({ id: item.id, code: item.code.trim(), label: item.label.trim(), active: item.active });
  }
  return workFields;
}

function parseTenderCriteriaVersionList(body, projectId, workFieldId) {
  const item = body?.data;
  if (
    !item ||
    !isRecord(body.meta) ||
    typeof body.meta.data_as_of !== "string" ||
    !Number.isFinite(Date.parse(body.meta.data_as_of)) ||
    item.project_id !== projectId ||
    item.work_field_id !== workFieldId ||
    !Array.isArray(item.versions) ||
    !(item.active_version === null || isRecord(item.active_version))
  )
    return null;

  const versions = [];
  const versionsByIdentity = new Set();
  for (const version of item.versions) {
    if (
      !version ||
      !UUID_PATTERN.test(version.id ?? "") ||
      !Number.isSafeInteger(version.version) ||
      version.version < 1 ||
      !isRecord(version.standard_document) ||
      Object.keys(version.standard_document).length === 0 ||
      typeof version.active !== "boolean" ||
      versionsByIdentity.has(`${version.id}:${version.version}`)
    )
      return null;
    versionsByIdentity.add(`${version.id}:${version.version}`);
    versions.push({
      id: version.id,
      version: version.version,
      standardDocument: version.standard_document,
      active: version.active,
    });
  }

  let activeVersion = null;
  if (item.active_version !== null) {
    const selected = item.active_version;
    if (
      !UUID_PATTERN.test(selected.criteria_id ?? "") ||
      !Number.isSafeInteger(selected.criteria_version) ||
      selected.criteria_version < 1
    )
      return null;
    const match = versions.find(
      (version) =>
        version.id === selected.criteria_id && version.version === selected.criteria_version && version.active,
    );
    if (!match || versions.filter((version) => version.active).length !== 1) return null;
    activeVersion = { criteriaId: selected.criteria_id, criteriaVersion: selected.criteria_version };
  } else if (versions.some((version) => version.active)) {
    return null;
  }

  return { status: "ready", projectId, workFieldId, versions, activeVersion };
}

/** @param {string|null|undefined} sessionHandle @param {object} dependencies */
export async function loadTenderSetupWorkFields(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderSetupWorkFields(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workFields = parseTenderSetupWorkFields(await result.response.json());
    return workFields === null ? { status: "unavailable" } : { status: "ready", workFields };
  } catch {
    return { status: "unavailable" };
  }
}

/** @param {string|null|undefined} sessionHandle @param {object} dependencies @param {string} projectId @param {string} workFieldId */
export async function loadTenderSetupCriteriaVersions(sessionHandle, dependencies, projectId, workFieldId) {
  if (!UUID_PATTERN.test(projectId ?? "") || !UUID_PATTERN.test(workFieldId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderSetupCriteriaVersions(token, projectId, workFieldId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const parsed = parseTenderCriteriaVersionList(await result.response.json(), projectId, workFieldId);
    return parsed ?? { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

/** @param {string|null|undefined} sessionHandle @param {object} dependencies @param {{commandId:string,route:string,method:string,payload:object}} command */
export async function submitTenderSetupCommand(sessionHandle, dependencies, command) {
  let allowedRoute = false;
  if (typeof command?.route === "string") {
    const workFieldId = command.route.match(/^\/api\/v1\/tender-work-fields\/([0-9a-f-]{36})$/i)?.[1];
    const projectCriteria = command.route.match(
      /^\/api\/v1\/projects\/([0-9a-f-]{36})\/tender-work-fields\/([0-9a-f-]{36})\/(criteria-versions|criteria-active-version)$/i,
    );
    allowedRoute =
      (command.method === "POST" && command.route === "/api/v1/tender-work-fields") ||
      (command.method === "PATCH" && workFieldId !== undefined && UUID_PATTERN.test(workFieldId)) ||
      (command.method === "POST" &&
        projectCriteria?.[3] === "criteria-versions" &&
        UUID_PATTERN.test(projectCriteria[1]) &&
        UUID_PATTERN.test(projectCriteria[2])) ||
      (command.method === "PUT" &&
        projectCriteria?.[3] === "criteria-active-version" &&
        UUID_PATTERN.test(projectCriteria[1]) &&
        UUID_PATTERN.test(projectCriteria[2]));
  }
  if (
    typeof command?.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(command.commandId) ||
    !allowedRoute ||
    !isRecord(command.payload)
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderSetupCommand(token, command),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    return isRecord(body?.data) ? { status: "saved" } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function publishTenderPackage(sessionHandle, dependencies, projectId, input) {
  if (!tenderPublicationPayloadIsValid(projectId, input)) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPublishTenderPackage(
      token,
      projectId,
      {
        work_field_id: input.workFieldId,
        scope: { kind: input.scope.kind, section_refs: input.scope.sectionRefs },
        boq_file_version_id: input.boqFileVersionId,
        penalty_rules_file_version_id: input.penaltyRulesFileVersionId ?? null,
        specification_file_version_ids: input.specificationFileVersionIds,
        condition_file_version_ids: input.conditionFileVersionIds,
        proposed_penalty_text: input.proposedPenaltyText,
        bid_bond_required: input.bidBondRequired,
        ...(input.bidBondRequired ? { bid_bond_requirement_text: input.bidBondRequirementText } : {}),
        required_evidence_formats: input.requiredEvidenceFormats,
        required_evidence_expiry: input.requiredEvidenceExpiry,
        prequalification: {
          initial_deadline: input.prequalification.initialDeadline,
          resubmission_deadline: input.prequalification.resubmissionDeadline,
          resubmission_rule: input.prequalification.resubmissionRule,
          clarification_deadline: input.prequalification.clarificationDeadline ?? null,
        },
        bid_deadline: input.bidDeadline,
        opening_at: input.openingAt,
        alternatives_allowed: input.alternativesAllowed === true,
      },
      input.commandId,
    ),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const body = await result.response.json();
      const blockers = parseTenderPublicationBlockers(body);
      return blockers === null ? { status: "invalid" } : { status: "blocked", blockers };
    } catch {
      return { status: "invalid" };
    }
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const tenderId = body?.data?.record?.recordId;
    const packageNumber = body?.data?.packageNumber;
    if (!UUID_PATTERN.test(tenderId ?? "") || typeof packageNumber !== "string" || packageNumber.trim().length === 0) {
      return { status: "unavailable" };
    }
    return { status: "published", tenderId, packageNumber };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadTenderEvaluationQueue(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderEvaluationQueue(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const queue = parseTenderEvaluationQueueResponse(await result.response.json(), tenderId);
    return queue === null ? { status: "unavailable" } : { status: "ready", queue };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadTenderPrequalificationEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    typeof input !== "object" ||
    !UUID_PATTERN.test(input.tenderId) ||
    !UUID_PATTERN.test(input.registrationId) ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    typeof input.evidenceKind !== "string" ||
    input.evidenceKind.length === 0 ||
    !(input.expiresAt === null || /^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) ||
    !input.file ||
    typeof input.file !== "object"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUploadEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const version = body?.data;
    if (
      !version ||
      typeof version !== "object" ||
      typeof version.file_version_id !== "string" ||
      !UUID_PATTERN.test(version.file_version_id)
    )
      return { status: "unavailable" };
    return {
      status: result.response.status === 201 ? "created" : "replayed",
      evidence: {
        fileVersionId: version.file_version_id,
        filename: typeof version.filename === "string" ? version.filename : input.file.name,
        mediaType: typeof version.media_type === "string" ? version.media_type : "",
        evidenceKind: input.evidenceKind,
        serverRecordedAt: typeof version.server_recorded_at === "string" ? version.server_recorded_at : "",
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitTenderPrequalification(sessionHandle, dependencies, input) {
  if (
    !input ||
    typeof input !== "object" ||
    !UUID_PATTERN.test(input.tenderId) ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    input.evidenceFileVersionIds.length < 1 ||
    input.evidenceFileVersionIds.length > 20 ||
    input.evidenceFileVersionIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id)) ||
    new Set(input.evidenceFileVersionIds).size !== input.evidenceFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSubmitPrequalification(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const resultId = body?.data?.result_id;
    if (typeof resultId !== "string" || !UUID_PATTERN.test(resultId)) return { status: "unavailable" };
    return { status: "submitted", resultId };
  } catch {
    return { status: "unavailable" };
  }
}

export async function evaluateTenderPrequalification(sessionHandle, dependencies, input) {
  if (
    !input ||
    typeof input !== "object" ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !UUID_PATTERN.test(input.attemptId ?? "") ||
    !Number.isSafeInteger(input.attemptVersion) ||
    input.attemptVersion < 1 ||
    !UUID_PATTERN.test(input.requirementsVersionId ?? "") ||
    !["Pass", "Fail"].includes(input.decision) ||
    (input.decision === "Fail" && (typeof input.reason !== "string" || input.reason.trim().length === 0)) ||
    !(input.reason === null || input.reason === undefined || typeof input.reason === "string")
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestEvaluatePrequalification(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 202) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return typeof data?.result_id === "string" && UUID_PATTERN.test(data.result_id)
      ? { status: "submitted", resultId: data.result_id }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitTenderClarification(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !UUID_PATTERN.test(input.sourceFileVersionId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    typeof input.questionText !== "string" ||
    input.questionText.trim().length === 0 ||
    input.questionText.length > 10000
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSubmitClarification(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const clarificationId = data?.ref?.record_id;
    return typeof clarificationId === "string" && UUID_PATTERN.test(clarificationId)
      ? { status: "submitted", clarificationId }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitTenderCommitteeClarificationResponse(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !UUID_PATTERN.test(input.requestId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    typeof input.responseText !== "string" ||
    input.responseText.trim().length === 0 ||
    input.responseText.length > 10000
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSubmitTenderCommitteeClarificationResponse(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 201 && result.response.status !== 200) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.status === "submitted" && UUID_PATTERN.test(data.response_id ?? "")
      ? { status: "submitted", responseId: data.response_id }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function answerTenderClarification(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !UUID_PATTERN.test(input.clarificationId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.questionVersion) ||
    input.questionVersion < 1 ||
    !["OutOfScope", "ScopeChangePending", "Answered"].includes(input.status) ||
    typeof input.answerText !== "string" ||
    input.answerText.trim().length === 0 ||
    input.answerText.length > 10000 ||
    !(
      input.reason === null ||
      (typeof input.reason === "string" && input.reason.trim().length > 0 && input.reason.length <= 10000)
    ) ||
    (input.status === "OutOfScope" && input.reason === null)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestAnswerClarification(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  return result.response.status === 202 || result.response.status === 200
    ? { status: "answered" }
    : { status: "unavailable" };
}

export async function acknowledgeTenderAddendum(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !Number.isSafeInteger(input.number) ||
    input.number < 1 ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.addendumVersion) ||
    input.addendumVersion < 1
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestAcknowledgeAddendum(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  return result.response.ok ? { status: "acknowledged" } : { status: "unavailable" };
}

function parseMySealedTenderBidResponse(body, tenderId) {
  const item = body?.data;
  const validNullableId = (value) => value === null || (typeof value === "string" && UUID_PATTERN.test(value));
  if (
    !item ||
    typeof item !== "object" ||
    item.tender_id !== tenderId ||
    !Number.isSafeInteger(item.package_business_version) ||
    item.package_business_version < 1 ||
    !Number.isSafeInteger(item.package_record_version) ||
    item.package_record_version < 1 ||
    !validNullableId(item.draft_id) ||
    !validNullableId(item.technical_file_version_id) ||
    !validNullableId(item.financial_envelope_id) ||
    !Object.hasOwn(item, "revision") ||
    !["not-started", "open", "submitted"].includes(item.status)
  )
    return null;
  let receipt = null;
  if (item.receipt !== null) {
    if (
      item.receipt?.record_type !== "tender.bid" ||
      !UUID_PATTERN.test(item.receipt.record_id ?? "") ||
      item.receipt.business_version !== 1 ||
      typeof item.receipt.server_received_at !== "string" ||
      !Number.isFinite(Date.parse(item.receipt.server_received_at))
    )
      return null;
    receipt = {
      recordId: item.receipt.record_id,
      businessVersion: item.receipt.business_version,
      serverReceivedAt: item.receipt.server_received_at,
    };
  }
  if ((item.status === "submitted") !== (receipt !== null)) return null;
  let revision = null;
  if (item.revision !== null) {
    if (
      !item.revision ||
      !hasExactKeys(item.revision, [
        "current_bid_id",
        "current_bid_version",
        "expected_concurrency_version",
        "deadline_at",
        "deadline_version",
      ]) ||
      !UUID_PATTERN.test(item.revision.current_bid_id ?? "") ||
      !Number.isSafeInteger(item.revision.current_bid_version) ||
      item.revision.current_bid_version < 1 ||
      !Number.isSafeInteger(item.revision.expected_concurrency_version) ||
      item.revision.expected_concurrency_version < 1 ||
      typeof item.revision.deadline_at !== "string" ||
      !Number.isFinite(Date.parse(item.revision.deadline_at)) ||
      !Number.isSafeInteger(item.revision.deadline_version) ||
      item.revision.deadline_version < 1
    )
      return null;
    revision = {
      currentBidId: item.revision.current_bid_id,
      currentBidVersion: item.revision.current_bid_version,
      expectedConcurrencyVersion: item.revision.expected_concurrency_version,
      deadlineAt: item.revision.deadline_at,
      deadlineVersion: item.revision.deadline_version,
    };
  }
  if ((item.status === "submitted") !== (revision !== null)) return null;
  const sourceTeam = item.status === "submitted" ? item.team_members : item.draft_team_members;
  if (!Array.isArray(sourceTeam)) return null;
  const teamMemberIds = new Set();
  const teamMembers = [];
  for (const member of sourceTeam) {
    if (
      !member ||
      typeof member !== "object" ||
      !UUID_PATTERN.test(member.member_id ?? "") ||
      teamMemberIds.has(member.member_id) ||
      typeof member.name !== "string" ||
      !member.name.trim() ||
      typeof member.role !== "string" ||
      !member.role.trim() ||
      !UUID_PATTERN.test(member.cv_file_version_id ?? "") ||
      member.cv_version !== 1
    )
      return null;
    teamMemberIds.add(member.member_id);
    teamMembers.push({
      memberId: member.member_id,
      name: member.name,
      role: member.role,
      cvFileVersionId: member.cv_file_version_id,
      cvVersion: 1,
    });
  }
  return {
    tenderId,
    packageBusinessVersion: item.package_business_version,
    packageRecordVersion: item.package_record_version,
    draftId: item.draft_id,
    status: item.status,
    technicalFileVersionId: item.technical_file_version_id,
    financialEnvelopeId: item.financial_envelope_id,
    teamMembers,
    receipt,
    revision,
  };
}

export async function loadTenderTechnicalReview(sessionHandle, dependencies, tenderId) {
  if (!UUID_PATTERN.test(tenderId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderTechnicalReview(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !data ||
      data.tender_id !== tenderId ||
      !UUID_PATTERN.test(data.project_id ?? "") ||
      !Number.isSafeInteger(data.package_version) ||
      !Number.isSafeInteger(data.package_record_version) ||
      !Number.isSafeInteger(data.configuration_version) ||
      !(data.technical_pass_mark_percentage === undefined || data.technical_pass_mark_percentage === null || (typeof data.technical_pass_mark_percentage === "number" && data.technical_pass_mark_percentage >= 0 && data.technical_pass_mark_percentage <= 100)) ||
      !(data.alternative_minimum_assessments === undefined || data.alternative_minimum_assessments === null || (Number.isSafeInteger(data.alternative_minimum_assessments) && data.alternative_minimum_assessments > 0)) ||
      !(data.alternative_decision_authority_account_id === undefined || data.alternative_decision_authority_account_id === null || UUID_PATTERN.test(data.alternative_decision_authority_account_id)) ||
      !Array.isArray(data.criteria) ||
      !Array.isArray(data.bids)
    )
      return { status: "unavailable" };
    const criteria = data.criteria.map((item) => ({
      criterionId: item.criterion_id,
      label: item.label,
      labelAr: item.label_ar ?? null,
      weight: item.weight,
      minimumScore: item.minimum_score,
      maximumScore: item.maximum_score,
      evidenceRequired: item.evidence_required,
    }));
    const bids = data.bids.map((bid) => ({
      bidId: bid.bid_id,
      companyId: bid.company_id,
      bidVersion: bid.bid_version,
      packageVersion: bid.package_version,
      technicalFileVersionId: bid.technical_file_version_id,
      teamMembers: bid.team_members,
      assessmentVersion: bid.assessment_version,
      assessmentId: bid.assessment_id ?? null,
      weightedScorePercentage: bid.weighted_score_percentage,
      scores: bid.scores,
    }));
    if (
      criteria.some(
        (item) =>
          typeof item.criterionId !== "string" ||
          typeof item.label !== "string" ||
          (item.labelAr !== null && typeof item.labelAr !== "string") ||
          typeof item.weight !== "number" ||
          typeof item.minimumScore !== "number" ||
          typeof item.maximumScore !== "number",
      ) ||
      bids.some(
        (bid) =>
          !UUID_PATTERN.test(bid.bidId ?? "") ||
          !UUID_PATTERN.test(bid.companyId ?? "") ||
          !UUID_PATTERN.test(bid.technicalFileVersionId ?? "") ||
          (bid.assessmentId !== null && !UUID_PATTERN.test(bid.assessmentId ?? "")) ||
          !Array.isArray(bid.teamMembers) ||
          !Array.isArray(bid.scores),
      )
    )
      return { status: "unavailable" };
    return {
      status: "ready",
      workspace: {
        tenderId,
        projectId: data.project_id,
        packageVersion: data.package_version,
        packageRecordVersion: data.package_record_version,
        configurationVersion: data.configuration_version,
        alternativeMinimumAssessments: data.alternative_minimum_assessments ?? null,
        alternativeDecisionAuthorityAccountId: data.alternative_decision_authority_account_id ?? null,
        technicalPassMarkPercentage: data.technical_pass_mark_percentage ?? null,
        criteria,
        bids,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

function parseTenderAlternativeList(body, tenderId, bidId) {
  const data = body?.data;
  if (!data || data.tender_id !== tenderId || data.bid_id !== bidId ||
    !Number.isSafeInteger(data.package_version) || data.package_version < 1 ||
    !Number.isSafeInteger(data.bid_version) || data.bid_version < 1 || !Array.isArray(data.alternatives)) return null;
  const alternatives = [];
  for (const item of data.alternatives) {
    if (!item || !UUID_PATTERN.test(item.alternative_id ?? "") || typeof item.title !== "string" || !item.title.trim() ||
      typeof item.rationale !== "string" || !item.rationale.trim() || !["draft", "submitted", "review_requested", "decided"].includes(item.status) ||
      !Number.isSafeInteger(item.business_version) || item.business_version < 1 ||
      !Number.isSafeInteger(item.package_version) || item.package_version < 1 ||
      !Number.isSafeInteger(item.bid_version) || item.bid_version < 1 ||
      !Array.isArray(item.evidence) || !Array.isArray(item.assessments) || !item.permissions ||
      typeof item.permissions.can_refer !== "boolean" || typeof item.permissions.can_assess !== "boolean" ||
      typeof item.permissions.can_decide !== "boolean") return null;
    const evidence = item.evidence.map((file) => {
      if (!file || !UUID_PATTERN.test(file.file_version_id ?? "") || typeof file.content_url !== "string") return null;
      let url;
      try { url = new URL(file.content_url, "https://api.invalid"); } catch { return null; }
      const expected = `/api/v1/tenders/${tenderId}/bids/${bidId}/alternatives/${item.alternative_id}/evidence/${file.file_version_id}/content`;
      if (!file.content_url.startsWith("/") || url.origin !== "https://api.invalid" || url.pathname !== expected || url.search || url.hash) return null;
      return { fileVersionId: file.file_version_id };
    });
    if (evidence.some((file) => file === null) || new Set(evidence.map((file) => file.fileVersionId)).size !== evidence.length) return null;
    let referral = null;
    if (item.referral !== null) {
      if (!item.referral || !Number.isSafeInteger(item.referral.configuration_version) || item.referral.configuration_version < 1 ||
        typeof item.referral.requested_at !== "string" || !Number.isFinite(Date.parse(item.referral.requested_at))) return null;
      referral = { configurationVersion: item.referral.configuration_version, requestedAt: item.referral.requested_at };
    }
    const assessments = item.assessments.map((assessment) => {
      if (!assessment || !Number.isSafeInteger(assessment.assessment_version) || assessment.assessment_version < 1 ||
        typeof assessment.assessor_role !== "string" || !["compliant", "non_compliant"].includes(assessment.decision) ||
        typeof assessment.reason !== "string" || !assessment.reason.trim() || typeof assessment.recorded_at !== "string" ||
        !Number.isFinite(Date.parse(assessment.recorded_at))) return null;
      return { assessmentVersion: assessment.assessment_version, assessorRole: assessment.assessor_role,
        decision: assessment.decision, reason: assessment.reason, recordedAt: assessment.recorded_at };
    });
    if (assessments.some((assessment) => assessment === null)) return null;
    let decision = null;
    if (item.decision !== null) {
      if (!item.decision || !["admissible", "not_admissible"].includes(item.decision.decision) ||
        typeof item.decision.reason !== "string" || !item.decision.reason.trim() || typeof item.decision.decided_at !== "string" ||
        !Number.isFinite(Date.parse(item.decision.decided_at)) || typeof item.decision.eligible_for_future_recommendation !== "boolean" ||
        item.decision.eligible_for_future_recommendation !== (item.decision.decision === "admissible")) return null;
      decision = { decision: item.decision.decision, reason: item.decision.reason, decidedAt: item.decision.decided_at,
        eligibleForFutureRecommendation: item.decision.eligible_for_future_recommendation };
    }
    alternatives.push({ alternativeId: item.alternative_id, title: item.title, rationale: item.rationale, status: item.status,
      businessVersion: item.business_version, packageVersion: item.package_version, bidVersion: item.bid_version,
      evidence, referral, assessments, decision,
      permissions: { canRefer: item.permissions.can_refer, canAssess: item.permissions.can_assess, canDecide: item.permissions.can_decide } });
  }
  if (new Set(alternatives.map((item) => item.alternativeId)).size !== alternatives.length) return null;
  return { tenderId, packageVersion: data.package_version, bidId, bidVersion: data.bid_version, alternatives };
}

export async function loadTenderAlternatives(sessionHandle, dependencies, tenderId, bidId) {
  if (!UUID_PATTERN.test(tenderId ?? "") || !UUID_PATTERN.test(bidId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestTenderAlternatives(token, tenderId, bidId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const list = parseTenderAlternativeList(await result.response.json(), tenderId, bidId);
    return list ? { status: "ready", list } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

export async function commandTenderAlternative(sessionHandle, dependencies, input) {
  if (!UUID_PATTERN.test(input?.tenderId ?? "") || !UUID_PATTERN.test(input?.bidId ?? "") ||
    (input.alternativeId !== undefined && !UUID_PATTERN.test(input.alternativeId ?? "")) ||
    typeof input.commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    typeof input.path !== "string" || !(input.path === "" || /^\/(?:evidence|commands:submit|commands:request-committee-review|committee-assessments|commands:decide|commands:delete)$/.test(input.path)) ||
    !(input.file instanceof Blob || (input.payload && typeof input.payload === "object" && !Array.isArray(input.payload)))) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestTenderAlternativeCommand(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (!body?.data || typeof body.data !== "object" || Array.isArray(body.data)) return { status: "unavailable" };
    const data = {};
    if (body.data.alternative_id !== undefined) {
      if (!UUID_PATTERN.test(body.data.alternative_id)) return { status: "unavailable" };
      data.alternativeId = body.data.alternative_id;
    }
    if (body.data.business_version !== undefined) {
      if (!Number.isSafeInteger(body.data.business_version) || body.data.business_version < 1) return { status: "unavailable" };
      data.businessVersion = body.data.business_version;
    }
    if (body.data.status !== undefined) {
      if (typeof body.data.status !== "string") return { status: "unavailable" };
      data.alternativeStatus = body.data.status;
    }
    if (body.data.file_version_id !== undefined) {
      if (!UUID_PATTERN.test(body.data.file_version_id)) return { status: "unavailable" };
      data.fileVersionId = body.data.file_version_id;
    }
    if (body.data.assessment_version !== undefined) {
      if (!Number.isSafeInteger(body.data.assessment_version) || body.data.assessment_version < 1) return { status: "unavailable" };
      data.assessmentVersion = body.data.assessment_version;
    }
    // The API answers with the whole alternative: no decision yet is null, a recorded one is an object.
    const decision = body.data.decision?.decision ?? body.data.decision;
    if (decision !== undefined && decision !== null) {
      if (!["admissible", "not_admissible"].includes(decision)) return { status: "unavailable" };
      data.decision = decision;
    }
    return { status: "recorded", ...data };
  } catch { return { status: "unavailable" }; }
}

export async function downloadTenderAlternativeEvidence(sessionHandle, dependencies, input) {
  if (![input?.tenderId, input?.bidId, input?.alternativeId, input?.fileVersionId].every((id) => UUID_PATTERN.test(id ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestTenderAlternativeEvidence(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function loadTenderEvaluationConfigurationWorkspace(sessionHandle, dependencies, tenderId) {
  if (!UUID_PATTERN.test(tenderId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderEvaluationConfigurationWorkspace(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !data || data.tender_id !== tenderId || !UUID_PATTERN.test(data.project_id ?? "") ||
      !Number.isSafeInteger(data.package_version) || !Number.isSafeInteger(data.package_record_version) ||
      !Number.isSafeInteger(data.expected_version) || data.expected_version < 0 ||
      !Array.isArray(data.committee_candidates) || !Array.isArray(data.approval_candidates) || !Array.isArray(data.published_addenda)
    ) return { status: "unavailable" };
    const parseCandidates = (items) => items.map((item) => ({
      accountId: item.account_id,
      label: item.label,
      roleReference: item.role_reference,
    }));
    const committeeCandidates = parseCandidates(data.committee_candidates);
    const approvalCandidates = parseCandidates(data.approval_candidates);
    const publishedAddenda = data.published_addenda.map((item) => ({ number: item.number, businessVersion: item.business_version }));
    const validCandidates = (items) => items.every((item) =>
      UUID_PATTERN.test(item.accountId ?? "") && typeof item.label === "string" && item.label.trim() !== "" &&
      typeof item.roleReference === "string" && item.roleReference !== "",
    ) && new Set(items.map((item) => item.accountId)).size === items.length;
    if (!validCandidates(committeeCandidates) || !validCandidates(approvalCandidates) ||
      publishedAddenda.some((item) => !Number.isSafeInteger(item.number) || item.number < 1 || !Number.isSafeInteger(item.businessVersion) || item.businessVersion < 1) ||
      new Set(publishedAddenda.map((item) => `${item.number}:${item.businessVersion}`)).size !== publishedAddenda.length) return { status: "unavailable" };
    let configuration = null;
    if (data.configuration !== null) {
      const source = data.configuration;
      if (!source || !UUID_PATTERN.test(source.id ?? "") || !Number.isSafeInteger(source.version) ||
        source.version < 1 || source.package_version !== data.package_version ||
        !(source.criteria_addendum_id === null || UUID_PATTERN.test(source.criteria_addendum_id ?? "")) ||
        typeof source.amendment_allowed !== "boolean" || !Array.isArray(source.criteria) ||
        !Array.isArray(source.committee_account_ids) || !Array.isArray(source.approval_account_ids)) return { status: "unavailable" };
      const criteria = source.criteria.map((item) => ({
        criterionId: item.criterion_id, category: item.category, label: item.label, labelAr: item.label_ar ?? null,
        weight: item.weight, minimumScore: item.minimum_score, maximumScore: item.maximum_score,
        evidenceRequired: item.evidence_required,
      }));
      if (criteria.length < 2 || criteria.some((item) => typeof item.criterionId !== "string" ||
        item.category !== "technical" || typeof item.label !== "string" ||
        (item.labelAr !== null && typeof item.labelAr !== "string") || typeof item.weight !== "number" ||
        typeof item.minimumScore !== "number" || typeof item.maximumScore !== "number" ||
        item.weight < 0 || item.weight > 100 || item.minimumScore >= item.maximumScore ||
        typeof item.evidenceRequired !== "boolean") || new Set(criteria.map((item) => item.criterionId)).size !== criteria.length) return { status: "unavailable" };
      const accountIdsValid = (ids) => ids.every((id) => UUID_PATTERN.test(id)) && new Set(ids).size === ids.length;
      if (!accountIdsValid(source.committee_account_ids) || !accountIdsValid(source.approval_account_ids)) return { status: "unavailable" };
      const alternativeMinimumAssessments = source.alternative_minimum_assessments ?? null;
      const alternativeDecisionAuthorityAccountId = source.alternative_decision_authority_account_id ?? null;
      const technicalPassMarkPercentage = source.technical_pass_mark_percentage ?? null;
      if ((technicalPassMarkPercentage !== null && (typeof technicalPassMarkPercentage !== "number" || technicalPassMarkPercentage < 0 || technicalPassMarkPercentage > 100)) ||
        (alternativeMinimumAssessments !== null && (!Number.isSafeInteger(alternativeMinimumAssessments) || alternativeMinimumAssessments < 1 || alternativeMinimumAssessments > source.committee_account_ids.length)) ||
        (alternativeDecisionAuthorityAccountId !== null && (!UUID_PATTERN.test(alternativeDecisionAuthorityAccountId) || !source.committee_account_ids.includes(alternativeDecisionAuthorityAccountId)))) return { status: "unavailable" };
      configuration = {
        id: source.id, version: source.version, amendmentAllowed: source.amendment_allowed,
        criteriaAddendumId: source.criteria_addendum_id ?? null, criteria,
        committeeAccountIds: source.committee_account_ids,
        approvalAccountIds: source.approval_account_ids,
        alternativeMinimumAssessments, alternativeDecisionAuthorityAccountId, technicalPassMarkPercentage,
      };
    }
    return { status: "ready", workspace: {
      tenderId, projectId: data.project_id, packageVersion: data.package_version,
      packageRecordVersion: data.package_record_version, expectedVersion: data.expected_version,
      configuration, committeeCandidates, approvalCandidates, publishedAddenda,
    } };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadTenderCommitteeClarificationHistory(sessionHandle, dependencies, tenderId) {
  if (!UUID_PATTERN.test(tenderId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderCommitteeClarificationHistory(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!Array.isArray(data)) return { status: "unavailable" };
    const requests = data.map((item) => {
      if (
        !UUID_PATTERN.test(item?.request_id ?? "") ||
        !UUID_PATTERN.test(item?.bid_id ?? "") ||
        typeof item.recipient !== "string" ||
        typeof item.content !== "string" ||
        typeof item.requested_at !== "string" ||
        !Array.isArray(item.responses)
      )
        throw new Error("invalid committee history");
      return {
        requestId: item.request_id,
        bidId: item.bid_id,
        bidVersion: item.bid_version,
        packageVersion: item.package_version,
        recipient: item.recipient,
        content: item.content,
        responseDeadline: item.response_deadline,
        requestedAt: item.requested_at,
        responses: item.responses.map((reply) => ({
          responseId: reply.response_id,
          responseNumber: reply.response_number,
          responseText: reply.response_text,
          submittedAt: reply.submitted_at,
        })),
      };
    });
    return { status: "ready", requests };
  } catch {
    return { status: "unavailable" };
  }
}

export async function createTenderCommitteeClarificationRequest(sessionHandle, dependencies, input) {
  if (
    !UUID_PATTERN.test(input?.tenderId ?? "") ||
    !UUID_PATTERN.test(input?.bidId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    typeof input.recipient !== "string" ||
    typeof input.content !== "string" ||
    !input.content.trim()
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCreateTenderCommitteeClarification(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json()).data;
    return UUID_PATTERN.test(data?.request_id ?? "")
      ? { status: "recorded", requestId: data.request_id }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function recordTenderTechnicalAssessment(sessionHandle, dependencies, input) {
  if (
    !UUID_PATTERN.test(input?.tenderId ?? "") ||
    !UUID_PATTERN.test(input?.bidId ?? "") ||
    !Array.isArray(input.scores) ||
    !input.scores.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRecordTenderTechnicalAssessment(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return UUID_PATTERN.test(data?.assessment_id ?? "") &&
      Number.isSafeInteger(data?.assessment_version) &&
      typeof data?.weighted_score_percentage === "number"
      ? {
          status: "recorded",
          assessmentId: data.assessment_id,
          assessmentVersion: data.assessment_version,
          weightedScorePercentage: data.weighted_score_percentage,
        }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadMySealedTenderBid(sessionHandle, dependencies, tenderId) {
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMySealedTenderBid(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const bid = parseMySealedTenderBidResponse(await result.response.json(), tenderId);
    return bid ? { status: "ready", bid } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSealedTenderBidEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !["technical", "financial", "team_cv", "revision_technical", "revision_financial"].includes(input.envelope) ||
    ((input.envelope === "revision_technical" || input.envelope === "revision_financial") && !UUID_PATTERN.test(input.bidId ?? "")) ||
    (input.envelope === "team_cv" &&
      (!UUID_PATTERN.test(input.memberId ?? "") ||
        typeof input.name !== "string" ||
        !input.name.trim() ||
        typeof input.role !== "string" ||
        !input.role.trim())) ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !input.file ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUploadSealedBidEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (data?.envelope !== input.envelope) return { status: "unavailable" };
    if (
      input.envelope === "revision_technical" &&
      UUID_PATTERN.test(data?.bid_id ?? "") &&
      data.bid_id === input.bidId &&
      UUID_PATTERN.test(data?.file_version_id ?? "")
    ) {
      return {
        status: "uploaded",
        bidId: data.bid_id,
        fileVersionId: data.file_version_id,
        envelope: "revision_technical",
      };
    }
    if (
      input.envelope === "revision_financial" &&
      UUID_PATTERN.test(data?.draft_id ?? "") &&
      data.draft_id === input.bidId &&
      UUID_PATTERN.test(data?.financial_envelope_id ?? "")
    ) {
      return {
        status: "uploaded",
        draftId: data.draft_id,
        financialEnvelopeId: data.financial_envelope_id,
        envelope: "revision_financial",
      };
    }
    if (!UUID_PATTERN.test(data?.draft_id ?? "")) return { status: "unavailable" };
    if (input.envelope === "technical" && UUID_PATTERN.test(data?.file_version_id ?? "")) {
      return { status: "uploaded", draftId: data.draft_id, fileVersionId: data.file_version_id, envelope: "technical" };
    }
    if (input.envelope === "financial" && UUID_PATTERN.test(data?.financial_envelope_id ?? "")) {
      return {
        status: "uploaded",
        draftId: data.draft_id,
        financialEnvelopeId: data.financial_envelope_id,
        envelope: "financial",
      };
    }
    if (
      input.envelope === "team_cv" &&
      UUID_PATTERN.test(data?.member_id ?? "") &&
      UUID_PATTERN.test(data?.cv_file_version_id ?? "") &&
      data?.cv_version === 1
    ) {
      return {
        status: "uploaded",
        draftId: data.draft_id,
        memberId: data.member_id,
        name: data.name,
        role: data.role,
        fileVersionId: data.cv_file_version_id,
        cvVersion: 1,
        envelope: "team_cv",
      };
    }
    return { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitSealedTenderBid(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.packageVersion) ||
    input.packageVersion < 1 ||
    !UUID_PATTERN.test(input.technicalFileVersionId ?? "") ||
    !UUID_PATTERN.test(input.financialEnvelopeId ?? "") ||
    input.technicalFileVersionId === input.financialEnvelopeId ||
    (input.teamMembers !== undefined &&
      (!Array.isArray(input.teamMembers) ||
        input.teamMembers.some(
          (member) =>
            !member ||
            !UUID_PATTERN.test(member.member_id ?? "") ||
            typeof member.name !== "string" ||
            !member.name.trim() ||
            typeof member.role !== "string" ||
            !member.role.trim() ||
            !UUID_PATTERN.test(member.cv_file_version_id ?? "") ||
            member.cv_version !== 1,
        )))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSubmitSealedBid(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const body = await result.response.clone().json();
      if (body?.error?.code === "ADDENDA_ACKNOWLEDGEMENT_REQUIRED") {
        return { status: "addenda-unacknowledged" };
      }
    } catch {
      // Keep malformed or unknown 422 responses on the generic path.
    }
    return { status: "invalid" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.record_type === "tender.bid" &&
      UUID_PATTERN.test(data.record_id ?? "") &&
      Number.isSafeInteger(data.business_version) &&
      data.business_version >= 1 &&
      typeof data.server_received_at === "string" &&
      Number.isFinite(Date.parse(data.server_received_at))
      ? {
          status: "submitted",
          receipt: {
            recordId: data.record_id,
            businessVersion: data.business_version,
            serverReceivedAt: data.server_received_at,
          },
        }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function reviseSealedTenderBid(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    !UUID_PATTERN.test(input.currentBidId ?? "") ||
    !UUID_PATTERN.test(input.technicalFileVersionId ?? "") ||
    !UUID_PATTERN.test(input.financialEnvelopeId ?? "") ||
    input.technicalFileVersionId === input.financialEnvelopeId ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    ![input.expectedConcurrencyVersion, input.businessVersion, input.currentBidVersion, input.packageVersion].every(
      (value) => Number.isSafeInteger(value) && value >= 1,
    )
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReviseSealedTenderBid(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const code = (await result.response.clone().json())?.error?.code;
      if (code === "ADDENDA_ACKNOWLEDGEMENT_REQUIRED") return { status: "addenda-unacknowledged" };
      if (code === "TENDER_WINDOW_CLOSED") return { status: "window-closed" };
    } catch {
      // Fall through to the generic invalid command result when the response is not JSON.
    }
    return { status: "invalid" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.record_type === "tender.bid" &&
      UUID_PATTERN.test(data.record_id ?? "") &&
      Number.isSafeInteger(data.business_version) &&
      data.business_version >= 1 &&
      typeof data.server_received_at === "string" &&
      Number.isFinite(Date.parse(data.server_received_at))
      ? {
          status: "revised",
          receipt: {
            recordId: data.record_id,
            businessVersion: data.business_version,
            serverReceivedAt: data.server_received_at,
          },
        }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function extendTenderBidDeadline(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    typeof input.deadlineAt !== "string" ||
    !Number.isFinite(Date.parse(input.deadlineAt)) ||
    typeof input.reason !== "string" ||
    !input.reason.trim() ||
    input.reason.length > 1000
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestExtendTenderBidDeadline(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.record_type === "tender.bid-deadline" &&
      UUID_PATTERN.test(data.record_id ?? "") &&
      Number.isSafeInteger(data.business_version) &&
      data.business_version >= 2 &&
      typeof data.deadline_at === "string" &&
      Number.isFinite(Date.parse(data.deadline_at))
      ? { status: "extended", deadlineAt: data.deadline_at, deadlineVersion: data.business_version }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = new Set(["architectural", "structural", "mep", "low-current", "civil"]);
const COMMENT_STATES = new Set(["open", "in-progress", "resolved", "closed", "disputed", "on-hold"]);
const COMMENT_ACTIONS = new Set([
  "design.comment.respond",
  "design.comment.resolve",
  "design.comment.close",
  "design.comment.dispute",
]);

/** A pinned comment's spot on the drawing: { x, y, z } finite numbers, null when not pinned, false when malformed. */
function designCommentAnchor(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 3 || !["x", "y", "z"].every((key) => keys.includes(key))) return false;
  if (!["x", "y", "z"].every((key) => typeof value[key] === "number" && Number.isFinite(value[key]))) return false;
  return { x: value.x, y: value.y, z: value.z };
}

function sameDesignCommentAnchor(left, right) {
  if (left === null || right === null) return left === right;
  return left.x === right.x && left.y === right.y && left.z === right.z;
}

function parseCommentRecord(item, projectId, { detail = false } = {}) {
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.id !== "string" ||
    !UUID_PATTERN.test(item.id) ||
    item.projectId !== projectId ||
    typeof item.drawingId !== "string" ||
    !UUID_PATTERN.test(item.drawingId) ||
    typeof item.drawingNumber !== "string" ||
    item.drawingNumber.trim().length === 0 ||
    typeof item.discipline !== "string" ||
    !DISCIPLINES.has(item.discipline) ||
    typeof item.revisionId !== "string" ||
    !UUID_PATTERN.test(item.revisionId) ||
    (!(
      item.latestCorrectingRevisionId === null ||
      (typeof item.latestCorrectingRevisionId === "string" && UUID_PATTERN.test(item.latestCorrectingRevisionId))
    ) &&
      !detail) ||
    !["major", "minor"].includes(item.classification) ||
    typeof item.text !== "string" ||
    item.text.trim().length === 0 ||
    typeof item.state !== "string" ||
    !COMMENT_STATES.has(item.state) ||
    typeof item.assignedReviewerCustomerAccountId !== "string" ||
    !UUID_PATTERN.test(item.assignedReviewerCustomerAccountId) ||
    typeof item.assignedEngineerCustomerAccountId !== "string" ||
    !UUID_PATTERN.test(item.assignedEngineerCustomerAccountId) ||
    (!["engineer", "reviewer", "workspace"].includes(item.viewerSide) && !detail) ||
    !Number.isSafeInteger(item.recordVersion) ||
    item.recordVersion < 1 ||
    !Number.isSafeInteger(item.businessVersion) ||
    item.businessVersion < 1 ||
    typeof item.recordedAt !== "string" ||
    !Number.isFinite(Date.parse(item.recordedAt)) ||
    !Array.isArray(item.viewerActions) ||
    item.viewerActions.some((action) => !COMMENT_ACTIONS.has(action))
  )
    return null;
  const anchor = designCommentAnchor(item.anchor);
  if (anchor === false) return null;

  const parsed = {
    id: item.id,
    projectId,
    drawingId: item.drawingId,
    drawingNumber: item.drawingNumber.trim(),
    discipline: item.discipline,
    revisionId: item.revisionId,
    latestCorrectingRevisionId: item.latestCorrectingRevisionId ?? null,
    classification: item.classification,
    text: item.text,
    state: item.state,
    assignedReviewerCustomerAccountId: item.assignedReviewerCustomerAccountId,
    assignedEngineerCustomerAccountId: item.assignedEngineerCustomerAccountId,
    viewerSide: item.viewerSide ?? null,
    viewerActions: [...new Set(item.viewerActions)],
    recordVersion: item.recordVersion,
    businessVersion: item.businessVersion,
    recordedAt: item.recordedAt,
    anchor,
  };

  if (!detail) return parsed;
  if (
    typeof item.authorCustomerAccountId !== "string" ||
    !UUID_PATTERN.test(item.authorCustomerAccountId) ||
    !(
      item.latestCorrectingFileVersionId === null ||
      (typeof item.latestCorrectingFileVersionId === "string" && UUID_PATTERN.test(item.latestCorrectingFileVersionId))
    ) ||
    !Array.isArray(item.eligibleCorrectionRevisions) ||
    !Array.isArray(item.responses) ||
    !Array.isArray(item.history)
  )
    return null;
  const eligibleCorrectionRevisions = [];
  for (const revision of item.eligibleCorrectionRevisions) {
    if (
      !revision ||
      typeof revision !== "object" ||
      typeof revision.revisionId !== "string" ||
      !UUID_PATTERN.test(revision.revisionId) ||
      typeof revision.revisionCode !== "string" ||
      revision.revisionCode.trim().length === 0 ||
      !Number.isSafeInteger(revision.businessVersion) ||
      revision.businessVersion < 1
    )
      return null;
    eligibleCorrectionRevisions.push({
      revisionId: revision.revisionId,
      revisionCode: revision.revisionCode,
      businessVersion: revision.businessVersion,
    });
  }
  const responses = [];
  for (const response of item.responses) {
    if (
      !response ||
      typeof response !== "object" ||
      !Number.isSafeInteger(response.cycleNumber) ||
      response.cycleNumber < 1 ||
      typeof response.authorCustomerAccountId !== "string" ||
      !UUID_PATTERN.test(response.authorCustomerAccountId) ||
      typeof response.text !== "string" ||
      response.text.trim().length === 0 ||
      !(
        response.correctingRevisionId === null ||
        (typeof response.correctingRevisionId === "string" && UUID_PATTERN.test(response.correctingRevisionId))
      ) ||
      typeof response.recordedAt !== "string" ||
      !Number.isFinite(Date.parse(response.recordedAt))
    )
      return null;
    responses.push({
      cycleNumber: response.cycleNumber,
      authorCustomerAccountId: response.authorCustomerAccountId,
      text: response.text,
      correctingRevisionId: response.correctingRevisionId,
      recordedAt: response.recordedAt,
    });
  }
  const history = [];
  for (const event of item.history) {
    if (
      !event ||
      typeof event !== "object" ||
      typeof event.transition !== "string" ||
      !(event.fromState === null || (typeof event.fromState === "string" && COMMENT_STATES.has(event.fromState))) ||
      typeof event.toState !== "string" ||
      !COMMENT_STATES.has(event.toState) ||
      typeof event.actorCustomerAccountId !== "string" ||
      !UUID_PATTERN.test(event.actorCustomerAccountId) ||
      !(event.explanation === null || typeof event.explanation === "string") ||
      typeof event.occurredAt !== "string" ||
      !Number.isFinite(Date.parse(event.occurredAt))
    )
      return null;
    history.push({
      transition: event.transition,
      fromState: event.fromState,
      toState: event.toState,
      actorCustomerAccountId: event.actorCustomerAccountId,
      explanation: event.explanation,
      occurredAt: event.occurredAt,
    });
  }
  return {
    ...parsed,
    authorCustomerAccountId: item.authorCustomerAccountId,
    latestCorrectingFileVersionId: item.latestCorrectingFileVersionId,
    eligibleCorrectionRevisions,
    responses,
    history,
  };
}

function parseDesignCommentsResponse(body, projectId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    body.data.projectId !== projectId ||
    !Array.isArray(body.data.comments) ||
    !body.page ||
    typeof body.page !== "object" ||
    !Number.isSafeInteger(body.page.itemCount) ||
    body.page.itemCount < 0 ||
    body.page.itemCount > 100 ||
    !(
      body.page.nextCursor === null ||
      (typeof body.page.nextCursor === "string" &&
        body.page.nextCursor.length <= 512 &&
        /^dc1_[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(body.page.nextCursor))
    ) ||
    !body.meta ||
    typeof body.meta !== "object" ||
    typeof body.meta.correlation_id !== "string" ||
    !UUID_PATTERN.test(body.meta.correlation_id) ||
    typeof body.meta.data_as_of !== "string" ||
    !Number.isFinite(Date.parse(body.meta.data_as_of)) ||
    !Number.isSafeInteger(body.meta.source_version) ||
    body.meta.source_version < 1
  )
    return null;
  const comments = body.data.comments.map((item) => parseCommentRecord(item, projectId));
  if (comments.some((item) => item === null) || comments.length !== body.page.itemCount) return null;
  return { comments, nextCursor: body.page.nextCursor };
}

async function decodeDesignComments(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const parsed = parseDesignCommentsResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadProjectDesignComments(sessionHandle, dependencies, projectId, cursor = null, pageSize = 25) {
  if (
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId) ||
    !(
      cursor === null ||
      (typeof cursor === "string" && cursor.length <= 512 && /^dc1_[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(cursor))
    ) ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestComments(token, projectId, cursor, pageSize),
  );
  return result.status === "response" ? decodeDesignComments(result.response, projectId) : result;
}

/** Display labels sent with one comment (owner request 16 Dec 2026); anything unexpected is dropped. */
function commentContext(value) {
  const labels = (map) =>
    Object.fromEntries(
      Object.entries(map && typeof map === "object" && !Array.isArray(map) ? map : {}).filter(
        ([key, label]) => UUID_PATTERN.test(key) && typeof label === "string" && label.length > 0 && label.length <= 255,
      ),
    );
  return {
    people: labels(value?.people),
    revisionCodes: labels(value?.revisionCodes),
    drawingTitle: typeof value?.drawingTitle === "string" && value.drawingTitle.length > 0 ? value.drawingTitle : null,
  };
}

export async function loadProjectDesignComment(sessionHandle, dependencies, projectId, commentId) {
  if (
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId) ||
    typeof commentId !== "string" ||
    !UUID_PATTERN.test(commentId)
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestComment(token, projectId, commentId),
  );
  if (result.status !== "response") return result;
  const response = result.response;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const body = await response.json();
    const comment = body?.data?.comment;
    if (!comment || comment.id !== commentId) return { status: "unavailable" };
    const parsed = parseCommentRecord({ ...comment, viewerSide: null }, projectId, { detail: true });
    return parsed === null ? { status: "unavailable" } : { status: "ready", comment: parsed, context: commentContext(body?.data?.context) };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitDesignCommentCommand(sessionHandle, dependencies, input) {
  const actions = new Set(["respond", "resolve", "close", "dispute"]);
  if (
    !input ||
    typeof input !== "object" ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.commentId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !actions.has(input.action) ||
    !Number.isSafeInteger(input.expectedRecordVersion) ||
    input.expectedRecordVersion < 1 ||
    !Number.isSafeInteger(input.expectedBusinessVersion) ||
    input.expectedBusinessVersion < 1
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCommand(token, input),
  );
  if (result.status !== "response") return result;
  const response = result.response;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const comment = (await response.json())?.data?.comment;
    const expectedState = {
      respond: "in-progress",
      resolve: "resolved",
      close: "closed",
      dispute: "disputed",
    }[input.action];
    if (
      comment?.id !== input.commentId ||
      !Number.isSafeInteger(comment.recordVersion) ||
      comment.recordVersion <= input.expectedRecordVersion ||
      comment.state !== expectedState
    ) {
      return { status: "unavailable" };
    }
    return { status: "submitted", recordVersion: comment.recordVersion, state: comment.state };
  } catch {
    return { status: "unavailable" };
  }
}

export async function raiseDesignComment(sessionHandle, dependencies, input) {
  if (
    !input || typeof input !== "object" ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.revisionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !["major", "minor"].includes(input.classification) ||
    typeof input.text !== "string" || input.text.trim().length === 0 || input.text.length > 10000 ||
    designCommentAnchor(input.anchor) === false
  ) return { status: "invalid" };
  const anchor = designCommentAnchor(input.anchor);

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRaise(token, { ...input, anchor }),
  );
  if (result.status !== "response") return result;
  const response = result.response;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (response.status === 404) return { status: "inaccessible" };
  if (response.status === 422) return { status: "invalid" };
  if (response.status === 409) {
    const errorCode = (await response.json().catch(() => null))?.error?.code;
    return { status: errorCode === "DISCIPLINE_FROZEN" ? "frozen" : "conflict" };
  }
  if (response.status !== 200 && response.status !== 201) return { status: "unavailable" };

  try {
    const comment = (await response.json())?.data?.comment;
    if (
      !comment || typeof comment !== "object" ||
      !UUID_PATTERN.test(comment.id ?? "") || comment.projectId !== input.projectId ||
      !UUID_PATTERN.test(comment.drawingId ?? "") || !UUID_PATTERN.test(comment.revisionId ?? "") || comment.revisionId !== input.revisionId ||
      !["major", "minor"].includes(comment.classification) || comment.classification !== input.classification ||
      typeof comment.text !== "string" || comment.text !== input.text.trim() || comment.state !== "open" ||
      !UUID_PATTERN.test(comment.authorCustomerAccountId ?? "") ||
      !Number.isSafeInteger(comment.recordVersion) || comment.recordVersion !== 1 ||
      !Number.isSafeInteger(comment.businessVersion) || comment.businessVersion !== 1 ||
      typeof comment.recordedAt !== "string" || !Number.isFinite(Date.parse(comment.recordedAt)) ||
      designCommentAnchor(comment.anchor) === false ||
      !sameDesignCommentAnchor(designCommentAnchor(comment.anchor), anchor)
    ) return { status: "unavailable" };
    return {
      status: response.status === 201 ? "raised" : "replayed",
      comment: {
        id: comment.id,
        projectId: comment.projectId,
        drawingId: comment.drawingId,
        revisionId: comment.revisionId,
        classification: comment.classification,
        text: comment.text,
        state: comment.state,
        authorCustomerAccountId: comment.authorCustomerAccountId,
        recordedAt: comment.recordedAt,
        anchor,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

function parseDesignDrawingResponse(body, projectId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    body.data.project_id !== projectId ||
    !Array.isArray(body.data.drawings)
  )
    return null;

  const drawings = [];
  for (const item of body.data.drawings) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      !UUID_PATTERN.test(item.id) ||
      item.project_id !== projectId ||
      typeof item.discipline !== "string" ||
      !DISCIPLINES.has(item.discipline) ||
      typeof item.drawing_number !== "string" ||
      item.drawing_number.trim().length === 0 ||
      typeof item.title !== "string" ||
      item.title.trim().length === 0 ||
      typeof item.drawing_type !== "string" ||
      item.drawing_type.trim().length === 0 ||
      !(item.scale === null || typeof item.scale === "string") ||
      !optionalSheetText(item.sheet_size) ||
      !(item.projection === undefined || item.projection === null || SHEET_PROJECTIONS.has(item.projection)) ||
      !optionalSheetText(item.cad_reference) ||
      item.status !== "draft" ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      !Number.isSafeInteger(item.business_revision) ||
      item.business_revision < 1 ||
      typeof item.registered_at !== "string" ||
      !Number.isFinite(Date.parse(item.registered_at))
    )
      return null;

    drawings.push({
      id: item.id,
      discipline: item.discipline,
      drawingNumber: item.drawing_number,
      title: item.title,
      drawingType: item.drawing_type,
      scale: item.scale,
      // Older APIs do not send sheet details yet; read them as empty.
      sheetSize: item.sheet_size ?? null,
      projection: item.projection ?? null,
      cadReference: item.cad_reference ?? null,
      status: item.status,
      recordVersion: item.record_version,
      businessRevision: item.business_revision,
      registeredAt: item.registered_at,
    });
  }

  return { drawings };
}

function parseDesignDependenciesResponse(body, projectId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    !body.meta ||
    typeof body.meta !== "object" ||
    typeof body.meta.correlation_id !== "string" ||
    !UUID_PATTERN.test(body.meta.correlation_id) ||
    typeof body.meta.data_as_of !== "string" ||
    !Number.isFinite(Date.parse(body.meta.data_as_of)) ||
    !Number.isSafeInteger(body.meta.source_version) ||
    body.meta.source_version < 1 ||
    body.data.project_id !== projectId ||
    !Array.isArray(body.data.dependencies) ||
    !Array.isArray(body.data.recordable_pairs)
  )
    return null;

  const recordablePairs = [];
  for (const pair of body.data.recordable_pairs) {
    if (
      !pair || typeof pair !== "object" ||
      !DISCIPLINES.has(pair.upstream_discipline) || !DISCIPLINES.has(pair.blocked_discipline) ||
      pair.upstream_discipline === pair.blocked_discipline
    ) return null;
    recordablePairs.push({ upstreamDiscipline: pair.upstream_discipline, blockedDiscipline: pair.blocked_discipline });
  }

  const dependencies = [];
  for (const item of body.data.dependencies) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      !UUID_PATTERN.test(item.id) ||
      item.project_id !== projectId ||
      typeof item.upstream_discipline !== "string" ||
      !DISCIPLINES.has(item.upstream_discipline) ||
      typeof item.blocked_discipline !== "string" ||
      !DISCIPLINES.has(item.blocked_discipline) ||
      item.upstream_discipline === item.blocked_discipline ||
      typeof item.reason !== "string" ||
      item.reason.trim().length === 0 ||
      item.reason.length > 2000 ||
      typeof item.responsible_customer_account_id !== "string" ||
      !UUID_PATTERN.test(item.responsible_customer_account_id) ||
      typeof item.recorded_by_customer_account_id !== "string" ||
      !UUID_PATTERN.test(item.recorded_by_customer_account_id) ||
      !["open", "closed"].includes(item.status) ||
      !Number.isSafeInteger(item.record_version) || item.record_version < 1 ||
      !Number.isSafeInteger(item.business_revision) || item.business_revision < 1 ||
      typeof item.recorded_at !== "string" ||
      !Number.isFinite(Date.parse(item.recorded_at)) ||
      !(item.resolution === null || (typeof item.resolution === "string" && item.resolution.length > 0 && item.resolution.length <= 2000)) ||
      !(item.closed_by_customer_account_id === null || (typeof item.closed_by_customer_account_id === "string" && UUID_PATTERN.test(item.closed_by_customer_account_id))) ||
      !(item.closed_at === null || (typeof item.closed_at === "string" && Number.isFinite(Date.parse(item.closed_at)))) ||
      typeof item.can_close !== "boolean" ||
      (item.can_close && item.status !== "open") ||
      (item.status === "open" && (item.resolution !== null || item.closed_by_customer_account_id !== null || item.closed_at !== null)) ||
      (item.status === "closed" && (!item.resolution || !item.closed_by_customer_account_id || !item.closed_at || item.can_close))
    )
      return null;

    dependencies.push({
      id: item.id,
      upstreamDiscipline: item.upstream_discipline,
      blockedDiscipline: item.blocked_discipline,
      reason: item.reason,
      responsibleCustomerAccountId: item.responsible_customer_account_id,
      recordedByCustomerAccountId: item.recorded_by_customer_account_id,
      status: item.status,
      recordVersion: item.record_version,
      businessRevision: item.business_revision,
      recordedAt: item.recorded_at,
      resolution: item.resolution,
      closedByCustomerAccountId: item.closed_by_customer_account_id,
      closedAt: item.closed_at,
      canClose: item.can_close,
    });
  }

  return { dependencies, recordablePairs };
}

async function decodeDesignDependencies(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 404 || response.status === 403) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const parsed = parseDesignDependenciesResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestDependencies:(accessToken:string,projectId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignDependencies(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDependencies(token, projectId),
  );
  return result.status === "response" ? decodeDesignDependencies(result.response, projectId) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestResponsibles:(accessToken:string,input:{projectId:string,upstreamDiscipline:string,blockedDiscipline:string})=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{projectId:string,upstreamDiscipline:string,blockedDiscipline:string}} input
 */
export async function loadDesignDependencyResponsibles(sessionHandle, dependencies, input) {
  if (
    typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
    !DISCIPLINES.has(input.upstreamDiscipline) || !DISCIPLINES.has(input.blockedDiscipline) ||
    input.upstreamDiscipline === input.blockedDiscipline
  ) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestResponsibles(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };

  try {
    const body = await result.response.json();
    if (
      !body?.meta || typeof body.meta !== "object" || !UUID_PATTERN.test(body.meta.correlation_id ?? "") ||
      typeof body.meta.data_as_of !== "string" || !Number.isFinite(Date.parse(body.meta.data_as_of)) ||
      !Number.isSafeInteger(body.meta.source_version) || body.meta.source_version < 1 ||
      body?.data?.project_id !== input.projectId || !Array.isArray(body.data.items)
    ) return { status: "unavailable" };
    const ids = new Set();
    const items = [];
    for (const item of body.data.items) {
      if (
        !item || typeof item !== "object" || typeof item.customer_account_id !== "string" ||
        !UUID_PATTERN.test(item.customer_account_id) || ids.has(item.customer_account_id) ||
        typeof item.label !== "string" || !item.label.trim() || item.label.length > 255
      ) return { status: "unavailable" };
      ids.add(item.customer_account_id);
      items.push({ customerAccountId: item.customer_account_id, label: item.label });
    }
    return { status: "ready", items };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestRecord:(accessToken:string,input:{projectId:string,commandId:string,upstreamDiscipline:string,blockedDiscipline:string,reason:string,responsibleCustomerAccountId:string})=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{projectId:string,commandId:string,upstreamDiscipline:string,blockedDiscipline:string,reason:string,responsibleCustomerAccountId:string}} input
 */
export async function recordDesignDependency(sessionHandle, dependencies, input) {
  const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
  if (
    typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
    typeof input?.commandId !== "string" || !UUID_PATTERN.test(input.commandId) ||
    !DISCIPLINES.has(input.upstreamDiscipline) || !DISCIPLINES.has(input.blockedDiscipline) ||
    input.upstreamDiscipline === input.blockedDiscipline || reason.length === 0 || reason.length > 2000 ||
    typeof input.responsibleCustomerAccountId !== "string" || !UUID_PATTERN.test(input.responsibleCustomerAccountId)
  ) return { status: "invalid" };

  const command = { ...input, reason };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRecord(token, command),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) {
    try {
      const code = (await result.response.json())?.error?.code;
      return { status: code === "DEPENDENCY_OWNER_NOT_ELIGIBLE" ? "ineligible" : "forbidden" };
    } catch {
      return { status: "forbidden" };
    }
  }
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };

  try {
    const body = await result.response.json();
    const item = body?.data;
    if (
      !body?.meta || !UUID_PATTERN.test(body.meta.correlation_id ?? "") ||
      typeof body.meta.data_as_of !== "string" || !Number.isFinite(Date.parse(body.meta.data_as_of)) ||
      !Number.isSafeInteger(body.meta.source_version) || body.meta.source_version < 1 ||
      !item || item.project_id !== command.projectId || !UUID_PATTERN.test(item.id ?? "") ||
      item.upstream_discipline !== command.upstreamDiscipline || item.blocked_discipline !== command.blockedDiscipline ||
      item.reason !== command.reason || item.responsible_customer_account_id !== command.responsibleCustomerAccountId ||
      item.status !== "open" || item.record_version !== 1 || item.business_revision !== 1 ||
      !UUID_PATTERN.test(item.recorded_by_customer_account_id ?? "") ||
      typeof item.recorded_at !== "string" || !Number.isFinite(Date.parse(item.recorded_at)) ||
      item.resolution !== null || item.closed_by_customer_account_id !== null || item.closed_at !== null || item.can_close !== false
    ) return { status: "unavailable" };
    return { status: "recorded" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestClose:(accessToken:string,input:{projectId:string,dependencyId:string,commandId:string,expectedRecordVersion:number,resolution:string})=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{projectId:string,dependencyId:string,commandId:string,expectedRecordVersion:number,resolution:string}} input
 */
export async function closeDesignDependency(sessionHandle, dependencies, input) {
  if (
    typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
    typeof input?.dependencyId !== "string" || !UUID_PATTERN.test(input.dependencyId) ||
    typeof input?.commandId !== "string" || !UUID_PATTERN.test(input.commandId) ||
    !Number.isSafeInteger(input.expectedRecordVersion) || input.expectedRecordVersion < 1 ||
    typeof input.resolution !== "string" || !input.resolution.trim() || input.resolution.length > 2000
  ) return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestClose(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "forbidden" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) {
    try {
      const code = (await result.response.json())?.error?.code;
      return { status: code === "VERSION_CONFLICT" ? "stale" : "conflict" };
    } catch {
      return { status: "conflict" };
    }
  }
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };

  try {
    const body = await result.response.json();
    const item = body?.data;
    if (
      !body?.meta || typeof body.meta !== "object" || !UUID_PATTERN.test(body.meta.correlation_id ?? "") ||
      typeof body.meta.data_as_of !== "string" || !Number.isFinite(Date.parse(body.meta.data_as_of)) ||
      !Number.isSafeInteger(body.meta.source_version) || body.meta.source_version < 1 ||
      !item || typeof item !== "object" || item.id !== input.dependencyId || item.project_id !== input.projectId ||
      item.status !== "closed" || item.record_version !== input.expectedRecordVersion + 1 ||
      !Number.isSafeInteger(item.business_revision) || item.business_revision < 2 ||
      item.resolution !== input.resolution.trim() || typeof item.closed_by_customer_account_id !== "string" ||
      !UUID_PATTERN.test(item.closed_by_customer_account_id) || typeof item.closed_at !== "string" ||
      !Number.isFinite(Date.parse(item.closed_at))
    ) return { status: "unavailable" };
    return { status: "closed" };
  } catch {
    return { status: "unavailable" };
  }
}

async function decodeDesignDrawings(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 404 || response.status === 403) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const parsed = parseDesignDrawingResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestDrawings:(accessToken:string,projectId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignDrawings(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDrawings(token, projectId),
  );
  return result.status === "response" ? decodeDesignDrawings(result.response, projectId) : result;
}

const SHEET_PROJECTIONS = new Set(["first-angle", "third-angle"]);

/** A sheet detail from the API: absent (older API), null or text. */
function optionalSheetText(value) {
  return value === undefined || value === null || typeof value === "string";
}

/** Optional sheet details typed by the designer: null or text within the API's limits. */
function validSheetDetailsInput(input) {
  const fits = (value, max) => value === null || value === undefined || (typeof value === "string" && value.trim().length <= max);
  return (
    fits(input?.scale, 64) &&
    fits(input?.sheetSize, 32) &&
    fits(input?.cadReference, 128) &&
    (input?.projection === null || input?.projection === undefined || SHEET_PROJECTIONS.has(input.projection))
  );
}

async function decodeDesignDrawingSheetDetails(response, input) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "forbidden" };
  if (response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) {
    try {
      const code = (await response.json())?.error?.code;
      if (code === "DISCIPLINE_FROZEN") return { status: "frozen" };
      return { status: "stale" };
    } catch {
      return { status: "stale" };
    }
  }
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      item.id !== input.drawingId ||
      item.project_id !== input.projectId ||
      !optionalSheetText(item.scale) ||
      !optionalSheetText(item.sheet_size) ||
      !(item.projection === null || SHEET_PROJECTIONS.has(item.projection)) ||
      !optionalSheetText(item.cad_reference) ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1
    )
      return { status: "unavailable" };
    return {
      status: "saved",
      recordVersion: item.record_version,
      scale: item.scale ?? null,
      sheetSize: item.sheet_size ?? null,
      projection: item.projection ?? null,
      cadReference: item.cad_reference ?? null,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * The designer saves a drawing's optional sheet details (owner decision 10 Dec 2026).
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestSave:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,drawingId:string,expectedRecordVersion:number,scale:string|null,sheetSize:string|null,projection:string|null,cadReference:string|null}} input
 */
export async function submitDesignDrawingSheetDetails(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.drawingId].every((value) => typeof value === "string" && UUID_PATTERN.test(value)) ||
    !Number.isSafeInteger(input?.expectedRecordVersion) ||
    input.expectedRecordVersion < 1 ||
    !validSheetDetailsInput(input)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestSave(token, input));
  return result.status === "response" ? decodeDesignDrawingSheetDetails(result.response, input) : result;
}

async function decodeDesignDrawingRegistration(response, input) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "forbidden" };
  if (response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) {
    try {
      const code = (await response.json())?.error?.code;
      if (code === "DRAWING_NUMBER_ALREADY_EXISTS") return { status: "duplicate" };
      if (code === "DISCIPLINE_FROZEN") return { status: "frozen" };
      return { status: "conflict" };
    } catch {
      return { status: "conflict" };
    }
  }
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      !UUID_PATTERN.test(item.id) ||
      item.project_id !== input.projectId ||
      item.discipline !== input.discipline ||
      item.drawing_number !== input.drawingNumber.trim() ||
      item.title !== input.title.trim() ||
      item.drawing_type !== input.drawingType.trim() ||
      !(
        item.scale === null ||
        item.scale === input.scale?.trim() ||
        (input.scale?.trim() === "" && item.scale === null)
      ) ||
      item.status !== "draft" ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      !Number.isSafeInteger(item.business_revision) ||
      item.business_revision < 1
    )
      return { status: "unavailable" };
    return {
      status: response.status === 200 ? "replayed" : "created",
      drawingId: item.id,
      drawingNumber: item.drawing_number,
      recordVersion: item.record_version,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestRegister:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,commandId:string,discipline:string,drawingNumber:string,title:string,drawingType:string,scale:string|null,sheetSize?:string|null,projection?:string|null,cadReference?:string|null}} input
 */
export async function submitDesignDrawingRegistration(sessionHandle, dependencies, input) {
  const disciplines = ["architectural", "structural", "mep", "low-current", "civil"];
  if (
    ![input?.projectId, input?.commandId].every((value) => typeof value === "string" && UUID_PATTERN.test(value)) ||
    !disciplines.includes(input?.discipline) ||
    typeof input?.drawingNumber !== "string" ||
    input.drawingNumber.trim().length < 1 ||
    input.drawingNumber.trim().length > 128 ||
    typeof input?.title !== "string" ||
    input.title.trim().length < 1 ||
    input.title.trim().length > 255 ||
    typeof input?.drawingType !== "string" ||
    input.drawingType.trim().length < 1 ||
    input.drawingType.trim().length > 128 ||
    !(input?.scale === null || (typeof input?.scale === "string" && input.scale.trim().length <= 64)) ||
    !validSheetDetailsInput(input)
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRegister(token, input),
  );
  return result.status === "response" ? decodeDesignDrawingRegistration(result.response, input) : result;
}

function parseProjectDocuments(body) {
  if (!Array.isArray(body?.data)) return null;
  const documents = [];
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      !UUID_PATTERN.test(item.id) ||
      !["boq", "conditions", "specifications", "penaltyRules"].includes(item.kind) ||
      typeof item.title !== "string" ||
      !Number.isSafeInteger(item.version) ||
      item.version < 1 ||
      typeof item.is_current !== "boolean" ||
      !UUID_PATTERN.test(item.file_version_id) ||
      typeof item.file_version?.filename !== "string" ||
      typeof item.file_version?.media_type !== "string"
    )
      return null;
    documents.push({
      id: item.id,
      kind: item.kind,
      title: item.title,
      version: item.version,
      isCurrent: item.is_current,
      fileVersionId: item.file_version_id,
      filename: item.file_version.filename,
      mediaType: item.file_version.media_type,
    });
  }
  return documents;
}

async function decodeProjectDocuments(response) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const documents = parseProjectDocuments(await response.json());
    return documents === null ? { status: "unavailable" } : { status: "ready", documents };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadProjectDocuments(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjectDocuments(token, projectId),
  );
  return result.status === "response" ? decodeProjectDocuments(result.response) : result;
}

export async function uploadProjectDocument(sessionHandle, dependencies, projectId, input) {
  if (
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId) ||
    !UUID_PATTERN.test(input?.commandId ?? "") ||
    !UUID_PATTERN.test(input?.documentId ?? "") ||
    !["boq", "conditions", "specifications", "penaltyRules"].includes(input?.kind) ||
    typeof input?.title !== "string" ||
    input.title.trim().length === 0 ||
    !input.file
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjectDocumentUpload(token, projectId, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (
      !body?.data ||
      !UUID_PATTERN.test(body.data.id) ||
      !UUID_PATTERN.test(body.data.file_version?.file_version_id) ||
      !Number.isSafeInteger(body.data.version)
    )
      return { status: "unavailable" };
    return {
      status: "uploaded",
      documentId: body.data.id,
      version: body.data.version,
      fileVersionId: body.data.file_version.file_version_id,
    };
  } catch {
    return { status: "unavailable" };
  }
}

const DESIGN_DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];
const DESIGN_READINESS_REASON_TYPES = [
  "package-missing",
  "package-not-frozen",
  "freeze-record-missing",
  "freeze-conditions-blocked",
  "freeze-snapshot-stale",
];
const DESIGN_REVISION_STATUSES = ["missing", "draft", "submitted", "pending-ceo-approval", "approved", "rejected"];
const DESIGN_COMMENT_STATES = ["open", "in-progress", "responded", "resolved", "disputed", "closed"];

function parseDesignFrozenRevision(value) {
  if (
    !value ||
    typeof value !== "object" ||
    ![value.drawingId, value.revisionId, value.fileVersionId].every(
      (id) => typeof id === "string" && UUID_PATTERN.test(id),
    ) ||
    !Number.isSafeInteger(value.businessVersion) ||
    value.businessVersion < 1
  )
    return null;
  return {
    drawingId: value.drawingId,
    revisionId: value.revisionId,
    businessVersion: value.businessVersion,
    fileVersionId: value.fileVersionId,
  };
}

function parseDesignReadinessBlocker(value) {
  if (
    !value ||
    typeof value !== "object" ||
    !["drawing-not-approved", "major-comment-not-closed"].includes(value.type) ||
    typeof value.drawingId !== "string" ||
    !UUID_PATTERN.test(value.drawingId) ||
    typeof value.drawingNumber !== "string"
  )
    return null;
  if (value.type === "drawing-not-approved") {
    if (
      (value.currentRevisionId !== null &&
        (typeof value.currentRevisionId !== "string" || !UUID_PATTERN.test(value.currentRevisionId))) ||
      !DESIGN_REVISION_STATUSES.includes(value.currentRevisionStatus)
    )
      return null;
    return {
      type: value.type,
      drawingId: value.drawingId,
      drawingNumber: value.drawingNumber,
      currentRevisionId: value.currentRevisionId,
      currentRevisionStatus: value.currentRevisionStatus,
    };
  }
  if (
    typeof value.commentId !== "string" ||
    !UUID_PATTERN.test(value.commentId) ||
    !DESIGN_COMMENT_STATES.includes(value.commentState)
  )
    return null;
  return {
    type: value.type,
    drawingId: value.drawingId,
    drawingNumber: value.drawingNumber,
    commentId: value.commentId,
    commentState: value.commentState,
  };
}

function parseDesignReadinessReason(value) {
  if (!value || typeof value !== "object" || !DESIGN_READINESS_REASON_TYPES.includes(value.type)) return null;
  const reason = { type: value.type };
  for (const [field, parser] of [
    ["blockers", parseDesignReadinessBlocker],
    ["frozenSnapshot", parseDesignFrozenRevision],
    ["currentSnapshot", parseDesignFrozenRevision],
  ]) {
    if (!(field in value)) continue;
    if (!Array.isArray(value[field])) return null;
    const items = value[field].map(parser);
    if (items.some((item) => item === null)) return null;
    reason[field] = items;
  }
  return reason;
}

function parseDesignTenderReadiness(body, projectId) {
  const data = body?.data;
  if (
    !data ||
    typeof data !== "object" ||
    typeof data.ready !== "boolean" ||
    !Array.isArray(data.missing) ||
    !Array.isArray(data.blockers) ||
    !Array.isArray(data.packages) ||
    data.packages.length !== 5 ||
    !Array.isArray(data.freezeAllowedDisciplines) ||
    !Array.isArray(data.unfreezeAllowedDisciplines) ||
    !Array.isArray(data.freezeRefs)
  )
    return null;
  if (
    data.missing.some((value) => !DESIGN_DISCIPLINES.includes(value)) ||
    data.freezeAllowedDisciplines.some((value) => !DESIGN_DISCIPLINES.includes(value)) ||
    data.unfreezeAllowedDisciplines.some((value) => !DESIGN_DISCIPLINES.includes(value))
  )
    return null;
  const packages = data.packages.map((item, index) => {
    if (!item || item.discipline !== DESIGN_DISCIPLINES[index]) return null;
    if (item.recordId !== null && (typeof item.recordId !== "string" || !UUID_PATTERN.test(item.recordId))) return null;
    if (item.state !== null && !["draft", "frozen"].includes(item.state)) return null;
    for (const field of ["businessVersion", "concurrencyVersion"]) {
      if (item[field] !== null && (!Number.isSafeInteger(item[field]) || item[field] < 1)) return null;
    }
    return {
      discipline: item.discipline,
      recordId: item.recordId,
      state: item.state,
      businessVersion: item.businessVersion,
      concurrencyVersion: item.concurrencyVersion,
    };
  });
  if (packages.some((item) => item === null)) return null;
  for (const item of packages) {
    if (
      (item.recordId === null) !== (item.state === null) ||
      (item.recordId === null) !== (item.businessVersion === null) ||
      (item.recordId === null) !== (item.concurrencyVersion === null)
    )
      return null;
  }
  const freezeRefs = data.freezeRefs.map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      !DESIGN_DISCIPLINES.includes(item.discipline) ||
      !item.package ||
      typeof item.package !== "object" ||
      item.package.recordType !== "design.discipline-package" ||
      typeof item.package.recordId !== "string" ||
      !UUID_PATTERN.test(item.package.recordId) ||
      !Number.isSafeInteger(item.package.businessVersion) ||
      item.package.businessVersion < 1 ||
      !Array.isArray(item.includedRevisions)
    )
      return null;
    const includedRevisions = item.includedRevisions.map(parseDesignFrozenRevision);
    if (includedRevisions.some((revision) => revision === null)) return null;
    return {
      discipline: item.discipline,
      package: {
        recordType: item.package.recordType,
        recordId: item.package.recordId,
        businessVersion: item.package.businessVersion,
      },
      includedRevisions,
    };
  });
  if (freezeRefs.some((item) => item === null)) return null;
  const blockers = data.blockers.map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      !DESIGN_DISCIPLINES.includes(item.discipline) ||
      !Array.isArray(item.reasons) ||
      item.reasons.length === 0
    )
      return null;
    const reasons = item.reasons.map(parseDesignReadinessReason);
    if (reasons.some((reason) => reason === null)) return null;
    return { discipline: item.discipline, reasons };
  });
  if (blockers.some((item) => item === null)) return null;
  const missing = new Set(data.missing);
  if (
    missing.size !== data.missing.length ||
    data.ready !== (missing.size === 0) ||
    blockers.length !== missing.size ||
    new Set(blockers.map((item) => item.discipline)).size !== blockers.length ||
    blockers.some((item) => !missing.has(item.discipline)) ||
    freezeRefs.length !== DESIGN_DISCIPLINES.length - missing.size ||
    new Set(freezeRefs.map((item) => item.discipline)).size !== freezeRefs.length ||
    packages.some((item) => !missing.has(item.discipline) && item.state !== "frozen") ||
    freezeRefs.some((ref) => {
      const packageItem = packages.find((item) => item.discipline === ref.discipline);
      return (
        missing.has(ref.discipline) ||
        packageItem?.recordId !== ref.package.recordId ||
        packageItem.businessVersion !== ref.package.businessVersion
      );
    })
  )
    return null;
  return {
    projectId,
    ready: data.ready,
    missing: [...data.missing],
    blockers,
    freezeRefs,
    packages,
    freezeAllowedDisciplines: [...new Set(data.freezeAllowedDisciplines)],
    unfreezeAllowedDisciplines: [...new Set(data.unfreezeAllowedDisciplines)],
  };
}

async function decodeDesignTenderReadiness(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const data = parseDesignTenderReadiness(await response.json(), projectId);
    return data === null ? { status: "unavailable" } : { status: "ready", ...data };
  } catch {
    return { status: "unavailable" };
  }
}

function parseProjectDesignConceptGate(body, projectId) {
  const data = body?.data;
  if (
    !data ||
    typeof data !== "object" ||
    data.project_id !== projectId ||
    !(data.enabled === null || typeof data.enabled === "boolean") ||
    !["unset", "enabled", "disabled"].includes(data.state) ||
    (data.enabled === null) !== (data.state === "unset") ||
    (data.enabled === true) !== (data.state === "enabled") ||
    !["settings_version", "business_revision"].every(
      (field) => data[field] === null || (Number.isSafeInteger(data[field]) && data[field] >= 1),
    ) ||
    (data.settings_version === null) !== (data.business_revision === null) ||
    (data.enabled !== null && (data.settings_version === null || data.business_revision === null))
  ) return null;
  return {
    projectId,
    enabled: data.enabled,
    state: data.state,
    settingsVersion: data.settings_version,
    businessRevision: data.business_revision,
  };
}

function parseDesignConceptSubmission(item) {
  if (!item || typeof item !== "object" || !UUID_PATTERN.test(item.id) ||
      !Number.isSafeInteger(item.sequence) || item.sequence < 1 ||
      !UUID_PATTERN.test(item.file_version_id) || !Number.isSafeInteger(item.business_version) || item.business_version < 1 ||
      typeof item.filename !== "string" || typeof item.media_type !== "string" ||
      !UUID_PATTERN.test(item.submitted_by_customer_account_id) || !Number.isFinite(Date.parse(item.submitted_at)) ||
      !["pending-review", "approved", "revise"].includes(item.state) || !Array.isArray(item.linked_drawings) || item.linked_drawings.length > 100 ||
      !Number.isSafeInteger(item.linked_drawing_count) || item.linked_drawing_count < 0 || typeof item.linked_drawings_truncated !== "boolean") return null;
  let decision = null;
  if (item.decision !== null) {
    const value = item.decision;
    if (!value || typeof value !== "object" || !UUID_PATTERN.test(value.id) ||
        value.file_version_id !== item.file_version_id || value.business_version !== item.business_version ||
        !["approved", "revise"].includes(value.decision) || !UUID_PATTERN.test(value.decided_by_customer_account_id) ||
        !Number.isFinite(Date.parse(value.decided_at))) return null;
    decision = { id: value.id, fileVersionId: value.file_version_id, businessVersion: value.business_version,
      decision: value.decision, decidedByCustomerAccountId: value.decided_by_customer_account_id, decidedAt: value.decided_at };
  }
  if ((decision?.decision ?? "pending-review") !== item.state) return null;
  const linkedDrawings = item.linked_drawings.map((drawing) => {
    if (!drawing || typeof drawing !== "object" || !UUID_PATTERN.test(drawing.drawing_submission_id) ||
        !UUID_PATTERN.test(drawing.drawing_id) || !UUID_PATTERN.test(drawing.revision_id) ||
        !UUID_PATTERN.test(drawing.file_version_id) || !Number.isSafeInteger(drawing.business_version) || drawing.business_version < 1 ||
        !Number.isFinite(Date.parse(drawing.submitted_at))) return null;
    return { drawingSubmissionId: drawing.drawing_submission_id, drawingId: drawing.drawing_id, revisionId: drawing.revision_id,
      fileVersionId: drawing.file_version_id, businessVersion: drawing.business_version, submittedAt: drawing.submitted_at };
  });
  if (linkedDrawings.some((drawing) => drawing === null) ||
      new Set(linkedDrawings.map((drawing) => drawing?.drawingSubmissionId)).size !== linkedDrawings.length ||
      item.linked_drawing_count < linkedDrawings.length ||
      item.linked_drawings_truncated !== (item.linked_drawing_count > linkedDrawings.length)) return null;
  return { id: item.id, sequence: item.sequence, fileVersionId: item.file_version_id,
    businessVersion: item.business_version, filename: item.filename, mediaType: item.media_type,
    submittedByCustomerAccountId: item.submitted_by_customer_account_id, submittedAt: item.submitted_at,
    state: item.state, decision, linkedDrawings, linkedDrawingCount: item.linked_drawing_count,
    linkedDrawingsTruncated: item.linked_drawings_truncated };
}

function parseDesignConceptHistory(body, projectId) {
  const data = body?.data;
  if (!data || typeof data !== "object" || data.project_id !== projectId || !Array.isArray(data.items) || data.items.length > 100 ||
      !data.capabilities || typeof data.capabilities.can_submit !== "boolean" || typeof data.capabilities.can_decide !== "boolean") return null;
  const items = data.items.map(parseDesignConceptSubmission);
  if (items.some((item) => item === null) || new Set(items.map((item) => item.id)).size !== items.length) return null;
  return { projectId, items, capabilities: { canSubmit: data.capabilities.can_submit, canDecide: data.capabilities.can_decide } };
}

async function decodeDesignConceptHistory(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const data = parseDesignConceptHistory(await response.json(), projectId);
    return data === null ? { status: "unavailable" } : { status: "ready", ...data };
  } catch { return { status: "unavailable" }; }
}

export async function loadProjectDesignConceptHistory(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestConceptHistory(token, projectId));
  return result.status === "response" ? decodeDesignConceptHistory(result.response, projectId) : result;
}

export async function submitProjectDesignConcept(sessionHandle, dependencies, input) {
  if (typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
      typeof input.commandId !== "string" || !UUID_PATTERN.test(input.commandId) ||
      !(input.file instanceof Blob) || input.file.size < 1) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestConceptSubmit(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "forbidden" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const item = parseDesignConceptSubmission((await result.response.json())?.data);
    return item ? { status: result.response.status === 201 ? "created" : "replayed", record: item } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

export async function decideProjectDesignConcept(sessionHandle, dependencies, input) {
  if (typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
      typeof input.conceptId !== "string" || !UUID_PATTERN.test(input.conceptId) ||
      typeof input.commandId !== "string" || !UUID_PATTERN.test(input.commandId) ||
      !Number.isSafeInteger(input.businessVersion) || input.businessVersion < 1 ||
      typeof input.fileVersionId !== "string" || !UUID_PATTERN.test(input.fileVersionId) ||
      !["approved", "revise"].includes(input.decision)) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestConceptDecision(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "forbidden" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const item = parseDesignConceptSubmission((await result.response.json())?.data);
    return item ? { status: result.response.status === 201 ? "decided" : "replayed", record: item } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

async function decodeProjectDesignConceptGate(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const data = parseProjectDesignConceptGate(await response.json(), projectId);
    return data === null ? { status: "unavailable" } : { status: "ready", ...data };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestConceptGate:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignConceptGate(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestConceptGate(token, projectId),
  );
  return result.status === "response" ? decodeProjectDesignConceptGate(result.response, projectId) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestConceptGateUpdate:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,enabled:boolean|null,expectedSettingsVersion:number,commandId:string}} input
 */
export async function configureProjectDesignConceptGate(sessionHandle, dependencies, input) {
  if (
    typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
    !(input.enabled === null || typeof input.enabled === "boolean") ||
    !Number.isSafeInteger(input.expectedSettingsVersion) || input.expectedSettingsVersion < 0 ||
    typeof input.commandId !== "string" || !UUID_PATTERN.test(input.commandId)
  ) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestConceptGateUpdate(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "forbidden" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const data = parseProjectDesignConceptGate(body, input.projectId);
    return data !== null && data.enabled === input.enabled &&
      body?.data?.command_id === input.commandId && typeof body?.data?.replayed === "boolean"
      ? { status: "saved", ...data, replayed: body.data.replayed }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function configureProjectSiteQualityAlertRuleCommand(sessionHandle, dependencies, input) {
  const normalizedLabels = Array.isArray(input?.criticalSeverityLabels)
    ? input.criticalSeverityLabels.map((label) => typeof label === "string" ? label.toLocaleLowerCase("en-US") : "")
    : [];
  if (!input || typeof input.projectId !== "string" || !UUID_PATTERN.test(input.projectId)
    || typeof input.commandId !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId)
    || !Number.isSafeInteger(input.expectedBusinessVersion) || input.expectedBusinessVersion < 0 || input.expectedBusinessVersion > 4_294_967_294
    || !(input.criticalSeverityLabels === null || (Array.isArray(input.criticalSeverityLabels) && input.criticalSeverityLabels.length > 0 && input.criticalSeverityLabels.length <= 20
      && input.criticalSeverityLabels.every((label) => typeof label === "string" && label.trim() === label && label.length > 0 && hasValidSiteQualitySeverityLabelLength(label))
      && new Set(normalizedLabels).size === normalizedLabels.length))
    || !(input.alertAboveCount === null || (Number.isSafeInteger(input.alertAboveCount) && input.alertAboveCount >= 0 && input.alertAboveCount <= 1000000))
    || ((input.criticalSeverityLabels === null) !== (input.alertAboveCount === null))) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestQualityAlertRuleUpdate(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (result.response.status !== 200 && result.response.status !== 201) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const settings = body?.data?.settings;
    return body?.data?.project_id === input.projectId && body?.data?.command_id === input.commandId
      && typeof body?.data?.replayed === "boolean" && settings?.businessVersion === input.expectedBusinessVersion + 1
      && JSON.stringify(settings?.criticalSeverityLabels) === JSON.stringify(input.criticalSeverityLabels)
      && settings?.alertAboveCount === input.alertAboveCount
      ? { status: "saved", settings, replayed: body.data.replayed }
      : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

function parseProjectDesignDrawingPrefix(body, projectId) {
  const data = body?.data;
  if (
    !data || typeof data !== "object" || data.project_id !== projectId ||
    !(data.prefix === null || (typeof data.prefix === "string" && data.prefix.trim() === data.prefix && data.prefix.length > 0)) ||
    !["unset", "configured"].includes(data.state) ||
    (data.prefix === null) !== (data.state === "unset") ||
    !["settings_version", "business_revision"].every((field) =>
      data[field] === null || (Number.isSafeInteger(data[field]) && data[field] >= 1)) ||
    (data.settings_version === null) !== (data.business_revision === null) ||
    (data.prefix !== null && data.settings_version === null)
  ) return null;
  return {
    projectId,
    prefix: data.prefix,
    state: data.state,
    settingsVersion: data.settings_version,
    businessRevision: data.business_revision,
  };
}

export async function loadProjectDesignDrawingPrefix(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDrawingPrefix(token, projectId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = parseProjectDesignDrawingPrefix(await result.response.json(), projectId);
    return data === null ? { status: "unavailable" } : { status: "ready", ...data };
  } catch {
    return { status: "unavailable" };
  }
}

export async function configureProjectDesignDrawingPrefix(sessionHandle, dependencies, input) {
  if (
    typeof input?.projectId !== "string" || !UUID_PATTERN.test(input.projectId) ||
    !(input.prefix === null || (typeof input.prefix === "string" && input.prefix.trim() === input.prefix && input.prefix.length > 0 && input.prefix.length <= 64)) ||
    !Number.isSafeInteger(input.expectedSettingsVersion) || input.expectedSettingsVersion < 0 ||
    typeof input.commandId !== "string" || !UUID_PATTERN.test(input.commandId)
  ) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDrawingPrefixUpdate(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "forbidden" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const data = parseProjectDesignDrawingPrefix(body, input.projectId);
    return data !== null && data.prefix === input.prefix &&
      body?.data?.command_id === input.commandId && typeof body?.data?.replayed === "boolean"
      ? { status: "saved", ...data, replayed: body.data.replayed }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseDesignFreezeBlockers(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.drawingNumber !== "string" ||
      typeof item.drawingId !== "string" ||
      !UUID_PATTERN.test(item.drawingId)
    )
      return [];
    if (item.type === "drawing-not-approved") {
      return [
        {
          type: item.type,
          drawingId: item.drawingId,
          drawingNumber: item.drawingNumber,
          status: typeof item.currentRevisionStatus === "string" ? item.currentRevisionStatus : "unknown",
        },
      ];
    }
    if (
      item.type === "major-comment-not-closed" &&
      typeof item.commentId === "string" &&
      UUID_PATTERN.test(item.commentId)
    ) {
      return [
        {
          type: item.type,
          drawingId: item.drawingId,
          drawingNumber: item.drawingNumber,
          commentId: item.commentId,
          status: typeof item.commentState === "string" ? item.commentState : "unknown",
        },
      ];
    }
    return [];
  });
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestTenderReadiness:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignTenderReadiness(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderReadiness(token, projectId),
  );
  return result.status === "response" ? decodeDesignTenderReadiness(result.response, projectId) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestFreeze:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,discipline:string,recordId:string,businessVersion:number,concurrencyVersion:number,commandId:string}} input
 */
export async function submitDesignDisciplineFreeze(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.recordId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    !DESIGN_DISCIPLINES.includes(input?.discipline) ||
    !Number.isSafeInteger(input?.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input?.concurrencyVersion) ||
    input.concurrencyVersion < 1
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestFreeze(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const error = (await result.response.json())?.error;
      return error?.code === "GUARD_FAILED"
        ? { status: "blocked", blockers: parseDesignFreezeBlockers(error.blockers) }
        : { status: "invalid" };
    } catch {
      return { status: "invalid" };
    }
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.outcome === "committed" &&
      data?.record?.recordType === "design.discipline-package" &&
      data?.record?.recordId === input.recordId
      ? { status: "frozen" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestUnfreeze:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,discipline:string,recordId:string,businessVersion:number,concurrencyVersion:number,commandId:string,reason:string}} input
 */
export async function submitDesignDisciplineUnfreeze(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.recordId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    !DESIGN_DISCIPLINES.includes(input?.discipline) ||
    !Number.isSafeInteger(input?.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input?.concurrencyVersion) ||
    input.concurrencyVersion < 1 ||
    typeof input?.reason !== "string" ||
    input.reason.trim().length === 0 ||
    input.reason.length > 2000
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUnfreeze(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.outcome === "committed" &&
      data?.record?.recordType === "design.discipline-package" &&
      data?.record?.recordId === input.recordId
      ? { status: "unfrozen" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseDesignDrawingRevisionsResponse(body, projectId, drawingId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    body.data.project_id !== projectId ||
    body.data.drawing_id !== drawingId ||
    typeof body.data.can_submit !== "boolean" ||
    !Array.isArray(body.data.revisions)
  )
    return null;

  const revisions = [];
  for (const item of body.data.revisions) {
    const history = item?.decision_history;
    const validHistoryFact = (fact, kind) => {
      if (fact === null) return true;
      if (!fact || typeof fact !== "object" || Array.isArray(fact) ||
        typeof fact.record_id !== "string" || !UUID_PATTERN.test(fact.record_id) ||
        fact.revision_id !== item.revision_id ||
        !Number.isSafeInteger(fact.source_business_version) || fact.source_business_version < 1 ||
        !Number.isSafeInteger(fact.result_record_version) || fact.result_record_version < 1) return false;
      if (kind === "signoff") return typeof fact.signed_by_customer_account_id === "string" &&
        UUID_PATTERN.test(fact.signed_by_customer_account_id) &&
        Number.isSafeInteger(fact.result_business_version) && fact.result_business_version >= 1 &&
        typeof fact.recorded_at === "string" && Number.isFinite(Date.parse(fact.recorded_at));
      return typeof fact.technical_signer_customer_account_id === "string" && UUID_PATTERN.test(fact.technical_signer_customer_account_id) &&
        typeof fact.decided_by_customer_account_id === "string" && UUID_PATTERN.test(fact.decided_by_customer_account_id) &&
        fact.technical_signer_customer_account_id !== fact.decided_by_customer_account_id &&
        ["approved", "rejected"].includes(fact.decision) &&
        (fact.reason === null || typeof fact.reason === "string") &&
        (fact.decision !== "rejected" || (typeof fact.reason === "string" && fact.reason.trim().length > 0)) &&
        typeof fact.decided_at === "string" && Number.isFinite(Date.parse(fact.decided_at));
    };
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.revision_id !== "string" ||
      !UUID_PATTERN.test(item.revision_id) ||
      item.drawing_id !== drawingId ||
      typeof item.revision_code !== "string" ||
      item.revision_code.trim().length === 0 ||
      !["awaiting_evidence", "draft", "submitted", "pending-ceo-approval", "approved", "rejected", "frozen"].includes(
        item.status,
      ) ||
      !(
        item.file_version_id === null ||
        (typeof item.file_version_id === "string" && UUID_PATTERN.test(item.file_version_id))
      ) ||
      (item.status === "awaiting_evidence" && item.file_version_id !== null) ||
      (item.status !== "awaiting_evidence" && item.file_version_id === null) ||
      !(
        item.evidence_uploader_actor_id === null ||
        (typeof item.evidence_uploader_actor_id === "string" && UUID_PATTERN.test(item.evidence_uploader_actor_id))
      ) ||
      !(
        item.evidence_uploaded_at === null ||
        (typeof item.evidence_uploaded_at === "string" && Number.isFinite(Date.parse(item.evidence_uploaded_at)))
      ) ||
      !(
        item.submission_id === null ||
        (typeof item.submission_id === "string" && UUID_PATTERN.test(item.submission_id))
      ) ||
      !(
        item.submitted_at === null ||
        (typeof item.submitted_at === "string" && Number.isFinite(Date.parse(item.submitted_at)))
      ) ||
      !(item.supersedes_revision_id === null || (typeof item.supersedes_revision_id === "string" && UUID_PATTERN.test(item.supersedes_revision_id))) ||
      !(item.superseded_by === null || (item.superseded_by && typeof item.superseded_by === "object" && !Array.isArray(item.superseded_by) && typeof item.superseded_by.revision_id === "string" && UUID_PATTERN.test(item.superseded_by.revision_id) && item.superseded_by.revision_id !== item.revision_id && typeof item.superseded_by.revision_code === "string" && item.superseded_by.revision_code.trim().length > 0 && item.superseded_by.revision_code.length <= 64)) ||
      (item.supersedes_revision_id !== null && item.supersedes_revision_id === item.revision_id) ||
      (item.submission_id === null) !== (item.submitted_at === null) ||
      typeof item.can_raise_comment !== "boolean" ||
      (item.can_approve_ceo !== undefined && typeof item.can_approve_ceo !== "boolean") ||
      (item.can_reject_ceo !== undefined && typeof item.can_reject_ceo !== "boolean") ||
      (item.viewer_available !== undefined && typeof item.viewer_available !== "boolean") ||
      (item.status === "submitted" && item.submission_id === null) ||
      (item.evidence_uploader_actor_id === null) !== (item.evidence_uploaded_at === null) ||
      (item.status === "awaiting_evidence" &&
        (item.evidence_uploader_actor_id !== null || item.evidence_uploaded_at !== null)) ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      !Number.isSafeInteger(item.business_version) ||
      item.business_version < 1 ||
      !history || typeof history !== "object" || Array.isArray(history) ||
      !Object.hasOwn(history, "technical_signoff") || !Object.hasOwn(history, "ceo_decision") ||
      !validHistoryFact(history.technical_signoff, "signoff") ||
      !validHistoryFact(history.ceo_decision, "decision") ||
      (item.status === "pending-ceo-approval" && (!history.technical_signoff || history.ceo_decision !== null)) ||
      (["approved", "rejected"].includes(item.status) && (!history.technical_signoff || !history.ceo_decision)) ||
      (item.status === "frozen" && (!history.technical_signoff || !history.ceo_decision || history.ceo_decision.decision !== "approved")) ||
      (!["pending-ceo-approval", "approved", "rejected", "frozen"].includes(item.status) && (history.technical_signoff !== null || history.ceo_decision !== null)) ||
      (history.technical_signoff !== null && history.technical_signoff.result_business_version !== history.technical_signoff.source_business_version + 1) ||
      (history.technical_signoff !== null && history.technical_signoff.result_business_version !== item.business_version) ||
      (history.ceo_decision === null && history.technical_signoff !== null && history.technical_signoff.result_record_version !== item.record_version) ||
      (history.ceo_decision === null && history.technical_signoff !== null && item.status !== "pending-ceo-approval") ||
      (history.ceo_decision !== null && (
        !history.technical_signoff ||
        (history.ceo_decision.decision !== item.status && !(item.status === "frozen" && history.ceo_decision.decision === "approved")) ||
        history.ceo_decision.technical_signer_customer_account_id !== history.technical_signoff.signed_by_customer_account_id ||
        history.ceo_decision.source_business_version !== history.technical_signoff.result_business_version ||
        history.ceo_decision.result_record_version !== history.technical_signoff.result_record_version + 1 ||
        history.ceo_decision.source_business_version !== item.business_version ||
        history.ceo_decision.result_record_version !== item.record_version
      )) ||
      typeof item.created_at !== "string" ||
      !Number.isFinite(Date.parse(item.created_at))
    )
      return null;

    revisions.push({
      revisionId: item.revision_id,
      revisionCode: item.revision_code,
      supersedesRevisionId: item.supersedes_revision_id,
      supersededBy: item.superseded_by === null ? null : { revisionId: item.superseded_by.revision_id, revisionCode: item.superseded_by.revision_code },
      status: item.status,
      fileVersionId: item.file_version_id,
      ...(item.viewer_available === true ? { viewerAvailable: true } : {}),
      evidenceUploaderActorId: item.evidence_uploader_actor_id,
      evidenceUploadedAt: item.evidence_uploaded_at,
      submissionId: item.submission_id,
      submittedAt: item.submitted_at,
      canRaiseComment: item.can_raise_comment,
      canSignoff: item.can_signoff === true,
      assignedReviewers: stringList(item.assigned_reviewers),
      canApproveCeo: item.can_approve_ceo === true,
      canRejectCeo: item.can_reject_ceo === true,
      recordVersion: item.record_version,
      businessVersion: item.business_version,
      decisionHistory: {
        technicalSignoff: history.technical_signoff === null ? null : {
          recordId: history.technical_signoff.record_id,
          revisionId: history.technical_signoff.revision_id,
          signedByCustomerAccountId: history.technical_signoff.signed_by_customer_account_id,
          sourceBusinessVersion: history.technical_signoff.source_business_version,
          resultBusinessVersion: history.technical_signoff.result_business_version,
          resultRecordVersion: history.technical_signoff.result_record_version,
          recordedAt: history.technical_signoff.recorded_at,
        },
        ceoDecision: history.ceo_decision === null ? null : {
          recordId: history.ceo_decision.record_id,
          revisionId: history.ceo_decision.revision_id,
          technicalSignerCustomerAccountId: history.ceo_decision.technical_signer_customer_account_id,
          decidedByCustomerAccountId: history.ceo_decision.decided_by_customer_account_id,
          decision: history.ceo_decision.decision,
          reason: history.ceo_decision.reason,
          sourceBusinessVersion: history.ceo_decision.source_business_version,
          resultRecordVersion: history.ceo_decision.result_record_version,
          decidedAt: history.ceo_decision.decided_at,
        },
      },
      createdAt: item.created_at,
    });
  }

  const byRevisionId = new Map(revisions.map((revision) => [revision.revisionId, revision]));
  for (const revision of revisions) {
    if (revision.supersedesRevisionId !== null) {
      const predecessor = byRevisionId.get(revision.supersedesRevisionId);
      if (!predecessor || (predecessor.supersededBy !== null && predecessor.supersededBy.revisionId !== revision.revisionId) ||
        (revision.status !== "awaiting_evidence" && predecessor.supersededBy?.revisionId !== revision.revisionId)) return null;
    }
    if (revision.supersededBy !== null) {
      const successor = byRevisionId.get(revision.supersededBy.revisionId);
      if (!successor || successor.supersedesRevisionId !== revision.revisionId) return null;
    }
  }

  const approvers = body.data.approvers;
  return {
    projectId,
    drawingId,
    canSubmit: body.data.can_submit,
    // Owner request 16 Dec 2026: who sends, receives, signs off and approves the drawing, by name.
    approvers: {
      send: stringList(approvers?.send),
      receive: stringList(approvers?.receive),
      technical: stringList(approvers?.technical),
      ceo: stringList(approvers?.ceo),
    },
    revisions,
  };
}

/** A list of names from the API; anything else becomes an empty list. */
function stringList(value) {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === "string" && entry.length > 0) : [];
}

async function decodeDesignDrawingRevisions(response, projectId, drawingId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 404 || response.status === 403) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const parsed = parseDesignDrawingRevisionsResponse(await response.json(), projectId, drawingId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

async function decodeDesignCeoDecisionQueue(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 404 || response.status === 403) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const body = await response.json();
    if (!body?.data || body.data.project_id !== projectId || !Array.isArray(body.data.items)) return { status: "unavailable" };
    const seen = new Set();
    const items = [];
    for (const item of body.data.items) {
      const signoff = item?.technical_signoff;
      if (
        !item || typeof item !== "object" || Array.isArray(item) ||
        !UUID_PATTERN.test(item.revision_id ?? "") || seen.has(item.revision_id) ||
        !UUID_PATTERN.test(item.drawing_id ?? "") ||
        item.status !== "pending-ceo-approval" ||
        !["architectural", "structural", "mep", "low-current", "civil"].includes(item.discipline) ||
        typeof item.drawing_number !== "string" || !item.drawing_number.trim() || item.drawing_number.length > 128 ||
        typeof item.drawing_title !== "string" || !item.drawing_title.trim() || item.drawing_title.length > 255 ||
        typeof item.revision_code !== "string" || !item.revision_code.trim() || item.revision_code.length > 64 ||
        !Number.isSafeInteger(item.business_version) || item.business_version < 1 ||
        !Number.isSafeInteger(item.concurrency_version) || item.concurrency_version < 1 ||
        !signoff || typeof signoff !== "object" || Array.isArray(signoff) ||
        !UUID_PATTERN.test(signoff.record_id ?? "") || !UUID_PATTERN.test(signoff.signed_by_customer_account_id ?? "") ||
        !Number.isSafeInteger(signoff.source_business_version) || signoff.source_business_version < 1 ||
        signoff.source_business_version + 1 !== item.business_version ||
        typeof signoff.recorded_at !== "string" || !Number.isFinite(Date.parse(signoff.recorded_at)) ||
        typeof item.can_approve !== "boolean" || typeof item.can_reject !== "boolean"
      ) return { status: "unavailable" };
      seen.add(item.revision_id);
      items.push({
        revisionId: item.revision_id, drawingId: item.drawing_id, status: item.status, discipline: item.discipline,
        drawingNumber: item.drawing_number, drawingTitle: item.drawing_title, revisionCode: item.revision_code,
        businessVersion: item.business_version, concurrencyVersion: item.concurrency_version,
        technicalSignoff: { recordId: signoff.record_id, signedByCustomerAccountId: signoff.signed_by_customer_account_id, sourceBusinessVersion: signoff.source_business_version, recordedAt: signoff.recorded_at },
        canApprove: item.can_approve, canReject: item.can_reject,
      });
    }
    return { status: "ready", projectId, items };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestQueue:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignCeoDecisionQueue(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestQueue(token, projectId));
  return result.status === "response" ? decodeDesignCeoDecisionQueue(result.response, projectId) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestRevisions:(accessToken:string,projectId:string,drawingId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} projectId
 * @param {string} drawingId
 */
export async function loadProjectDesignDrawingRevisions(sessionHandle, dependencies, projectId, drawingId) {
  if (
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId) ||
    typeof drawingId !== "string" ||
    !UUID_PATTERN.test(drawingId)
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRevisions(token, projectId, drawingId),
  );
  return result.status === "response" ? decodeDesignDrawingRevisions(result.response, projectId, drawingId) : result;
}

const DRAWING_REVISIONS_BATCH_SIZE = 200;

/**
 * Revision histories for many drawings with one API call per 200 drawings (instead of one per drawing).
 * Each drawing's result has exactly the shape loadProjectDesignDrawingRevisions returns for it.
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestRevisionsBatch:(accessToken:string,projectId:string,drawingIds:string[])=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} projectId
 * @param {string[]} drawingIds
 */
export async function loadProjectDesignDrawingRevisionsBatch(sessionHandle, dependencies, projectId, drawingIds) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId) || !Array.isArray(drawingIds)) return { status: "inaccessible" };
  const ids = [...new Set(drawingIds)];
  /** @type {Map<string, object>} */
  const byDrawing = new Map();
  for (const id of ids) if (typeof id !== "string" || !UUID_PATTERN.test(id)) byDrawing.set(id, { status: "inaccessible" });
  const valid = ids.filter((id) => !byDrawing.has(id));
  for (let start = 0; start < valid.length; start += DRAWING_REVISIONS_BATCH_SIZE) {
    const chunk = valid.slice(start, start + DRAWING_REVISIONS_BATCH_SIZE);
    const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
      dependencies.requestRevisionsBatch(token, projectId, chunk),
    );
    if (result.status !== "response") return result;
    const decoded = await decodeDesignDrawingRevisionsBatch(result.response, projectId, chunk);
    if (decoded.status !== "ready") return decoded;
    for (const [id, entry] of decoded.byDrawing) byDrawing.set(id, entry);
  }
  return { status: "ready", byDrawing };
}

async function decodeDesignDrawingRevisionsBatch(response, projectId, drawingIds) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 404 || response.status === 403) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const body = await response.json();
    const drawings = body?.data?.drawings;
    if (body?.data?.project_id !== projectId || !Array.isArray(drawings) || drawings.length !== drawingIds.length) return { status: "unavailable" };
    const byDrawing = new Map();
    for (let index = 0; index < drawings.length; index++) {
      const entry = drawings[index];
      const drawingId = drawingIds[index];
      if (!entry || entry.drawing_id !== drawingId || typeof entry.available !== "boolean") return { status: "unavailable" };
      if (!entry.available) {
        byDrawing.set(drawingId, { status: "inaccessible" });
        continue;
      }
      const parsed = parseDesignDrawingRevisionsResponse({ data: entry.revisions }, projectId, drawingId);
      byDrawing.set(drawingId, parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed });
    }
    return { status: "ready", byDrawing };
  } catch {
    return { status: "unavailable" };
  }
}

async function decodeDesignRevisionReservation(response, input) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "forbidden" };
  if (response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) {
    try {
      const code = (await response.json())?.error?.code;
      if (code === "REVISION_CODE_ALREADY_EXISTS") return { status: "duplicate" };
      if (code === "REVISION_ALREADY_SUPERSEDED") return { status: "superseded" };
      if (code === "DISCIPLINE_FROZEN") return { status: "frozen" };
      return { status: "conflict" };
    } catch {
      return { status: "conflict" };
    }
  }
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      !UUID_PATTERN.test(item.revision_id) ||
      item.drawing_id !== input.drawingId ||
      item.revision_code.trim().toUpperCase() !== input.revisionCode.trim().toUpperCase() ||
      !(item.supersedes_revision_id === null || (typeof item.supersedes_revision_id === "string" && UUID_PATTERN.test(item.supersedes_revision_id))) ||
      (item.supersedes_revision_id?.toLowerCase() ?? null) !== (input.supersedesRevisionId?.toLowerCase() ?? null) ||
      item.status !== "awaiting_evidence" ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      item.evidence_uploader_actor_id !== null ||
      item.evidence_uploaded_at !== null
    )
      return { status: "unavailable" };
    return {
      status: response.status === 200 ? "replayed" : "created",
      revisionId: item.revision_id,
      revisionCode: item.revision_code,
      supersedesRevisionId: item.supersedes_revision_id,
      recordVersion: item.record_version,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestReserve:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,drawingId:string,commandId:string,revisionCode:string,supersedesRevisionId?:string|null}} input
 */
export async function submitDesignRevisionReservation(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.drawingId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    typeof input?.revisionCode !== "string" ||
    input.revisionCode.trim().length < 1 ||
    input.revisionCode.trim().length > 64 ||
    !(input?.supersedesRevisionId === undefined || input.supersedesRevisionId === null || (typeof input.supersedesRevisionId === "string" && UUID_PATTERN.test(input.supersedesRevisionId)))
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReserve(token, input),
  );
  return result.status === "response" ? decodeDesignRevisionReservation(result.response, input) : result;
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestSubmission:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,drawingId:string,revisionId:string,commandId:string,businessVersion:number,concurrencyVersion:number}} input
 */
export async function submitDesignDrawingRevision(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.drawingId, input?.revisionId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    !Number.isSafeInteger(input?.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input?.concurrencyVersion) ||
    input.concurrencyVersion < 1
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSubmission(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const code = (await result.response.json())?.error?.code;
      if (code === "CONCEPT_GATE_UNCONFIGURED") return { status: "concept-gate-unconfigured" };
      if (code === "CONCEPT_APPROVAL_REQUIRED") return { status: "concept-approval-required" };
      return { status: "invalid" };
    } catch {
      return { status: "invalid" };
    }
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const expectedOutcome = result.response.status === 201 ? "committed" : "historical-result";
    return data?.outcome === expectedOutcome &&
      data?.record?.recordType === "design.drawing-revision" &&
      data?.record?.recordId === input.revisionId &&
      data?.versions?.businessVersion === input.businessVersion &&
      data?.record?.businessVersion === input.businessVersion &&
      data?.versions?.concurrencyVersion === input.concurrencyVersion &&
      UUID_PATTERN.test(data?.result?.resultId) &&
      UUID_PATTERN.test(data?.result?.eventId)
      ? { status: result.response.status === 201 ? "submitted" : "replayed" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestDecision:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,drawingId:string,revisionId:string,action:"signoff"|"approve"|"reject",commandId:string,businessVersion:number,concurrencyVersion:number,reason?:string}} input
 */
export async function submitDesignRevisionDecision(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.drawingId, input?.revisionId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    !["signoff", "approve", "reject"].includes(input?.action) ||
    !Number.isSafeInteger(input?.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input?.concurrencyVersion) ||
    input.concurrencyVersion < 1 ||
    (input.action === "reject" &&
      (typeof input.reason !== "string" || input.reason.trim().length === 0 || input.reason.length > 2000)) ||
    (input.action !== "reject" && input.reason !== undefined)
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDecision(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };

  try {
    const data = (await result.response.json())?.data;
    const nextBusinessVersion = input.action === "signoff" ? input.businessVersion + 1 : input.businessVersion;
    return data?.outcome === "committed" &&
      data?.record?.recordType === "design.drawing-revision" &&
      data?.record?.recordId === input.revisionId &&
      data?.record?.businessVersion === nextBusinessVersion &&
      data?.versions?.businessVersion === nextBusinessVersion &&
      Number.isSafeInteger(data?.versions?.concurrencyVersion) &&
      data.versions.concurrencyVersion > input.concurrencyVersion
      ? { status: "submitted" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseDesignTransmittalRevision(item) {
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.revisionId !== "string" ||
    !UUID_PATTERN.test(item.revisionId) ||
    typeof item.drawingId !== "string" ||
    !UUID_PATTERN.test(item.drawingId) ||
    typeof item.discipline !== "string" ||
    !DISCIPLINES.has(item.discipline) ||
    typeof item.revisionCode !== "string" ||
    item.revisionCode.trim().length === 0 ||
    !Number.isSafeInteger(item.businessVersion) ||
    item.businessVersion < 1 ||
    typeof item.fileVersionId !== "string" ||
    !UUID_PATTERN.test(item.fileVersionId)
  )
    return null;

  return {
    revisionId: item.revisionId,
    drawingId: item.drawingId,
    discipline: item.discipline,
    revisionCode: item.revisionCode,
    businessVersion: item.businessVersion,
    fileVersionId: item.fileVersionId,
  };
}

function parseDesignReceiptInboxResponse(body, projectId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    body.data.projectId !== projectId ||
    !Array.isArray(body.data.items)
  )
    return null;

  const items = [];
  for (const item of body.data.items) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.transmittalId !== "string" ||
      !UUID_PATTERN.test(item.transmittalId) ||
      item.projectId !== projectId ||
      typeof item.issueNumber !== "string" ||
      item.issueNumber.trim().length === 0 ||
      typeof item.sentAt !== "string" ||
      !Number.isFinite(Date.parse(item.sentAt)) ||
      !Number.isSafeInteger(item.sourceBusinessVersion) ||
      item.sourceBusinessVersion < 1 ||
      !Number.isSafeInteger(item.expectedConcurrencyVersion) ||
      item.expectedConcurrencyVersion < 1 ||
      typeof item.coverLetterFileVersionId !== "string" ||
      !UUID_PATTERN.test(item.coverLetterFileVersionId) ||
      !Array.isArray(item.includedRevisions) ||
      item.includedRevisions.length === 0
    )
      return null;

    const includedRevisions = item.includedRevisions.map(parseDesignTransmittalRevision);
    if (includedRevisions.some((revision) => revision === null)) return null;
    items.push({
      transmittalId: item.transmittalId,
      issueNumber: item.issueNumber,
      sentAt: item.sentAt,
      sourceBusinessVersion: item.sourceBusinessVersion,
      expectedConcurrencyVersion: item.expectedConcurrencyVersion,
      coverLetterFileVersionId: item.coverLetterFileVersionId,
      includedRevisions,
    });
  }

  return { items };
}

async function decodeDesignReceiptInbox(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const parsed = parseDesignReceiptInboxResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestReceiptInbox:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignReceiptInbox(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReceiptInbox(token, projectId),
  );
  return result.status === "response" ? decodeDesignReceiptInbox(result.response, projectId) : result;
}

function parseEligibleDesignReviewersResponse(body, projectId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    body.data.projectId !== projectId ||
    !Array.isArray(body.data.reviewers)
  )
    return null;
  const reviewers = [];
  const seen = new Set();
  for (const item of body.data.reviewers) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.customerAccountId !== "string" ||
      !UUID_PATTERN.test(item.customerAccountId) ||
      typeof item.label !== "string" ||
      item.label.trim().length === 0 ||
      seen.has(item.customerAccountId)
    )
      return null;
    seen.add(item.customerAccountId);
    reviewers.push({ customerAccountId: item.customerAccountId, label: item.label.trim() });
  }
  return { reviewers };
}

async function decodeEligibleDesignReviewers(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const parsed = parseEligibleDesignReviewersResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestEligibleReviewers:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignEligibleReviewers(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestEligibleReviewers(token, projectId),
  );
  return result.status === "response" ? decodeEligibleDesignReviewers(result.response, projectId) : result;
}

function parseDesignReviewQueueResponse(body, projectId) {
  if (
    !body ||
    typeof body !== "object" ||
    !body.data ||
    typeof body.data !== "object" ||
    body.data.projectId !== projectId ||
    !Array.isArray(body.data.items)
  )
    return null;
  const items = [];
  for (const item of body.data.items) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.transmittalId !== "string" ||
      !UUID_PATTERN.test(item.transmittalId) ||
      item.projectId !== projectId ||
      typeof item.issueNumber !== "string" ||
      item.issueNumber.trim().length === 0 ||
      item.status !== "under-review" ||
      typeof item.sentAt !== "string" ||
      !Number.isFinite(Date.parse(item.sentAt)) ||
      typeof item.receivedAt !== "string" ||
      !Number.isFinite(Date.parse(item.receivedAt)) ||
      !(item.reviewSlaDurationSeconds === null || (Number.isSafeInteger(item.reviewSlaDurationSeconds) && item.reviewSlaDurationSeconds > 0)) ||
      !(item.reviewDueAt === null || (typeof item.reviewDueAt === "string" && Number.isFinite(Date.parse(item.reviewDueAt)))) ||
      !["not-configured", "within-sla", "overdue"].includes(item.reviewSlaStatus) ||
      !(item.overdue === null || typeof item.overdue === "boolean") ||
      (item.reviewSlaStatus === "not-configured" && (item.reviewSlaDurationSeconds !== null || item.reviewDueAt !== null || item.overdue !== null)) ||
      (item.reviewSlaStatus === "within-sla" && (item.reviewSlaDurationSeconds === null || item.reviewDueAt === null || item.overdue !== false)) ||
      (item.reviewSlaStatus === "overdue" && (item.reviewSlaDurationSeconds === null || item.reviewDueAt === null || item.overdue !== true)) ||
      !Number.isSafeInteger(item.sourceBusinessVersion) ||
      item.sourceBusinessVersion < 1 ||
      typeof item.coverLetterFileVersionId !== "string" ||
      !UUID_PATTERN.test(item.coverLetterFileVersionId) ||
      !Array.isArray(item.includedRevisions) ||
      item.includedRevisions.length === 0
    )
      return null;
    const includedRevisions = item.includedRevisions.map(parseDesignTransmittalRevision);
    if (includedRevisions.some((revision) => revision === null)) return null;
    items.push({
      transmittalId: item.transmittalId,
      issueNumber: item.issueNumber,
      status: item.status,
      sentAt: item.sentAt,
      receivedAt: item.receivedAt,
      reviewSlaDurationSeconds: item.reviewSlaDurationSeconds,
      reviewDueAt: item.reviewDueAt,
      reviewSlaStatus: item.reviewSlaStatus,
      overdue: item.overdue,
      sourceBusinessVersion: item.sourceBusinessVersion,
      coverLetterFileVersionId: item.coverLetterFileVersionId,
      includedRevisions,
    });
  }
  return { items };
}

async function decodeDesignReviewQueue(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const parsed = parseDesignReviewQueueResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestReviewQueue:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectDesignReviewQueue(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReviewQueue(token, projectId),
  );
  return result.status === "response" ? decodeDesignReviewQueue(result.response, projectId) : result;
}

function parseProjectNotificationsResponse(body, projectId) {
  if (!body || typeof body !== "object" || !body.data || body.data.projectId !== projectId || !Array.isArray(body.data.items)) return null;
  const items = [];
  for (const item of body.data.items) {
    const reviewParams = new URLSearchParams(typeof item?.targetPath === "string" ? item.targetPath.split("?")[1] ?? "" : "");
    const reviewTransmittalId = reviewParams.get("transmittalId");
    const reviewTarget = item?.code === "design-transmittal-review-assigned"
      && typeof item.targetPath === "string"
      && reviewParams.size === 1
      && reviewTransmittalId !== null
      && UUID_PATTERN.test(reviewTransmittalId)
      && item.targetPath === `/dashboard/projects/${projectId}/design/review?transmittalId=${reviewTransmittalId}`;
    const conceptTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/design#design-concept-approvals$/i)
      : null;
    const conceptTarget = ["design-concept-approved", "design-concept-returned-for-revision"].includes(item?.code)
      && conceptTargetParts?.[1] === projectId
      && conceptTargetParts[0] === item.targetPath;
    const revisionDecisionTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/design\/drawings\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/revisions#revision-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
      : null;
    const revisionDecisionTarget = ["design-revision-ceo-approved", "design-revision-ceo-rejected"].includes(item?.code)
      && revisionDecisionTargetParts?.[1] === projectId
      && revisionDecisionTargetParts[0] === item.targetPath;
    const commentTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/design\/comments\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
      : null;
    const commentTarget = ["design-comment-assigned", "design-comment-ready-for-review", "design-comment-returned"].includes(item?.code)
      && commentTargetParts?.[1] === projectId
      && commentTargetParts[0] === item.targetPath;
    const programmeTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/contracts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/programme#programme-revision-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
      : null;
    const programmeTarget = ["contract-programme-approved", "contract-programme-returned"].includes(item?.code)
      && programmeTargetParts?.[1] === projectId
      && programmeTargetParts[0] === item.targetPath;
    const paymentTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/contracts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/payments#ipc-(claim|owner-dispute)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
      : null;
    const ownerDisputeNotice = item?.code === "payment-ipc-owner-dispute-reviewed";
    const paymentTarget = ["payment-ipc-quantity-reviewed", "payment-ipc-re-certified", "payment-ipc-returned-to-qs", "payment-ipc-owner-dispute-reviewed", "payment-ipc-owner-instruction-recorded"].includes(item?.code)
      && paymentTargetParts?.[1] === projectId
      && (paymentTargetParts?.[3] === "owner-dispute") === ownerDisputeNotice
      && paymentTargetParts[0] === item.targetPath;
    const variationOrderTarget = validatedPaymentVariationOrderNotificationTarget(item, projectId, item?.id) !== null;
    const paymentStepTarget = paymentStepNoticeTarget(item, projectId) !== null;
    const tenderDeadlineTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/status$/i)
      : null;
    const tenderDeadlineTarget = item?.code === "tender-bid-deadline-extended"
      && tenderDeadlineTargetParts?.[0] === item.targetPath;
    const tenderAddendumTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/documents$/i)
      : null;
    const tenderAddendumTarget = item?.code === "tender-addendum-issued"
      && tenderAddendumTargetParts?.[0] === item.targetPath;
    const tenderAlternativeDecisionTarget = item?.code === "tender-alternative-decision-recorded"
      && tenderAddendumTargetParts?.[0] === item.targetPath;
    const tenderClarificationTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/documents#clarification-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)
      : null;
    const tenderClarificationTarget = item?.code === "tender-clarification-answered"
      && tenderClarificationTargetParts?.[0] === item.targetPath;
    const tenderPrequalificationTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/prequalification$/i)
      : null;
    const tenderPrequalificationTarget = item?.code === "tender-prequalification-decision-recorded"
      && tenderPrequalificationTargetParts?.[0] === item.targetPath;
    const tenderEvaluationTargetParts = typeof item?.targetPath === "string"
      ? item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/evaluation\/technical$/i)
      : null;
    const tenderEvaluationTarget = item?.code === "tender-evaluation-committee-assigned" && tenderEvaluationTargetParts?.[0] === item.targetPath;
    const siteRfiAnswerTarget = validatedSiteRfiAnswerProjectNotificationTarget(item, projectId, item?.id) !== null;
    const siteMeetingActionTarget = validatedSiteMeetingActionProjectNotificationTarget(item, projectId, item?.id) !== null;
    if (
      !item || typeof item !== "object" || typeof item.id !== "string" || !UUID_PATTERN.test(item.id) ||
      (!reviewTarget && !conceptTarget && !revisionDecisionTarget && !commentTarget && !programmeTarget && !paymentTarget && !paymentStepTarget && !variationOrderTarget && !tenderDeadlineTarget && !tenderAddendumTarget && !tenderAlternativeDecisionTarget && !tenderClarificationTarget && !tenderPrequalificationTarget && !tenderEvaluationTarget && !siteRfiAnswerTarget && !siteMeetingActionTarget) || typeof item.targetPath !== "string" ||
      (item.readAt !== null && (typeof item.readAt !== "string" || !Number.isFinite(Date.parse(item.readAt)))) ||
      typeof item.occurredAt !== "string" || !Number.isFinite(Date.parse(item.occurredAt))
    ) return null;
    items.push({ id: item.id, code: item.code, targetPath: item.targetPath, readAt: item.readAt, occurredAt: item.occurredAt });
  }
  return { items };
}

export function validatedTenderClarificationNotificationTarget(item, projectId, notificationId) {
  if (
    typeof projectId !== "string" || !UUID_PATTERN.test(projectId) ||
    typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || item.id !== notificationId || item.code !== "tender-clarification-answered" ||
    typeof item.targetPath !== "string"
  ) return null;

  const match = item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/documents#clarification-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  return match?.[0] === item.targetPath ? item.targetPath : null;
}

export function validatedTenderAddendumNotificationTarget(item, projectId, notificationId) {
  if (
    typeof projectId !== "string" || !UUID_PATTERN.test(projectId) ||
    typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || item.id !== notificationId || item.code !== "tender-addendum-issued" ||
    typeof item.targetPath !== "string"
  ) return null;

  const match = item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/documents$/i);
  return match?.[0] === item.targetPath ? item.targetPath : null;
}

export function validatedTenderAlternativeDecisionNotificationTarget(item, projectId, notificationId) {
  if (
    typeof projectId !== "string" || !UUID_PATTERN.test(projectId) ||
    typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || item.id !== notificationId || item.code !== "tender-alternative-decision-recorded" ||
    typeof item.targetPath !== "string"
  ) return null;

  const match = item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/documents$/i);
  return match?.[0] === item.targetPath ? item.targetPath : null;
}

export function validatedTenderPrequalificationNotificationTarget(item, projectId, notificationId) {
  if (
    typeof projectId !== "string" || !UUID_PATTERN.test(projectId) ||
    typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || item.id !== notificationId || item.code !== "tender-prequalification-decision-recorded" ||
    typeof item.targetPath !== "string"
  ) return null;

  const match = item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/prequalification$/i);
  return match?.[0] === item.targetPath ? item.targetPath : null;
}

export function validatedTenderEvaluationNotificationTarget(item, projectId, notificationId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId) || typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || item.id !== notificationId || item.code !== "tender-evaluation-committee-assigned" || typeof item.targetPath !== "string") return null;
  const match = item.targetPath.match(/^\/dashboard\/tenders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/evaluation\/technical$/i);
  return match?.[0] === item.targetPath ? item.targetPath : null;
}

export function validatedPaymentVariationOrderNotificationTarget(item, projectId, notificationId) {
  if (
    typeof projectId !== "string" || !UUID_PATTERN.test(projectId) ||
    typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || Array.isArray(item) ||
    item.id !== notificationId || item.code !== "payment-variation-order-decision-recorded" ||
    typeof item.targetPath !== "string"
  ) return null;

  const match = item.targetPath.match(/^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/contracts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/payments#variation-order-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
  return match?.[0] === item.targetPath && match[1] === projectId ? item.targetPath : null;
}

export function validatedSiteRfiAnswerProjectNotificationTarget(item, projectId, notificationId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId) || typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || Array.isArray(item) || item.id !== notificationId || item.code !== "site-rfi-answer-issued" || typeof item.targetPath !== "string") return null;
  const match = item.targetPath.match(/^\/dashboard\/site\?projectId=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&contractId=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})#site-rfi-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  return match?.[0] === item.targetPath && match[1] === projectId ? item.targetPath : null;
}

export function validatedSiteMeetingActionProjectNotificationTarget(item, projectId, notificationId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId) || typeof notificationId !== "string" || !UUID_PATTERN.test(notificationId) ||
    !item || typeof item !== "object" || Array.isArray(item) || item.id !== notificationId || item.code !== "site-meeting-action-completed" || typeof item.targetPath !== "string") return null;
  const match = item.targetPath.match(/^\/dashboard\/site\?projectId=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&contractId=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&meetingMinutesId=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})#site-meeting-minutes$/i);
  return match?.[0] === item.targetPath && match[1] === projectId ? item.targetPath : null;
}

async function decodeProjectNotifications(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const parsed = parseProjectNotificationsResponse(await response.json(), projectId);
    return parsed === null ? { status: "unavailable" } : { status: "ready", ...parsed };
  } catch { return { status: "unavailable" }; }
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestNotifications:(accessToken:string,projectId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function loadProjectNotifications(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestNotifications(token, projectId));
  return result.status === "response" ? decodeProjectNotifications(result.response, projectId) : result;
}

export async function openProjectNotificationStream(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  return requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjectNotificationStream(token, projectId),
  );
}

async function decodeProjectNotificationMutation(response, includeCount = false) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const data = (await response.json())?.data;
    if (data?.status !== "read") return { status: "unavailable" };
    if (!includeCount) return { status: "ready" };
    return Number.isSafeInteger(data.changedCount) && data.changedCount >= 0
      ? { status: "ready", changedCount: data.changedCount }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function markProjectNotificationRead(sessionHandle, dependencies, projectId, notificationId) {
  if (![projectId, notificationId].every((value) => typeof value === "string" && UUID_PATTERN.test(value)))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMarkNotificationRead(token, projectId, notificationId),
  );
  return result.status === "response" ? decodeProjectNotificationMutation(result.response) : result;
}

export async function markAllProjectNotificationsRead(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMarkAllNotificationsRead(token, projectId),
  );
  return result.status === "response" ? decodeProjectNotificationMutation(result.response, true) : result;
}

async function decodeDesignReceiptCommand(response, transmittalId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      !["committed", "historical-result"].includes(item.outcome) ||
      item.record?.recordType !== "design.transmittal" ||
      item.record?.recordId !== transmittalId ||
      !Number.isSafeInteger(item.record?.businessVersion) ||
      item.record.businessVersion < 1 ||
      item.receipt?.status !== "under-review" ||
      typeof item.receipt?.receivedAt !== "string" ||
      !Number.isFinite(Date.parse(item.receipt.receivedAt))
    )
      return { status: "unavailable" };
    return { status: "received", receivedAt: item.receipt.receivedAt };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestReceipt:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,transmittalId:string,commandId:string,businessVersion:number,concurrencyVersion:number,reviewerCustomerAccountIds:string[]}} input
 */
export async function submitDesignTransmittalReceipt(sessionHandle, dependencies, input) {
  const identifiers = [input?.projectId, input?.transmittalId, input?.commandId];
  if (
    identifiers.some((value) => typeof value !== "string" || !UUID_PATTERN.test(value)) ||
    !Number.isSafeInteger(input?.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input?.concurrencyVersion) ||
    input.concurrencyVersion < 1 ||
    !Array.isArray(input?.reviewerCustomerAccountIds) ||
    input.reviewerCustomerAccountIds.length === 0 ||
    input.reviewerCustomerAccountIds.some((value) => typeof value !== "string" || !UUID_PATTERN.test(value)) ||
    new Set(input.reviewerCustomerAccountIds).size !== input.reviewerCustomerAccountIds.length
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReceipt(token, input),
  );
  return result.status === "response" ? decodeDesignReceiptCommand(result.response, input.transmittalId) : result;
}

async function decodeDesignTransmittalDraft(response, projectId, revisionIds) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      !UUID_PATTERN.test(item.id) ||
      item.project_id !== projectId ||
      item.status !== "draft" ||
      !Array.isArray(item.included_revision_ids) ||
      item.included_revision_ids.length !== revisionIds.length ||
      item.included_revision_ids.some((id, index) => id !== revisionIds[index]) ||
      !(
        item.cover_letter_file_version_id === null ||
        (typeof item.cover_letter_file_version_id === "string" && UUID_PATTERN.test(item.cover_letter_file_version_id))
      ) ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1
    )
      return { status: "unavailable" };
    return {
      status: response.status === 200 ? "replayed" : "created",
      transmittalId: item.id,
      revisionIds: item.included_revision_ids,
      coverLetterFileVersionId: item.cover_letter_file_version_id,
      recordVersion: item.record_version,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestCreate:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,commandId:string,includedRevisionIds:string[]}} input
 */
export async function submitDesignTransmittalDraft(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.commandId].every((value) => typeof value === "string" && UUID_PATTERN.test(value)) ||
    !Array.isArray(input?.includedRevisionIds) ||
    input.includedRevisionIds.length < 1 ||
    input.includedRevisionIds.length > 100 ||
    input.includedRevisionIds.some((value) => typeof value !== "string" || !UUID_PATTERN.test(value)) ||
    new Set(input.includedRevisionIds).size !== input.includedRevisionIds.length
  )
    return { status: "invalid" };

  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCreate(token, input),
  );
  return result.status === "response"
    ? decodeDesignTransmittalDraft(result.response, input.projectId, input.includedRevisionIds)
    : result;
}

async function decodeDesignTransmittalCoverLetter(response, transmittalId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (response.status === 202) {
    try {
      const fileVersionId = (await response.json())?.data?.file_version_id;
      return typeof fileVersionId === "string" && UUID_PATTERN.test(fileVersionId)
        ? { status: "pending", fileVersionId }
        : { status: "unavailable" };
    } catch {
      return { status: "unavailable" };
    }
  }
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      item?.id !== transmittalId ||
      item?.status !== "draft" ||
      typeof item?.cover_letter_file_version_id !== "string" ||
      !UUID_PATTERN.test(item.cover_letter_file_version_id)
    ) {
      return { status: "unavailable" };
    }
    return { status: "attached", fileVersionId: item.cover_letter_file_version_id };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestUpload:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,transmittalId:string,commandId:string,file:File}} input
 */
export async function uploadDesignTransmittalCoverLetter(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.transmittalId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    !input?.file ||
    typeof input.file.arrayBuffer !== "function"
  ) {
    return { status: "invalid" };
  }
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUpload(token, input),
  );
  return result.status === "response"
    ? decodeDesignTransmittalCoverLetter(result.response, input.transmittalId)
    : result;
}

async function decodeDesignTransmittalIssue(response, transmittalId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) {
    // Owner report 16 Dec 2026: say why the issue was refused, not only that it conflicted.
    let code = null;
    try {
      code = (await response.json())?.error?.code ?? null;
    } catch {}
    if (code === "CONCEPT_GATE_UNCONFIGURED") return { status: "conflict", reason: "concept-gate-unconfigured" };
    if (code === "CONCEPT_APPROVAL_REQUIRED") return { status: "conflict", reason: "concept-approval-required" };
    return { status: "conflict" };
  }
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };
  try {
    const item = (await response.json())?.data;
    if (
      item?.outcome !== "committed" ||
      item?.record?.recordType !== "design.transmittal" ||
      item?.record?.recordId !== transmittalId ||
      !Number.isSafeInteger(item?.record?.businessVersion) ||
      item.record.businessVersion < 2 ||
      !Number.isSafeInteger(item?.versions?.concurrencyVersion) ||
      item.versions.concurrencyVersion < 1 ||
      typeof item?.issuedTransmittalNumber !== "string" ||
      !/^BA-TR-[0-9]{4,}$/.test(item.issuedTransmittalNumber)
    )
      return { status: "unavailable" };
    return {
      status: "issued",
      issueNumber: item.issuedTransmittalNumber,
      businessVersion: item.record.businessVersion,
      concurrencyVersion: item.versions.concurrencyVersion,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestIssue:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{projectId:string,transmittalId:string,commandId:string,expectedConcurrencyVersion:number,fileVersionIds:string[]}} input
 */
export async function issueDesignTransmittal(sessionHandle, dependencies, input) {
  if (
    ![input?.projectId, input?.transmittalId, input?.commandId].every(
      (value) => typeof value === "string" && UUID_PATTERN.test(value),
    ) ||
    !Number.isSafeInteger(input?.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    !Array.isArray(input?.fileVersionIds) ||
    input.fileVersionIds.length < 1 ||
    input.fileVersionIds.length > 100 ||
    input.fileVersionIds.some((value) => typeof value !== "string" || !UUID_PATTERN.test(value)) ||
    new Set(input.fileVersionIds).size !== input.fileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIssue(token, input),
  );
  return result.status === "response" ? decodeDesignTransmittalIssue(result.response, input.transmittalId) : result;
}

async function parseUploadedEvidence(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.file_version_id !== "string" ||
      !UUID_PATTERN.test(item.file_version_id) ||
      typeof item.project_id !== "string" ||
      item.project_id !== projectId ||
      typeof item.filename !== "string" ||
      item.filename.trim().length === 0 ||
      typeof item.media_type !== "string" ||
      item.media_type.trim().length === 0 ||
      typeof item.uploader_actor_id !== "string" ||
      !UUID_PATTERN.test(item.uploader_actor_id) ||
      typeof item.server_recorded_at !== "string" ||
      !Number.isFinite(Date.parse(item.server_recorded_at))
    )
      return { status: "unavailable" };

    return { status: "ready", fileVersionId: item.file_version_id };
  } catch {
    return { status: "unavailable" };
  }
}

async function parseAttachedEvidence(response, revisionId, fileVersionId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (response.status === 409) return { status: "conflict" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const item = (await response.json())?.data;
    if (
      !item ||
      typeof item !== "object" ||
      item.revision_id !== revisionId ||
      item.file_version_id !== fileVersionId ||
      !["draft"].includes(item.status) ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1
    )
      return { status: "unavailable" };

    return {
      status: "attached",
      revisionId,
      fileVersionId,
      revisionStatus: item.status,
      recordVersion: item.record_version,
    };
  } catch {
    return { status: "unavailable" };
  }
}

function attachFailure(result, revisionId, fileVersionId) {
  return {
    status: "uploaded",
    revisionId,
    fileVersionId,
    attachStatus: result.status === "response" ? "unavailable" : result.status,
  };
}

async function attachUploadedEvidence(sessionHandle, dependencies, input) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestEvidenceAttach(token, input),
  );
  if (result.status !== "response") return attachFailure(result, input.revisionId, input.fileVersionId);

  const attached = await parseAttachedEvidence(result.response, input.revisionId, input.fileVersionId);
  return attached.status === "attached" ? attached : attachFailure(attached, input.revisionId, input.fileVersionId);
}

export async function submitDesignRevisionEvidence(sessionHandle, dependencies, input) {
  const identifiers = [
    input?.projectId,
    input?.drawingId,
    input?.revisionId,
    input?.uploadCommandId,
    input?.attachCommandId,
  ];
  if (
    identifiers.some((value) => typeof value !== "string" || !UUID_PATTERN.test(value)) ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim().length === 0
  ) {
    return { status: "invalid" };
  }

  const uploaded = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestEvidenceUpload(token, {
      projectId: input.projectId,
      drawingId: input.drawingId,
      revisionId: input.revisionId,
      commandId: input.uploadCommandId,
      file: input.file,
    }),
  );
  if (uploaded.status !== "response") return uploaded;

  const fileVersion = await parseUploadedEvidence(uploaded.response, input.projectId);
  if (fileVersion.status !== "ready") return fileVersion;

  return attachUploadedEvidence(sessionHandle, dependencies, {
    projectId: input.projectId,
    drawingId: input.drawingId,
    revisionId: input.revisionId,
    commandId: input.attachCommandId,
    fileVersionId: fileVersion.fileVersionId,
  });
}

export async function retryDesignRevisionEvidenceAttach(sessionHandle, dependencies, input) {
  const identifiers = [
    input?.projectId,
    input?.drawingId,
    input?.revisionId,
    input?.attachCommandId,
    input?.fileVersionId,
  ];
  if (identifiers.some((value) => typeof value !== "string" || !UUID_PATTERN.test(value))) {
    return { status: "invalid" };
  }

  return attachUploadedEvidence(sessionHandle, dependencies, {
    projectId: input.projectId,
    drawingId: input.drawingId,
    revisionId: input.revisionId,
    commandId: input.attachCommandId,
    fileVersionId: input.fileVersionId,
  });
}

async function decodeProjectDetails(response, projectId) {
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403 || response.status === 404) return { status: "inaccessible" };
  if (!response.ok) return { status: "unavailable" };

  try {
    const body = await response.json();
    const item = body?.data;
    if (
      !item ||
      typeof item !== "object" ||
      item.id !== projectId ||
      typeof item.label !== "string" ||
      item.label.trim().length === 0 ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      !item.settings ||
      typeof item.settings !== "object" ||
      !Number.isSafeInteger(item.settings.settings_version) ||
      item.settings.settings_version < 1 ||
      !(item.settings.timezone === null || (typeof item.settings.timezone === "string" && item.settings.timezone.trim().length > 0)) ||
      !(item.settings.currency === null || (typeof item.settings.currency === "string" && /^[A-Z]{3}$/.test(item.settings.currency))) ||
      !(item.settings.country === null || (typeof item.settings.country === "string" && /^[A-Z]{2}$/.test(item.settings.country))) ||
      !(item.settings.ui_locale === null || item.settings.ui_locale === "en" || item.settings.ui_locale === "ar") ||
      typeof item.settings.can_manage !== "boolean"
    )
      return { status: "unavailable" };

    return {
      status: "ready",
      project: {
        id: item.id,
        label: item.label,
        recordVersion: item.record_version,
        settings: {
          settingsVersion: item.settings.settings_version,
          timezone: item.settings.timezone,
          currency: item.settings.currency,
          country: item.settings.country,
          uiLocale: item.settings.ui_locale,
          canManage: item.settings.can_manage,
        },
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestProject:(accessToken:string,projectId:string,selectors?:object)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} projectId
 * @param {{phase?:string,designDiscipline?:string}} selectors
 */
export async function loadProjectDetails(sessionHandle, dependencies, projectId, selectors = {}) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProject(token, projectId, selectors),
  );
  return result.status === "response" ? decodeProjectDetails(result.response, projectId) : result;
}

export async function setProjectUiLocale(sessionHandle, dependencies, projectId, input) {
  if (
    !UUID_PATTERN.test(projectId) ||
    !Number.isSafeInteger(input?.expectedSettingsVersion) ||
    input.expectedSettingsVersion < 1 ||
    !(input?.uiLocale === null || input?.uiLocale === "en" || input?.uiLocale === "ar")
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjectSettings(token, projectId, input),
  );
  if (result.status !== "response") return result;
  if (result.response.ok) return { status: "updated" };
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  return { status: "unavailable" };
}

export async function setProjectRegionalSettings(sessionHandle, dependencies, projectId, input) {
  if (
    !UUID_PATTERN.test(projectId) ||
    !Number.isSafeInteger(input?.expectedSettingsVersion) ||
    input.expectedSettingsVersion < 1 ||
    !(input?.timezone === null || (typeof input.timezone === "string" && input.timezone.trim().length > 0)) ||
    !(input?.currency === null || (typeof input.currency === "string" && /^[A-Z]{3}$/.test(input.currency))) ||
    !(input?.country === null || (typeof input.country === "string" && /^[A-Z]{2}$/.test(input.country)))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestProjectRegionalSettings(token, projectId, input),
  );
  if (result.status !== "response") return result;
  if (result.response.ok) return { status: "updated" };
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  return { status: "unavailable" };
}

/** @param {string|null|undefined} sessionHandle @param {object} dependencies @param {{label:string,uiLocale:"en"|"ar"|null,timezone:string|null,currency:string|null,country:string|null}} input @param {string} idempotencyKey */
export async function createProject(sessionHandle, dependencies, input, idempotencyKey) {
  if (!input || Object.keys(input).sort().join("|") !== ["label", "uiLocale", "timezone", "currency", "country"].sort().join("|") ||
      typeof input.label !== "string" || input.label.trim().length < 1 || input.label.trim().length > 160 ||
      !(input.uiLocale === null || input.uiLocale === "en" || input.uiLocale === "ar") ||
      !(input.timezone === null || (typeof input.timezone === "string" && input.timezone.trim().length > 0)) ||
      !(input.currency === null || (typeof input.currency === "string" && /^[A-Z]{3}$/.test(input.currency))) ||
      !(input.country === null || (typeof input.country === "string" && /^[A-Z]{2}$/.test(input.country))) ||
      typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{3,128}$/.test(idempotencyKey)) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCreateProject(token, input, idempotencyKey),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    const code = (await result.response.json().catch(() => null))?.error?.code;
    return { status: code === "INVALID_COUNTRY" ? "invalid-country" : "invalid" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const data = body?.data;
    const expected = ["id", "label", "owner_company_id", "creator_customer_user_id", "status", "record_version", "business_revision", "settings_version", "settings"];
    if (!data || Object.keys(data).sort().join("|") !== expected.sort().join("|") ||
        !UUID_PATTERN.test(data.id) || data.label !== input.label.trim() || !UUID_PATTERN.test(data.owner_company_id) ||
        !Number.isSafeInteger(data.creator_customer_user_id) || data.creator_customer_user_id < 1 || data.status !== "draft" ||
        data.record_version !== 1 || data.business_revision !== 1 || data.settings_version !== 1 ||
        !data.settings || Object.keys(data.settings).sort().join("|") !== ["ui_locale", "timezone", "currency", "country", "source_refs"].sort().join("|") ||
        data.settings.ui_locale !== input.uiLocale || data.settings.timezone !== input.timezone || data.settings.currency !== input.currency || data.settings.country !== input.country ||
        !Array.isArray(data.settings.source_refs) || data.settings.source_refs.length !== 0) return { status: "unavailable" };
    return { status: result.response.status === 201 ? "created" : "replayed", projectId: data.id, label: data.label };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestContracts:(accessToken:string,projectId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} projectId
 */
export async function loadProjectContracts(sessionHandle, dependencies, projectId) {
  if (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestContracts(token, projectId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (!Array.isArray(body?.data)) return { status: "unavailable" };
    const contracts = body.data.map((item) => {
      if (
        !item ||
        typeof item !== "object" ||
        !UUID_PATTERN.test(item.contract_id ?? "") ||
        !Number.isSafeInteger(item.business_version) ||
        item.business_version < 1 ||
        !CONTRACT_STATES.includes(item.state) ||
        !CONTRACT_PROGRAMME_STATUSES.includes(item.programme_status) ||
        !CONTRACT_SITE_ACTIVATIONS.includes(item.site_activation)
      )
        return null;
      return {
        id: item.contract_id,
        businessVersion: item.business_version,
        state: item.state,
        programmeStatus: item.programme_status,
        siteActivation: item.site_activation,
      };
    });
    return contracts.some((item) => item === null) ? { status: "unavailable" } : { status: "ready", contracts };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadDraftContractSiteInspectionSlaConfiguration(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDraftContractSiteInspectionSlaConfiguration(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 422) return { status: "not-draft" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) ||
      data.contract_id !== contractId ||
      data.state !== "Draft" ||
      data.site_activation !== "Locked" ||
      !Number.isSafeInteger(data.business_version) ||
      data.business_version < 1 ||
      !Number.isSafeInteger(data.record_version) ||
      data.record_version < 1 ||
      !Array.isArray(data.work_items) ||
      data.work_items.length === 0
    )
      return { status: "unavailable" };
    const seen = new Set();
    const workItems = [];
    for (const item of data.work_items) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.work_item_id ?? "") ||
        seen.has(item.work_item_id) ||
        typeof item.item_code !== "string" ||
        item.item_code.trim() === "" ||
        typeof item.display_label !== "string" ||
        item.display_label.trim() === "" ||
        !["standard", "complex", null].includes(item.inspection_class)
      )
        return { status: "unavailable" };
      seen.add(item.work_item_id);
      workItems.push({ id: item.work_item_id, itemCode: item.item_code, label: item.display_label });
    }
    return {
      status: "ready",
      configuration: {
        contractId,
        businessVersion: data.business_version,
        recordVersion: data.record_version,
        workItems,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestFieldDocuments:(accessToken:string,contractId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} contractId
 */
export async function loadContractFieldDocuments(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestFieldDocuments(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (!Array.isArray(body?.data) || !["PendingApproval", "BaselineLocked"].includes(body?.programme_status))
      return { status: "unavailable" };
    const documents = body.data.map((item) => {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.discipline !== "string" ||
        !UUID_PATTERN.test(item.shop_revision?.record_id ?? "") ||
        item.shop_revision?.record_type !== "shop-drawing" ||
        !Number.isSafeInteger(item.shop_revision?.business_version) ||
        item.shop_revision.business_version < 1 ||
        !UUID_PATTERN.test(item.design_revision?.record_id ?? "") ||
        item.design_revision?.record_type !== "design.drawing-revision" ||
        !Number.isSafeInteger(item.design_revision?.business_version) ||
        item.design_revision.business_version < 1 ||
        item.design_revision_id !== item.design_revision.record_id ||
        !UUID_PATTERN.test(item.file_version_id ?? "") ||
        item.field_eligible !== true
      )
        return null;
      return {
        discipline: item.discipline,
        shopDrawingId: item.shop_revision.record_id,
        shopDrawingBusinessVersion: item.shop_revision.business_version,
        designRevisionId: item.design_revision.record_id,
        designRevisionBusinessVersion: item.design_revision.business_version,
        fileVersionId: item.file_version_id,
      };
    });
    return documents.some((item) => item === null)
      ? { status: "unavailable" }
      : { status: "ready", programmeStatus: body.programme_status, documents };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestFieldDocumentHistory:(accessToken:string,contractId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} contractId
 */
export async function loadContractFieldDocumentHistory(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestFieldDocumentHistory(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    if (!Array.isArray(body?.data) || !["PendingApproval", "BaselineLocked"].includes(body?.programme_status))
      return { status: "unavailable" };
    const documents = body.data.map((item) => {
      const keys = item && typeof item === "object" ? Object.keys(item).sort() : [];
      if (
        keys.join(",") !==
          "design_revision,design_revision_id,discipline,field_eligible,file_version_id,reason,shop_revision,site_use" ||
        typeof item.discipline !== "string" ||
        !UUID_PATTERN.test(item.shop_revision?.record_id ?? "") ||
        item.shop_revision?.record_type !== "shop-drawing" ||
        !Number.isSafeInteger(item.shop_revision?.business_version) ||
        item.shop_revision.business_version < 1 ||
        !UUID_PATTERN.test(item.design_revision?.record_id ?? "") ||
        item.design_revision?.record_type !== "design.drawing-revision" ||
        !Number.isSafeInteger(item.design_revision?.business_version) ||
        item.design_revision.business_version < 1 ||
        item.design_revision_id !== item.design_revision.record_id ||
        !UUID_PATTERN.test(item.file_version_id ?? "") ||
        item.field_eligible !== false ||
        item.site_use !== "not-for-site-use" ||
        !["design-source-not-current", "submitted", "rejected", "revise-and-resubmit"].includes(item.reason)
      )
        return null;
      return {
        discipline: item.discipline,
        shopDrawingId: item.shop_revision.record_id,
        shopDrawingBusinessVersion: item.shop_revision.business_version,
        designRevisionId: item.design_revision.record_id,
        designRevisionBusinessVersion: item.design_revision.business_version,
        fileVersionId: item.file_version_id,
        reason: item.reason,
      };
    });
    return documents.some((item) => item === null)
      ? { status: "unavailable" }
      : { status: "ready", programmeStatus: body.programme_status, documents };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestEligibleSigners:(accessToken:string,contractId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} contractId
 */
export async function loadContractSiteHandoverEligibleSigners(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestEligibleSigners(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const parse = (items) => {
      if (!Array.isArray(items)) return null;
      const ids = new Set();
      const parsed = [];
      for (const item of items) {
        if (
          !item ||
          !UUID_PATTERN.test(item.account_id ?? "") ||
          ids.has(item.account_id) ||
          typeof item.label !== "string" ||
          item.label.trim() === ""
        )
          return null;
        ids.add(item.account_id);
        parsed.push({ accountId: item.account_id, label: item.label.trim() });
      }
      return parsed;
    };
    const ownerProjectManagers = parse(data?.owner_project_managers);
    const contractorSiteManagers = parse(data?.contractor_site_managers);
    if (ownerProjectManagers === null || contractorSiteManagers === null) return { status: "unavailable" };
    return { status: "ready", signers: { ownerProjectManagers, contractorSiteManagers } };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestCreateContractSiteHandover:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{contractId:string,commandId:string,expectedContractRecordVersion:number,contractBusinessVersion:number,inspectionDate:string,effectiveDate:string,siteConditions:string,constraints:string,observations:string,designatedOwnerProjectManagerId:string,designatedContractorSiteManagerId:string}} input
 */
export async function createContractSiteHandover(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    ![input.designatedOwnerProjectManagerId, input.designatedContractorSiteManagerId].every((id) =>
      UUID_PATTERN.test(id),
    ) ||
    input.designatedOwnerProjectManagerId === input.designatedContractorSiteManagerId ||
    !Number.isSafeInteger(input.expectedContractRecordVersion) ||
    input.expectedContractRecordVersion < 1 ||
    !Number.isSafeInteger(input.contractBusinessVersion) ||
    input.contractBusinessVersion < 1 ||
    typeof input.inspectionDate !== "string" ||
    !Number.isFinite(Date.parse(input.inspectionDate)) ||
    typeof input.effectiveDate !== "string" ||
    !Number.isFinite(Date.parse(input.effectiveDate)) ||
    Date.parse(input.inspectionDate) > Date.parse(input.effectiveDate) ||
    ![input.siteConditions, input.constraints, input.observations].every(
      (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 10000,
    )
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCreateContractSiteHandover(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const roles = ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"];
    if (
      !data ||
      !UUID_PATTERN.test(data.result_id ?? "") ||
      data.ref?.record_type !== "site-handover" ||
      !UUID_PATTERN.test(data.ref?.record_id ?? "") ||
      data.ref.business_version !== 1 ||
      data.state !== "pending" ||
      !Array.isArray(data.missing_roles) ||
      roles.some((role) => !data.missing_roles.includes(role)) ||
      data.missing_roles.some((role) => !roles.includes(role)) ||
      data.site_activation !== "Locked" ||
      !["PendingApproval", "BaselineLocked"].includes(data.programme_status)
    )
      return { status: "unavailable" };
    return {
      status: "created",
      handoverId: data.ref.record_id,
      businessVersion: data.ref.business_version,
      siteActivation: data.site_activation,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestContractSiteHandover:(accessToken:string,contractId:string)=>Promise<Response>, now?:()=>number}} dependencies
 * @param {string} contractId
 */
export async function loadContractSiteHandover(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestContractSiteHandover(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const data = body?.data;
    if (
      !data ||
      data.contract_id !== contractId ||
      !Number.isSafeInteger(data.contract_record_version) ||
      data.contract_record_version < 1 ||
      !["Draft", "Active"].includes(data.contract_state) ||
      !["PendingApproval", "BaselineLocked"].includes(data.programme_status) ||
      !["Locked", "Available"].includes(data.site_activation)
    )
      return { status: "unavailable" };
    if (data.handover === null) {
      return {
        status: "ready",
        contract: {
          id: contractId,
          recordVersion: data.contract_record_version,
          state: data.contract_state,
          programmeStatus: data.programme_status,
          siteActivation: data.site_activation,
        },
        handover: null,
      };
    }
    const handover = data.handover;
    const signerRoles = ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"];
    if (
      !handover ||
      !UUID_PATTERN.test(handover.id ?? "") ||
      !Number.isSafeInteger(handover.business_version) ||
      handover.business_version < 1 ||
      !Number.isSafeInteger(handover.contract_business_version) ||
      handover.contract_business_version < 1 ||
      typeof handover.inspection_date !== "string" ||
      !Number.isFinite(Date.parse(handover.inspection_date)) ||
      typeof handover.effective_date !== "string" ||
      !Number.isFinite(Date.parse(handover.effective_date)) ||
      typeof handover.site_conditions !== "string" ||
      typeof handover.constraints !== "string" ||
      typeof handover.observations !== "string" ||
      !UUID_PATTERN.test(handover.designated_owner_project_manager_id ?? "") ||
      !UUID_PATTERN.test(handover.designated_contractor_site_manager_id ?? "") ||
      !UUID_PATTERN.test(handover.designated_resident_engineer_id ?? "") ||
      typeof handover.attachment_ready !== "boolean" ||
      !Array.isArray(handover.signatures) ||
      !Array.isArray(handover.attachments)
    )
      return { status: "unavailable" };
    const signatures = [];
    const roles = new Set();
    for (const signature of handover.signatures) {
      if (
        !signature ||
        !signerRoles.includes(signature.role_id) ||
        roles.has(signature.role_id) ||
        !UUID_PATTERN.test(signature.actor_customer_account_id ?? "") ||
        typeof signature.recorded_at !== "string" ||
        !Number.isFinite(Date.parse(signature.recorded_at))
      )
        return { status: "unavailable" };
      roles.add(signature.role_id);
      signatures.push({
        roleId: signature.role_id,
        actorCustomerAccountId: signature.actor_customer_account_id,
        recordedAt: signature.recorded_at,
      });
    }
    const attachments = [];
    for (const attachment of handover.attachments) {
      if (
        !attachment ||
        !UUID_PATTERN.test(attachment.file_version_id ?? "") ||
        typeof attachment.filename !== "string" ||
        attachment.filename.trim() === "" ||
        typeof attachment.media_type !== "string" ||
        attachment.media_type.trim() === "" ||
        !UUID_PATTERN.test(attachment.uploader_customer_account_id ?? "") ||
        typeof attachment.recorded_at !== "string" ||
        !Number.isFinite(Date.parse(attachment.recorded_at))
      )
        return { status: "unavailable" };
      attachments.push({
        fileVersionId: attachment.file_version_id,
        filename: attachment.filename,
        mediaType: attachment.media_type,
        uploaderCustomerAccountId: attachment.uploader_customer_account_id,
        recordedAt: attachment.recorded_at,
      });
    }
    return {
      status: "ready",
      contract: {
        id: contractId,
        recordVersion: data.contract_record_version,
        state: data.contract_state,
        programmeStatus: data.programme_status,
        siteActivation: data.site_activation,
      },
      handover: {
        id: handover.id,
        businessVersion: handover.business_version,
        contractBusinessVersion: handover.contract_business_version,
        inspectionDate: handover.inspection_date,
        effectiveDate: handover.effective_date,
        siteConditions: handover.site_conditions,
        constraints: handover.constraints,
        observations: handover.observations,
        designatedOwnerProjectManagerId: handover.designated_owner_project_manager_id,
        designatedContractorSiteManagerId: handover.designated_contractor_site_manager_id,
        designatedResidentEngineerId: handover.designated_resident_engineer_id,
        signerNames: Object.fromEntries(
          Object.entries(handover.signer_names && typeof handover.signer_names === "object" ? handover.signer_names : {})
            .filter(([id, label]) => UUID_PATTERN.test(id) && typeof label === "string"),
        ),
        attachmentReady: handover.attachment_ready,
        signatures,
        attachments,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteInspectionQueue(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteQueue(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const items = body?.data?.items;
    const serverTime = body?.meta?.data_as_of;
    const validServerTime = typeof serverTime === "string"
      && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(serverTime)
      && Number.isFinite(Date.parse(serverTime));
    if (!Array.isArray(items) || !validServerTime) return { status: "unavailable" };
    const parsed = items.map((item) => {
      if (!item || !UUID_PATTERN.test(item.id ?? "") || !["open", "claimed"].includes(item.state)) return null;
      const inspectionNumber =
        item.inspection_number === undefined ? null : parseOptionalSiteInspectionNumber(item.inspection_number);
      const windowStart = item.inspection_window_start_date ?? null;
      const windowEnd = item.inspection_window_end_date ?? null;
      const responseWindowStart = item.response_window_started_at ?? null;
      const responseWindowEnd = item.response_window_ends_at ?? null;
      const validDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
        && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
      const hasClockFields = [
        "submitted_at",
        "due_at",
        "original_due_at",
        "adjusted_due_at",
        "inspection_window_start_date",
        "inspection_window_end_date",
        "response_window_started_at",
        "response_window_ends_at",
      ].every((key) => Object.hasOwn(item, key));
      const validDateTime = (value) => typeof value === "string"
        && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)
        && Number.isFinite(Date.parse(value));
      const validOptionalDateTime = (value) => value === null || validDateTime(value);
      const validWindow = (windowStart === null && windowEnd === null)
        || (validDate(windowStart) && validDate(windowEnd) && windowEnd >= windowStart);
      const validClockTimes = validDateTime(item.submitted_at)
        && validOptionalDateTime(item.due_at ?? null)
        && validOptionalDateTime(item.original_due_at ?? null)
        && validOptionalDateTime(item.adjusted_due_at ?? null);
      const validResponseWindow = responseWindowStart === null && responseWindowEnd === null
        || validDateTime(responseWindowStart) && validDateTime(responseWindowEnd)
          && Date.parse(responseWindowEnd) - Date.parse(responseWindowStart) === 4 * 60 * 60 * 1000
          && (item.adjusted_due_at === null || Date.parse(responseWindowStart) >= Date.parse(item.adjusted_due_at));
      return inspectionNumber === undefined || !hasClockFields || !validWindow || !validClockTimes || !validResponseWindow
        ? null
        : {
            ...item,
            inspection_number: inspectionNumber,
            inspection_window_start_date: windowStart,
            inspection_window_end_date: windowEnd,
            response_window_started_at: responseWindowStart,
            response_window_ends_at: responseWindowEnd,
          };
    });
    if (parsed.some((item) => item === null)) return { status: "unavailable" };
    return { status: "ready", items: parsed, serverTime };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadConsultantSiteSlaBreaches(sessionHandle, dependencies, contractId, page = 1) {
  if (
    typeof contractId !== "string" ||
    !UUID_PATTERN.test(contractId) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestConsultantSiteSlaBreaches(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const items = body?.data?.items;
    const meta = body?.meta;
    const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
    const validRef = (value, recordType) =>
      isRecord(value) &&
      value.recordType === recordType &&
      UUID_PATTERN.test(value.recordId ?? "") &&
      Number.isSafeInteger(value.businessVersion) &&
      value.businessVersion >= 1;
    if (
      !Array.isArray(items) ||
      !isRecord(meta) ||
      meta.page !== page ||
      typeof meta.has_more !== "boolean" ||
      !UUID_PATTERN.test(meta.correlation_id ?? "") ||
      !validDateTime(meta.data_as_of)
    )
      return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      if (
        !isRecord(item) ||
        !validRef(item.breach_ref, "consultant-sla-breach") ||
        !validRef(item.inspection_ref, "inspection-request") ||
        !(
          item.inspection_number === null ||
          (Number.isSafeInteger(item.inspection_number) && item.inspection_number > 0)
        ) ||
        typeof item.inspection_state !== "string" ||
        item.inspection_state.length === 0 ||
        !UUID_PATTERN.test(item.responsible_company_id ?? "") ||
        !(
          item.responsible_customer_account_id === null || UUID_PATTERN.test(item.responsible_customer_account_id ?? "")
        ) ||
        ![
          item.submitted_at,
          item.original_due_at,
          item.adjusted_due_at,
          item.escalation_due_at,
          item.recorded_at,
        ].every(validDateTime) ||
        !(
          item.grade_outcome === null ||
          (isRecord(item.grade_outcome) &&
            ["A", "B", "C", "D"].includes(item.grade_outcome.grade) &&
            validDateTime(item.grade_outcome.graded_at))
        )
      )
        return { status: "unavailable" };
      safeItems.push({
        breach_ref: {
          recordType: item.breach_ref.recordType,
          recordId: item.breach_ref.recordId,
          businessVersion: item.breach_ref.businessVersion,
        },
        inspection_ref: {
          recordType: item.inspection_ref.recordType,
          recordId: item.inspection_ref.recordId,
          businessVersion: item.inspection_ref.businessVersion,
        },
        inspection_number: item.inspection_number,
        inspection_state: item.inspection_state,
        responsible_company_id: item.responsible_company_id,
        responsible_customer_account_id: item.responsible_customer_account_id,
        submitted_at: item.submitted_at,
        original_due_at: item.original_due_at,
        adjusted_due_at: item.adjusted_due_at,
        escalation_due_at: item.escalation_due_at,
        recorded_at: item.recorded_at,
        grade_outcome:
          item.grade_outcome === null
            ? null
            : {
                grade: item.grade_outcome.grade,
                graded_at: item.grade_outcome.graded_at,
              },
      });
    }
    return { status: "ready", items: safeItems, page: meta.page, hasMore: meta.has_more };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadConsultantSlaPenaltyCandidates(sessionHandle, dependencies, contractId, page = 1) {
  if (
    typeof contractId !== "string" ||
    !UUID_PATTERN.test(contractId) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000
  ) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestConsultantSlaPenaltyCandidates(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const items = body?.data?.items;
    const meta = body?.meta;
    const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
    const validRef = (value, recordType) =>
      isRecord(value) && value.recordType === recordType && UUID_PATTERN.test(value.recordId ?? "") &&
      Number.isSafeInteger(value.businessVersion) && value.businessVersion >= 1;
    if (
      !Array.isArray(items) || !isRecord(meta) || meta.page !== page || typeof meta.has_more !== "boolean" ||
      !UUID_PATTERN.test(meta.correlation_id ?? "") || !validDateTime(meta.data_as_of)
    ) return { status: "unavailable" };
    const safeItems = [];
    const allowedItemKeys = new Set([
      "source_ref", "inspection_ref", "inspection_number", "recorded_at", "original_due_at",
      "adjusted_due_at", "escalation_due_at", "elapsed_hours_at_breach", "verified_outage_hours",
      "response_grade", "response_at", "elapsed_hours_until_response", "status", "penalty_rules_ref",
    ]);
    for (const item of items) {
      const ruleRef = item?.penalty_rules_ref;
      const validRuleRef = ruleRef === null || (
        isRecord(ruleRef) && ruleRef.recordType === "penalty-rules" && UUID_PATTERN.test(ruleRef.recordId ?? "") &&
        Number.isSafeInteger(ruleRef.businessVersion) && ruleRef.businessVersion > 0 &&
        UUID_PATTERN.test(ruleRef.fileVersionId ?? "")
      );
      if (
        !isRecord(item) || !validRef(item.source_ref, "consultant-sla-breach") ||
        !validRef(item.inspection_ref, "inspection-request") ||
        !(item.inspection_number === null || (Number.isSafeInteger(item.inspection_number) && item.inspection_number > 0)) ||
        ![item.recorded_at, item.original_due_at, item.adjusted_due_at, item.escalation_due_at].every(validDateTime) ||
        ![item.elapsed_hours_at_breach, item.verified_outage_hours].every((value) => Number.isFinite(value) && value >= 0) ||
        !(item.response_grade === null || ["A", "B", "C", "D"].includes(item.response_grade)) ||
        !(item.response_at === null || validDateTime(item.response_at)) ||
        !(item.elapsed_hours_until_response === null || (Number.isFinite(item.elapsed_hours_until_response) && item.elapsed_hours_until_response >= 0)) ||
        ((item.response_grade === null) !== (item.response_at === null)) ||
        ((item.response_grade === null) !== (item.elapsed_hours_until_response === null)) ||
        !["awaiting-rules-source", "pending-review"].includes(item.status) || !validRuleRef ||
        (item.status === "awaiting-rules-source" && ruleRef !== null) ||
        (item.status === "pending-review" && ruleRef === null) ||
        Object.keys(item).some((key) => !allowedItemKeys.has(key))
      ) return { status: "unavailable" };
      safeItems.push({
        source_ref: { recordType: item.source_ref.recordType, recordId: item.source_ref.recordId, businessVersion: item.source_ref.businessVersion },
        inspection_ref: { recordType: item.inspection_ref.recordType, recordId: item.inspection_ref.recordId, businessVersion: item.inspection_ref.businessVersion },
        inspection_number: item.inspection_number,
        recorded_at: item.recorded_at,
        original_due_at: item.original_due_at,
        adjusted_due_at: item.adjusted_due_at,
        escalation_due_at: item.escalation_due_at,
        elapsed_hours_at_breach: item.elapsed_hours_at_breach,
        verified_outage_hours: item.verified_outage_hours,
        response_grade: item.response_grade,
        response_at: item.response_at,
        elapsed_hours_until_response: item.elapsed_hours_until_response,
        status: item.status,
        penalty_rules_ref: ruleRef === null ? null : {
          recordType: ruleRef.recordType,
          recordId: ruleRef.recordId,
          businessVersion: ruleRef.businessVersion,
          fileVersionId: ruleRef.fileVersionId,
        },
      });
    }
    return { status: "ready", items: safeItems, page: meta.page, hasMore: meta.has_more };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadNcrResponseDeadlineCandidates(sessionHandle, dependencies, contractId, page = 1) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId) || !Number.isSafeInteger(page) || page < 1 || page > 100000)
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestNcrResponseDeadlineCandidates(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const items = body?.data?.items;
    const meta = body?.meta;
    const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
    const validRef = (value, recordType) => isRecord(value) && value.recordType === recordType &&
      UUID_PATTERN.test(value.recordId ?? "") && Number.isSafeInteger(value.businessVersion) && value.businessVersion > 0;
    if (!Array.isArray(items) || !isRecord(meta) || meta.page !== page || typeof meta.has_more !== "boolean" ||
        !UUID_PATTERN.test(meta.correlation_id ?? "") || !validDateTime(meta.data_as_of)) return { status: "unavailable" };
    const safeItems = [];
    const allowedKeys = new Set([
      "ncr_ref", "project_id", "contract_id", "contract_business_version", "responsible_company_id", "state", "origin",
      "severity", "deadline_at", "current_deadline_at", "first_response_effective_deadline_at", "deadline_revisions", "response_history",
      "first_response_ref", "first_response_submitted_at", "response_was_timely",
          "elapsed_seconds_after_deadline", "event_status", "issued_penalty_rules_ref",
    ]);
    for (const item of items) {
      const rules = item?.issued_penalty_rules_ref;
      const validRules = rules === null || (isRecord(rules) && rules.recordType === "penalty-rules" &&
        UUID_PATTERN.test(rules.recordId ?? "") && Number.isSafeInteger(rules.businessVersion) && rules.businessVersion > 0 &&
        UUID_PATTERN.test(rules.fileVersionId ?? ""));
      const deadlineRevisions = item?.deadline_revisions;
      const responseHistory = item?.response_history;
      if (!isRecord(item) || !validRef(item.ncr_ref, "ncr") || !UUID_PATTERN.test(item.project_id ?? "") ||
          !UUID_PATTERN.test(item.contract_id ?? "") || !Number.isSafeInteger(item.contract_business_version) || item.contract_business_version < 1 ||
          !UUID_PATTERN.test(item.responsible_company_id ?? "") || !["open", "responded", "closed"].includes(item.state) ||
          typeof item.origin !== "string" || item.origin.length < 1 || item.origin.length > 64 ||
          typeof item.severity !== "string" || item.severity.length < 1 || item.severity.length > 64 ||
          !validDateTime(item.deadline_at) || !validDateTime(item.current_deadline_at) ||
          !(item.first_response_effective_deadline_at === null || validDateTime(item.first_response_effective_deadline_at)) ||
          !Array.isArray(deadlineRevisions) || !Array.isArray(responseHistory) ||
          deadlineRevisions.some((revision) => !isRecord(revision) || !validRef(revision.revision_ref, "ncr-deadline-revision") ||
            !validDateTime(revision.previous_deadline_at) || !validDateTime(revision.revised_deadline_at) || typeof revision.reason !== "string" || !revision.reason.trim() ||
            !["owner-administrator", "owner-ceo", "owner-project-manager", "execution-resident-engineer"].includes(revision.authority_role) ||
            !UUID_PATTERN.test(revision.decided_by_customer_account_id ?? "") || !UUID_PATTERN.test(revision.decided_by_company_id ?? "") ||
            !validDateTime(revision.decided_at) || Object.keys(revision).some((key) => ![
              "revision_ref", "previous_deadline_at", "revised_deadline_at", "reason", "authority_role",
              "decided_by_customer_account_id", "decided_by_company_id", "decided_at",
            ].includes(key))) ||
          responseHistory.some((response) => !isRecord(response) || !validRef(response.response_ref, "ncr-response") ||
            !validDateTime(response.submitted_at) || !validDateTime(response.effective_deadline_at) || typeof response.response_was_timely !== "boolean" ||
            response.response_was_timely !== (Date.parse(response.submitted_at) <= Date.parse(response.effective_deadline_at)) ||
            Object.keys(response).some((key) => !["response_ref", "submitted_at", "effective_deadline_at", "response_was_timely"].includes(key))) ||
          !(item.first_response_ref === null || validRef(item.first_response_ref, "ncr-response")) ||
          !(item.first_response_submitted_at === null || validDateTime(item.first_response_submitted_at)) ||
          typeof item.response_was_timely !== "boolean" || !Number.isSafeInteger(item.elapsed_seconds_after_deadline) || item.elapsed_seconds_after_deadline < 0 ||
          !["no-missed-response", "awaiting-active-contract-rule"].includes(item.event_status) || !validRules ||
          Object.keys(item).some((key) => !allowedKeys.has(key) || /amount|currency/i.test(key)))
        return { status: "unavailable" };
      if ((item.response_was_timely && item.event_status !== "no-missed-response") ||
          (!item.response_was_timely && item.event_status !== "awaiting-active-contract-rule")) return { status: "unavailable" };
      const hasFirstResponse = item.first_response_ref !== null;
      if (hasFirstResponse !== (item.first_response_submitted_at !== null) ||
          hasFirstResponse !== (item.first_response_effective_deadline_at !== null) ||
          hasFirstResponse !== (responseHistory.length > 0)) return { status: "unavailable" };
      if (hasFirstResponse) {
        const firstHistory = responseHistory[0];
        if (firstHistory.response_ref.recordId !== item.first_response_ref.recordId ||
            firstHistory.response_ref.businessVersion !== item.first_response_ref.businessVersion ||
            firstHistory.submitted_at !== item.first_response_submitted_at ||
            firstHistory.effective_deadline_at !== item.first_response_effective_deadline_at ||
            firstHistory.response_was_timely !== item.response_was_timely) return { status: "unavailable" };
      }
      safeItems.push({
        ...item,
        ncr_ref: { ...item.ncr_ref },
        first_response_ref: item.first_response_ref ? { ...item.first_response_ref } : null,
        deadline_revisions: deadlineRevisions.map((revision) => ({
          ...revision,
          revision_ref: { ...revision.revision_ref },
        })),
        response_history: responseHistory.map((response) => ({ ...response, response_ref: { ...response.response_ref } })),
        issued_penalty_rules_ref: rules ? { ...rules } : null,
      });
    }
    return { status: "ready", items: safeItems, page: meta.page, hasMore: meta.has_more };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadShopDrawingRejectionCandidates(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestShopDrawingRejectionCandidates(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    const validRef = (value, recordType) => isRecord(value) && value.recordType === recordType &&
      UUID_PATTERN.test(value.recordId ?? "") && Number.isSafeInteger(value.businessVersion) && value.businessVersion > 0;
    const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      const rules = item?.issued_penalty_rules_ref;
      const validRules = rules === null || (isRecord(rules) && rules.recordType === "penalty-rules" &&
        UUID_PATTERN.test(rules.recordId ?? "") && Number.isSafeInteger(rules.businessVersion) && rules.businessVersion > 0 &&
        UUID_PATTERN.test(rules.fileVersionId ?? ""));
      const history = item?.history;
      if (!isRecord(item) || !validRef(item.source_ref, "site-contractor-drawing-review") ||
          !validRef(item.drawing_ref, "shop-drawing") || !Number.isSafeInteger(item.rejection_number) || item.rejection_number < 3 ||
          !["rejected", "revise-and-resubmit"].includes(item.decision) || typeof item.reason !== "string" || !item.reason.trim() ||
          !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(item.discipline) ||
          typeof item.drawing_number !== "string" || !item.drawing_number.trim() || typeof item.title !== "string" || !item.title.trim() ||
          !Number.isSafeInteger(item.series_revision) || item.series_revision < 1 || !validDateTime(item.decided_at) ||
          !Array.isArray(history) || history.length < 3 || !validRules || item.status !== "source-only-no-penalty-event" ||
          Object.keys(item).some((key) => !["source_ref", "drawing_ref", "rejection_number", "decision", "reason", "discipline", "drawing_number", "title", "series_revision", "decided_at", "history", "status", "issued_penalty_rules_ref"].includes(key) || /amount|currency|payment|deduction/i.test(key)))
        return { status: "unavailable" };
      const safeHistory = [];
      for (let index = 0; index < history.length; index += 1) {
        const entry = history[index];
        if (!isRecord(entry) || !validRef(entry.source_ref, "site-contractor-drawing-review") ||
            !validRef(entry.drawing_ref, "shop-drawing") || entry.rejection_number !== index + 1 ||
            !["rejected", "revise-and-resubmit"].includes(entry.decision) || typeof entry.reason !== "string" || !entry.reason.trim() ||
            !validDateTime(entry.decided_at) ||
            Object.keys(entry).some((key) => !["source_ref", "drawing_ref", "rejection_number", "decision", "reason", "decided_at"].includes(key)))
          return { status: "unavailable" };
        safeHistory.push({
          source_ref: { ...entry.source_ref }, drawing_ref: { ...entry.drawing_ref }, rejection_number: entry.rejection_number,
          decision: entry.decision, reason: entry.reason, decided_at: entry.decided_at,
        });
      }
      if (safeHistory.at(-1).source_ref.recordId !== item.source_ref.recordId ||
          safeHistory.at(-1).drawing_ref.recordId !== item.drawing_ref.recordId ||
          safeHistory.at(-1).source_ref.businessVersion !== item.source_ref.businessVersion ||
          safeHistory.at(-1).rejection_number !== item.rejection_number || safeHistory.at(-1).decision !== item.decision)
        return { status: "unavailable" };
      safeItems.push({
        source_ref: { ...item.source_ref }, drawing_ref: { ...item.drawing_ref }, rejection_number: item.rejection_number,
        decision: item.decision, reason: item.reason, discipline: item.discipline, drawing_number: item.drawing_number,
        title: item.title, series_revision: item.series_revision, decided_at: item.decided_at, history: safeHistory,
        status: item.status, issued_penalty_rules_ref: rules ? { ...rules } : null,
      });
    }
    return { status: "ready", items: safeItems };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadMilestoneDateVarianceSources(sessionHandle, dependencies, contractId, page = 1) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId) || !Number.isSafeInteger(page) || page < 1 || page > 100000)
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMilestoneDateVarianceSources(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const items = body?.data?.items;
    const meta = body?.meta;
    const hasExactKeys = (value, expected) => isRecord(value) && Object.keys(value).sort().join("|") === [...expected].sort().join("|");
    const validDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
    const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
    const validRef = (value, recordType) => isRecord(value) && value.recordType === recordType &&
      hasExactKeys(value, ["recordType", "recordId", "businessVersion"]) && UUID_PATTERN.test(value.recordId ?? "") &&
      Number.isSafeInteger(value.businessVersion) && value.businessVersion > 0;
    if (!hasExactKeys(body, ["data", "meta"]) || !hasExactKeys(body.data, ["items"]) ||
        !hasExactKeys(meta, ["page", "has_more", "correlation_id", "data_as_of"]) || !Array.isArray(items) ||
        meta.page !== page || typeof meta.has_more !== "boolean" ||
        !UUID_PATTERN.test(meta.correlation_id ?? "") || !validDateTime(meta.data_as_of)) return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      const keys = ["source_event_id", "programme_ref", "report_ref", "activity_id", "milestone_ref", "planned_end", "reported_actual_end", "week_ending", "correction_of_report_id", "recorded_at", "status"];
      if (!isRecord(item) || Object.keys(item).some((key) => !keys.includes(key)) || Object.keys(item).length !== keys.length ||
          !UUID_PATTERN.test(item.source_event_id ?? "") || !validRef(item.programme_ref, "contract-programme") ||
          !validRef(item.report_ref, "contract-weekly-progress-report") || typeof item.activity_id !== "string" || !item.activity_id.trim() || item.activity_id.length > 120 ||
          typeof item.milestone_ref !== "string" || !item.milestone_ref.trim() || item.milestone_ref.length > 200 ||
          !validDate(item.planned_end) || !validDate(item.reported_actual_end) || !validDate(item.week_ending) ||
          item.planned_end >= item.reported_actual_end || item.reported_actual_end > item.week_ending ||
          !(item.correction_of_report_id === null || UUID_PATTERN.test(item.correction_of_report_id ?? "")) ||
          !validDateTime(item.recorded_at) || item.status !== "source-only-no-penalty-event") return { status: "unavailable" };
      safeItems.push({ ...item, programme_ref: { ...item.programme_ref }, report_ref: { ...item.report_ref } });
    }
    return { status: "ready", items: safeItems, page: meta.page, hasMore: meta.has_more };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadMySiteInspectionRequests(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMySiteInspectionRequests(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const parsed = items.map(parseSiteInspection);
    if (parsed.some((item) => item === null)) return { status: "unavailable" };
    return { status: "ready", items: parsed };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteInspectionSubmissionOptions(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteInspectionOptions(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = (await result.response.json())?.data;
    const items = body?.items;
    const redoNcrs = body?.redoNcrs ?? [];
    const rfiAnswers = body?.rfiAnswers;
    if (!Array.isArray(items) || !Array.isArray(redoNcrs) || !Array.isArray(rfiAnswers))
      return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.id ?? "") ||
        typeof item.itemCode !== "string" ||
        typeof item.description !== "string" ||
        typeof item.discipline !== "string" ||
        !Array.isArray(item.drawings)
      )
        return { status: "unavailable" };
      const drawings = [];
      for (const drawing of item.drawings) {
        if (
          !isRecord(drawing) ||
          !UUID_PATTERN.test(drawing.id ?? "") ||
          !Number.isSafeInteger(drawing.businessVersion) ||
          drawing.businessVersion < 1 ||
          typeof drawing.drawingNumber !== "string" ||
          typeof drawing.title !== "string" ||
          drawing.discipline !== item.discipline
        )
          return { status: "unavailable" };
        drawings.push({
          id: drawing.id,
          businessVersion: drawing.businessVersion,
          drawingNumber: drawing.drawingNumber,
          title: drawing.title,
          discipline: drawing.discipline,
        });
      }
      safeItems.push({
        id: item.id,
        itemCode: item.itemCode,
        description: item.description,
        discipline: item.discipline,
        unit: typeof item.unit === "string" ? item.unit : null,
        location: typeof item.location === "string" ? item.location : null,
        drawings,
      });
    }
    const safeRedoNcrs = [];
    for (const ncr of redoNcrs) {
      if (
        !isRecord(ncr) ||
        !UUID_PATTERN.test(ncr.id ?? "") ||
        !Number.isSafeInteger(ncr.businessVersion) ||
        ncr.businessVersion < 1 ||
        !UUID_PATTERN.test(ncr.workItemId ?? "") ||
        !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(ncr.discipline) ||
        !safeItems.some((item) => item.id === ncr.workItemId && item.discipline === ncr.discipline) ||
        typeof ncr.locationGrid !== "string" ||
        typeof ncr.reason !== "string"
      )
        return { status: "unavailable" };
      safeRedoNcrs.push({
        id: ncr.id,
        businessVersion: ncr.businessVersion,
        workItemId: ncr.workItemId,
        discipline: ncr.discipline,
        locationGrid: ncr.locationGrid,
        reason: ncr.reason,
      });
    }
    const safeRfiAnswers = [];
    for (const answer of rfiAnswers) {
      const answerRef = isRecord(answer) ? parseSiteRef(answer.answerRef, "site-rfi-answer") : null;
      if (
        !answerRef ||
        typeof answer.subject !== "string" ||
        !answer.subject.trim() ||
        typeof answer.issuedAt !== "string" ||
        !Number.isFinite(Date.parse(answer.issuedAt))
      )
        return { status: "unavailable" };
      if (typeof answer.requiresReinspection !== "boolean") return { status: "unavailable" };
      safeRfiAnswers.push({
        answerRef,
        subject: answer.subject,
        issuedAt: answer.issuedAt,
        requiresReinspection: answer.requiresReinspection,
      });
    }
    return { status: "ready", items: safeItems, redoNcrs: safeRedoNcrs, rfiAnswers: safeRfiAnswers };
  } catch {
    return { status: "unavailable" };
  }
}

const SITE_DRAWING_DISCIPLINES = ["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"];
const SITE_DRAWING_DECISIONS = ["approved-for-field", "rejected", "revise-and-resubmit"];
const SITE_DRAWING_RESUBMISSION_DECISIONS = ["rejected", "revise-and-resubmit"];

function parseSiteContractorDrawingRef(value, recordType) {
  if (
    !isRecord(value) ||
    value.recordType !== recordType ||
    !UUID_PATTERN.test(value.recordId ?? "") ||
    !Number.isSafeInteger(value.businessVersion) ||
    value.businessVersion < 1
  )
    return null;
  return { recordType, recordId: value.recordId, businessVersion: value.businessVersion };
}

function parseSiteContractorDrawingParentReviewRef(value) {
  const parentReviewRef = parseSiteContractorDrawingRef(value, "site-contractor-drawing-review");
  return parentReviewRef?.businessVersion === 1 ? parentReviewRef : null;
}

function parseSiteContractorDrawing(value) {
  if (!isRecord(value)) return null;
  const ref = parseSiteContractorDrawingRef(value.ref, "shop-drawing");
  const designRevisionRef = parseSiteContractorDrawingRef(value.designRevisionRef, "design-drawing-revision");
  if (
    !ref ||
    !designRevisionRef ||
    !UUID_PATTERN.test(value.sourceFileVersionId ?? "") ||
    typeof value.submittedAt !== "string" ||
    !Number.isFinite(Date.parse(value.submittedAt)) ||
    !SITE_DRAWING_DISCIPLINES.includes(value.discipline) ||
    typeof value.drawingNumber !== "string" ||
    value.drawingNumber.trim().length === 0 ||
    value.drawingNumber.length > 128 ||
    typeof value.title !== "string" ||
    value.title.trim().length === 0 ||
    value.title.length > 255
  )
    return null;
  return {
    ref,
    discipline: value.discipline,
    drawingNumber: value.drawingNumber.trim(),
    title: value.title.trim(),
    sourceFileVersionId: value.sourceFileVersionId,
    submittedAt: value.submittedAt,
    designRevisionRef,
  };
}

function parseSiteContractorDrawingDispute(value) {
  if (!isRecord(value)) return null;
  const disputeRef = parseSiteContractorDrawingRef(value.disputeRef, "site-contractor-drawing-dispute");
  const drawingRef = parseSiteContractorDrawingRef(value.drawingRef, "shop-drawing");
  const reviewRef = parseSiteContractorDrawingRef(value.reviewRef, "site-contractor-drawing-review");
  if (
    !disputeRef || disputeRef.businessVersion !== 1 || !drawingRef || !reviewRef ||
    reviewRef.businessVersion !== 1 ||
    !["rejected", "revise-and-resubmit"].includes(value.decision) ||
    !SITE_DRAWING_DISCIPLINES.includes(value.discipline) ||
    typeof value.drawingNumber !== "string" || value.drawingNumber.trim().length === 0 || value.drawingNumber.length > 128 ||
    typeof value.title !== "string" || value.title.trim().length === 0 || value.title.length > 255 ||
    typeof value.reason !== "string" || value.reason.trim().length === 0 || value.reason.length > 10000 ||
    !Array.isArray(value.evidenceFileVersionIds) || value.evidenceFileVersionIds.length < 1 || value.evidenceFileVersionIds.length > 20 ||
    !value.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id ?? "")) || new Set(value.evidenceFileVersionIds).size !== value.evidenceFileVersionIds.length ||
    value.status !== "submitted" ||
    typeof value.submittedAt !== "string" || !Number.isFinite(Date.parse(value.submittedAt))
  ) return null;
  return {
    disputeRef,
    drawingRef,
    reviewRef,
    decision: value.decision,
    discipline: value.discipline,
    drawingNumber: value.drawingNumber.trim(),
    title: value.title.trim(),
    reason: value.reason.trim(),
    evidenceFileVersionIds: [...value.evidenceFileVersionIds],
    status: "submitted",
    submittedAt: value.submittedAt,
  };
}

function parseSiteContractorDrawingResubmissionOption(value) {
  if (!isRecord(value)) return null;
  const parentReviewRef = parseSiteContractorDrawingParentReviewRef(value.parentReviewRef);
  if (
    !parentReviewRef ||
    !SITE_DRAWING_RESUBMISSION_DECISIONS.includes(value.decision) ||
    typeof value.reason !== "string" ||
    value.reason.trim().length === 0 ||
    value.reason.length > 10000 ||
    !SITE_DRAWING_DISCIPLINES.includes(value.discipline) ||
    typeof value.drawingNumber !== "string" ||
    value.drawingNumber.trim().length === 0 ||
    value.drawingNumber.length > 128 ||
    typeof value.title !== "string" ||
    value.title.trim().length === 0 ||
    value.title.length > 255 ||
    !Number.isSafeInteger(value.seriesRevision) ||
    value.seriesRevision < 1
  )
    return null;
  return {
    parentReviewRef,
    decision: value.decision,
    reason: value.reason.trim(),
    discipline: value.discipline,
    drawingNumber: value.drawingNumber.trim(),
    title: value.title.trim(),
    seriesRevision: value.seriesRevision,
  };
}

function parseSiteContractorDrawingHistoryItem(value) {
  if (!isRecord(value)) return null;
  const drawingRef = parseSiteContractorDrawingRef(value.drawingRef, "shop-drawing");
  const reviewRef = parseSiteContractorDrawingParentReviewRef(value.reviewRef);
  const disputeRef = value.disputeRef === null ? null : parseSiteRef(value.disputeRef, "site-contractor-drawing-dispute");
  if (
    !drawingRef ||
    !reviewRef ||
    (value.disputeRef !== null && !disputeRef) ||
    ![null, "submitted"].includes(value.disputeStatus) ||
    (value.disputeStatus === null) !== (disputeRef === null) ||
    (value.disputeSubmittedAt !== null && (typeof value.disputeSubmittedAt !== "string" || !Number.isFinite(Date.parse(value.disputeSubmittedAt)))) ||
    (value.disputeStatus === null) !== (value.disputeSubmittedAt === null) ||
    !UUID_PATTERN.test(value.evidenceFileVersionId ?? "") ||
    !SITE_DRAWING_RESUBMISSION_DECISIONS.includes(value.decision) ||
    typeof value.reason !== "string" ||
    value.reason.trim().length === 0 ||
    value.reason.length > 10000 ||
    !SITE_DRAWING_DISCIPLINES.includes(value.discipline) ||
    typeof value.drawingNumber !== "string" ||
    value.drawingNumber.trim().length === 0 ||
    value.drawingNumber.length > 128 ||
    typeof value.title !== "string" ||
    value.title.trim().length === 0 ||
    value.title.length > 255 ||
    !Number.isSafeInteger(value.seriesRevision) ||
    value.seriesRevision < 1 ||
    !Number.isSafeInteger(value.rejectionNumber) ||
    value.rejectionNumber < 1 ||
    typeof value.warningIssued !== "boolean" ||
    value.warningIssued !== (value.rejectionNumber <= 2) ||
    typeof value.decidedAt !== "string" ||
    !Number.isFinite(Date.parse(value.decidedAt))
  )
    return null;
  return {
    drawingRef,
    evidenceFileVersionId: value.evidenceFileVersionId,
    reviewRef,
    disputeRef,
    disputeStatus: value.disputeStatus,
    disputeSubmittedAt: value.disputeSubmittedAt,
    decision: value.decision,
    reason: value.reason.trim(),
    discipline: value.discipline,
    drawingNumber: value.drawingNumber.trim(),
    title: value.title.trim(),
    seriesRevision: value.seriesRevision,
    rejectionNumber: value.rejectionNumber,
    warningIssued: value.warningIssued,
    decidedAt: value.decidedAt,
  };
}

function parseSiteContractorDrawingEscalationItem(value) {
  if (!isRecord(value) || !Array.isArray(value.history) || !value.history.length) return null;
  const drawingRef = parseSiteContractorDrawingRef(value.drawingRef, "shop-drawing");
  const reviewRef = parseSiteContractorDrawingRef(value.reviewRef, "site-contractor-drawing-review");
  if (!drawingRef || !reviewRef || !SITE_DRAWING_RESUBMISSION_DECISIONS.includes(value.decision) ||
    typeof value.reason !== "string" || !value.reason.trim() || value.reason.length > 10000 ||
    !SITE_DRAWING_DISCIPLINES.includes(value.discipline) || typeof value.drawingNumber !== "string" ||
    !value.drawingNumber.trim() || value.drawingNumber.length > 128 || typeof value.title !== "string" ||
    !value.title.trim() || value.title.length > 255 || !Number.isSafeInteger(value.seriesRevision) ||
    value.seriesRevision < 1 || !Number.isSafeInteger(value.rejectionNumber) || value.rejectionNumber < 3 ||
    value.warningIssued !== false || typeof value.decidedAt !== "string" || !Number.isFinite(Date.parse(value.decidedAt))) return null;
  const history = value.history.map(parseSiteContractorDrawingHistoryItem);
  if (history.some((entry) => entry === null)) return null;
  if (history.length < value.rejectionNumber || history[value.rejectionNumber - 1]?.reviewRef.recordId !== reviewRef.recordId) return null;
  if (history.some((entry, index) => entry.rejectionNumber !== index + 1 || entry.discipline !== value.discipline || entry.drawingNumber !== value.drawingNumber)) return null;
  return {
    drawingRef,
    reviewRef,
    decision: value.decision,
    reason: value.reason.trim(),
    discipline: value.discipline,
    drawingNumber: value.drawingNumber.trim(),
    title: value.title.trim(),
    seriesRevision: value.seriesRevision,
    rejectionNumber: value.rejectionNumber,
    warningIssued: value.warningIssued,
    decidedAt: value.decidedAt,
    history,
  };
}

export async function loadSiteContractorDrawingOptions(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingOptions(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const items = data?.items;
    const resubmissionOptions = data?.resubmissionOptions;
    if (!Array.isArray(items) || !Array.isArray(resubmissionOptions)) return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      const designRevisionRef = isRecord(item)
        ? parseSiteContractorDrawingRef(item.designRevisionRef, "design-drawing-revision")
        : null;
      if (!isRecord(item) || !SITE_DRAWING_DISCIPLINES.includes(item.discipline) || !designRevisionRef)
        return { status: "unavailable" };
      safeItems.push({ discipline: item.discipline, designRevisionRef });
    }
    const safeResubmissionOptions = resubmissionOptions.map(parseSiteContractorDrawingResubmissionOption);
    return safeResubmissionOptions.some((item) => item === null)
      ? { status: "unavailable" }
      : { status: "ready", items: safeItems, resubmissionOptions: safeResubmissionOptions };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteContractorDrawingHistory(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingHistory(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = items.map(parseSiteContractorDrawingHistoryItem);
    return safeItems.some((item) => item === null) ? { status: "unavailable" } : { status: "ready", items: safeItems };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitSiteContractorDrawingDispute(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.reviewId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") || typeof input.reason !== "string" || !input.reason.trim() ||
    input.reason.length > 10000 || !Array.isArray(input.evidenceFileVersionIds) ||
    input.evidenceFileVersionIds.length < 1 || input.evidenceFileVersionIds.length > 20 ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.evidenceFileVersionIds).size !== input.evidenceFileVersionIds.length) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingDispute(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  return result.response.ok ? { status: "submitted" } : { status: "unavailable" };
}

export async function loadSiteContractorDrawingEscalations(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingEscalations(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = items.map(parseSiteContractorDrawingEscalationItem);
    return safeItems.some((item) => item === null) ? { status: "unavailable" } : { status: "ready", items: safeItems };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteContractorDrawingReviewQueue(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingReviewQueue(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const items = data?.items;
    const submittedDisputes = data?.submittedDisputes;
    if (!Array.isArray(items) || !Array.isArray(submittedDisputes)) return { status: "unavailable" };
    const safeItems = items.map(parseSiteContractorDrawing);
    const safeDisputes = submittedDisputes.map(parseSiteContractorDrawingDispute);
    return safeItems.some((item) => item === null) || safeDisputes.some((item) => item === null)
      ? { status: "unavailable" }
      : { status: "ready", items: safeItems, submittedDisputes: safeDisputes };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteContractorDrawing(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.drawingId ?? ""))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawing(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const drawing = parseSiteContractorDrawing((await result.response.json())?.data);
    return drawing?.ref.recordId === input.drawingId ? { status: "ready", drawing } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteContractorDrawingEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.designRevisionId ?? "") ||
    !Number.isSafeInteger(input.designRevisionBusinessVersion) ||
    input.designRevisionBusinessVersion < 1 ||
    !SITE_DRAWING_DISCIPLINES.includes(input.discipline) ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteSystemOutageEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.outageId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteSystemOutageEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function verifySiteSystemOutage(sessionHandle, dependencies, input) {
  const startAt = typeof input?.startAt === "string" ? Date.parse(input.startAt) : Number.NaN;
  const endAt = typeof input?.endAt === "string" ? Date.parse(input.endAt) : Number.NaN;
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.outageId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.evidenceFileVersionId ?? "") ||
    !Number.isFinite(startAt) ||
    !Number.isFinite(endAt) ||
    endAt <= startAt
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteSystemOutageVerification(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const recordRef = (await result.response.json())?.data?.record_ref;
    return recordRef?.recordType === "system-outage" && recordRef?.recordId === input.outageId
      ? { status: "verified" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitSiteContractorDrawing(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.designRevisionId ?? "") ||
    !Number.isSafeInteger(input.designRevisionBusinessVersion) ||
    input.designRevisionBusinessVersion < 1 ||
    !UUID_PATTERN.test(input.fileVersionId ?? "") ||
    !SITE_DRAWING_DISCIPLINES.includes(input.discipline) ||
    typeof input.drawingNumber !== "string" ||
    input.drawingNumber.trim().length === 0 ||
    input.drawingNumber.length > 128 ||
    typeof input.title !== "string" ||
    input.title.trim().length === 0 ||
    input.title.length > 255 ||
    (input.parentReviewRef !== undefined && parseSiteContractorDrawingParentReviewRef(input.parentReviewRef) === null)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingSubmit(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) {
    try {
      const conflictReason = (await result.response.json())?.error?.conflict_reason;
      if (conflictReason === "stale-selected-source") return { status: "source-changed" };
      if (
        conflictReason === "idempotency-key-reused" ||
        conflictReason === "target-already-exists" ||
        conflictReason === "contract-or-handover-changed" ||
        conflictReason === "target-series-changed"
      )
        return { status: "conflict", conflictReason };
    } catch {
      return { status: "conflict" };
    }
    return { status: "conflict" };
  }
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  return result.response.ok ? { status: "submitted" } : { status: "unavailable" };
}

export async function approveSiteContractorDrawing(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !SITE_DRAWING_DECISIONS.includes(input.decision) ||
    typeof input.reason !== "string" ||
    input.reason.trim().length === 0 ||
    input.reason.length > 10000
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingApproval(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  return result.response.ok
    ? { status: input.decision === "approved-for-field" ? "approved" : "reviewed" }
    : { status: "unavailable" };
}

export async function loadSiteRfiSubmissionOptions(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiOptions(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.id ?? "") ||
        !Number.isSafeInteger(item.businessVersion) ||
        item.businessVersion < 1 ||
        typeof item.drawingNumber !== "string" ||
        typeof item.title !== "string" ||
        !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(item.discipline)
      )
        return { status: "unavailable" };
      safeItems.push({
        id: item.id,
        businessVersion: item.businessVersion,
        drawingNumber: item.drawingNumber,
        title: item.title,
        discipline: item.discipline,
      });
    }
    return { status: "ready", items: safeItems };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteRfiRoutingOptions(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiRoutingOptions(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !Array.isArray(data.items) || !Array.isArray(data.assignableAccounts))
      return { status: "unavailable" };
    const items = [];
    for (const item of data.items) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.id ?? "") ||
        item.state !== "submitted" ||
        !Number.isSafeInteger(item.businessVersion) ||
        item.businessVersion < 1 ||
        typeof item.subject !== "string" ||
        typeof item.question !== "string" ||
        !Array.isArray(item.drawingRefs) ||
        !Number.isSafeInteger(item.attachmentCount) ||
        item.attachmentCount < 0 ||
        typeof item.submittedAt !== "string"
      )
        return { status: "unavailable" };
      const drawingRefs = [];
      for (const ref of item.drawingRefs) {
        if (
          !isRecord(ref) ||
          ref.recordType !== "shop-drawing" ||
          !UUID_PATTERN.test(ref.recordId ?? "") ||
          !Number.isSafeInteger(ref.businessVersion) ||
          ref.businessVersion < 1
        )
          return { status: "unavailable" };
        drawingRefs.push({ recordId: ref.recordId, businessVersion: ref.businessVersion });
      }
      items.push({
        id: item.id,
        businessVersion: item.businessVersion,
        subject: item.subject,
        question: item.question,
        drawingRefs,
        attachmentCount: item.attachmentCount,
        submittedAt: item.submittedAt,
      });
    }
    const assignableAccounts = [];
    for (const account of data.assignableAccounts) {
      if (!isRecord(account) || !UUID_PATTERN.test(account.id ?? "") || typeof account.label !== "string")
        return { status: "unavailable" };
      assignableAccounts.push({ id: account.id, label: account.label });
    }
    return { status: "ready", items, assignableAccounts };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSiteRfiAttachmentReferences(value) {
  if (!Array.isArray(value)) return null;
  const seen = new Set();
  const attachments = [];
  for (const attachment of value) {
    if (!isRecord(attachment) || !UUID_PATTERN.test(attachment.fileVersionId ?? "") ||
        typeof attachment.filename !== "string" || !attachment.filename.trim() || seen.has(attachment.fileVersionId)) return null;
    seen.add(attachment.fileVersionId);
    attachments.push({ fileVersionId: attachment.fileVersionId, filename: attachment.filename });
  }
  return attachments;
}

export async function loadScopedSiteRfi(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.projectId ?? "") || !UUID_PATTERN.test(input.contractId ?? "") ||
      !UUID_PATTERN.test(input.rfiId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestScopedSiteRfi(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const value = (await result.response.json())?.data;
    const ref = isRecord(value) ? parseSiteRef(value.ref, "site-rfi") : null;
    const questionAttachments = isRecord(value) ? parseSiteRfiAttachmentReferences(value.attachmentRefs) : null;
    const answer = isRecord(value) && value.answer !== null ? value.answer : null;
    const answerRef = answer === null ? null : parseSiteRef(answer.ref, "site-rfi-answer");
    const answerAttachments = answer === null ? [] : parseSiteRfiAttachmentReferences(answer.attachmentRefs);
    const answerDrawingRef = answer === null ? null : parseSiteRef(answer.drawingRef, "design-drawing-revision");
    const drawingRefs = isRecord(value) && Array.isArray(value.drawingRefs)
      ? value.drawingRefs.map((drawingRef) => parseSiteRef(drawingRef, "shop-drawing"))
      : null;
    if (!isRecord(value) || !ref || ref.recordId !== input.rfiId ||
        !isRecord(value.scope) || value.scope.projectId !== input.projectId || value.scope.contractId !== input.contractId ||
        typeof value.subject !== "string" || !value.subject.trim() || typeof value.question !== "string" || !value.question.trim() ||
        !["submitted", "routed", "answered"].includes(value.state) || !questionAttachments || !drawingRefs || drawingRefs.some((entry) => entry === null) ||
        ((value.state === "answered") !== (answer !== null)) ||
        (answer !== null && (!isRecord(answer) || !answerRef || !answerDrawingRef || !answerAttachments ||
          typeof answer.answer !== "string" || !answer.answer.trim() || typeof answer.requiresReinspection !== "boolean" || value.state !== "answered"))) {
      return { status: "unavailable" };
    }
    return {
      status: "ready",
      rfi: {
        id: ref.recordId,
        businessVersion: ref.businessVersion,
        scope: { projectId: value.scope.projectId, contractId: value.scope.contractId },
        state: value.state,
        questionAttachments,
        answerAttachments,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteRfiHistory(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiHistory(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.id ?? "") ||
        !Number.isSafeInteger(item.businessVersion) ||
        item.businessVersion < 1 ||
        !["submitted", "routed", "answered"].includes(item.state) ||
        typeof item.subject !== "string" ||
        typeof item.question !== "string" ||
        typeof item.submittedAt !== "string" ||
        !Array.isArray(item.drawingRefs)
      )
        return { status: "unavailable" };
      const drawingRefs = [];
      for (const ref of item.drawingRefs) {
        if (
          !isRecord(ref) ||
          ref.recordType !== "shop-drawing" ||
          !UUID_PATTERN.test(ref.recordId ?? "") ||
          !Number.isSafeInteger(ref.businessVersion) ||
          ref.businessVersion < 1
        )
          return { status: "unavailable" };
        drawingRefs.push({ recordId: ref.recordId, businessVersion: ref.businessVersion });
      }
      const parseAttachments = (attachments) => {
        if (!Array.isArray(attachments)) return null;
        const parsed = [];
        for (const attachment of attachments) {
          if (
            !isRecord(attachment) ||
            !UUID_PATTERN.test(attachment.fileVersionId ?? "") ||
            typeof attachment.filename !== "string" ||
            attachment.filename.length > 180
          )
            return null;
          parsed.push({ fileVersionId: attachment.fileVersionId, filename: attachment.filename });
        }
        return parsed;
      };
      const questionAttachments = parseAttachments(item.attachments);
      if (questionAttachments === null) return { status: "unavailable" };
      let answer = null;
      if (item.answer !== null) {
        const ref = item.answer?.designRevisionRef;
        const answerRef = item.answer?.answerRef;
        const followUpInspectionRef = item.answer?.followUpInspectionRef;
        if (
          !isRecord(item.answer) ||
          typeof item.answer.text !== "string" ||
          typeof item.answer.issuedAt !== "string" ||
          !isRecord(answerRef) ||
          answerRef.recordType !== "site-rfi-answer" ||
          !UUID_PATTERN.test(answerRef.recordId ?? "") ||
          !Number.isSafeInteger(answerRef.businessVersion) ||
          answerRef.businessVersion < 1 ||
          typeof item.answer.requiresReinspection !== "boolean" ||
          !["not-required", "required", "request-submitted"].includes(item.answer.reinspectionStatus) ||
          item.answer.requiresReinspection !== (item.answer.reinspectionStatus !== "not-required") ||
          !(
            followUpInspectionRef === null ||
            (isRecord(followUpInspectionRef) &&
              followUpInspectionRef.recordType === "inspection-request" &&
              UUID_PATTERN.test(followUpInspectionRef.recordId ?? "") &&
              Number.isSafeInteger(followUpInspectionRef.businessVersion) &&
              followUpInspectionRef.businessVersion >= 1)
          ) ||
          (item.answer.reinspectionStatus === "request-submitted") !== (followUpInspectionRef !== null) ||
          !isRecord(ref) ||
          ref.recordType !== "design-drawing-revision" ||
          !UUID_PATTERN.test(ref.recordId ?? "") ||
          !Number.isSafeInteger(ref.businessVersion) ||
          ref.businessVersion < 1
        )
          return { status: "unavailable" };
        const answerAttachments = parseAttachments(item.answer.attachments);
        if (answerAttachments === null) return { status: "unavailable" };
        answer = {
          answerRef: { recordId: answerRef.recordId, businessVersion: answerRef.businessVersion },
          text: item.answer.text,
          requiresReinspection: item.answer.requiresReinspection,
          reinspectionStatus: item.answer.reinspectionStatus,
          followUpInspectionRef:
            followUpInspectionRef === null
              ? null
              : { recordId: followUpInspectionRef.recordId, businessVersion: followUpInspectionRef.businessVersion },
          issuedAt: item.answer.issuedAt,
          designRevisionRef: { recordId: ref.recordId, businessVersion: ref.businessVersion },
          attachments: answerAttachments,
        };
      }
      safeItems.push({
        id: item.id,
        businessVersion: item.businessVersion,
        state: item.state,
        subject: item.subject,
        question: item.question,
        submittedAt: item.submittedAt,
        drawingRefs,
        attachments: questionAttachments,
        answer,
      });
    }
    return { status: "ready", items: safeItems };
  } catch {
    return { status: "unavailable" };
  }
}

export async function downloadSiteRfiAttachment(sessionHandle, dependencies, contractId, rfiId, kind, fileVersionId) {
  if (
    !UUID_PATTERN.test(contractId ?? "") ||
    !UUID_PATTERN.test(rfiId ?? "") ||
    !["question", "answer"].includes(kind) ||
    !UUID_PATTERN.test(fileVersionId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiAttachment(token, contractId, rfiId, kind, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadManualSiteNcrEvidence(
  sessionHandle,
  dependencies,
  contractId,
  ncrId,
  kind,
  fileVersionId,
) {
  if (
    !UUID_PATTERN.test(contractId ?? "") ||
    !UUID_PATTERN.test(ncrId ?? "") ||
    !["ncr", "response", "decision"].includes(kind) ||
    !UUID_PATTERN.test(fileVersionId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestManualSiteNcrEvidence(token, contractId, ncrId, kind, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadGradeDSiteNcrResponseEvidence(
  sessionHandle,
  dependencies,
  contractId,
  ncrId,
  responseId,
  fileVersionId,
) {
  if (![contractId, ncrId, responseId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestGradeDSiteNcrResponseEvidence(token, contractId, ncrId, responseId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadSiteInspectionEvidence(
  sessionHandle,
  dependencies,
  contractId,
  inspectionId,
  fileVersionId,
) {
  if (![contractId, inspectionId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteInspectionEvidence(token, contractId, inspectionId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadSiteContractorDrawingEvidence(sessionHandle, dependencies, contractId, reviewId, fileVersionId) {
  if (![contractId, reviewId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingEvidence(token, contractId, reviewId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) ||
    !/no-store/i.test(cache) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadSiteContractorDrawingDisputeEvidence(sessionHandle, dependencies, contractId, disputeId, fileVersionId) {
  if (![contractId, disputeId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingDisputeEvidence(token, contractId, disputeId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) ||
    !/no-store/i.test(cache) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadSiteContractorDrawingSubmission(sessionHandle, dependencies, contractId, drawingId, fileVersionId) {
  if (![contractId, drawingId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteContractorDrawingSubmission(token, contractId, drawingId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) ||
    !/no-store/i.test(cache) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadDailyProgressReportPhoto(
  sessionHandle,
  dependencies,
  contractId,
  reportId,
  fileVersionId,
) {
  if (![contractId, reportId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDailyProgressReportPhoto(token, contractId, reportId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadGradeCCorrectionEvidence(
  sessionHandle,
  dependencies,
  contractId,
  inspectionId,
  correctionId,
  fileVersionId,
) {
  if (![contractId, inspectionId, correctionId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestGradeCCorrectionEvidence(token, contractId, inspectionId, correctionId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

const PAYMENT_DECIMAL_PATTERN = /^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/;
const CANONICAL_PAYMENT_DECIMAL_PATTERN = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;
const MAX_PAYMENT_HISTORY_PAGE = 1_000_000;

function parseOpenGradeBConditions(value) {
  if (!Array.isArray(value) || value.length > 1) return null;
  const conditions = [];
  for (const condition of value) {
    if (
      !isRecord(condition) ||
      typeof condition.description !== "string" ||
      !condition.description.trim() ||
      !UUID_PATTERN.test(condition.responsibleCompanyId ?? "") ||
      condition.status !== "open"
    )
      return null;
    conditions.push({
      description: condition.description,
      responsibleCompanyId: condition.responsibleCompanyId,
      status: "open",
    });
  }
  return conditions;
}

function parseQsLineDecision(value) {
  if (value === null) return { valid: true, value: null };
  if (!isRecord(value) || !hasExactKeys(value, ["certifiedQuantity", "measuredQuantity", "reductionReason"]) ||
      typeof value.certifiedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(value.certifiedQuantity) ||
      !(value.measuredQuantity === null || (typeof value.measuredQuantity === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(value.measuredQuantity))) ||
      !(value.reductionReason === null || (typeof value.reductionReason === "string" && value.reductionReason.length >= 1 && value.reductionReason.length <= 4000)))
    return { valid: false, value: null };
  return {
    valid: true,
    value: {
      certifiedQuantity: value.certifiedQuantity,
      measuredQuantity: value.measuredQuantity,
      reductionReason: value.reductionReason,
    },
  };
}

export async function loadPendingQsIpcClaims(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPendingQsIpcClaims(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!Array.isArray(data)) return { status: "unavailable" };
    const claimIds = new Set();
    const items = [];
    for (const item of data) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.claimId ?? "") ||
        claimIds.has(item.claimId) ||
        !Number.isSafeInteger(item.businessVersion) ||
        item.businessVersion < 1 ||
        !Number.isSafeInteger(item.concurrencyVersion) ||
        item.concurrencyVersion < 1 ||
        typeof item.submittedAt !== "string" ||
        !Number.isFinite(Date.parse(item.submittedAt)) ||
        typeof item.submittedQuantity !== "string" ||
        !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.submittedQuantity) ||
        !Array.isArray(item.lines) ||
        item.lines.length < 1 ||
        item.lines.length > 100
      )
        return { status: "unavailable" };
      let revisionContext = null;
      if (item.revisionContext !== null) {
        const context = item.revisionContext;
        if (
          !isRecord(context) ||
          !hasExactKeys(context, ["previousClaimId", "previousBusinessVersion", "returnComments", "returnedAt"]) ||
          !UUID_PATTERN.test(context.previousClaimId ?? "") ||
          !Number.isSafeInteger(context.previousBusinessVersion) || context.previousBusinessVersion < 1 ||
          typeof context.returnComments !== "string" || context.returnComments.trim().length < 5 || context.returnComments.length > 4000 ||
          typeof context.returnedAt !== "string" || !Number.isFinite(Date.parse(context.returnedAt))
        ) return { status: "unavailable" };
        revisionContext = { ...context };
      }
      const lines = [];
      for (const line of item.lines) {
        const acceptedQuantityRef = parseSiteRef(line?.acceptedQuantityRef, "accepted-quantity");
        const conditions = parseOpenGradeBConditions(line?.conditions);
        const evidenceFileVersionIds = line?.evidenceFileVersionIds;
        if (!Array.isArray(evidenceFileVersionIds) || evidenceFileVersionIds.length > 100 ||
            evidenceFileVersionIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id)) ||
            new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length) return { status: "unavailable" };
        const baseline = line?.contractBaseline === null
          ? null
          : isRecord(line?.contractBaseline) &&
              hasExactKeys(line.contractBaseline, ["itemCode", "description", "discipline", "contractedQuantity", "unit", "termsFileVersionId"]) &&
              typeof line.contractBaseline.itemCode === "string" && line.contractBaseline.itemCode.trim().length > 0 &&
              line.contractBaseline.itemCode.length <= 128 &&
              typeof line.contractBaseline.description === "string" && line.contractBaseline.description.length <= 500 &&
              typeof line.contractBaseline.discipline === "string" && line.contractBaseline.discipline.length > 0 &&
              line.contractBaseline.discipline.length <= 32 &&
              (line.contractBaseline.contractedQuantity === null ||
                (typeof line.contractBaseline.contractedQuantity === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.contractBaseline.contractedQuantity))) &&
              (line.contractBaseline.unit === null ||
                (typeof line.contractBaseline.unit === "string" && line.contractBaseline.unit.trim().length > 0 && line.contractBaseline.unit.length <= 32 && line.contractBaseline.unit === line.unit)) &&
              (line.contractBaseline.contractedQuantity === null || line.contractBaseline.unit !== null) &&
              UUID_PATTERN.test(line.contractBaseline.termsFileVersionId ?? "")
            ? {
                itemCode: line.contractBaseline.itemCode,
                description: line.contractBaseline.description,
                discipline: line.contractBaseline.discipline,
                contractedQuantity: line.contractBaseline.contractedQuantity,
                unit: line.contractBaseline.unit,
                termsFileVersionId: line.contractBaseline.termsFileVersionId,
              }
            : undefined;
        if (
          !isRecord(line) ||
          !(baseline === null || baseline !== undefined) ||
          !UUID_PATTERN.test(line.claimLineId ?? "") ||
          !UUID_PATTERN.test(line.workItemId ?? "") ||
          !acceptedQuantityRef ||
          typeof line.acceptedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.acceptedQuantity) ||
          typeof line.unit !== "string" ||
          !line.unit.trim() ||
          line.unit.length > 32 ||
          typeof line.submittedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.submittedQuantity) ||
          typeof line.maximumSupportedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.maximumSupportedQuantity) ||
          typeof line.previouslyQsCertifiedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.previouslyQsCertifiedQuantity) ||
          conditions === null
        )
          return { status: "unavailable" };
        lines.push({
          claimLineId: line.claimLineId,
          workItemId: line.workItemId,
          acceptedQuantityRef,
          acceptedQuantity: line.acceptedQuantity,
          unit: line.unit,
          submittedQuantity: line.submittedQuantity,
          maximumSupportedQuantity: line.maximumSupportedQuantity,
          previouslyQsCertifiedQuantity: line.previouslyQsCertifiedQuantity,
          evidenceFileVersionIds,
          contractBaseline: baseline,
          conditions,
        });
      }
      claimIds.add(item.claimId);
      items.push({
        claimId: item.claimId,
        businessVersion: item.businessVersion,
        concurrencyVersion: item.concurrencyVersion,
        submittedAt: item.submittedAt,
        submittedQuantity: item.submittedQuantity,
        revisionContext,
        lines,
      });
    }
    return { status: "ready", items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadPendingReIpcClaims(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPendingReIpcClaims(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!Array.isArray(data)) return { status: "unavailable" };
    const claimIds = new Set();
    const items = [];
    for (const item of data) {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.claimId ?? "") ||
        claimIds.has(item.claimId) ||
        !Number.isSafeInteger(item.businessVersion) ||
        item.businessVersion < 1 ||
        !Number.isSafeInteger(item.concurrencyVersion) ||
        item.concurrencyVersion < 1 ||
        typeof item.submittedAt !== "string" ||
        !Number.isFinite(Date.parse(item.submittedAt)) ||
        typeof item.submittedQuantity !== "string" ||
        !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.submittedQuantity) ||
        typeof item.certifiedQuantity !== "string" ||
        !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.certifiedQuantity) ||
        typeof item.qsCertifiedAt !== "string" ||
        !Number.isFinite(Date.parse(item.qsCertifiedAt)) ||
        !Array.isArray(item.lines) ||
        item.lines.length < 1 ||
        item.lines.length > 100
      )
        return { status: "unavailable" };
      const lines = [];
      for (const line of item.lines) {
        const acceptedQuantityRef = parseSiteRef(line?.acceptedQuantityRef, "accepted-quantity");
        const conditions = parseOpenGradeBConditions(line?.conditions);
        const qsLineDecision = parseQsLineDecision(line?.qsLineDecision);
        if (
          !isRecord(line) ||
          !UUID_PATTERN.test(line.claimLineId ?? "") ||
          !UUID_PATTERN.test(line.workItemId ?? "") ||
          !acceptedQuantityRef ||
          typeof line.acceptedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.acceptedQuantity) ||
          typeof line.unit !== "string" ||
          !line.unit.trim() ||
          line.unit.length > 32 ||
          typeof line.submittedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.submittedQuantity) ||
          conditions === null ||
          !qsLineDecision.valid
        )
          return { status: "unavailable" };
        if (
          !Array.isArray(line.qsEvidenceFileVersionIds) ||
          line.qsEvidenceFileVersionIds.length > 20 ||
          line.qsEvidenceFileVersionIds.some((id) => !UUID_PATTERN.test(id ?? "")) ||
          new Set(line.qsEvidenceFileVersionIds).size !== line.qsEvidenceFileVersionIds.length
        )
          return { status: "unavailable" };
        lines.push({
          claimLineId: line.claimLineId,
          workItemId: line.workItemId,
          acceptedQuantityRef,
          acceptedQuantity: line.acceptedQuantity,
          unit: line.unit,
          submittedQuantity: line.submittedQuantity,
          qsLineDecision: qsLineDecision.value,
          conditions,
          qsEvidenceFileVersionIds: line.qsEvidenceFileVersionIds,
        });
      }
      claimIds.add(item.claimId);
      items.push({
        claimId: item.claimId,
        businessVersion: item.businessVersion,
        concurrencyVersion: item.concurrencyVersion,
        submittedAt: item.submittedAt,
        submittedQuantity: item.submittedQuantity,
        certifiedQuantity: item.certifiedQuantity,
        qsCertifiedAt: item.qsCertifiedAt,
        lines,
      });
    }
    return { status: "ready", items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function downloadReQsDecisionEvidence(sessionHandle, dependencies, contractId, claimId, lineId, fileVersionId) {
  if (![contractId, claimId, lineId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReQsDecisionEvidence(token, contractId, claimId, lineId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/^\d+$/.test(length ?? "") ||
    !Number.isSafeInteger(Number(length)) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  ) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadOwnerQsDecisionEvidence(sessionHandle, dependencies, contractId, claimId, lineId, fileVersionId) {
  if (![contractId, claimId, lineId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestOwnerQsDecisionEvidence(token, contractId, claimId, lineId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/^\d+$/.test(length ?? "") ||
    !Number.isSafeInteger(Number(length)) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  ) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadIpcQuantityDisputeEvidence(sessionHandle, dependencies, contractId, audience, disputeId, source, fileVersionId) {
  if (![contractId, disputeId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")) ||
      !["re", "owner"].includes(audience) || !["contractor", "qs", "re"].includes(source)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIpcQuantityDisputeEvidence(token, contractId, audience, disputeId, source, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" ||
      !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/^\d+$/.test(length ?? "") ||
      !Number.isSafeInteger(Number(length)) || !/private/i.test(cache) || !/no-store/i.test(cache) ||
      result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadContractorIpcDisputeOptionEvidence(sessionHandle, dependencies, contractId, claimId, lineId, source, fileVersionId) {
  if (![contractId, claimId, lineId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")) ||
      !["contractor", "qs"].includes(source)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestContractorIpcDisputeOptionEvidence(token, contractId, claimId, lineId, source, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" ||
      !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/^\d+$/.test(length ?? "") ||
      !Number.isSafeInteger(Number(length)) || !/private/i.test(cache) || !/no-store/i.test(cache) ||
      result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function downloadQsClaimSourceEvidence(sessionHandle, dependencies, contractId, claimId, lineId, fileVersionId) {
  if (![contractId, claimId, lineId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestQsClaimSourceEvidence(token, contractId, claimId, lineId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  const length = result.response.headers.get("content-length");
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" ||
      !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/^\d+$/.test(length ?? "") ||
      !Number.isSafeInteger(Number(length)) || !/private/i.test(cache) || !/no-store/i.test(cache) ||
      result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

function validIpcPaymentEvidenceHeaders(response) {
  const disposition = response.headers.get("content-disposition");
  const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const cache = response.headers.get("cache-control") ?? "";
  const length = response.headers.get("content-length");
  return ["application/pdf", "image/jpeg", "image/png"].includes(contentType ?? "") &&
    Boolean(disposition?.startsWith("inline;")) && !/[\r\n]/.test(disposition ?? "") &&
    /^\d+$/.test(length ?? "") && Number.isSafeInteger(Number(length)) &&
    /private/i.test(cache) && /no-store/i.test(cache) &&
    response.headers.get("x-content-type-options")?.toLowerCase() === "nosniff";
}

function ipcPaymentEvidenceErrorStatus(status) {
  if (status === 401) return { status: "unauthenticated" };
  if (status === 403) return { status: "denied" };
  if (status === 404) return { status: "inaccessible" };
  return null;
}

export async function downloadIpcPaymentEvidence(sessionHandle, dependencies, contractId, ipcVersionId, evidenceKind, fileVersionId) {
  if (![contractId, ipcVersionId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")) ||
      !["approved-payable", "payment-transfer"].includes(evidenceKind)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIpcPaymentEvidence(token, contractId, ipcVersionId, evidenceKind, fileVersionId, "GET"),
  );
  if (result.status !== "response") return result;
  const error = ipcPaymentEvidenceErrorStatus(result.response.status);
  if (error) return error;
  if (!result.response.ok || !validIpcPaymentEvidenceHeaders(result.response) || !result.response.body)
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function headIpcPaymentEvidence(sessionHandle, dependencies, contractId, ipcVersionId, evidenceKind, fileVersionId) {
  if (![contractId, ipcVersionId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")) ||
      !["approved-payable", "payment-transfer"].includes(evidenceKind)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIpcPaymentEvidence(token, contractId, ipcVersionId, evidenceKind, fileVersionId, "HEAD"),
  );
  if (result.status !== "response") return result;
  const error = ipcPaymentEvidenceErrorStatus(result.response.status);
  if (error) return error;
  if (result.response.status !== 200 || !validIpcPaymentEvidenceHeaders(result.response))
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function loadPendingOwnerIpcClaims(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPendingOwnerIpcClaims(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!Array.isArray(data) || data.length > 100) return { status: "unavailable" };
    const claimIds = new Set();
    const items = [];
    for (const item of data) {
      if (
        !isRecord(item) ||
        !hasExactKeys(item, ["claimId", "businessVersion", "concurrencyVersion", "submittedAt", "submittedQuantity", "certifiedQuantity", "qsCertifiedAt", "reCertifiedAt", "lines"]) ||
        !UUID_PATTERN.test(item.claimId ?? "") ||
        claimIds.has(item.claimId) ||
        !Number.isSafeInteger(item.businessVersion) || item.businessVersion < 1 ||
        !Number.isSafeInteger(item.concurrencyVersion) || item.concurrencyVersion < 1 ||
        ![item.submittedAt, item.qsCertifiedAt, item.reCertifiedAt].every((value) => typeof value === "string" && Number.isFinite(Date.parse(value))) ||
        ![item.submittedQuantity, item.certifiedQuantity].every((value) => typeof value === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(value)) ||
        !Array.isArray(item.lines) || item.lines.length < 1 || item.lines.length > 100
      ) return { status: "unavailable" };

      const lines = [];
      for (const line of item.lines) {
        const acceptedQuantityRef = parseSiteRef(line?.acceptedQuantityRef, "accepted-quantity");
        const conditions = parseOpenGradeBConditions(line?.conditions);
        const qsLineDecision = parseQsLineDecision(line?.qsLineDecision);
        if (
          !isRecord(line) ||
          !hasExactKeys(line, ["claimLineId", "workItemId", "acceptedQuantityRef", "acceptedQuantity", "unit", "submittedQuantity", "remainingClaimableQuantity", "conditions", "qsEvidenceFileVersionIds", "qsLineDecision"]) ||
          !UUID_PATTERN.test(line.claimLineId ?? "") ||
          !UUID_PATTERN.test(line.workItemId ?? "") ||
          !acceptedQuantityRef ||
          typeof line.acceptedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.acceptedQuantity) ||
          typeof line.unit !== "string" || !line.unit.trim() || line.unit.length > 32 ||
          typeof line.submittedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.submittedQuantity) ||
          typeof line.remainingClaimableQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.remainingClaimableQuantity) ||
          conditions === null ||
          !qsLineDecision.valid ||
          !Array.isArray(line.qsEvidenceFileVersionIds) ||
          line.qsEvidenceFileVersionIds.length > 20 ||
          line.qsEvidenceFileVersionIds.some((id) => !UUID_PATTERN.test(id ?? "")) ||
          new Set(line.qsEvidenceFileVersionIds).size !== line.qsEvidenceFileVersionIds.length
        ) return { status: "unavailable" };
        lines.push({
          claimLineId: line.claimLineId,
          workItemId: line.workItemId,
          acceptedQuantityRef,
          acceptedQuantity: line.acceptedQuantity,
          unit: line.unit,
          submittedQuantity: line.submittedQuantity,
          remainingClaimableQuantity: line.remainingClaimableQuantity,
          conditions,
          qsLineDecision: qsLineDecision.value,
          qsEvidenceFileVersionIds: line.qsEvidenceFileVersionIds,
        });
      }

      claimIds.add(item.claimId);
      items.push({
        claimId: item.claimId,
        businessVersion: item.businessVersion,
        concurrencyVersion: item.concurrencyVersion,
        submittedAt: item.submittedAt,
        submittedQuantity: item.submittedQuantity,
        certifiedQuantity: item.certifiedQuantity,
        qsCertifiedAt: item.qsCertifiedAt,
        reCertifiedAt: item.reCertifiedAt,
        lines,
      });
    }
    return { status: "ready", items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadPendingOwnerIpcDisputes(sessionHandle, dependencies, contractId, cursor = null) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  if (cursor !== null && (typeof cursor !== "string" || cursor.length === 0 || cursor.length > 2048)) return { status: "unavailable" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestPendingOwnerIpcDisputes(token, contractId, cursor));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const payload = await result.response.json();
    if (!isRecord(payload) || !hasExactKeys(payload, ["data", "nextCursor"]) || !Array.isArray(payload.data) || payload.data.length > 100 ||
        (payload.nextCursor !== null && (typeof payload.nextCursor !== "string" || payload.nextCursor.length === 0 || payload.nextCursor.length > 2048))) return { status: "unavailable" };
    const data = payload.data;
    const seen = new Set();
    const items = data.map((item) => {
      if (!isRecord(item) || !hasExactKeys(item, ["disputeId", "claimRef", "qsDecisionId", "reCertificationId", "ownerReason", "ownerActorId", "disputedAt", "certifiedQuantity", "reCertifiedAt"]) ||
          !UUID_PATTERN.test(item.disputeId ?? "") || seen.has(item.disputeId) || !UUID_PATTERN.test(item.qsDecisionId ?? "") || !UUID_PATTERN.test(item.reCertificationId ?? "") || !UUID_PATTERN.test(item.ownerActorId ?? "") ||
          !isRecord(item.claimRef) || item.claimRef.recordType !== "ipc-version" || !UUID_PATTERN.test(item.claimRef.recordId ?? "") || !Number.isSafeInteger(item.claimRef.businessVersion) || item.claimRef.businessVersion < 1 ||
          typeof item.ownerReason !== "string" || item.ownerReason.trim().length < 5 || item.ownerReason.length > 4000 ||
          ![item.disputedAt, item.reCertifiedAt].every((value) => typeof value === "string" && Number.isFinite(Date.parse(value))) ||
          typeof item.certifiedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.certifiedQuantity)) throw new Error("invalid-owner-ipc-dispute");
      seen.add(item.disputeId);
      return item;
    });
    return { status: "ready", items, nextCursor: payload.nextCursor };
  } catch { return { status: "unavailable" }; }
}

export async function loadOwnerIpcDisputeHistory(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestOwnerIpcDisputeHistory(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!Array.isArray(data) || data.length > 100) return { status: "unavailable" };
    const items = data.map((item) => {
      if (!isRecord(item) || !hasExactKeys(item, ["disputeId", "claimRef", "qsDecisionId", "reCertificationId", "ownerReason", "ownerActorId", "disputedAt", "reResponse"]) ||
          !UUID_PATTERN.test(item.disputeId ?? "") || !UUID_PATTERN.test(item.qsDecisionId ?? "") || !UUID_PATTERN.test(item.reCertificationId ?? "") || !UUID_PATTERN.test(item.ownerActorId ?? "") ||
          !isRecord(item.claimRef) || item.claimRef.recordType !== "ipc-version" || !UUID_PATTERN.test(item.claimRef.recordId ?? "") || !Number.isSafeInteger(item.claimRef.businessVersion) || item.claimRef.businessVersion < 1 ||
          typeof item.ownerReason !== "string" || item.ownerReason.trim().length < 5 || item.ownerReason.length > 4000 || typeof item.disputedAt !== "string" || !Number.isFinite(Date.parse(item.disputedAt))) throw new Error("invalid-owner-dispute-history");
      let reResponse = null;
      if (item.reResponse !== null) {
        if (!isRecord(item.reResponse) || !hasExactKeys(item.reResponse, ["reason", "actorId", "respondedAt"]) || typeof item.reResponse.reason !== "string" || item.reResponse.reason.trim().length < 5 || item.reResponse.reason.length > 4000 || !UUID_PATTERN.test(item.reResponse.actorId ?? "") || typeof item.reResponse.respondedAt !== "string" || !Number.isFinite(Date.parse(item.reResponse.respondedAt))) throw new Error("invalid-owner-dispute-response");
        reResponse = item.reResponse;
      }
      return { ...item, reResponse };
    });
    return { status: "ready", items };
  } catch { return { status: "unavailable" }; }
}

export async function loadPaymentIpcStatusHistory(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcStatusHistory(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !Array.isArray(data.items) || data.items.length > 100) return { status: "unavailable" };
    const instructionIds = new Set();
    const items = [];
    for (const item of data.items) {
      const instructionRef = parsePaymentRef(item?.instructionRef, "ipc-owner-instruction");
      const ipcVersionRef = parsePaymentRef(item?.ipcVersionRef, "ipc-version");
      const qsDecisionRef = parsePaymentRef(item?.qsDecisionRef, "ipc-qs-decision");
      const reCertificationRef = parsePaymentRef(item?.reCertificationRef, "ipc-re-certification");
      const paymentStatus = item?.paymentStatus;
      const paymentAvailability = item?.paymentAvailability;
      const hasValidAvailability = isRecord(paymentAvailability) && (
        (paymentAvailability.status === "Available" && hasExactKeys(paymentAvailability, ["status"])) ||
        (paymentAvailability.status === "Unavailable" && hasExactKeys(paymentAvailability, ["status", "missingSource"]) &&
          typeof paymentAvailability.missingSource === "string" && paymentAvailability.missingSource.trim() !== "" &&
          paymentAvailability.missingSource.length <= 1000)
      );
      const validPaymentStatus = paymentStatus === "Unavailable"
        ? paymentAvailability?.status === "Unavailable"
        : ["Unpaid", "PartiallyPaid", "Paid"].includes(paymentStatus) &&
          (paymentAvailability?.status === "Available" || (paymentStatus === "Unpaid" && paymentAvailability?.status === "Unavailable"));
      if (
        !isRecord(item) ||
        !instructionRef ||
        instructionIds.has(instructionRef.recordId) ||
        !ipcVersionRef ||
        !qsDecisionRef ||
        !reCertificationRef ||
        typeof item.issuedAt !== "string" ||
        !Number.isFinite(Date.parse(item.issuedAt)) ||
        item.status !== "OwnerApproved" ||
        !validPaymentStatus ||
        !hasValidAvailability
      )
        return { status: "unavailable" };
      instructionIds.add(instructionRef.recordId);
      items.push({
        instructionRef,
        ipcVersionRef,
        qsDecisionRef,
        reCertificationRef,
        issuedAt: item.issuedAt,
        status: "OwnerApproved",
        paymentStatus,
        paymentAvailability: paymentAvailability.status === "Available"
          ? { status: "Available" }
          : { status: "Unavailable", missingSource: paymentAvailability.missingSource },
      });
    }
    return { status: "ready", items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadIpcPaymentPosition(sessionHandle, dependencies, contractId, ipcVersionId) {
  if (![contractId, ipcVersionId].every((id) => typeof id === "string" && UUID_PATTERN.test(id))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIpcPaymentPosition(token, contractId, ipcVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const item = (await result.response.json())?.data;
    const ipcVersionRef = parsePaymentRef(item?.ipcVersionRef, "ipc-version");
    const ownerInstructionRef = item?.ownerInstructionRef === null ? null : parsePaymentRef(item?.ownerInstructionRef, "ipc-owner-instruction");
    if (!isRecord(item) || !ipcVersionRef || ipcVersionRef.recordId !== ipcVersionId ||
      (item.ownerInstructionRef !== null && !ownerInstructionRef) ||
      !Number.isSafeInteger(item.recordVersion) || item.recordVersion < 1 ||
      typeof item.canVerifyInstallment !== "boolean" ||
      !["OwnerApproved", "PartiallyPaid", "Paid"].includes(item.status) ||
      !["Unpaid", "PartiallyPaid", "Paid"].includes(item.paymentStatus) ||
      !isRecord(item.paymentAvailability) ||
      !(item.paymentAvailability.status === "Available" || (item.paymentAvailability.status === "Unavailable" && typeof item.paymentAvailability.missingSource === "string" && item.paymentAvailability.missingSource.trim().length > 0)) ||
      !(item.approvedPayableMinor === null || (Number.isSafeInteger(item.approvedPayableMinor) && item.approvedPayableMinor > 0)) ||
      !(item.approvedPayableEvidenceFileVersionId === null || UUID_PATTERN.test(item.approvedPayableEvidenceFileVersionId ?? "")) ||
      !(item.currency === null || (typeof item.currency === "string" && /^[A-Z]{3}$/.test(item.currency))) ||
      !Number.isSafeInteger(item.verifiedPaidMinor) || item.verifiedPaidMinor < 0 ||
      !(item.balanceDueMinor === null || (Number.isSafeInteger(item.balanceDueMinor) && item.balanceDueMinor >= 0)) ||
      !(item.dueClockOrigin === null || (typeof item.dueClockOrigin === "string" && Number.isFinite(Date.parse(item.dueClockOrigin)))) ||
      item.dueDate !== null || !Array.isArray(item.installments) || item.installments.length > 1000) return { status: "unavailable" };
    const installmentIds = new Set();
    const transferIds = new Set();
    const eventIds = new Set();
    const installments = [];
    for (const installment of item.installments) {
      const installmentRef = parsePaymentRef(installment?.installmentRef, "ipc-payment-installment");
      if (!isRecord(installment) || !installmentRef || installmentIds.has(installmentRef.recordId) ||
        !UUID_PATTERN.test(installment.verifiedTransferId ?? "") || transferIds.has(installment.verifiedTransferId) ||
        !UUID_PATTERN.test(installment.eventId ?? "") || eventIds.has(installment.eventId) ||
        typeof installment.transferReference !== "string" || installment.transferReference.length < 3 || installment.transferReference.length > 128 ||
        !Number.isSafeInteger(installment.amountMinor) || installment.amountMinor < 1 ||
        typeof installment.currency !== "string" || !/^[A-Z]{3}$/.test(installment.currency) ||
        ![installment.transferredAt, installment.verifiedAt].every((value) => typeof value === "string" && Number.isFinite(Date.parse(value))) ||
        !Array.isArray(installment.evidenceFileVersionIds) || installment.evidenceFileVersionIds.length < 1 || installment.evidenceFileVersionIds.length > 10 ||
        !isUniqueUuidList(installment.evidenceFileVersionIds, 10) ||
        typeof installment.canConfirmReceipt !== "boolean" ||
        !(installment.receiptReceivedAt === null || (typeof installment.receiptReceivedAt === "string" && Number.isFinite(Date.parse(installment.receiptReceivedAt))))) return { status: "unavailable" };
      installmentIds.add(installmentRef.recordId);
      transferIds.add(installment.verifiedTransferId);
      eventIds.add(installment.eventId);
      installments.push(installment);
    }
    return { status: "ready", position: { ...item, ipcVersionRef, ownerInstructionRef, installments } };
  } catch { return { status: "unavailable" }; }
}

export async function confirmIpcPaymentReceipt(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.ipcVersionId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.paymentEventId ?? "") || !Number.isSafeInteger(input.businessVersion) || input.businessVersion < 1 ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) || input.expectedConcurrencyVersion < 1 ||
    typeof input.retryKey !== "string" || !/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/.test(input.retryKey)) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIpcPaymentReceipt(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const reference = parsePaymentRef(data?.reference, "ipc-payment-receipt");
    if (!isRecord(data) || !reference || !UUID_PATTERN.test(data.paymentEventId ?? "") ||
      data.paymentEventId !== input.paymentEventId || !["committed", "historical-result"].includes(data.outcome) ||
      typeof data.receivedAt !== "string" || !Number.isFinite(Date.parse(data.receivedAt)) || data.paymentStatusChanged !== false) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "confirmed", receipt: data };
  } catch { return { status: "unavailable" }; }
}

export async function loadContractorIpcClaimHistory(sessionHandle, dependencies, contractId, page = 1) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestContractorIpcClaimHistory(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) || !Array.isArray(data.items) || data.items.length > 50 ||
      data.page !== page || data.pageSize !== 50 || typeof data.hasNext !== "boolean" ||
      typeof data.hasPrevious !== "boolean" || data.hasPrevious !== (page > 1) ||
      (data.hasNext && data.items.length !== 50)
    ) return { status: "unavailable" };
    const seen = new Set();
    const items = [];
    for (const item of data.items) {
      if (!isRecord(item)) return { status: "unavailable" };
      const claimRef = parsePaymentRef(item.claimRef, "ipc-version");
      const qsRef = item.qsDecision === null ? null : parsePaymentRef(item.qsDecision, "ipc-qs-decision");
      const reRef = item.reCertification === null ? null : parsePaymentRef(item.reCertification, "ipc-re-certification");
      const returnRef = item.reReturn === null ? null : parsePaymentRef(item.reReturn, "ipc-re-return");
      const revisionRef = item.revisionOf === null ? null : parsePaymentRef(item.revisionOf, "ipc-version");
      const supersededRef = item.supersededBy === null ? null : parsePaymentRef(item.supersededBy, "ipc-version");
      const ownerRef = item.ownerInstruction === null ? null : parsePaymentRef(item.ownerInstruction, "ipc-owner-instruction");
      let qsLines = null;
      if (item.qsDecision !== null) {
        if (!Array.isArray(item.qsDecision.lines) || item.qsDecision.lines.length > 500) return { status: "unavailable" };
        const seenLineIds = new Set();
        qsLines = [];
        for (const line of item.qsDecision.lines) {
          if (!isRecord(line) || !hasExactKeys(line, ["claimLineId", "unit", "claimedQuantity", "certifiedQuantity", "measuredQuantity", "reductionReason"]) ||
              !UUID_PATTERN.test(line.claimLineId ?? "") || seenLineIds.has(line.claimLineId) ||
              typeof line.unit !== "string" || line.unit.length < 1 || line.unit.length > 32 ||
              typeof line.claimedQuantity !== "string" || !/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/.test(line.claimedQuantity) ||
              typeof line.certifiedQuantity !== "string" || !/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/.test(line.certifiedQuantity) ||
              (line.measuredQuantity !== null && (typeof line.measuredQuantity !== "string" || !/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/.test(line.measuredQuantity))) ||
              (line.reductionReason !== null && (typeof line.reductionReason !== "string" || line.reductionReason.length < 1 || line.reductionReason.length > 4000))) return { status: "unavailable" };
          const toAtomic = (value) => BigInt(value.split(".")[0]) * 1_000_000_000n + BigInt((value.split(".")[1] ?? "").padEnd(9, "0") || "0");
          if (toAtomic(line.certifiedQuantity) > toAtomic(line.claimedQuantity) ||
              (toAtomic(line.certifiedQuantity) < toAtomic(line.claimedQuantity) && !line.reductionReason)) return { status: "unavailable" };
          seenLineIds.add(line.claimLineId);
          qsLines.push({ claimLineId: line.claimLineId, unit: line.unit, claimedQuantity: line.claimedQuantity, certifiedQuantity: line.certifiedQuantity, measuredQuantity: line.measuredQuantity, reductionReason: line.reductionReason });
        }
      }
      const quantity = typeof item.submittedQuantity === "string"
        && /^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/.test(item.submittedQuantity);
      const expectedStage = returnRef ? "returned-to-qs" : ownerRef ? "owner-instructed" : reRef ? "re-certified" : qsRef ? "qs-certified" : "submitted";
      if (
        !claimRef || seen.has(claimRef.recordId) ||
        (item.reReturn !== null && (!returnRef || typeof item.reReturn.comments !== "string" || item.reReturn.comments.trim().length < 5 || typeof item.reReturn.returnedAt !== "string" || !Number.isFinite(Date.parse(item.reReturn.returnedAt)))) ||
        (item.revisionOf !== null && !revisionRef) ||
        (item.supersededBy !== null && !supersededRef) ||
        (returnRef !== null && (reRef !== null || ownerRef !== null)) ||
        !Number.isSafeInteger(item.contractBusinessVersion) || item.contractBusinessVersion < 1 ||
        item.state !== "submitted" || item.stage !== expectedStage ||
        typeof item.submittedAt !== "string" || !Number.isFinite(Date.parse(item.submittedAt)) || !quantity ||
        (item.qsDecision !== null && (
          !qsRef || typeof item.qsDecision.certifiedQuantity !== "string" ||
          !/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/.test(item.qsDecision.certifiedQuantity) ||
          typeof item.qsDecision.decidedAt !== "string" || !Number.isFinite(Date.parse(item.qsDecision.decidedAt))
        )) ||
        (item.reCertification !== null && (!reRef || typeof item.reCertification.certifiedAt !== "string" || !Number.isFinite(Date.parse(item.reCertification.certifiedAt)))) ||
        (item.ownerInstruction !== null && (!ownerRef || typeof item.ownerInstruction.issuedAt !== "string" || !Number.isFinite(Date.parse(item.ownerInstruction.issuedAt)))) ||
        (ownerRef !== null && reRef === null) || (reRef !== null && qsRef === null)
      ) return { status: "unavailable" };
      if (qsRef && qsLines.length > 0) {
        const toAtomic = (value) => BigInt(value.split(".")[0]) * 1_000_000_000n + BigInt((value.split(".")[1] ?? "").padEnd(9, "0") || "0");
        const submittedLineTotal = qsLines.reduce((sum, line) => sum + toAtomic(line.claimedQuantity), 0n);
        const certifiedLineTotal = qsLines.reduce((sum, line) => sum + toAtomic(line.certifiedQuantity), 0n);
        if (submittedLineTotal !== toAtomic(item.submittedQuantity) || certifiedLineTotal !== toAtomic(item.qsDecision.certifiedQuantity)) return { status: "unavailable" };
      }
      seen.add(claimRef.recordId);
      items.push({
        claimRef,
        contractBusinessVersion: item.contractBusinessVersion,
        state: "submitted",
        stage: expectedStage,
        submittedAt: item.submittedAt,
        submittedQuantity: item.submittedQuantity,
        qsDecision: qsRef ? {
          ...qsRef,
          certifiedQuantity: item.qsDecision.certifiedQuantity,
          decidedAt: item.qsDecision.decidedAt,
          lines: qsLines,
        } : null,
        reCertification: reRef ? { ...reRef, certifiedAt: item.reCertification.certifiedAt } : null,
        reReturn: returnRef ? { ...returnRef, comments: item.reReturn.comments, returnedAt: item.reReturn.returnedAt } : null,
        revisionOf: revisionRef,
        supersededBy: supersededRef,
        ownerInstruction: ownerRef ? { ...ownerRef, issuedAt: item.ownerInstruction.issuedAt } : null,
      });
    }
    return { status: "ready", items, page, pageSize: 50, hasNext: data.hasNext, hasPrevious: data.hasPrevious };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadPaymentIpcQsDecisionHistory(sessionHandle, dependencies, contractId, page) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAYMENT_HISTORY_PAGE) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcQsDecisionHistory(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) ||
      !Array.isArray(data.items) ||
      data.items.length > 100 ||
      data.page !== page ||
      data.pageSize !== 100 ||
      typeof data.hasNext !== "boolean" ||
      typeof data.hasPrevious !== "boolean" ||
      data.hasPrevious !== (page > 1) ||
      (page === MAX_PAYMENT_HISTORY_PAGE && data.hasNext)
    )
      return { status: "unavailable" };
    const decisionIds = new Set();
    const claimIds = new Set();
    const items = [];
    for (const item of data.items) {
      const decisionRef = parsePaymentRef(item?.decisionRef, "ipc-qs-decision");
      const claimRef = parsePaymentRef(item?.claimRef, "ipc-version");
      const contractRef = parsePaymentRef(item?.contractRef, "contract");
      if (
        !isRecord(item) ||
        !decisionRef ||
        decisionIds.has(decisionRef.recordId) ||
        !claimRef ||
        !contractRef ||
        contractRef.recordId !== contractId ||
        claimIds.has(claimRef.recordId) ||
        !Number.isSafeInteger(item.claimBusinessVersion) ||
        item.claimBusinessVersion < 1 ||
        !UUID_PATTERN.test(item.projectId ?? "") ||
        item.status !== "qs-certified" ||
        typeof item.certifiedQuantity !== "string" ||
        !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.certifiedQuantity) ||
        !(item.reductionReason === null || (typeof item.reductionReason === "string" && item.reductionReason.length <= 4000)) ||
        typeof item.recordedAt !== "string" ||
        !Number.isFinite(Date.parse(item.recordedAt)) ||
        !Array.isArray(item.lines) ||
        item.lines.length < 1 ||
        item.lines.length > 100
      )
        return { status: "unavailable" };
      const lineIds = new Set();
      const lines = [];
      for (const line of item.lines) {
        const acceptedQuantityRef = parsePaymentRef(line?.acceptedQuantityRef, "accepted-quantity");
        if (
          !isRecord(line) ||
          !hasExactKeys(line, ["claimLineId", "workItemId", "acceptedQuantityRef", "acceptedQuantity", "submittedQuantity", "measuredQuantity", "certifiedQuantity", "reductionReason", "unit"]) ||
          !UUID_PATTERN.test(line.claimLineId ?? "") ||
          lineIds.has(line.claimLineId) ||
          !UUID_PATTERN.test(line.workItemId ?? "") ||
          !acceptedQuantityRef ||
          typeof line.acceptedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.acceptedQuantity) ||
          typeof line.submittedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.submittedQuantity) ||
          !(line.measuredQuantity === null || (typeof line.measuredQuantity === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.measuredQuantity))) ||
          !(line.certifiedQuantity === null ||
            (typeof line.certifiedQuantity === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.certifiedQuantity))) ||
          !(line.reductionReason === null || (typeof line.reductionReason === "string" && line.reductionReason.length <= 4000)) ||
          typeof line.unit !== "string" ||
          !line.unit.trim() ||
          line.unit.length > 32
        )
          return { status: "unavailable" };
        lineIds.add(line.claimLineId);
        lines.push({
          claimLineId: line.claimLineId,
          workItemId: line.workItemId,
          acceptedQuantityRef,
          acceptedQuantity: line.acceptedQuantity,
          submittedQuantity: line.submittedQuantity,
          measuredQuantity: line.measuredQuantity,
          certifiedQuantity: line.certifiedQuantity,
          reductionReason: line.reductionReason,
          unit: line.unit,
        });
      }
      decisionIds.add(decisionRef.recordId);
      claimIds.add(claimRef.recordId);
      items.push({
        decisionRef,
        claimRef,
        contractRef,
        projectId: item.projectId,
        claimBusinessVersion: item.claimBusinessVersion,
        status: "qs-certified",
        certifiedQuantity: item.certifiedQuantity,
        reductionReason: item.reductionReason,
        recordedAt: item.recordedAt,
        lines,
      });
    }
    return { status: "ready", items, page, pageSize: 100, hasNext: data.hasNext, hasPrevious: data.hasPrevious };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadPaymentIpcReCertificationHistory(sessionHandle, dependencies, contractId, page) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAYMENT_HISTORY_PAGE) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcReCertificationHistory(token, contractId, page),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !Array.isArray(data.items) || data.items.length > 100 || data.page !== page || data.pageSize !== 100 ||
      typeof data.hasNext !== "boolean" || typeof data.hasPrevious !== "boolean" || data.hasPrevious !== (page > 1) ||
      (page === MAX_PAYMENT_HISTORY_PAGE && data.hasNext)) return { status: "unavailable" };
    const certificationIds = new Set();
    const claimIds = new Set();
    const items = [];
    for (const item of data.items) {
      const certificationRef = parsePaymentRef(item?.certificationRef, "ipc-re-certification");
      const claimRef = parsePaymentRef(item?.claimRef, "ipc-version");
      const contractRef = parsePaymentRef(item?.contractRef, "contract");
      const qsDecisionRef = parsePaymentRef(item?.qsDecisionRef, "ipc-qs-decision");
      if (!isRecord(item) || !certificationRef || certificationIds.has(certificationRef.recordId) || !claimRef ||
        claimIds.has(claimRef.recordId) || !contractRef || contractRef.recordId !== contractId || !qsDecisionRef ||
        !Number.isSafeInteger(item.claimBusinessVersion) || item.claimBusinessVersion < 1 || !UUID_PATTERN.test(item.projectId ?? "") ||
        item.state !== "re-certified" || typeof item.certifiedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.certifiedQuantity) ||
        typeof item.clockStartedAt !== "string" || !Number.isFinite(Date.parse(item.clockStartedAt)) || !isRecord(item.paymentAvailability) ||
        item.paymentAvailability.status !== "Unavailable" || typeof item.paymentAvailability.missingSource !== "string" || !item.paymentAvailability.missingSource.trim())
        return { status: "unavailable" };
      certificationIds.add(certificationRef.recordId);
      claimIds.add(claimRef.recordId);
      items.push({ certificationRef, claimRef, claimBusinessVersion: item.claimBusinessVersion, contractRef, projectId: item.projectId,
        qsDecisionRef, state: "re-certified", certifiedQuantity: item.certifiedQuantity, clockStartedAt: item.clockStartedAt,
        paymentAvailability: { status: "Unavailable", missingSource: item.paymentAvailability.missingSource } });
    }
    return { status: "ready", items, page, pageSize: 100, hasNext: data.hasNext, hasPrevious: data.hasPrevious };
  } catch {
    return { status: "unavailable" };
  }
}

export async function certifyPaymentIpcClaimQuantity(sessionHandle, dependencies, input) {
  if (
    !isRecord(input) ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.claimId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.expectedBusinessVersion) ||
    input.expectedBusinessVersion < 1 ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1 ||
    typeof input.qsQuantity !== "string" ||
    !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(input.qsQuantity) ||
    !(
      input.reductionReason === null ||
      (typeof input.reductionReason === "string" &&
        input.reductionReason.trim().length > 0 &&
        input.reductionReason.length <= 4000)
    )
    || (input.lineDecisions !== undefined && (!Array.isArray(input.lineDecisions) || input.lineDecisions.length < 1 || input.lineDecisions.length > 100 || input.lineDecisions.some((line) => !isRecord(line) || !UUID_PATTERN.test(line.claimLineId ?? "") || typeof line.certifiedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.certifiedQuantity) || !(line.measuredQuantity === undefined || line.measuredQuantity === null || (typeof line.measuredQuantity === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.measuredQuantity))) || !(line.reductionReason === null || (typeof line.reductionReason === "string" && line.reductionReason.trim().length > 0 && line.reductionReason.length <= 4000)))))
  )
    return { status: "invalid" };
  const normalized = {
    contractId: input.contractId,
    claimId: input.claimId,
    commandId: input.commandId,
    expectedBusinessVersion: input.expectedBusinessVersion,
    expectedConcurrencyVersion: input.expectedConcurrencyVersion,
    qsQuantity: input.qsQuantity,
    reductionReason: input.reductionReason === null ? null : input.reductionReason.trim(),
    ...(input.lineDecisions === undefined ? {} : { lineDecisions: input.lineDecisions.map((line) => ({ claimLineId: line.claimLineId, certifiedQuantity: line.certifiedQuantity, measuredQuantity: line.measuredQuantity ?? null, reductionReason: line.reductionReason === null ? null : line.reductionReason.trim(), evidenceFileVersionIds: line.evidenceFileVersionIds ?? [] })) }),
  };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcQsCertification(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const code = (await result.response.clone().json())?.error?.code;
      if (code === "QS_UNSUPPORTED_EXCESS") return { status: "unsupported-excess" };
    } catch {
      // Invalid optional error payloads fall through to the generic blocked state.
    }
    return { status: "blocked" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) ||
      data.state !== "qs-certified" ||
      typeof data.certifiedQuantity !== "string" ||
      !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(data.certifiedQuantity) ||
      !(
        data.reductionReason === null ||
        (typeof data.reductionReason === "string" &&
          data.reductionReason.length > 0 &&
          data.reductionReason.length <= 4000)
      )
    )
      return { status: "unavailable" };
    return {
      status: data.outcome === "historical-result" ? "replayed" : "certified",
      decision: { certifiedQuantity: data.certifiedQuantity, reductionReason: data.reductionReason },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function recordPaymentIpcQuantityDispute(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") || !Number.isSafeInteger(input.expectedBusinessVersion) || input.expectedBusinessVersion < 1 || !["submit", "re-review", "escalate", "resolve"].includes(input.action)) return { status: "invalid" };
  if (input.action === "submit" && (!UUID_PATTERN.test(input.claimId ?? "") || !UUID_PATTERN.test(input.claimLineId ?? "") || !Array.isArray(input.evidenceFileVersionIds) || input.evidenceFileVersionIds.length < 1 || input.evidenceFileVersionIds.length > 20 || input.evidenceFileVersionIds.some((id) => !UUID_PATTERN.test(id)))) return { status: "invalid" };
  if (["re-review", "resolve"].includes(input.action) && (!UUID_PATTERN.test(input.disputeId ?? "") || typeof input.supportedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(input.supportedQuantity) || typeof input.rationale !== "string" || !input.rationale.trim() || input.rationale.length > 4000)) return { status: "invalid" };
  if (input.action === "escalate" && !UUID_PATTERN.test(input.disputeId ?? "")) return { status: "invalid" };
  if (input.action === "re-review" && (!Array.isArray(input.evidenceFileVersionIds) || input.evidenceFileVersionIds.length < 1 || input.evidenceFileVersionIds.length > 20 || input.evidenceFileVersionIds.some((id) => !UUID_PATTERN.test(id)))) return { status: "invalid" };
  const normalized = { ...input, rationale: typeof input.rationale === "string" ? input.rationale.trim() : undefined };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestPaymentIpcQuantityDispute(token, normalized));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "blocked" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || typeof data.status !== "string" || typeof data.disputeId !== "string" || !UUID_PATTERN.test(data.disputeId)) return { status: "unavailable" };
    return { status: result.response.status === 200 ? "replayed" : "recorded", data };
  } catch { return { status: "unavailable" }; }
}

export async function loadOwnerIpcQuantityDisputes(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "unavailable" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestOwnerIpcQuantityDisputes(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data;
    if (!Array.isArray(items) || items.length > 100) return { status: "unavailable" };
    const ids = new Set();
    const parsed = [];
    for (const item of items) {
      if (!isRecord(item) || !UUID_PATTERN.test(item.disputeId ?? "") || ids.has(item.disputeId) || !UUID_PATTERN.test(item.claimLineId ?? "") || !isRecord(item.claimRef) || !UUID_PATTERN.test(item.claimRef.recordId ?? "") || !Number.isSafeInteger(item.claimRef.businessVersion) || item.claimRef.businessVersion < 1 || ![item.originalClaimedQuantity, item.qsQuantity].every((v) => typeof v === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(v)) || typeof item.qsReductionReason !== "string" || typeof item.canResolve !== "boolean" || ![item.contractorActorId, item.qsActorId, item.escalatedBy].every((v) => typeof v === "string" && UUID_PATTERN.test(v)) || ![item.submittedAt, item.qsDecidedAt, item.escalatedAt].every((v) => typeof v === "string" && Number.isFinite(Date.parse(v))) || !isRecord(item.reDecision) || typeof item.reDecision.rationale !== "string" || typeof item.reDecision.supportedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(item.reDecision.supportedQuantity) || typeof item.reDecision.actorId !== "string" || !UUID_PATTERN.test(item.reDecision.actorId) || !isUniqueUuidList(item.contractorEvidenceFileVersionIds) || !isUniqueUuidList(item.qsEvidenceFileVersionIds) || !isUniqueUuidList(item.reDecision.evidenceFileVersionIds) || !["unresolved", "owner-determined-unaccepted"].includes(item.status)) return { status: "unavailable" };
      ids.add(item.disputeId);
      parsed.push({ disputeId: item.disputeId, claimRef: { recordId: item.claimRef.recordId, businessVersion: item.claimRef.businessVersion }, claimLineId: item.claimLineId, originalClaimedQuantity: item.originalClaimedQuantity, qsQuantity: item.qsQuantity, qsReductionReason: item.qsReductionReason, contractorEvidenceFileVersionIds: item.contractorEvidenceFileVersionIds, qsEvidenceFileVersionIds: item.qsEvidenceFileVersionIds, contractorActorId: item.contractorActorId, submittedAt: item.submittedAt, qsActorId: item.qsActorId, qsDecidedAt: item.qsDecidedAt, reDecision: item.reDecision, reEvidenceFileVersionIds: item.reDecision.evidenceFileVersionIds, escalatedBy: item.escalatedBy, escalatedAt: item.escalatedAt, status: item.status, canResolve: item.canResolve, ownerDecision: item.ownerDecision });
    }
    return { status: "ready", items: parsed };
  } catch { return { status: "unavailable" }; }
}

export async function loadActorIpcQuantityDisputes(sessionHandle, dependencies, contractId, audience) {
  if (!UUID_PATTERN.test(contractId ?? "") || !["contractor", "re"].includes(audience)) return { status: "unavailable" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestActorIpcQuantityDisputes(token, contractId, audience));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !Array.isArray(data.options) || !Array.isArray(data.items) || data.options.length > 100 || data.items.length > 100) return { status: "unavailable" };
    const options = data.options.map((item) => {
      if (!isRecord(item) || !UUID_PATTERN.test(item.claimId ?? "") || !UUID_PATTERN.test(item.claimLineId ?? "") || !Number.isSafeInteger(item.ipcBusinessVersion) || item.ipcBusinessVersion < 1 || ![item.originalClaimedQuantity, item.qsQuantity].every((value) => typeof value === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(value)) || typeof item.qsReductionReason !== "string" || !isUniqueUuidList(item.contractorEvidenceFileVersionIds) || !isUniqueUuidList(item.qsEvidenceFileVersionIds)) throw new Error("invalid-dispute-option");
      return { claimId: item.claimId, claimLineId: item.claimLineId, ipcBusinessVersion: item.ipcBusinessVersion, originalClaimedQuantity: item.originalClaimedQuantity, qsQuantity: item.qsQuantity, qsReductionReason: item.qsReductionReason, contractorEvidenceFileVersionIds: item.contractorEvidenceFileVersionIds, qsEvidenceFileVersionIds: item.qsEvidenceFileVersionIds };
    });
    const items = data.items.map((item) => {
      if (!isRecord(item) || !UUID_PATTERN.test(item.disputeId ?? "") || !UUID_PATTERN.test(item.claimId ?? "") || !UUID_PATTERN.test(item.claimLineId ?? "") || !Number.isSafeInteger(item.ipcBusinessVersion) || item.ipcBusinessVersion < 1 || ![item.originalClaimedQuantity, item.qsQuantity].every((value) => typeof value === "string" && CANONICAL_PAYMENT_DECIMAL_PATTERN.test(value)) || typeof item.qsReductionReason !== "string" || !isUniqueUuidList(item.contractorEvidenceFileVersionIds) || !isUniqueUuidList(item.qsEvidenceFileVersionIds) || typeof item.escalated !== "boolean") throw new Error("invalid-dispute-item");
      let reDecision = null;
      if (item.reDecision !== null) {
        const decision = item.reDecision;
        if (!isRecord(decision) || typeof decision.supportedQuantity !== "string" || !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(decision.supportedQuantity) || typeof decision.rationale !== "string" || decision.rationale.trim().length === 0 || decision.rationale.length > 4000 || !UUID_PATTERN.test(decision.actorId ?? "") || typeof decision.recordedAt !== "string" || !Number.isFinite(Date.parse(decision.recordedAt)) || !isUniqueUuidList(decision.evidenceFileVersionIds)) throw new Error("invalid-dispute-re-decision");
        reDecision = { supportedQuantity: decision.supportedQuantity, rationale: decision.rationale, actorId: decision.actorId, recordedAt: decision.recordedAt, evidenceFileVersionIds: decision.evidenceFileVersionIds };
      }
      return { disputeId: item.disputeId, claimId: item.claimId, claimLineId: item.claimLineId, ipcBusinessVersion: item.ipcBusinessVersion, originalClaimedQuantity: item.originalClaimedQuantity, qsQuantity: item.qsQuantity, qsReductionReason: item.qsReductionReason, contractorEvidenceFileVersionIds: item.contractorEvidenceFileVersionIds, qsEvidenceFileVersionIds: item.qsEvidenceFileVersionIds, reDecision, escalated: item.escalated };
    });
    return { status: "ready", options, items };
  } catch { return { status: "unavailable" }; }
}

export async function certifyPaymentIpcClaimAsRe(sessionHandle, dependencies, input) {
  if (
    !isRecord(input) ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.claimId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.expectedBusinessVersion) ||
    input.expectedBusinessVersion < 1 ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) ||
    input.expectedConcurrencyVersion < 1
  )
    return { status: "invalid" };
  const normalized = {
    contractId: input.contractId,
    claimId: input.claimId,
    commandId: input.commandId,
    expectedBusinessVersion: input.expectedBusinessVersion,
    expectedConcurrencyVersion: input.expectedConcurrencyVersion,
  };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcReCertification(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "blocked" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) ||
      data.state !== "re-certified" ||
      typeof data.certifiedQuantity !== "string" ||
      !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(data.certifiedQuantity) ||
      typeof data.clockStartedAt !== "string" ||
      !Number.isFinite(Date.parse(data.clockStartedAt))
    )
      return { status: "unavailable" };
    return {
      status: data.outcome === "historical-result" ? "replayed" : "certified",
      certification: { certifiedQuantity: data.certifiedQuantity, clockStartedAt: data.clockStartedAt },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function returnPaymentIpcClaimToQs(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.claimId ?? "") ||
      !UUID_PATTERN.test(input.commandId ?? "") || !Number.isSafeInteger(input.expectedBusinessVersion) || input.expectedBusinessVersion < 1 ||
      !Number.isSafeInteger(input.expectedConcurrencyVersion) || input.expectedConcurrencyVersion < 1 ||
      typeof input.comments !== "string" || input.comments.trim().length < 5 || input.comments.trim().length > 4000) return { status: "invalid" };
  const normalized = { ...input, comments: input.comments.trim() };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcReturnToQs(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "blocked" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const reference = parsePaymentRef(data?.reference, "ipc-re-return");
    const target = parsePaymentRef(data?.target, "ipc-version");
    if (!isRecord(data) || data.status !== "returned-to-qs" || !reference || !target ||
        !UUID_PATTERN.test(data.qsDecisionId ?? "") || data.comments !== normalized.comments ||
        typeof data.returnedAt !== "string" || !Number.isFinite(Date.parse(data.returnedAt))) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "returned", returnRecord: { reference, target, qsDecisionId: data.qsDecisionId, comments: data.comments, returnedAt: data.returnedAt } };
  } catch { return { status: "unavailable" }; }
}

export async function approvePaymentIpcClaimAsOwner(sessionHandle, dependencies, input) {
  if (
    !isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.claimId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") || !Number.isSafeInteger(input.expectedBusinessVersion) || input.expectedBusinessVersion < 1 ||
    !Number.isSafeInteger(input.expectedConcurrencyVersion) || input.expectedConcurrencyVersion < 1 ||
    (input.approvedPayableMinor !== undefined && (!Number.isSafeInteger(input.approvedPayableMinor) || input.approvedPayableMinor < 1 || input.approvedPayableMinor > 99999999999999)) ||
    (input.approvedPayableCurrency !== undefined && (typeof input.approvedPayableCurrency !== "string" || !/^[A-Z]{3}$/.test(input.approvedPayableCurrency))) ||
    (input.approvedPayableEvidenceFileVersionId !== undefined && !UUID_PATTERN.test(input.approvedPayableEvidenceFileVersionId ?? "")) ||
    ((input.approvedPayableMinor !== undefined) !== (input.approvedPayableCurrency !== undefined)) ||
    ((input.approvedPayableMinor !== undefined) !== (input.approvedPayableEvidenceFileVersionId !== undefined)) ||
    typeof input.retryKey !== "string" || !/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/.test(input.retryKey)
  ) return { status: "invalid" };
  const normalized = {
    contractId: input.contractId,
    claimId: input.claimId,
    commandId: input.commandId,
    expectedBusinessVersion: input.expectedBusinessVersion,
    expectedConcurrencyVersion: input.expectedConcurrencyVersion,
    retryKey: input.retryKey,
    ...(input.approvedPayableMinor === undefined ? {} : {
      approvedPayableMinor: input.approvedPayableMinor,
      approvedPayableCurrency: input.approvedPayableCurrency,
      approvedPayableEvidenceFileVersionId: input.approvedPayableEvidenceFileVersionId,
    }),
  };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcOwnerApproval(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "blocked" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) || !hasExactKeys(data, ["reference", "outcome", "status", "paymentStatus", "approvedPayableMinor", "approvedPayableCurrency", "paymentAvailability"]) ||
      !isRecord(data.reference) || !hasExactKeys(data.reference, ["resultId", "eventId"]) ||
      !UUID_PATTERN.test(data.reference.resultId ?? "") || !UUID_PATTERN.test(data.reference.eventId ?? "") ||
      !["committed", "historical-result"].includes(data.outcome) || data.status !== "OwnerApproved" || data.paymentStatus !== "Unpaid" ||
      !(data.approvedPayableMinor === null || (Number.isSafeInteger(data.approvedPayableMinor) && data.approvedPayableMinor > 0)) ||
      !(data.approvedPayableCurrency === null || (typeof data.approvedPayableCurrency === "string" && /^[A-Z]{3}$/.test(data.approvedPayableCurrency))) ||
      ((data.approvedPayableMinor === null) !== (data.approvedPayableCurrency === null)) ||
      !isRecord(data.paymentAvailability) ||
      (data.paymentAvailability.status === "Unavailable"
        ? !hasExactKeys(data.paymentAvailability, ["status", "missingSource"]) || typeof data.paymentAvailability.missingSource !== "string" || !data.paymentAvailability.missingSource
        : data.paymentAvailability.status !== "Available" || !hasExactKeys(data.paymentAvailability, ["status"])) ||
      ((input.approvedPayableMinor !== undefined) !== (data.paymentAvailability.status === "Available")) ||
      (input.approvedPayableMinor !== undefined && (data.approvedPayableMinor !== input.approvedPayableMinor || data.approvedPayableCurrency !== input.approvedPayableCurrency))
    ) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "instructed", instruction: data };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadIpcPaymentEvidence(sessionHandle, dependencies, input) {
  if (!isRecord(input) || ![input.contractId, input.ipcVersionId, input.commandId].every((value) => UUID_PATTERN.test(value ?? "")) ||
      ![input.businessVersion, input.expectedConcurrencyVersion].every((value) => Number.isSafeInteger(value) && value >= 1) ||
      !["approved-payable", "payment-transfer"].includes(input.kind) || !input.file || typeof input.file.arrayBuffer !== "function") return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestUploadIpcPaymentEvidence(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422 || result.response.status === 400) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.fileVersionId;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: result.response.status === 200 ? "replayed" : "uploaded", fileVersionId } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

export async function recordIpcPaymentInstallment(sessionHandle, dependencies, input) {
  if (!isRecord(input) || ![input.contractId, input.ipcVersionId, input.commandId, input.verifiedTransferId].every((value) => UUID_PATTERN.test(value ?? "")) ||
      ![input.businessVersion, input.expectedConcurrencyVersion].every((value) => Number.isSafeInteger(value) && value >= 1) ||
      !Number.isSafeInteger(input.amountMinor) || input.amountMinor < 1 || input.amountMinor > 99999999999999 ||
      typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency) ||
      typeof input.transferredAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(input.transferredAt) || !Number.isFinite(Date.parse(input.transferredAt)) ||
      typeof input.transferReference !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$/.test(input.transferReference) ||
      typeof input.retryKey !== "string" || !/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/.test(input.retryKey) ||
      !isUniqueUuidList(input.evidenceFileVersionIds, 10) || input.evidenceFileVersionIds.length < 1) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestRecordIpcPaymentInstallment(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const reference = parsePaymentRef(data?.reference, "ipc-payment-installment");
    if (!isRecord(data) || !reference || data.ipcVersionRef?.recordType !== "ipc-version" || data.ipcVersionRef.recordId !== input.ipcVersionId ||
        data.ipcVersionRef.businessVersion !== input.businessVersion || data.verifiedTransferId !== input.verifiedTransferId ||
        !UUID_PATTERN.test(data.eventId ?? "") || !["committed", "historical-result"].includes(data.outcome) ||
        !["PartiallyPaid", "Paid"].includes(data.paymentStatus) || data.approvedPayableMinor < input.amountMinor ||
        !Number.isSafeInteger(data.verifiedPaidMinor) || data.verifiedPaidMinor < input.amountMinor ||
        !Number.isSafeInteger(data.balanceDueMinor) || data.balanceDueMinor < 0 || data.verifiedPaidMinor + data.balanceDueMinor !== data.approvedPayableMinor ||
        data.currency !== input.currency || data.dueDate !== null) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "recorded", installment: data };
  } catch { return { status: "unavailable" }; }
}

export async function recordPaymentIpcOwnerDispute(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.claimId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
      !Number.isSafeInteger(input.expectedBusinessVersion) || input.expectedBusinessVersion < 1 || !Number.isSafeInteger(input.expectedConcurrencyVersion) || input.expectedConcurrencyVersion < 1 ||
      typeof input.reason !== "string" || input.reason.trim().length < 5 || input.reason.trim().length > 4000) return { status: "invalid" };
  const normalized = { contractId: input.contractId, claimId: input.claimId, commandId: input.commandId, expectedBusinessVersion: input.expectedBusinessVersion, expectedConcurrencyVersion: input.expectedConcurrencyVersion, reason: input.reason.trim() };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestPaymentIpcOwnerDispute(token, normalized));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !hasExactKeys(data, ["disputeId", "target", "qsDecisionId", "reCertificationId", "eventId", "status", "outcome"]) ||
        !UUID_PATTERN.test(data.disputeId ?? "") || !UUID_PATTERN.test(data.qsDecisionId ?? "") || !UUID_PATTERN.test(data.reCertificationId ?? "") || !UUID_PATTERN.test(data.eventId ?? "") ||
        !isRecord(data.target) || data.target.recordType !== "ipc-version" || data.target.recordId !== input.claimId || data.target.businessVersion !== input.expectedBusinessVersion ||
        data.status !== "awaiting-re-review" || !["committed", "historical-result"].includes(data.outcome)) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "disputed", dispute: data };
  } catch { return { status: "unavailable" }; }
}

export async function recordPaymentIpcOwnerDisputeReReview(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.disputeId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
      !Number.isSafeInteger(input.expectedBusinessVersion) || input.expectedBusinessVersion < 1 || !Number.isSafeInteger(input.expectedConcurrencyVersion) || input.expectedConcurrencyVersion < 1 ||
      typeof input.responseReason !== "string" || input.responseReason.trim().length < 5 || input.responseReason.trim().length > 4000) return { status: "invalid" };
  const normalized = { contractId: input.contractId, disputeId: input.disputeId, commandId: input.commandId, expectedBusinessVersion: input.expectedBusinessVersion, expectedConcurrencyVersion: input.expectedConcurrencyVersion, responseReason: input.responseReason.trim() };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestPaymentIpcOwnerDisputeReReview(token, normalized));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !hasExactKeys(data, ["responseId", "disputeId", "target", "qsDecisionId", "reCertificationId", "eventId", "status", "outcome"]) ||
        !UUID_PATTERN.test(data.responseId ?? "") || data.disputeId !== input.disputeId || !UUID_PATTERN.test(data.qsDecisionId ?? "") || !UUID_PATTERN.test(data.reCertificationId ?? "") || !UUID_PATTERN.test(data.eventId ?? "") ||
        !isRecord(data.target) || data.target.recordType !== "ipc-version" || !Number.isSafeInteger(data.target.businessVersion) ||
        data.status !== "re-reviewed" || !["committed", "historical-result"].includes(data.outcome)) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "reviewed", response: data };
  } catch { return { status: "unavailable" }; }
}

export async function loadPaymentIpcClaimOptions(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcClaimOptions(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = await result.response.json();
    if (!Array.isArray(data?.items)) return { status: "unavailable" };
    const items = [];
    for (const item of data.items) {
      if (!isRecord(item)) return { status: "unavailable" };
      const acceptedQuantityRef = parseSiteRef(item.acceptedQuantityRef, "accepted-quantity");
      const gradeDecisionRef = parseSiteRef(item.gradeDecisionRef, "inspection-grade");
      const inspectionRef = parseSiteRef(item.inspectionRef, "inspection-request");
      if (
        !acceptedQuantityRef ||
        !gradeDecisionRef ||
        !inspectionRef ||
        !UUID_PATTERN.test(item.workItemRef ?? "") ||
        typeof item.workItemCode !== "string" ||
        item.workItemCode.length > 128 ||
        !["A", "B"].includes(item.grade) ||
        ![item.acceptedQuantity, item.alreadyClaimedQuantity, item.remainingClaimableQuantity].every(
          (value) => typeof value === "string" && PAYMENT_DECIMAL_PATTERN.test(value),
        ) ||
        typeof item.unit !== "string" ||
        item.unit.length > 32 ||
        !Array.isArray(item.conditions) ||
        !parseSiteFileIds(item.evidenceFileVersionIds)
      )
        return { status: "unavailable" };
      const conditions = [];
      for (const condition of item.conditions) {
        if (
          !isRecord(condition) ||
          typeof condition.description !== "string" ||
          !condition.description.trim() ||
          !UUID_PATTERN.test(condition.responsibleCompanyId ?? "") ||
          condition.status !== "open"
        )
          return { status: "unavailable" };
        conditions.push({
          description: condition.description,
          responsibleCompanyId: condition.responsibleCompanyId,
          status: "open",
        });
      }
      if ((item.grade === "A" && conditions.length !== 0) || (item.grade === "B" && conditions.length === 0))
        return { status: "unavailable" };
      items.push({
        acceptedQuantityRef,
        gradeDecisionRef,
        inspectionRef,
        workItemRef: item.workItemRef,
        workItemCode: item.workItemCode,
        grade: item.grade,
        acceptedQuantity: item.acceptedQuantity,
        alreadyClaimedQuantity: item.alreadyClaimedQuantity,
        remainingClaimableQuantity: item.remainingClaimableQuantity,
        unit: item.unit,
        conditions,
        evidenceFileVersionIds: [...item.evidenceFileVersionIds],
      });
    }
    return { status: "ready", items };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadPaymentIpcClaimDrafts(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestPaymentIpcClaimDrafts(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = await result.response.json();
    if (!Array.isArray(data?.items)) return { status: "unavailable" };
    const items = [];
    for (const item of data.items) {
      if (!isRecord(item) || !hasExactKeys(item, ["draftId", "workItemId", "businessVersion", "state", "lines", "recordedAt"]) ||
          !UUID_PATTERN.test(item.draftId ?? "") || !UUID_PATTERN.test(item.workItemId ?? "") || !Number.isSafeInteger(item.businessVersion) || item.businessVersion < 1 ||
          !["active", "discarded"].includes(item.state) || typeof item.recordedAt !== "string" || Number.isNaN(Date.parse(item.recordedAt)) || !Array.isArray(item.lines)) return { status: "unavailable" };
      const lines = [];
      const lineIds = new Set();
      for (const line of item.lines) {
        if (!isRecord(line) || !hasExactKeys(line, ["acceptedQuantityId", "acceptedQuantityBusinessVersion", "claimedQuantity"]) ||
            !UUID_PATTERN.test(line.acceptedQuantityId ?? "") || lineIds.has(line.acceptedQuantityId) || !Number.isSafeInteger(line.acceptedQuantityBusinessVersion) || line.acceptedQuantityBusinessVersion < 1 ||
            typeof line.claimedQuantity !== "string" || !PAYMENT_DECIMAL_PATTERN.test(line.claimedQuantity)) return { status: "unavailable" };
        lineIds.add(line.acceptedQuantityId);
        lines.push({ acceptedQuantityId: line.acceptedQuantityId, acceptedQuantityBusinessVersion: line.acceptedQuantityBusinessVersion, claimedQuantity: line.claimedQuantity });
      }
      if ((item.state === "discarded" && lines.length !== 0) || (item.state === "active" && lines.length === 0)) return { status: "unavailable" };
      items.push({ draftId: item.draftId, workItemId: item.workItemId, businessVersion: item.businessVersion, state: item.state, lines, recordedAt: item.recordedAt });
    }
    return { status: "ready", items };
  } catch { return { status: "unavailable" }; }
}

export async function savePaymentIpcClaimDraft(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.workItemId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
      !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 || !Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 100) return { status: "invalid" };
  const seen = new Set();
  const lines = [];
  for (const line of input.lines) {
    if (!isRecord(line) || !hasExactKeys(line, ["acceptedQuantityId", "acceptedQuantityBusinessVersion", "claimedQuantity"]) || !UUID_PATTERN.test(line.acceptedQuantityId ?? "") || seen.has(line.acceptedQuantityId) ||
        !Number.isSafeInteger(line.acceptedQuantityBusinessVersion) || line.acceptedQuantityBusinessVersion < 1 || typeof line.claimedQuantity !== "string" || !/^\d{1,21}\.\d{9}$/.test(line.claimedQuantity)) return { status: "invalid" };
    seen.add(line.acceptedQuantityId);
    lines.push({ acceptedQuantityId: line.acceptedQuantityId, acceptedQuantityBusinessVersion: line.acceptedQuantityBusinessVersion, claimedQuantity: line.claimedQuantity });
  }
  const normalized = { contractId: input.contractId, workItemId: input.workItemId, commandId: input.commandId, expectedVersion: input.expectedVersion, lines };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestSavePaymentIpcClaimDraft(token, normalized));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    const payload = await result.response.clone().json().catch(() => null);
    if (payload?.error?.code === "CLAIM_QUANTITY_EXCEEDED") return { status: "quantity-exceeded" };
    if (payload?.error?.code === "IPC_LINES_MUST_SHARE_WORK_ITEM") return { status: "work-item-mismatch" };
    if (payload?.error?.code === "SITE_GRADE_NOT_CLAIMABLE") return { status: "grade-not-claimable" };
    return { status: "blocked" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !hasExactKeys(data, ["draftId", "workItemId", "businessVersion", "state", "lines", "recordedAt"]) ||
        !UUID_PATTERN.test(data.draftId ?? "") || data.workItemId !== input.workItemId || !Number.isSafeInteger(data.businessVersion) || data.businessVersion < 1 ||
        data.state !== "active" || !Array.isArray(data.lines) || data.lines.length !== lines.length || typeof data.recordedAt !== "string" || Number.isNaN(Date.parse(data.recordedAt))) return { status: "unavailable" };
    const expected = new Map(lines.map((line) => [line.acceptedQuantityId, line]));
    const returnedIds = new Set();
    for (const line of data.lines) {
      const saved = isRecord(line) && hasExactKeys(line, ["acceptedQuantityId", "acceptedQuantityBusinessVersion", "claimedQuantity"])
        ? expected.get(line.acceptedQuantityId)
        : undefined;
      if (!saved || returnedIds.has(line.acceptedQuantityId) || line.acceptedQuantityBusinessVersion !== saved.acceptedQuantityBusinessVersion || line.claimedQuantity !== saved.claimedQuantity) return { status: "unavailable" };
      returnedIds.add(line.acceptedQuantityId);
    }
    return { status: result.response.status === 200 ? "replayed" : "saved", draft: data };
  } catch { return { status: "unavailable" }; }
}

export async function discardPaymentIpcClaimDraft(sessionHandle, dependencies, input) {
  if (!isRecord(input) || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.workItemId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
      !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestDiscardPaymentIpcClaimDraft(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || !hasExactKeys(data, ["draftId", "workItemId", "businessVersion", "state", "lines", "recordedAt"]) ||
        !UUID_PATTERN.test(data.draftId ?? "") || data.workItemId !== input.workItemId || data.businessVersion !== input.expectedVersion + 1 ||
        data.state !== "discarded" || !Array.isArray(data.lines) || data.lines.length !== 0 || typeof data.recordedAt !== "string" || Number.isNaN(Date.parse(data.recordedAt))) return { status: "unavailable" };
    return { status: result.response.status === 200 ? "discarded" : "unavailable", draft: data };
  } catch { return { status: "unavailable" }; }
}

export async function submitPaymentIpcClaim(sessionHandle, dependencies, input) {
  const hasDraftRef = input?.draftId !== undefined || input?.draftBusinessVersion !== undefined;
  const hasRevisionRef = input?.revisesClaimId !== undefined || input?.expectedRevisionBusinessVersion !== undefined;
  if (
    !isRecord(input) ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    (hasDraftRef && (!UUID_PATTERN.test(input.draftId ?? "") || !Number.isSafeInteger(input.draftBusinessVersion) || input.draftBusinessVersion < 1)) ||
    (hasRevisionRef && (!UUID_PATTERN.test(input.revisesClaimId ?? "") || !Number.isSafeInteger(input.expectedRevisionBusinessVersion) || input.expectedRevisionBusinessVersion < 1)) ||
    !Array.isArray(input.lines) ||
    input.lines.length < 1 ||
    input.lines.length > 100
  )
    return { status: "invalid" };
  const lines = [];
  const seen = new Set();
  for (const line of input.lines) {
    if (
      !isRecord(line) ||
      !UUID_PATTERN.test(line.acceptedQuantityId ?? "") ||
      seen.has(line.acceptedQuantityId) ||
      !Number.isSafeInteger(line.acceptedQuantityBusinessVersion) ||
      line.acceptedQuantityBusinessVersion < 1 ||
      typeof line.claimedQuantity !== "string" ||
      !PAYMENT_DECIMAL_PATTERN.test(line.claimedQuantity)
    )
      return { status: "invalid" };
    seen.add(line.acceptedQuantityId);
    lines.push({
      acceptedQuantityId: line.acceptedQuantityId,
      acceptedQuantityBusinessVersion: line.acceptedQuantityBusinessVersion,
      claimedQuantity: line.claimedQuantity,
    });
  }
  const normalized = {
    contractId: input.contractId,
    commandId: input.commandId,
    ...(hasDraftRef ? { draftId: input.draftId, draftBusinessVersion: input.draftBusinessVersion } : {}),
    ...(hasRevisionRef ? { revisesClaimId: input.revisesClaimId, expectedRevisionBusinessVersion: input.expectedRevisionBusinessVersion } : {}),
    lines,
  };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcClaimSubmission(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) {
    return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  }
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    const payload = await result.response.clone().json().catch(() => null);
    const code = payload?.error?.code;
    if (code === "CLAIM_QUANTITY_EXCEEDED") return { status: "quantity-exceeded" };
    if (code === "IPC_LINES_MUST_SHARE_WORK_ITEM") return { status: "work-item-mismatch" };
    if (code === "SITE_GRADE_NOT_CLAIMABLE") return { status: "grade-not-claimable" };
    return { status: "blocked" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) ||
      data.state !== "submitted" ||
      !["committed", "historical-result"].includes(data.outcome) ||
      !Array.isArray(data.lines) ||
      data.lines.length !== lines.length
    )
      return { status: "unavailable" };
    const revisedFrom = data.revisedFrom === null ? null : parsePaymentRef(data.revisedFrom, "ipc-version");
    if ((hasRevisionRef && (!revisedFrom || revisedFrom.recordId !== input.revisesClaimId || revisedFrom.businessVersion !== input.expectedRevisionBusinessVersion)) ||
        (!hasRevisionRef && data.revisedFrom !== null)) return { status: "unavailable" };
    const submittedLines = new Map();
    for (const line of data.lines) {
      const acceptedQuantityRef = parseSiteRef(line?.acceptedQuantityRef, "accepted-quantity");
      if (
        !acceptedQuantityRef ||
        typeof line.claimedQuantity !== "string" ||
        !PAYMENT_DECIMAL_PATTERN.test(line.claimedQuantity)
      )
        return { status: "unavailable" };
      const sourceKey = `${acceptedQuantityRef.recordId}:${acceptedQuantityRef.businessVersion}`;
      if (submittedLines.has(sourceKey)) return { status: "unavailable" };
      submittedLines.set(sourceKey, line.claimedQuantity);
    }
    for (const line of lines) {
      const sourceKey = `${line.acceptedQuantityId}:${line.acceptedQuantityBusinessVersion}`;
      if (submittedLines.get(sourceKey) !== line.claimedQuantity) return { status: "unavailable" };
    }
    return { status: data.outcome === "historical-result" ? "replayed" : "submitted" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteNcrs(sessionHandle, dependencies, contractId, cursor = null) {
  if (!UUID_PATTERN.test(contractId ?? "") || (cursor !== null && (typeof cursor !== "string" || !cursor || cursor.length > 2048))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteNcrs(token, contractId, cursor),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 400) return { status: "invalid-cursor" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const payload = await result.response.json();
    if (!isRecord(payload) || !hasExactKeys(payload, ["data"]) || !isRecord(payload.data) ||
      !hasExactKeys(payload.data, ["items", "nextCursor"]) || !Array.isArray(payload.data.items) || payload.data.items.length > 50 ||
      (payload.data.nextCursor !== null && (typeof payload.data.nextCursor !== "string" || !payload.data.nextCursor || payload.data.nextCursor.length > 2048))) return { status: "unavailable" };
    const { items, nextCursor } = payload.data;
    const safeItems = [];
    for (const item of items) {
      const ref = item?.ref;
      if (
        !isRecord(item) ||
        !isRecord(ref) ||
        ref.recordType !== "ncr" ||
        !UUID_PATTERN.test(ref.recordId ?? "") ||
        !Number.isSafeInteger(ref.businessVersion) ||
        ref.businessVersion < 1 ||
        !UUID_PATTERN.test(item.contractId ?? "") ||
        typeof item.discipline !== "string" ||
        typeof item.location !== "string" ||
        typeof item.description !== "string" ||
        typeof item.correctiveAction !== "string" ||
        typeof item.severity !== "string" ||
        !["open", "closed"].includes(item.state) ||
        item.origin !== "manual" ||
        !UUID_PATTERN.test(item.responsibleCompanyId ?? "") ||
        !UUID_PATTERN.test(item.issuedByAccountId ?? "") ||
        typeof item.issuedAt !== "string" ||
        !Number.isSafeInteger(item.ageHours) ||
        item.ageHours < 0 ||
        typeof item.originalDeadlineAt !== "string" ||
        typeof item.deadlineAt !== "string" ||
        typeof item.canChangeDeadline !== "boolean" ||
        !Array.isArray(item.deadlineRevisions) ||
        item.deadlineRevisions.some((revision) => !isRecord(revision) || !isRecord(revision.ref) ||
          revision.ref.recordType !== "ncr-deadline-revision" || !UUID_PATTERN.test(revision.ref.recordId ?? "") ||
          !Number.isSafeInteger(revision.ref.businessVersion) || revision.ref.businessVersion < 2 ||
          typeof revision.previousDeadlineAt !== "string" || typeof revision.revisedDeadlineAt !== "string" ||
          typeof revision.reason !== "string" || !revision.reason.trim() ||
          !["owner-administrator", "owner-ceo", "owner-project-manager", "execution-resident-engineer"].includes(revision.authorityRole) ||
          !UUID_PATTERN.test(revision.decidedByAccountId ?? "") || typeof revision.decidedAt !== "string" ||
          Object.keys(revision).some((key) => !["ref", "previousDeadlineAt", "revisedDeadlineAt", "reason", "authorityRole", "decidedByAccountId", "decidedAt"].includes(key))) ||
        !Number.isSafeInteger(item.evidenceCount) ||
        item.evidenceCount < 1 ||
        !Array.isArray(item.evidence) ||
        item.evidence.length !== item.evidenceCount ||
        !item.evidence.every(
          (entry) =>
            isRecord(entry) &&
            ["ncr", "response", "decision"].includes(entry.kind) &&
            UUID_PATTERN.test(entry.fileVersionId ?? ""),
        )
      )
        return { status: "unavailable" };
      const latest = item.latestResponseRef;
      if (
        latest !== null &&
        (!isRecord(latest) ||
          latest.recordType !== "ncr-response" ||
          !UUID_PATTERN.test(latest.recordId ?? "") ||
          !Number.isSafeInteger(latest.businessVersion) ||
          latest.businessVersion < 1)
      )
        return { status: "unavailable" };
      safeItems.push({
        ref: { recordId: ref.recordId, businessVersion: ref.businessVersion },
        contractId: item.contractId,
        discipline: item.discipline,
        location: item.location,
        description: item.description,
        correctiveAction: item.correctiveAction,
        severity: item.severity,
        state: item.state,
        origin: item.origin,
        responsibleCompanyId: item.responsibleCompanyId,
        issuedByAccountId: item.issuedByAccountId,
        issuedAt: item.issuedAt,
        ageHours: item.ageHours,
        originalDeadlineAt: item.originalDeadlineAt,
        deadlineAt: item.deadlineAt,
        canChangeDeadline: item.canChangeDeadline,
        deadlineRevisions: item.deadlineRevisions.map((revision) => ({
          ref: { recordId: revision.ref.recordId, businessVersion: revision.ref.businessVersion },
          previousDeadlineAt: revision.previousDeadlineAt,
          revisedDeadlineAt: revision.revisedDeadlineAt,
          reason: revision.reason,
          authorityRole: revision.authorityRole,
          decidedByAccountId: revision.decidedByAccountId,
          decidedAt: revision.decidedAt,
        })),
        evidenceCount: item.evidenceCount,
        evidence: item.evidence.map((entry) => ({ kind: entry.kind, fileVersionId: entry.fileVersionId })),
        latestResponseRef:
          latest === null ? null : { recordId: latest.recordId, businessVersion: latest.businessVersion },
      });
    }
    return { status: "ready", items: safeItems, nextCursor };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteDailyProgressReports(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDailyReports(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = items.map((item) => {
      const ref = item?.ref;
      if (
        ref?.recordType !== "daily-report" ||
        !UUID_PATTERN.test(ref.recordId ?? "") ||
        !Number.isSafeInteger(ref.businessVersion) ||
        ref.businessVersion < 1 ||
        typeof item.reportDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(item.reportDate) ||
        item.state !== "issued" ||
        typeof item.submittedAt !== "string" ||
        Number.isNaN(Date.parse(item.submittedAt))
      )
        return null;
      return {
        ref: { recordType: "daily-report", recordId: ref.recordId, businessVersion: ref.businessVersion },
        reportDate: item.reportDate,
        state: "issued",
        submittedAt: item.submittedAt,
      };
    });
    return safeItems.every(Boolean) ? { status: "ready", items: safeItems } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadMyDailyProgressReportDrafts(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMyDailyReportDrafts(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = items.map((item) => {
      const ref = item?.ref;
      if (
        ref?.recordType !== "daily-report" ||
        !UUID_PATTERN.test(ref.recordId ?? "") ||
        !Number.isSafeInteger(ref.businessVersion) ||
        ref.businessVersion < 1 ||
        typeof item.reportDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(item.reportDate) ||
        item.state !== "draft" ||
        !UUID_PATTERN.test(item.projectId ?? "")
      ) return null;
      return {
        ref: { recordType: "daily-report", recordId: ref.recordId, businessVersion: ref.businessVersion },
        reportDate: item.reportDate,
        state: "draft",
        projectId: item.projectId,
      };
    });
    return safeItems.every(Boolean) ? { status: "ready", items: safeItems } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteNotifications(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteNotifications(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const inbox = parseSiteNotificationInbox((await result.response.json())?.data);
    return inbox ? { status: "ready", ...inbox } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function openSiteNotificationStream(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "inaccessible" };
  return requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteNotificationStream(token, contractId),
  );
}

export async function markSiteNotificationRead(sessionHandle, dependencies, contractId, notificationId) {
  if (![contractId, notificationId].every((value) => UUID_PATTERN.test(value ?? ""))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMarkSiteNotificationRead(token, contractId, notificationId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  return { status: "ready" };
}

export async function markAllSiteNotificationsRead(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMarkAllSiteNotificationsRead(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const count = (await result.response.json())?.data?.changedCount;
    return Number.isSafeInteger(count) && count >= 0
      ? { status: "ready", changedCount: count }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function updateSiteNotificationPreferences(sessionHandle, dependencies, contractId, mutedCategories) {
  if (
    !UUID_PATTERN.test(contractId ?? "") ||
    !Array.isArray(mutedCategories) ||
    new Set(mutedCategories).size !== mutedCategories.length ||
    !mutedCategories.every((category) => ["assigned", "returned", "approved", "overdue"].includes(category))
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUpdateSiteNotificationPreferences(token, contractId, mutedCategories),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const categories = (await result.response.json())?.data?.mutedCategories;
    return Array.isArray(categories) &&
      categories.every((category) => ["assigned", "returned", "approved", "overdue"].includes(category))
      ? { status: "ready", mutedCategories: categories }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteNcrEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.recordId ?? "") ||
    !["ncr", "response", "decision"].includes(input.kind) ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.arrayBuffer !== "function" ||
    (input.kind === "ncr" &&
      !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(input.discipline))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteNcrEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const id = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(id ?? "") ? { status: "uploaded", fileVersionId: id } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function raiseManualSiteNcr(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(input.discipline) ||
    !input.location?.trim() ||
    !input.description?.trim() ||
    !input.severity?.trim() ||
    !input.correctiveAction?.trim() ||
    typeof input.deadlineAt !== "string" ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    !input.evidenceFileVersionIds.length ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRaiseManualSiteNcr(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  return result.response.ok ? { status: "raised" } : { status: "unavailable" };
}

export async function respondToManualSiteNcr(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.responseId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.responseBusinessVersion) ||
    input.responseBusinessVersion < 1 ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !input.actionTaken?.trim() ||
    typeof input.completedAt !== "string" ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    !input.evidenceFileVersionIds.length ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRespondToManualSiteNcr(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    return (await result.response.json())?.data?.responseRef?.recordType === "ncr-response"
      ? { status: "responded" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadGradeDSiteNcrResponseEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.responseId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.responseBusinessVersion) ||
    input.responseBusinessVersion < 1 ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestGradeDSiteNcrResponseEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function respondToGradeDSiteNcr(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.responseId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.responseBusinessVersion) ||
    input.responseBusinessVersion < 1 ||
    !input.actionTaken?.trim() ||
    typeof input.completedAt !== "string" ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    input.evidenceFileVersionIds.length === 0 ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestRespondToGradeDSiteNcr(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    return (await result.response.json())?.data?.responseRef?.recordType === "ncr-response"
      ? { status: "responded" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function reviewGradeDSiteNcr(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.responseId ?? "") ||
    !UUID_PATTERN.test(input.decisionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.responseBusinessVersion) ||
    input.responseBusinessVersion < 1 ||
    !Number.isSafeInteger(input.decisionBusinessVersion) ||
    input.decisionBusinessVersion < 1 ||
    !["further-instructions", "closed"].includes(input.decision) ||
    !input.reason?.trim() ||
    (input.decision === "further-instructions" && !input.furtherInstructions?.trim()) ||
    (input.decision === "closed" &&
      (input.furtherInstructions !== null ||
        !isRecord(input.redoInspectionRef) ||
        !parseSiteRef(input.redoInspectionRef, "inspection-request")))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReviewGradeDSiteNcr(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    return (await result.response.json())?.data?.decisionRef?.recordType === "ncr-decision"
      ? { status: "reviewed" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function reviewManualSiteNcr(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.ncrId ?? "") ||
    !UUID_PATTERN.test(input.responseId ?? "") ||
    !UUID_PATTERN.test(input.decisionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Number.isSafeInteger(input.responseBusinessVersion) ||
    input.responseBusinessVersion < 1 ||
    !["closed", "further-instructions"].includes(input.decision) ||
    !input.reason?.trim() ||
    (input.decision === "closed" &&
      (!Array.isArray(input.evidenceFileVersionIds) || !input.evidenceFileVersionIds.length)) ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReviewManualSiteNcr(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    return (await result.response.json())?.data?.decisionRef?.recordType === "ncr-decision"
      ? { status: "reviewed" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function changeManualSiteNcrDeadline(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.ncrId ?? "") ||
      !UUID_PATTERN.test(input.revisionId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
      !Number.isSafeInteger(input.businessVersion) || input.businessVersion < 1 ||
      typeof input.deadlineAt !== "string" || !Number.isFinite(Date.parse(input.deadlineAt)) ||
      typeof input.reason !== "string" || !input.reason.trim()) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestChangeManualSiteNcrDeadline(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = (await result.response.json())?.data;
    return body?.deadlineRevisionRef?.recordType === "ncr-deadline-revision" &&
      body?.penaltyEffect === "unavailable-until-active-contract-rule"
      ? { status: result.response.status === 200 ? "replayed" : "changed", revisionId: body.deadlineRevisionRef.recordId }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteRfiResponseOptions(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiResponseOptions(token, contractId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = [];
    for (const item of items) {
      const ref = item?.designRevisionRef;
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.id ?? "") ||
        item.state !== "routed" ||
        !Number.isSafeInteger(item.businessVersion) ||
        item.businessVersion < 1 ||
        typeof item.subject !== "string" ||
        typeof item.question !== "string" ||
        !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(item.discipline) ||
        typeof item.canAnswer !== "boolean" ||
        !isRecord(ref) ||
        ref.recordType !== "design-drawing-revision" ||
        !UUID_PATTERN.test(ref.recordId ?? "") ||
        !Number.isSafeInteger(ref.businessVersion) ||
        ref.businessVersion < 1
      )
        return { status: "unavailable" };
      safeItems.push({
        id: item.id,
        state: item.state,
        businessVersion: item.businessVersion,
        subject: item.subject,
        question: item.question,
        discipline: item.discipline,
        canAnswer: item.canAnswer,
        designRevisionRef: { recordId: ref.recordId, businessVersion: ref.businessVersion },
      });
    }
    return { status: "ready", items: safeItems };
  } catch {
    return { status: "unavailable" };
  }
}

export async function answerSiteRfi(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.rfiId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.answerId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    typeof input.answer !== "string" ||
    !input.answer.trim() ||
    input.answer.length > 10000 ||
    typeof input.requiresReinspection !== "boolean" ||
    !Array.isArray(input.attachmentFileVersionIds) ||
    !input.attachmentFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.attachmentFileVersionIds).size !== input.attachmentFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiAnswer(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    return (await result.response.json())?.data?.state === "answered"
      ? { status: "answered" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteRfiAnswerAttachment(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.rfiId ?? "") ||
    !UUID_PATTERN.test(input.answerId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiAnswerAttachment(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function assignSiteRfi(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.rfiId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.assignedCustomerAccountId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiAssign(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const state = (await result.response.json())?.data?.state;
    return state === "routed" ? { status: "routed" } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteRfiQuestionAttachment(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.rfiId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiQuestionAttachment(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitSiteRfiQuestion(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.rfiId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !Number.isSafeInteger(input.drawingBusinessVersion) ||
    input.drawingBusinessVersion < 1 ||
    typeof input.subject !== "string" ||
    !input.subject.trim() ||
    typeof input.question !== "string" ||
    !input.question.trim() ||
    !Array.isArray(input.attachmentFileVersionIds) ||
    !input.attachmentFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.attachmentFileVersionIds).size !== input.attachmentFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteRfiSubmit(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !isRecord(data) ||
      data.state !== "submitted" ||
      !["committed", "historical-result"].includes(data.outcome) ||
      data.record_ref?.recordType !== "site-rfi" ||
      data.record_ref?.recordId !== input.rfiId ||
      data.record_ref?.businessVersion !== 1 ||
      typeof data.submittedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(data.submittedAt) ||
      !Number.isFinite(Date.parse(data.submittedAt))
    ) return { status: "unavailable" };
    return { status: "submitted" };
  } catch {
    return { status: "unavailable" };
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseSiteRef(value, recordType) {
  if (
    !isRecord(value) ||
    value.recordType !== recordType ||
    !UUID_PATTERN.test(value.recordId ?? "") ||
    !Number.isSafeInteger(value.businessVersion) ||
    value.businessVersion < 1
  )
    return null;
  return { recordId: value.recordId, businessVersion: value.businessVersion };
}

function parsePaymentRef(value, recordType) {
  if (
    !isRecord(value) ||
    value.recordType !== recordType ||
    !UUID_PATTERN.test(value.recordId ?? "") ||
    !Number.isSafeInteger(value.businessVersion) ||
    value.businessVersion < 1
  )
    return null;
  return { recordId: value.recordId, businessVersion: value.businessVersion };
}

function parseSiteFileIds(value) {
  return Array.isArray(value) && value.every((id) => typeof id === "string" && UUID_PATTERN.test(id)) ? value : null;
}

function parseOptionalSiteInspectionNumber(value) {
  if (value === undefined || value === null) return null;
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function parseSiteInspection(value) {
  if (!isRecord(value)) return null;
  const ref = parseSiteRef(value.ref, "inspection-request");
  const inspectionNumber = parseOptionalSiteInspectionNumber(value.inspectionNumber);
  const drawingRef = parseSiteRef(value.drawingRef, "shop-drawing");
  const linkedNcrRef = value.linkedNcrRef === undefined ? null : parseSiteRef(value.linkedNcrRef, "ncr");
  const linkedRfiAnswerRef =
    value.linkedRfiAnswerRef === undefined ? null : parseSiteRef(value.linkedRfiAnswerRef, "site-rfi-answer");
  const evidenceFileVersionIds = parseSiteFileIds(value.evidenceFileVersionIds);
  const isDateOnly = (date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(`${date}T00:00:00Z`))
    && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  let inspectionWindow = null;
  if (value.inspectionWindow !== undefined && value.inspectionWindow !== null) {
    if (!isRecord(value.inspectionWindow)
      || Object.keys(value.inspectionWindow).sort().join(",") !== "endDate,startDate"
      || !isDateOnly(value.inspectionWindow.startDate)
      || !isDateOnly(value.inspectionWindow.endDate)
      || value.inspectionWindow.endDate < value.inspectionWindow.startDate) return null;
    inspectionWindow = { startDate: value.inspectionWindow.startDate, endDate: value.inspectionWindow.endDate };
  }
  if (!Array.isArray(value.correctionHistory) || value.correctionHistory.length === 0) return null;
  const correctionHistory = value.correctionHistory.map((entry) => {
    if (!isRecord(entry)) return null;
    const entryRef = parseSiteRef(entry.ref, "inspection-request");
    const entryInspectionNumber = parseOptionalSiteInspectionNumber(entry.inspectionNumber);
    const predecessorRef =
      entry.predecessorRef === null ? null : parseSiteRef(entry.predecessorRef, "inspection-request");
    let gradeCDecision = null;
    if (entry.gradeCDecision !== null) {
      const gradeRef = isRecord(entry.gradeCDecision)
        ? parseSiteRef(entry.gradeCDecision.ref, "inspection-grade")
        : null;
      if (
        !isRecord(entry.gradeCDecision) ||
        !gradeRef ||
        typeof entry.gradeCDecision.reason !== "string" ||
        !parseSiteFileIds(entry.gradeCDecision.evidenceFileVersionIds) ||
        entry.gradeCDecision.evidenceFileVersionIds.length === 0 ||
        new Set(entry.gradeCDecision.evidenceFileVersionIds).size !== entry.gradeCDecision.evidenceFileVersionIds.length
      )
        return null;
      gradeCDecision = {
        ref: gradeRef,
        reason: entry.gradeCDecision.reason,
        evidenceFileVersionIds: entry.gradeCDecision.evidenceFileVersionIds,
      };
    }
    let gradeABOutcome = null;
    if (entry.gradeABOutcome !== null) {
      const gradeRef = isRecord(entry.gradeABOutcome)
        ? parseSiteRef(entry.gradeABOutcome.ref, "inspection-grade")
        : null;
      const quantityRef =
        isRecord(entry.gradeABOutcome) && isRecord(entry.gradeABOutcome.acceptedQuantity)
          ? parseSiteRef(entry.gradeABOutcome.acceptedQuantity.ref, "accepted-quantity")
          : null;
      const conditionDescription = entry.gradeABOutcome?.conditionDescription;
      const conditionStatus = entry.gradeABOutcome?.conditionStatus;
      if (
        !isRecord(entry.gradeABOutcome) ||
        !gradeRef ||
        !quantityRef ||
        !["A", "B"].includes(entry.gradeABOutcome.grade) ||
        !["accepted", "accepted-with-conditions"].includes(entry.gradeABOutcome.outcomeState) ||
        (conditionDescription !== null && typeof conditionDescription !== "string") ||
        (conditionStatus !== null && conditionStatus !== "open") ||
        !/^\d{1,21}(?:\.\d{1,9})?$/.test(entry.gradeABOutcome.acceptedQuantity.verifiedQuantity ?? "") ||
        typeof entry.gradeABOutcome.acceptedQuantity.unit !== "string"
      )
        return null;
      gradeABOutcome = {
        ref: gradeRef,
        grade: entry.gradeABOutcome.grade,
        outcomeState: entry.gradeABOutcome.outcomeState,
        conditionDescription,
        conditionStatus,
        acceptedQuantity: {
          ref: quantityRef,
          verifiedQuantity: entry.gradeABOutcome.acceptedQuantity.verifiedQuantity,
          unit: entry.gradeABOutcome.acceptedQuantity.unit,
        },
      };
    }
    let gradeDDecision = null;
    if (entry.gradeDDecision !== null) {
      const gradeRef = isRecord(entry.gradeDDecision)
        ? parseSiteRef(entry.gradeDDecision.ref, "inspection-grade")
        : null;
      const linkedNcrRef = isRecord(entry.gradeDDecision)
        ? parseSiteRef(entry.gradeDDecision.linkedNcrRef, "ncr")
        : null;
      const evidenceFileVersionIds = isRecord(entry.gradeDDecision)
        ? parseSiteFileIds(entry.gradeDDecision.evidenceFileVersionIds)
        : null;
      if (
        !isRecord(entry.gradeDDecision) ||
        !gradeRef ||
        !linkedNcrRef ||
        typeof entry.gradeDDecision.reason !== "string" ||
        entry.gradeDDecision.reason.trim() === "" ||
        !evidenceFileVersionIds ||
        evidenceFileVersionIds.length === 0 ||
        new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
      )
        return null;
      gradeDDecision = { ref: gradeRef, reason: entry.gradeDDecision.reason, evidenceFileVersionIds, linkedNcrRef };
    }
    if (
      !entryRef ||
      entryInspectionNumber === undefined ||
      (entry.predecessorRef !== null && !predecessorRef) ||
      !["submitted", "claimed", "accepted", "correction-required", "rejected"].includes(entry.state) ||
      [gradeCDecision, gradeABOutcome, gradeDDecision].filter((grade) => grade !== null).length > 1
    )
      return null;
    return {
      ref: entryRef,
      inspectionNumber: entryInspectionNumber,
      predecessorRef,
      state: entry.state,
      gradeCDecision,
      gradeABOutcome,
      gradeDDecision,
    };
  });
  if (
    correctionHistory.some((entry) => entry === null) ||
    correctionHistory[0].predecessorRef !== null ||
    correctionHistory.some(
      (entry, index) =>
        index > 0 &&
        (entry.predecessorRef?.recordId !== correctionHistory[index - 1].ref.recordId ||
          entry.predecessorRef?.businessVersion !== correctionHistory[index - 1].ref.businessVersion ||
          correctionHistory[index - 1].gradeCDecision === null),
    ) ||
    new Set(correctionHistory.map((entry) => entry.ref.recordId)).size !== correctionHistory.length
  )
    return null;
  if (
    !ref ||
    inspectionNumber === undefined ||
    !drawingRef ||
    (value.linkedNcrRef !== undefined && !linkedNcrRef) ||
    (value.linkedRfiAnswerRef !== undefined && !linkedRfiAnswerRef) ||
    !evidenceFileVersionIds ||
    !isRecord(value.scope) ||
    !UUID_PATTERN.test(value.scope.projectId ?? "") ||
    !UUID_PATTERN.test(value.scope.contractId ?? "") ||
    !UUID_PATTERN.test(value.workItemId ?? "") ||
    !["submitted", "claimed", "accepted", "correction-required", "rejected"].includes(value.state) ||
    ["locationGrid", "activity", "inspectionType", "discipline"].some(
      (key) => typeof value[key] !== "string" || value[key].trim() === "",
    )
  )
    return null;
  const submittedAt =
    typeof value.submittedAt === "string" && Number.isFinite(Date.parse(value.submittedAt)) ? value.submittedAt : null;
  const dueAt =
    value.dueAt === null || (typeof value.dueAt === "string" && Number.isFinite(Date.parse(value.dueAt)))
      ? value.dueAt
      : undefined;
  const parseDeadline = (key) => {
    const deadline = value[key];
    if (deadline === undefined) return dueAt;
    if (deadline === null || (typeof deadline === "string" && Number.isFinite(Date.parse(deadline)))) return deadline;
    return undefined;
  };
  const originalDueAt = parseDeadline("originalDueAt");
  const adjustedDueAt = parseDeadline("adjustedDueAt");
  if (submittedAt === null || dueAt === undefined || originalDueAt === undefined || adjustedDueAt === undefined)
    return null;
  const result = {
    ref,
    inspectionNumber,
    scope: { projectId: value.scope.projectId, contractId: value.scope.contractId },
    workItemId: value.workItemId,
    locationGrid: value.locationGrid,
    inspectionWindow,
    activity: value.activity,
    inspectionType: value.inspectionType,
    discipline: value.discipline,
    state: value.state,
    submittedAt,
    dueAt,
    originalDueAt,
    adjustedDueAt,
    drawingRef,
    evidenceFileVersionIds,
    correctionHistory,
  };
  if (value.coordinationInstructions !== undefined) {
    if (!Array.isArray(value.coordinationInstructions)) return null;
    const coordinationInstructions = value.coordinationInstructions.map((entry) => {
      if (!isRecord(entry) || Object.keys(entry).sort().join(",") !== "decisionType,instruction,recordedAt,sequencePosition"
        || !["sequence", "joint-inspection", "release-condition"].includes(entry.decisionType)
        || typeof entry.instruction !== "string" || entry.instruction.trim() === "" || entry.instruction.length > 2000
        || (entry.sequencePosition !== null && entry.sequencePosition !== undefined
          && (!Number.isSafeInteger(entry.sequencePosition) || entry.sequencePosition < 1))
        || (entry.decisionType === "sequence" && !Number.isSafeInteger(entry.sequencePosition))
        || (entry.decisionType !== "sequence" && entry.sequencePosition !== null)
        || typeof entry.recordedAt !== "string" || !Number.isFinite(Date.parse(entry.recordedAt))) return null;
      return {
        decisionType: entry.decisionType,
        instruction: entry.instruction,
        sequencePosition: entry.sequencePosition ?? null,
        recordedAt: entry.recordedAt,
      };
    });
    if (coordinationInstructions.some((entry) => entry === null)) return null;
    result.coordinationInstructions = coordinationInstructions;
  }
  if (linkedNcrRef) result.linkedNcrRef = linkedNcrRef;
  if (linkedRfiAnswerRef) result.linkedRfiAnswerRef = linkedRfiAnswerRef;
  if (value.claim !== undefined) {
    if (
      !isRecord(value.claim) ||
      typeof value.claim.claimedAt !== "string" ||
      !Number.isFinite(Date.parse(value.claim.claimedAt)) ||
      !Number.isSafeInteger(value.claim.recordVersion)
    )
      return null;
    result.claim = { claimedAt: value.claim.claimedAt, recordVersion: value.claim.recordVersion };
  }
  if (value.quantityLimit !== undefined) {
    if (
      !isRecord(value.quantityLimit) ||
      typeof value.quantityLimit.contractedQuantity !== "string" ||
      typeof value.quantityLimit.previouslyAcceptedQuantity !== "string" ||
      typeof value.quantityLimit.remainingQuantity !== "string" ||
      typeof value.quantityLimit.unit !== "string" ||
      !/^\d{1,21}(?:\.\d{1,9})?$/.test(value.quantityLimit.contractedQuantity) ||
      !/^\d{1,21}(?:\.\d{1,9})?$/.test(value.quantityLimit.previouslyAcceptedQuantity) ||
      !/^\d{1,21}(?:\.\d{1,9})?$/.test(value.quantityLimit.remainingQuantity)
    )
      return null;
    result.quantityLimit = {
      contractedQuantity: value.quantityLimit.contractedQuantity,
      previouslyAcceptedQuantity: value.quantityLimit.previouslyAcceptedQuantity,
      remainingQuantity: value.quantityLimit.remainingQuantity,
      unit: value.quantityLimit.unit,
    };
  }
  if (value.gradeOutcome !== undefined) {
    const gradeRef = isRecord(value.gradeOutcome) ? parseSiteRef(value.gradeOutcome.ref, "inspection-grade") : null;
    const quantityRef =
      isRecord(value.gradeOutcome) && isRecord(value.gradeOutcome.acceptedQuantity)
        ? parseSiteRef(value.gradeOutcome.acceptedQuantity.ref, "accepted-quantity")
        : null;
    const conditionDescription = value.gradeOutcome?.conditionDescription;
    const conditionStatus = value.gradeOutcome?.conditionStatus;
    if (
      !isRecord(value.gradeOutcome) ||
      !gradeRef ||
      !quantityRef ||
      !["A", "B"].includes(value.gradeOutcome.grade) ||
      !["accepted", "accepted-with-conditions"].includes(value.gradeOutcome.outcomeState) ||
      (conditionDescription !== null && typeof conditionDescription !== "string") ||
      (conditionStatus !== null && conditionStatus !== "open") ||
      !/^\d{1,21}(?:\.\d{1,9})?$/.test(value.gradeOutcome.acceptedQuantity.verifiedQuantity ?? "") ||
      typeof value.gradeOutcome.acceptedQuantity.unit !== "string"
    )
      return null;
    result.gradeOutcome = {
      ref: gradeRef,
      grade: value.gradeOutcome.grade,
      outcomeState: value.gradeOutcome.outcomeState,
      conditionDescription,
      conditionStatus,
      acceptedQuantity: {
        ref: quantityRef,
        verifiedQuantity: value.gradeOutcome.acceptedQuantity.verifiedQuantity,
        unit: value.gradeOutcome.acceptedQuantity.unit,
      },
    };
  }
  for (const key of ["decision", "ncr"]) {
    if (value[key] === undefined) continue;
    if (
      !isRecord(value[key]) ||
      typeof value[key].reason !== "string" ||
      value[key].reason.trim() === "" ||
      !parseSiteFileIds(value[key].photoFileVersionIds)
    )
      return null;
    result[key] = { reason: value[key].reason, photoFileVersionIds: value[key].photoFileVersionIds };
    if (key === "ncr") {
      const ncrRef = parseSiteRef(value[key].ref, "ncr");
      if (!ncrRef || typeof value[key].canRespond !== "boolean") return null;
      const responseEvidenceFileVersionIds = parseSiteFileIds(value[key].responseEvidenceFileVersionIds);
      if (!responseEvidenceFileVersionIds) return null;
      const responseRef = value[key].responseRef === null ? null : parseSiteRef(value[key].responseRef, "ncr-response");
      if (value[key].responseRef !== null && !responseRef) return null;
      const canReview = typeof value[key].canReview === "boolean";
      const canClose = typeof value[key].canClose === "boolean";
      const ncrState = value[key].state;
      const redoInspectionRef =
        value[key].redoInspectionRef === null ? null : parseSiteRef(value[key].redoInspectionRef, "inspection-request");
      const acceptedQuantityRef =
        value[key].acceptedQuantityRef === null
          ? null
          : parseSiteRef(value[key].acceptedQuantityRef, "accepted-quantity");
      const nextResponseBusinessVersion = value[key].nextResponseBusinessVersion;
      const latestDecision = value[key].latestDecision;
      const responseHistory = Array.isArray(value[key].responseHistory) ? value[key].responseHistory : null;
      const decisionHistory = Array.isArray(value[key].decisionHistory) ? value[key].decisionHistory : null;
      if (
        !canReview ||
        !canClose ||
        responseHistory === null ||
        decisionHistory === null ||
        !["open", "closed"].includes(ncrState) ||
        (value[key].redoInspectionRef !== null && !redoInspectionRef) ||
        (value[key].acceptedQuantityRef !== null && !acceptedQuantityRef) ||
        (nextResponseBusinessVersion !== null &&
          (!Number.isSafeInteger(nextResponseBusinessVersion) || nextResponseBusinessVersion < 1))
      )
        return null;
      let parsedLatestDecision = null;
      if (latestDecision !== null) {
        const decisionRef = isRecord(latestDecision) ? parseSiteRef(latestDecision.ref, "ncr-decision") : null;
        const decisionResponseRef = isRecord(latestDecision)
          ? parseSiteRef(latestDecision.responseRef, "ncr-response")
          : null;
        if (
          !isRecord(latestDecision) ||
          !decisionRef ||
          !decisionResponseRef ||
          !["further-instructions", "closed"].includes(latestDecision.decision) ||
          typeof latestDecision.reason !== "string" ||
          !(typeof latestDecision.furtherInstructions === "string" || latestDecision.furtherInstructions === null)
        )
          return null;
        parsedLatestDecision = {
          ref: decisionRef,
          responseRef: decisionResponseRef,
          decision: latestDecision.decision,
          reason: latestDecision.reason,
          furtherInstructions: latestDecision.furtherInstructions,
          redoInspectionRef:
            latestDecision.redoInspectionRef === null
              ? null
              : parseSiteRef(latestDecision.redoInspectionRef, "inspection-request"),
        };
        if (latestDecision.redoInspectionRef !== null && !parsedLatestDecision.redoInspectionRef) return null;
      }
      const parsedResponseHistory = [];
      const responseRefs = new Map();
      let previousResponseVersion = 0;
      for (const entry of responseHistory) {
        const responseHistoryRef = isRecord(entry) ? parseSiteRef(entry.ref, "ncr-response") : null;
        const evidenceFileVersionIds = isRecord(entry) ? parseSiteFileIds(entry.evidenceFileVersionIds) : null;
        if (
          !isRecord(entry) ||
          !responseHistoryRef ||
          responseHistoryRef.businessVersion <= previousResponseVersion ||
          typeof entry.actionTaken !== "string" ||
          entry.actionTaken.trim() === "" ||
          typeof entry.completedAt !== "string" ||
          !Number.isFinite(Date.parse(entry.completedAt)) ||
          typeof entry.submittedAt !== "string" ||
          !Number.isFinite(Date.parse(entry.submittedAt)) ||
          !evidenceFileVersionIds ||
          new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
        )
          return null;
        const parsed = {
          ref: responseHistoryRef,
          actionTaken: entry.actionTaken,
          completedAt: entry.completedAt,
          submittedAt: entry.submittedAt,
          evidenceFileVersionIds,
        };
        parsedResponseHistory.push(parsed);
        responseRefs.set(responseHistoryRef.recordId, responseHistoryRef);
        previousResponseVersion = responseHistoryRef.businessVersion;
      }
      if (
        (responseRef === null) !== (parsedResponseHistory.length === 0) ||
        (responseRef !== null &&
          (parsedResponseHistory.at(-1).ref.recordId !== responseRef.recordId ||
            parsedResponseHistory.at(-1).ref.businessVersion !== responseRef.businessVersion))
      )
        return null;
      const parsedDecisionHistory = [];
      let previousDecisionVersion = 0;
      for (const entry of decisionHistory) {
        const decisionRef = isRecord(entry) ? parseSiteRef(entry.ref, "ncr-decision") : null;
        const decisionResponseRef = isRecord(entry) ? parseSiteRef(entry.responseRef, "ncr-response") : null;
        const evidenceFileVersionIds = isRecord(entry) ? parseSiteFileIds(entry.evidenceFileVersionIds) : null;
        const redoRef =
          entry?.redoInspectionRef === null ? null : parseSiteRef(entry?.redoInspectionRef, "inspection-request");
        if (
          !isRecord(entry) ||
          !decisionRef ||
          decisionRef.businessVersion <= previousDecisionVersion ||
          !decisionResponseRef ||
          responseRefs.get(decisionResponseRef.recordId)?.businessVersion !== decisionResponseRef.businessVersion ||
          !["further-instructions", "closed"].includes(entry.decision) ||
          typeof entry.reason !== "string" ||
          entry.reason.trim() === "" ||
          !(typeof entry.furtherInstructions === "string" || entry.furtherInstructions === null) ||
          typeof entry.decidedAt !== "string" ||
          !Number.isFinite(Date.parse(entry.decidedAt)) ||
          !evidenceFileVersionIds ||
          (entry.redoInspectionRef !== null && !redoRef)
        )
          return null;
        parsedDecisionHistory.push({
          ref: decisionRef,
          responseRef: decisionResponseRef,
          decision: entry.decision,
          reason: entry.reason,
          furtherInstructions: entry.furtherInstructions,
          decidedAt: entry.decidedAt,
          evidenceFileVersionIds,
          redoInspectionRef: redoRef,
        });
        previousDecisionVersion = decisionRef.businessVersion;
      }
      if (
        (parsedLatestDecision === null) !== (parsedDecisionHistory.length === 0) ||
        (parsedLatestDecision !== null &&
          (parsedDecisionHistory.at(-1).ref.recordId !== parsedLatestDecision.ref.recordId ||
            parsedDecisionHistory.at(-1).ref.businessVersion !== parsedLatestDecision.ref.businessVersion))
      )
        return null;
      result.ncr = {
        ...result.ncr,
        ref: ncrRef,
        canRespond: value[key].canRespond,
        responseRef,
        responseEvidenceFileVersionIds,
        canReview,
        canClose,
        state: ncrState,
        redoInspectionRef,
        acceptedQuantityRef,
        nextResponseBusinessVersion,
        latestDecision: parsedLatestDecision,
        responseHistory: parsedResponseHistory,
        decisionHistory: parsedDecisionHistory,
      };
    }
  }
  if (value.correctionFollowUp !== undefined) {
    const ref = isRecord(value.correctionFollowUp)
      ? parseSiteRef(value.correctionFollowUp.ref, "inspection-request")
      : null;
    if (
      !isRecord(value.correctionFollowUp) ||
      !ref ||
      typeof value.correctionFollowUp.state !== "string" ||
      typeof value.correctionFollowUp.canResubmit !== "boolean" ||
      !parseSiteFileIds(value.correctionFollowUp.evidenceFileVersionIds)
    )
      return null;
    result.correctionFollowUp = {
      ref,
      state: value.correctionFollowUp.state,
      canResubmit: value.correctionFollowUp.canResubmit,
      evidenceFileVersionIds: value.correctionFollowUp.evidenceFileVersionIds,
    };
  }
  return result;
}

export async function loadSiteInspection(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteInspection(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const body = await result.response.json();
    const data = parseSiteInspection(body?.data);
    const serverTime = body?.meta?.data_as_of;
    const validServerTime = typeof serverTime === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(serverTime) &&
      Number.isFinite(Date.parse(serverTime));
    return data?.ref.recordId === input.inspectionId &&
      data.correctionHistory.at(-1)?.ref.recordId === input.inspectionId &&
      data.correctionHistory.at(-1)?.ref.businessVersion === data.ref.businessVersion &&
      data.scope.projectId === input.projectId &&
      data.scope.contractId === input.contractId
      ? { status: "ready", inspection: data, ...(validServerTime ? { serverTime } : {}) }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSiteGradeDisputeContext(value) {
  if (!isRecord(value)) return null;
  const ref = parseSiteRef(value.ref, "inspection-request");
  const decision = isRecord(value.decision) ? value.decision : null;
  const decisionRef = decision ? parseSiteRef(decision.ref, "inspection-grade") : null;
  const disputeRef = value.disputeRef === null ? null : parseSiteRef(value.disputeRef, "grade-dispute");
  const allowedActions = value.allowedActions;
  const dependentInspections = value.dependentInspections;
  const evidenceFileVersionIds = parseSiteFileIds(value.evidenceFileVersionIds);
  if (
    !ref ||
    !decision ||
    !decisionRef ||
    (value.disputeRef !== null && !disputeRef) ||
    !isRecord(allowedActions) ||
    !["submit", "review", "escalate", "decide", "release"].every((key) => typeof allowedActions[key] === "boolean") ||
    !Array.isArray(dependentInspections) ||
    !isRecord(value.scope) ||
    !UUID_PATTERN.test(value.scope.projectId ?? "") ||
    !UUID_PATTERN.test(value.scope.contractId ?? "") ||
    typeof value.discipline !== "string" ||
    !value.discipline.trim() ||
    typeof value.state !== "string" ||
    !value.state.trim() ||
    !["C", "D"].includes(decision.grade) ||
    typeof decision.reason !== "string" ||
    !decision.reason.trim() ||
    !evidenceFileVersionIds ||
    new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
  )
    return null;
  const safeDependentInspections = [];
  for (const child of dependentInspections) {
    if (!isRecord(child) || typeof child.state !== "string" || !child.state.trim()) return null;
    const childRef = parseSiteRef(child.ref, "inspection-request");
    if (!childRef) return null;
    safeDependentInspections.push({ ref: childRef, state: child.state });
  }
  return {
    ref,
    scope: { projectId: value.scope.projectId, contractId: value.scope.contractId },
    disputeRef,
    allowedActions: {
      submit: allowedActions.submit,
      review: allowedActions.review,
      escalate: allowedActions.escalate,
      decide: allowedActions.decide,
      release: allowedActions.release,
    },
    dependentInspections: safeDependentInspections,
    discipline: value.discipline,
    state: value.state,
    decision: { ref: decisionRef, grade: decision.grade, reason: decision.reason },
    evidenceFileVersionIds,
  };
}

export async function loadSiteGradeDisputeContext(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteGradeDisputeContext(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const context = parseSiteGradeDisputeContext((await result.response.json())?.data);
    return context?.ref.recordId === input.inspectionId &&
      context.scope.projectId === input.projectId &&
      context.scope.contractId === input.contractId
      ? { status: "ready", context }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSiteGradeDisputeReceiptHistory(value) {
  if (!isRecord(value)) return null;
  const inspectionRef = parseSiteRef(value.inspectionRef, "inspection-request");
  if (
    !inspectionRef ||
    !isRecord(value.scope) ||
    !UUID_PATTERN.test(value.scope.projectId ?? "") ||
    !UUID_PATTERN.test(value.scope.contractId ?? "") ||
    !Array.isArray(value.items) ||
    value.items.length > 50
  )
    return null;
  const ids = new Set();
  const items = [];
  for (const item of value.items) {
    if (!isRecord(item)) return null;
    const ref = parseSiteRef(item.ref, "grade-dispute");
    const originalDecisionRef = parseSiteRef(item.originalDecisionRef, "inspection-grade");
    if (
      !ref ||
      !originalDecisionRef ||
      ref.businessVersion !== 1 ||
      originalDecisionRef.businessVersion !== 1 ||
      ids.has(ref.recordId) ||
      item.status !== "submitted" ||
      !["C", "D"].includes(item.originalGrade) ||
      typeof item.submittedAt !== "string" ||
      !Number.isFinite(Date.parse(item.submittedAt))
    )
      return null;
    ids.add(ref.recordId);
    items.push({
      ref,
      status: "submitted",
      submittedAt: item.submittedAt,
      originalGrade: item.originalGrade,
      originalDecisionRef,
    });
  }
  return {
    inspectionRef,
    scope: { projectId: value.scope.projectId, contractId: value.scope.contractId },
    items,
  };
}

export async function loadSiteGradeDisputeReceipts(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteGradeDisputeReceipts(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const history = parseSiteGradeDisputeReceiptHistory((await result.response.json())?.data);
    return history?.inspectionRef.recordId === input.inspectionId &&
      history.scope.projectId === input.projectId &&
      history.scope.contractId === input.contractId
      ? { status: "ready", history }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteGradeDisputeActionHistory(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.disputeId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestHistory(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const value = (await result.response.json())?.data;
    if (!isRecord(value) || !Array.isArray(value.items) || value.items.length > 100) return { status: "unavailable" };
    const disputeRef = parseSiteRef(value.disputeRef, "grade-dispute");
    const inspectionRef = parseSiteRef(value.inspectionRef, "inspection-request");
    const originalDecisionRef = parseSiteRef(value.originalDecisionRef, "inspection-grade");
    const operativeDecisionType = isRecord(value.operativeDecisionRef) ? value.operativeDecisionRef.recordType : null;
    const operativeDecisionRef = ["inspection-grade", "site-grade-dispute-action"].includes(operativeDecisionType)
      ? parseSiteRef(value.operativeDecisionRef, operativeDecisionType)
      : null;
    if (
      !disputeRef ||
      disputeRef.recordId !== input.disputeId ||
      !inspectionRef ||
      !originalDecisionRef ||
      !operativeDecisionRef ||
      !["C", "D"].includes(value.originalGrade)
    )
      return { status: "unavailable" };
    const items = [];
    for (const item of value.items) {
      if (!isRecord(item)) return { status: "unavailable" };
      const ref = parseSiteRef(item.ref, "site-grade-dispute-action");
      const sourceRef = isRecord(item.sourceRef) ? parseSiteRef(item.sourceRef, item.sourceRef.recordType) : null;
      const priorActionRef =
        item.priorActionRef === null ? null : parseSiteRef(item.priorActionRef, "site-grade-dispute-action");
      const dependentInspectionRef =
        item.dependentInspectionRef === null ? null : parseSiteRef(item.dependentInspectionRef, "inspection-request");
      if (
        !ref ||
        !sourceRef ||
        (item.priorActionRef !== null && !priorActionRef) ||
        (item.dependentInspectionRef !== null && !dependentInspectionRef) ||
        !["decision", "escalate", "release"].includes(item.action) ||
        !Number.isSafeInteger(item.sequence) ||
        item.sequence < 1 ||
        typeof item.reason !== "string" ||
        typeof item.recordedAt !== "string" ||
        !Number.isFinite(Date.parse(item.recordedAt)) ||
        !Array.isArray(item.evidenceRefs) ||
        !item.evidenceRefs.every((ref) => isRecord(ref) && UUID_PATTERN.test(ref.fileVersionId ?? ""))
      )
        return { status: "unavailable" };
      items.push({
        ref,
        action: item.action,
        decisionLevel: item.decisionLevel,
        outcome: item.outcome,
        sequence: item.sequence,
        isFinal: item.isFinal === true,
        sourceRef,
        priorActionRef,
        dependentInspectionRef,
        reason: item.reason,
        evidenceRefs: item.evidenceRefs,
        recordedAt: item.recordedAt,
      });
    }
    const overturnedFinal = [...items].reverse().find((item) => item.action === "decision" && item.isFinal && item.outcome === "overturned");
    const expectedOperativeDecision = overturnedFinal
      ? { recordType: "site-grade-dispute-action", ...overturnedFinal.ref }
      : { recordType: "inspection-grade", ...originalDecisionRef };
    if (
      operativeDecisionType !== expectedOperativeDecision.recordType ||
      operativeDecisionRef.recordId !== expectedOperativeDecision.recordId ||
      operativeDecisionRef.businessVersion !== expectedOperativeDecision.businessVersion
    )
      return { status: "unavailable" };
    return {
      status: "ready",
      history: {
        disputeRef,
        inspectionRef,
        originalGrade: value.originalGrade,
        originalDecisionRef,
        operativeDecisionRef: { recordType: operativeDecisionType, ...operativeDecisionRef },
        items,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function recordSiteGradeDisputeAction(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.disputeId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !["review", "escalate", "decide", "release"].includes(input.action) ||
    !isRecord(input.payload)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestAction(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    return { status: "saved", result: (await result.response.json())?.data ?? null };
  } catch {
    return { status: "unavailable" };
  }
}

export async function disputeSiteInspectionGrade(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !isRecord(input.target) ||
    input.target.recordType !== "inspection-request" ||
    input.target.recordId !== input.inspectionId ||
    !Number.isSafeInteger(input.target.businessVersion) ||
    input.target.businessVersion < 1 ||
    !isRecord(input.originalDecisionRef) ||
    input.originalDecisionRef.recordType !== "inspection-grade" ||
    !UUID_PATTERN.test(input.originalDecisionRef.recordId ?? "") ||
    !Number.isSafeInteger(input.originalDecisionRef.businessVersion) ||
    input.originalDecisionRef.businessVersion < 1 ||
    typeof input.reason !== "string" ||
    !input.reason.trim() ||
    input.reason.length > 10000 ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    input.evidenceFileVersionIds.length === 0 ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.evidenceFileVersionIds).size !== input.evidenceFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteGradeDispute(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  return result.response.ok ? { status: "submitted" } : { status: "unavailable" };
}

export async function claimSiteInspection(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "")
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteClaim(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  return { status: "claimed" };
}

export async function reassignSiteInspection(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.targetAccountId ?? "") ||
    !Number.isSafeInteger(input.recordVersion) ||
    input.recordVersion < 1
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteReassign(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  return result.response.ok ? { status: "reassigned" } : { status: "unavailable" };
}

export async function submitSiteInspection(sessionHandle, dependencies, input) {
  const isDateOnly = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const validInspectionWindow = input?.inspectionWindow === undefined || (
    isRecord(input.inspectionWindow)
    && Object.keys(input.inspectionWindow).sort().join(",") === "endDate,startDate"
    && isDateOnly(input.inspectionWindow.startDate)
    && isDateOnly(input.inspectionWindow.endDate)
    && input.inspectionWindow.endDate >= input.inspectionWindow.startDate
  );
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.workItemId ?? "") ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    input.evidenceFileVersionIds.length === 0 ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.evidenceFileVersionIds).size !== input.evidenceFileVersionIds.length ||
    !Number.isSafeInteger(input.drawingBusinessVersion) ||
    !["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"].includes(input.discipline) ||
    !["standard", "complex"].includes(input.inspectionType) ||
    !validInspectionWindow ||
    typeof input.locationGrid !== "string" ||
    !input.locationGrid.trim() ||
    typeof input.activity !== "string" ||
    !input.activity.trim() ||
    (input.ncrRef !== undefined &&
      (!isRecord(input.ncrRef) ||
        !UUID_PATTERN.test(input.ncrRef.id ?? "") ||
        !Number.isSafeInteger(input.ncrRef.businessVersion) ||
        input.ncrRef.businessVersion < 1)) ||
    (input.rfiAnswerRef !== undefined &&
      (!isRecord(input.rfiAnswerRef) ||
        !UUID_PATTERN.test(input.rfiAnswerRef.id ?? "") ||
        !Number.isSafeInteger(input.rfiAnswerRef.businessVersion) ||
        input.rfiAnswerRef.businessVersion < 1))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteSubmit(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || data.record_ref?.recordId !== input.inspectionId) return { status: "unavailable" };
    if (!Number.isSafeInteger(data.inspection_number) || data.inspection_number < 1) return { status: "unavailable" };
    return { status: "submitted", inspectionNumber: data.inspection_number };
  } catch {
    return { status: "unavailable" };
  }
}

export async function gradeSiteInspection(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    !["A", "B", "C", "D"].includes(input.grade) ||
    (input.grade !== "A" && (typeof input.reason !== "string" || !input.reason.trim())) ||
    (input.grade === "A" && input.reason !== undefined && typeof input.reason !== "string") ||
    (["A", "B"].includes(input.grade) &&
      (typeof input.verifiedQuantity !== "string" ||
        !/^\d{1,21}(?:\.\d{1,9})?$/.test(input.verifiedQuantity) ||
        Number(input.verifiedQuantity) <= 0)) ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !Number.isSafeInteger(input.drawingBusinessVersion) ||
    !Array.isArray(input.inspectionPhotoFileVersionIds) ||
    !input.inspectionPhotoFileVersionIds.every((id) => UUID_PATTERN.test(id))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteGrade(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400) return { status: "invalid" };
  return result.response.ok ? { status: "committed" } : { status: "unavailable" };
}

export async function resubmitSiteCorrection(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !Array.isArray(input.evidenceFileVersionIds) ||
    input.evidenceFileVersionIds.length === 0 ||
    !input.evidenceFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.evidenceFileVersionIds).size !== input.evidenceFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteCorrectionResubmission(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400) return { status: "invalid" };
  return result.response.ok ? { status: "committed" } : { status: "unavailable" };
}

export async function uploadSiteInspectionPhoto(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteInspectionPhoto(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteCorrectionEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteCorrectionEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteInspectionEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.inspectionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.workItemId ?? "") ||
    !UUID_PATTERN.test(input.drawingId ?? "") ||
    !Number.isSafeInteger(input.drawingBusinessVersion) ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteInspectionEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function submitDailyProgressReport(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.reportId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.reportDate ?? "") ||
    typeof input.weather !== "string" ||
    (input.labourCount !== null && !Number.isSafeInteger(input.labourCount)) ||
    !["equipment", "completedActivities", "ongoingActivities", "issues", "delays", "photoFileVersionIds"].every((key) =>
      Array.isArray(input[key]),
    ) ||
    !input.photoFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.photoFileVersionIds).size !== input.photoFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDailyReportSubmit(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      return { status: "incomplete", missing: (await result.response.json())?.error?.missing ?? [] };
    } catch {
      return { status: "incomplete", missing: [] };
    }
  }
  if (result.response.status === 400) return { status: "invalid" };
  return result.response.ok ? { status: "committed" } : { status: "unavailable" };
}

export async function reviseDailyProgressReport(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.sourceReportId ?? "") ||
    !UUID_PATTERN.test(input.reportId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.reportDate ?? "") ||
    typeof input.weather !== "string" ||
    !Number.isSafeInteger(input.labourCount) ||
    typeof input.correctionReason !== "string" ||
    !input.correctionReason.trim() ||
    !["equipment", "completedActivities", "ongoingActivities", "issues", "delays", "photoFileVersionIds"].every((key) =>
      Array.isArray(input[key]),
    ) ||
    !input.photoFileVersionIds.every((id) => UUID_PATTERN.test(id)) ||
    new Set(input.photoFileVersionIds).size !== input.photoFileVersionIds.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDailyReportRevision(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const recordRef = (await result.response.json())?.data?.record_ref;
    return UUID_PATTERN.test(recordRef?.recordId ?? "") && Number.isSafeInteger(recordRef?.businessVersion)
      ? { status: "committed", recordRef: { recordId: recordRef.recordId, businessVersion: recordRef.businessVersion } }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadDailyProgressReportPhoto(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.reportId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.businessVersion) ||
    input.businessVersion < 1 ||
    !input.file ||
    typeof input.file.name !== "string" ||
    !input.file.name.trim() ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDailyReportPhoto(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.file_version_id;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: "uploaded", fileVersionId } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadDailyProgressReport(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.projectId ?? "") ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.reportId ?? "")
  )
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDailyReport(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const report = (await result.response.json())?.data;
    return report?.ref?.recordId === input.reportId &&
      report?.scope?.projectId === input.projectId &&
      report?.scope?.contractId === input.contractId
      ? { status: "ready", report }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function issueSiteMeetingMinutes(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.meetingMinutesRef ||
    !UUID_PATTERN.test(input.meetingMinutesRef.recordId ?? "") ||
    !Array.isArray(input.attendeeAccountIds) ||
    !Array.isArray(input.decisions) ||
    !Array.isArray(input.actions) ||
    !Array.isArray(input.issuedFileVersionIds) ||
    !Array.isArray(input.requiredSignatureAccountIds)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIssueSiteMeetingMinutes(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.ref?.recordId === input.meetingMinutesRef.recordId
      ? { status: result.response.status === 200 ? "replayed" : "committed", data }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function issueSiteMeetingFollowUp(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.supersedesMinutesRef?.recordId ?? "") ||
    !UUID_PATTERN.test(input.meetingMinutesRef?.recordId ?? "") ||
    !Array.isArray(input.actions)
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestIssueSiteMeetingFollowUp(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.ref?.recordId === input.meetingMinutesRef.recordId
      ? { status: result.response.status === 200 ? "replayed" : "committed", data }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function completeSiteMeetingAction(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !UUID_PATTERN.test(input.meetingMinutesId ?? "") ||
    !UUID_PATTERN.test(input.actionId ?? "") ||
    !Array.isArray(input.completionEvidenceFileVersionIds) ||
    input.completionEvidenceFileVersionIds.length === 0 ||
    !input.completionEvidenceFileVersionIds.every((id) => UUID_PATTERN.test(id))
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCompleteSiteMeetingAction(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return data?.ref?.recordId === input.actionId
      ? { status: result.response.status === 200 ? "replayed" : "committed", data }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadSiteMeetingActionEvidence(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.meetingMinutesId ?? "") ||
    !UUID_PATTERN.test(input.actionId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUploadSiteMeetingActionEvidence(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 400 || result.response.status === 422) return { status: "invalid" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.fileVersionId;
    return UUID_PATTERN.test(fileVersionId ?? "")
      ? { status: result.response.status === 200 ? "replayed" : "uploaded", fileVersionId }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function uploadPaymentIpcQuantityEvidence(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.targetId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") || !["qs", "re"].includes(input.kind) || (input.kind === "qs" && !UUID_PATTERN.test(input.lineId ?? "")) || !input.file || typeof input.file.arrayBuffer !== "function") return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestUploadPaymentIpcQuantityEvidence(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: await companySubscriptionRequired(result.response) ? "subscription-required" : "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const fileVersionId = (await result.response.json())?.data?.fileVersionId;
    return UUID_PATTERN.test(fileVersionId ?? "") ? { status: result.response.status === 200 ? "replayed" : "uploaded", fileVersionId } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

export async function downloadSiteMeetingActionEvidence(
  sessionHandle,
  dependencies,
  contractId,
  meetingMinutesId,
  actionId,
  fileVersionId,
) {
  if (![contractId, meetingMinutesId, actionId, fileVersionId].every((value) => UUID_PATTERN.test(value ?? "")))
    return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteMeetingActionEvidence(token, contractId, meetingMinutesId, actionId, fileVersionId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (
    !result.response.ok ||
    result.response.headers.get("content-type") !== "application/octet-stream" ||
    !disposition?.startsWith("attachment;") ||
    /[\r\n]/.test(disposition) ||
    !/private/i.test(cache) ||
    !/no-store/i.test(cache) ||
    result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
    !result.response.body
  )
    return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

export async function loadSiteMeetingMinutes(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.meetingMinutesId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteMeetingMinutes(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const item = (await result.response.json())?.data?.item;
    return item?.ref?.recordId === input.meetingMinutesId ? { status: "ready", item } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

function safeSiteMeetingMinutesHistoryItem(value, contractId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value;
  const ref = item.ref;
  const supersedes = item.supersedesMinutesRef;
  const openActions = item.openActions;
  const validRef = (candidate) =>
    candidate &&
    typeof candidate === "object" &&
    !Array.isArray(candidate) &&
    candidate.recordType === "site-meeting-minutes" &&
    UUID_PATTERN.test(candidate.recordId ?? "") &&
    Number.isSafeInteger(candidate.businessVersion) &&
    candidate.businessVersion > 0;
  if (
    !validRef(ref) ||
    item.contractId !== contractId ||
    typeof item.meetingType !== "string" ||
    !item.meetingType.trim() ||
    typeof item.meetingDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.meetingDate) ||
    typeof item.issuedAt !== "string" ||
    Number.isNaN(Date.parse(item.issuedAt)) ||
    !Array.isArray(openActions) ||
    !openActions.every(
      (action) =>
        action &&
        typeof action === "object" &&
        !Array.isArray(action) &&
        action.ref?.recordType === "site-meeting-action" &&
        UUID_PATTERN.test(action.ref.recordId ?? "") &&
        Number.isSafeInteger(action.ref.businessVersion) &&
        action.ref.businessVersion > 0 &&
        typeof action.title === "string" &&
        action.title.trim() &&
        UUID_PATTERN.test(action.ownerAccountId ?? "") &&
        typeof action.dueDate === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(action.dueDate) &&
        action.state === "open",
    ) ||
    (supersedes !== null && !validRef(supersedes))
  )
    return null;
  return {
    ref: { recordType: ref.recordType, recordId: ref.recordId, businessVersion: ref.businessVersion },
    contractId: item.contractId,
    meetingType: item.meetingType,
    meetingDate: item.meetingDate,
    issuedAt: item.issuedAt,
    openActions: openActions.map((action) => ({
      ref: {
        recordType: "site-meeting-action",
        recordId: action.ref.recordId,
        businessVersion: action.ref.businessVersion,
      },
      title: action.title,
      ownerAccountId: action.ownerAccountId,
      dueDate: action.dueDate,
      state: "open",
    })),
    supersedesMinutesRef:
      supersedes === null
        ? null
        : {
            recordType: supersedes.recordType,
            recordId: supersedes.recordId,
            businessVersion: supersedes.businessVersion,
          },
  };
}

export async function loadSiteMeetingMinutesHistory(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.contractId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteMeetingMinutesHistory(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403 || result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = items.map((item) => safeSiteMeetingMinutesHistoryItem(item, input.contractId));
    return safeItems.every(Boolean) ? { status: "ready", items: safeItems } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>, refreshTokens:(token:string)=>Promise<object|null>, rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>, requestSignContractSiteHandover:(accessToken:string,input:{contractId:string,handoverId:string,commandId:string,expectedHandoverVersion:number})=>Promise<Response>, now?:()=>number}} dependencies
 * @param {{contractId:string,handoverId:string,commandId:string,expectedHandoverVersion:number}} input
 */
export async function signContractSiteHandover(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.handoverId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.expectedHandoverVersion) ||
    input.expectedHandoverVersion < 1
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSignContractSiteHandover(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    try {
      const error = (await result.response.clone().json())?.error;
      if (error?.code === "HANDOVER_ATTACHMENT_REQUIRED") return { status: "attachment-required" };
    } catch {
      return { status: "blocked" };
    }
    return { status: "blocked" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const allowedRoles = ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"];
    // The API sends the reference with snake_case keys; older fixtures use camelCase. Accept both.
    const ref = data?.ref ?? {};
    const refType = ref.recordType ?? ref.record_type;
    const refId = ref.recordId ?? ref.record_id;
    const refVersion = ref.businessVersion ?? ref.business_version;
    if (
      !data ||
      !UUID_PATTERN.test(data.result_id ?? "") ||
      refType !== "site-handover" ||
      refId !== input.handoverId ||
      refVersion !== input.expectedHandoverVersion ||
      !Array.isArray(data.missing_roles) ||
      data.missing_roles.some((role) => !allowedRoles.includes(role)) ||
      !["Locked", "Available"].includes(data.site_activation) ||
      !["PendingApproval", "BaselineLocked"].includes(data.programme_status)
    )
      return { status: "unavailable" };
    return {
      status: "signed",
      siteActivation: data.site_activation,
      missingRoles: data.missing_roles,
      programmeStatus: data.programme_status,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestReviseContractSiteHandover:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{contractId:string,handoverId:string,commandId:string,expectedContractRecordVersion:number,contractBusinessVersion:number,expectedHandoverVersion:number,inspectionDate:string,effectiveDate:string,siteConditions:string,constraints:string,observations:string}} input
 */
export async function reviseContractSiteHandover(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.handoverId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !Number.isSafeInteger(input.expectedContractRecordVersion) ||
    input.expectedContractRecordVersion < 1 ||
    !Number.isSafeInteger(input.contractBusinessVersion) ||
    input.contractBusinessVersion < 1 ||
    !Number.isSafeInteger(input.expectedHandoverVersion) ||
    input.expectedHandoverVersion < 1 ||
    typeof input.inspectionDate !== "string" ||
    !Number.isFinite(Date.parse(input.inspectionDate)) ||
    typeof input.effectiveDate !== "string" ||
    !Number.isFinite(Date.parse(input.effectiveDate)) ||
    Date.parse(input.inspectionDate) > Date.parse(input.effectiveDate) ||
    ![input.siteConditions, input.constraints, input.observations].every(
      (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 10000,
    )
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestReviseContractSiteHandover(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const requiredRoles = ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"];
    if (
      !data ||
      !UUID_PATTERN.test(data.result_id ?? "") ||
      data.ref?.record_type !== "site-handover" ||
      data.ref.record_id !== input.handoverId ||
      data.ref.business_version !== input.expectedHandoverVersion + 1 ||
      data.state !== "pending" ||
      !Array.isArray(data.missing_roles) ||
      requiredRoles.some((role) => !data.missing_roles.includes(role)) ||
      data.missing_roles.some((role) => !requiredRoles.includes(role)) ||
      data.site_activation !== "Locked" ||
      !["PendingApproval", "BaselineLocked"].includes(data.programme_status)
    )
      return { status: "unavailable" };
    return {
      status: "revised",
      businessVersion: data.ref.business_version,
      missingRoles: data.missing_roles,
      siteActivation: data.site_activation,
      programmeStatus: data.programme_status,
    };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestUploadContractSiteHandoverAttachment:(accessToken:string,input:{contractId:string,handoverId:string,commandId:string,file:File})=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{contractId:string,handoverId:string,commandId:string,file:File}} input
 */
export async function uploadContractSiteHandoverAttachment(sessionHandle, dependencies, input) {
  if (
    !input ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.handoverId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
    !input.file ||
    typeof input.file.name !== "string" ||
    input.file.name.trim() === "" ||
    typeof input.file.arrayBuffer !== "function"
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestUploadContractSiteHandoverAttachment(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (
      !data ||
      !UUID_PATTERN.test(data.file_version_id ?? "") ||
      typeof data.filename !== "string" ||
      data.filename.trim() === "" ||
      typeof data.media_type !== "string" ||
      data.media_type.trim() === "" ||
      !UUID_PATTERN.test(data.project_id ?? "") ||
      typeof data.server_recorded_at !== "string" ||
      !Number.isFinite(Date.parse(data.server_recorded_at))
    )
      return { status: "unavailable" };
    return {
      status: "uploaded",
      attachment: {
        fileVersionId: data.file_version_id,
        filename: data.filename,
        mediaType: data.media_type,
        serverRecordedAt: data.server_recorded_at,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractProgramme:(accessToken:string,contractId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function loadContractProgrammeWorkspace(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractProgramme(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!data || data.contract_id !== contractId || !Number.isSafeInteger(data.contract_business_version) || !Number.isSafeInteger(data.contract_record_version) || !data.capabilities || !["can_submit", "can_review", "can_override_date", "can_report"].every((key) => typeof data.capabilities[key] === "boolean") || !Array.isArray(data.revisions) || !Array.isArray(data.reviews) || !Array.isArray(data.weekly_reports)) return { status: "unavailable" };
    return { status: "ready", workspace: data };
  } catch { return { status: "unavailable" }; }
}

function completionTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function parseCompletionApproval(value, certificateId, certificateVersion) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || !UUID_PATTERN.test(value.id ?? "") ||
    value.certificate_id !== certificateId || value.certificate_version !== certificateVersion ||
    !UUID_PATTERN.test(value.actor_customer_account_id ?? "") || value.role_reference !== "owner-ceo" ||
    !completionTimestamp(value.approved_at)) return undefined;
  return value;
}

function parseCompletionCertificate(value) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || !UUID_PATTERN.test(value.certificate_id ?? "") ||
    !Number.isSafeInteger(value.certificate_version) || value.certificate_version < 1 ||
    !Number.isSafeInteger(value.contract_record_version) || value.contract_record_version < 1 ||
    typeof value.effective_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.effective_date) ||
    !Array.isArray(value.outstanding_items) || value.outstanding_items.length > 100 ||
    value.outstanding_items.some((item) => typeof item !== "string" || item.trim() === "" || item.length > 2000) ||
    !isUniqueUuidList(value.evidence_file_version_ids, 30) ||
    !UUID_PATTERN.test(value.issued_by_customer_account_id ?? "") ||
    typeof value.issuer_role_reference !== "string" || value.issuer_role_reference.length === 0 ||
    !completionTimestamp(value.issued_at) || typeof value.effective !== "boolean" ||
    !(value.defects_liability_end_date === null || (typeof value.defects_liability_end_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.defects_liability_end_date)))) return undefined;
  const approval = parseCompletionApproval(value.owner_ceo_approval, value.certificate_id, value.certificate_version);
  if (approval === undefined || value.effective !== (approval !== null && value.defects_liability_end_date !== null)) return undefined;
  return { ...value, owner_ceo_approval: approval };
}

function parseContractCompletionDefect(value, contractId) {
  if (!value || typeof value !== "object" || !UUID_PATTERN.test(value.defect_id ?? "") ||
    value.contract_id !== contractId || !UUID_PATTERN.test(value.certificate_id ?? "") ||
    !Number.isSafeInteger(value.certificate_version) || value.certificate_version < 1 ||
    typeof value.description !== "string" || value.description.trim() === "" ||
    typeof value.responsible_party_reference !== "string" || value.responsible_party_reference.length === 0 ||
    !isUniqueUuidList(value.evidence_file_version_ids, 30) ||
    !UUID_PATTERN.test(value.reported_by_customer_account_id ?? "") || !completionTimestamp(value.reported_at) ||
    !["open", "closed"].includes(value.status) || typeof value.can_record_correction !== "boolean" ||
    !Array.isArray(value.corrections) || value.corrections.length > 200 ||
    !Array.isArray(value.closure_decisions) || value.closure_decisions.length > 200) return null;
  const corrections = value.corrections.map((item) => {
    if (!item || typeof item !== "object" || !UUID_PATTERN.test(item.correction_id ?? "") ||
      typeof item.correction !== "string" || item.correction.trim() === "" ||
      !isUniqueUuidList(item.evidence_file_version_ids, 30) ||
      !UUID_PATTERN.test(item.actor_customer_account_id ?? "") || !completionTimestamp(item.recorded_at)) return null;
    return item;
  });
  const decisions = value.closure_decisions.map((item) => {
    if (!item || typeof item !== "object" || !UUID_PATTERN.test(item.decision_id ?? "") ||
      !["accept", "reject"].includes(item.decision) || typeof item.reason !== "string" || item.reason.trim() === "" ||
      !UUID_PATTERN.test(item.actor_customer_account_id ?? "") || typeof item.role_reference !== "string" ||
      item.role_reference.length === 0 || !completionTimestamp(item.decided_at)) return null;
    return item;
  });
  if (corrections.some((item) => item === null) || decisions.some((item) => item === null)) return null;
  return { ...value, corrections, closure_decisions: decisions };
}

function parseContractCompletionWorkspace(body, contractId) {
  const data = body?.data;
  const meta = body?.meta;
  const capabilityNames = ["can_configure", "can_issue_certificate", "can_countersign", "can_report_defect", "can_record_correction", "can_decide_closure"];
  if (!data || typeof data !== "object" || data.contract_id !== contractId ||
    !UUID_PATTERN.test(data.project_id ?? "") || !data.versions || typeof data.versions !== "object" ||
    !Number.isSafeInteger(data.versions.contract_business_version) || data.versions.contract_business_version < 1 ||
    !Number.isSafeInteger(data.versions.contract_record_version) || data.versions.contract_record_version < 1 ||
    !(data.versions.certificate_version === null || (Number.isSafeInteger(data.versions.certificate_version) && data.versions.certificate_version >= 1)) ||
    !data.capabilities || !capabilityNames.every((key) => typeof data.capabilities[key] === "boolean") ||
    !(data.configuration === null || (data.configuration && typeof data.configuration === "object" &&
      (data.configuration.defects_liability_duration_days === null || (Number.isSafeInteger(data.configuration.defects_liability_duration_days) && data.configuration.defects_liability_duration_days > 0)) &&
      (data.configuration.defect_closure_authority_role_id === null || typeof data.configuration.defect_closure_authority_role_id === "string") &&
      Number.isSafeInteger(data.configuration.record_version) && data.configuration.record_version >= 1)) ||
    !Array.isArray(data.defects) || data.defects.length > 500 || !meta || !UUID_PATTERN.test(meta.correlation_id ?? "") || !completionTimestamp(meta.data_as_of)) return null;
  const certificate = parseCompletionCertificate(data.certificate);
  if (certificate === undefined || (certificate && data.versions.certificate_version !== certificate.certificate_version)) return null;
  const defects = data.defects.map((item) => parseContractCompletionDefect(item, contractId));
  if (defects.some((item) => item === null) || new Set(defects.map((item) => item.defect_id)).size !== defects.length) return null;
  return { ...data, certificate, defects, meta };
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractCompletionWorkspace:(accessToken:string,contractId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function loadContractCompletionWorkspace(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractCompletionWorkspace(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workspace = parseContractCompletionWorkspace(await result.response.json(), contractId);
    return workspace ? { status: "ready", workspace } : { status: "unavailable" };
  } catch { return { status: "unavailable" }; }
}

const contractCompletionCommandFields = {
  configure: ["expected_configuration_record_version", "defects_liability_duration_days", "defect_closure_authority_role_id"],
  issue: ["expected_contract_record_version", "effective_date", "outstanding_items", "evidence_file_version_ids"],
  countersign: ["certificate_version"],
  report: ["certificate_id", "certificate_version", "description", "responsible_party_reference", "evidence_file_version_ids"],
  correct: ["correction", "evidence_file_version_ids"],
  close: ["decision", "reason"],
};

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractCompletionCommand:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{contractId:string,commandId:string,action:"configure"|"issue"|"countersign"|"report"|"correct"|"close",resourceId?:string,body:Record<string,unknown>}} input
 */
export async function submitContractCompletionCommand(sessionHandle, dependencies, input) {
  if (!input || !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") || !Object.hasOwn(contractCompletionCommandFields, input.action) || !input.body || typeof input.body !== "object" || Array.isArray(input.body)) return { status: "invalid" };
  const fields = contractCompletionCommandFields[input.action];
  if (Object.keys(input.body).length !== fields.length || Object.keys(input.body).some((key) => !fields.includes(key))) return { status: "invalid" };
  if (["countersign", "correct", "close"].includes(input.action) && !UUID_PATTERN.test(input.resourceId ?? "")) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractCompletionCommand(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try { return { status: result.response.status === 200 ? "replayed" : "created", data: (await result.response.json())?.data ?? null }; }
  catch { return { status: "unavailable" }; }
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractProgrammeSource:(accessToken:string,contractId:string,programmeId:string,version:number,fileVersionId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function downloadContractProgrammeSource(sessionHandle, dependencies, contractId, programmeId, version, fileVersionId) {
  if (![contractId, programmeId, fileVersionId].every((id) => typeof id === "string" && UUID_PATTERN.test(id)) || !Number.isSafeInteger(version) || version < 1) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractProgrammeSource(token, contractId, programmeId, version, fileVersionId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" || !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) || !/no-store/i.test(cache) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractCompletionEvidence:(accessToken:string,contractId:string,fileVersionId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function downloadContractCompletionEvidence(sessionHandle, dependencies, contractId, fileVersionId) {
  if (![contractId, fileVersionId].every((id) => typeof id === "string" && UUID_PATTERN.test(id))) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractCompletionEvidence(token, contractId, fileVersionId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" || !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) || !/no-store/i.test(cache) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractTerms:(accessToken:string,contractId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function downloadContractTerms(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractTerms(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 503) return { status: "unavailable" };
  const disposition = result.response.headers.get("content-disposition");
  const cache = result.response.headers.get("cache-control") ?? "";
  if (!result.response.ok || result.response.headers.get("content-type") !== "application/octet-stream" || !disposition?.startsWith("attachment;") || /[\r\n]/.test(disposition) || !/private/i.test(cache) || !/no-store/i.test(cache) || result.response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" || !result.response.body) return { status: "unavailable" };
  return { status: "ready", response: result.response };
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestContractProgrammeCommand:(accessToken:string,input:object)=>Promise<Response>,now?:()=>number}} dependencies
 * @param {object} input
 */
export async function submitContractProgrammeCommand(sessionHandle, dependencies, input) {
  if (!input || typeof input !== "object" || !UUID_PATTERN.test(input.contractId ?? "") || typeof input.commandId !== "string" || input.commandId.length < 3 || input.commandId.length > 128) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestContractProgrammeCommand(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    // Owner request 20 Dec 2026: pass the API's reason code on so the page can say why, e.g. the completion-date rule.
    const code = await result.response.json().then((body) => body?.error?.code, () => undefined);
    return typeof code === "string" && /^[A-Z_]{3,60}$/.test(code) ? { status: "invalid", code } : { status: "invalid" };
  }
  if (!result.response.ok) return { status: "unavailable" };
  try { return { status: "saved", data: (await result.response.json())?.data ?? null }; }
  catch { return { status: "unavailable" }; }
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<object|null>,refreshTokens:(token:string)=>Promise<object|null>,rotateSession:(handle:string,expected:string,tokens:object)=>Promise<boolean>,requestVariationOrderHistory:(accessToken:string,contractId:string)=>Promise<Response>,now?:()=>number}} dependencies
 */
export async function loadVariationOrderHistory(sessionHandle, dependencies, contractId) {
  if (typeof contractId !== "string" || !UUID_PATTERN.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestVariationOrderHistory(token, contractId));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || data.contractId !== contractId || !UUID_PATTERN.test(data.projectId ?? "") ||
        data.paymentEligibility !== "unavailable-work-start-source-not-configured" || !Array.isArray(data.workItems) || !Array.isArray(data.items)) return { status: "unavailable" };
    const workItems = [];
    const seenWorkItems = new Set();
    for (const workItem of data.workItems) {
      if (!isRecord(workItem) || !UUID_PATTERN.test(workItem.id ?? "") || seenWorkItems.has(workItem.id) ||
          typeof workItem.itemCode !== "string" || workItem.itemCode.trim() === "" ||
          typeof workItem.description !== "string") return { status: "unavailable" };
      seenWorkItems.add(workItem.id);
      workItems.push({ id: workItem.id, itemCode: workItem.itemCode, description: workItem.description });
    }
    const items = [];
    for (const item of data.items) {
      if (!isRecord(item) || !UUID_PATTERN.test(item.variationOrderId ?? "") ||
          !Number.isSafeInteger(item.contractBusinessVersion) || item.contractBusinessVersion < 1 ||
          !Number.isSafeInteger(item.currentBusinessVersion) || item.currentBusinessVersion < 1 ||
          !["proposed", "rejected", "re-scope-approved", "owner-value-approved", "approvals-recorded-work-start-unverified"].includes(item.state) ||
          !Array.isArray(item.versions) || item.versions.length < 1) return { status: "unavailable" };
      const versions = [];
      let lastVersion = 0;
      for (const version of item.versions) {
        if (!isRecord(version) || !Number.isSafeInteger(version.businessVersion) || version.businessVersion !== lastVersion + 1 ||
            !Number.isSafeInteger(version.contractBusinessVersion) || version.contractBusinessVersion !== item.contractBusinessVersion ||
            !isRecord(version.workItem) || !UUID_PATTERN.test(version.workItem.id ?? "") ||
            !UUID_PATTERN.test(version.workItem.sourceFileVersionId ?? "") || typeof version.workItem.itemCode !== "string" ||
            typeof version.origin !== "string" || typeof version.reason !== "string" || typeof version.changedScope !== "string" ||
            typeof version.estimatedValue !== "string" || typeof version.currency !== "string" || typeof version.timeImpact !== "string" ||
            !Array.isArray(version.evidenceFileVersionIds) || version.evidenceFileVersionIds.length < 1 ||
            !version.evidenceFileVersionIds.every((id) => typeof id === "string" && UUID_PATTERN.test(id)) ||
            !Array.isArray(version.decisions) ||
            version.paymentEligibility !== "unavailable-work-start-source-not-configured") return { status: "unavailable" };
        const decisions = [];
        const seenRoles = new Set();
        for (const decision of version.decisions) {
          if (!isRecord(decision) || !["re-scope", "owner-value"].includes(decision.decisionRole) || seenRoles.has(decision.decisionRole) ||
              !["approved", "rejected"].includes(decision.decision) || decision.targetBusinessVersion !== version.businessVersion ||
              decision.contractBusinessVersion !== version.contractBusinessVersion || typeof decision.rationale !== "string" || typeof decision.decidedAt !== "string") return { status: "unavailable" };
          seenRoles.add(decision.decisionRole);
          decisions.push({ ...decision });
        }
        const byRole = Object.fromEntries(decisions.map((decision) => [decision.decisionRole, decision.decision]));
        const expectedState = Object.values(byRole).includes("rejected") ? "rejected"
          : byRole["re-scope"] === "approved" && byRole["owner-value"] === "approved" ? "approvals-recorded-work-start-unverified"
          : byRole["re-scope"] === "approved" ? "re-scope-approved"
          : byRole["owner-value"] === "approved" ? "owner-value-approved" : "proposed";
        if (version.state !== expectedState) return { status: "unavailable" };
        lastVersion = version.businessVersion;
        versions.push({ ...version, decisions });
      }
      if (lastVersion !== item.currentBusinessVersion || !versions.some((version) => version.state === item.state)) return { status: "unavailable" };
      items.push({ ...item, versions });
    }
    return { status: "ready", projectId: data.projectId, contractId: data.contractId, paymentEligibility: data.paymentEligibility, workItems, items };
  } catch { return { status: "unavailable" }; }
}

/** @param {string|null|undefined} sessionHandle
 * @param {{getSessionCredentials:(handle:string)=>Promise<{access_token:string,refresh_token:string,access_token_id:string,access_token_expires_at:string,refresh_token_expires_at:string|null,expires_in:number}|null>,refreshTokens:(token:string)=>Promise<{access_token:string,refresh_token:string,expires_in:number}|null>,rotateSession:(handle:string,expected:string,tokens:{access_token:string,refresh_token:string,expires_in:number})=>Promise<boolean>,requestVariationOrderCommand:(accessToken:string,input:{action:"raise"|"revise"|"re-scope"|"owner-value",contractId:string,variationOrderId?:string,commandId:string,command:Record<string,unknown>})=>Promise<Response>,now?:()=>number}} dependencies
 * @param {{action:"raise"|"revise"|"re-scope"|"owner-value",contractId:string,variationOrderId?:string,commandId:string,command:Record<string,unknown>}} input
 */
export async function submitVariationOrderCommand(sessionHandle, dependencies, input) {
  if (!input || !["raise", "revise", "re-scope", "owner-value"].includes(input.action) ||
      !UUID_PATTERN.test(input.contractId ?? "") || !UUID_PATTERN.test(input.commandId ?? "") ||
      (input.action !== "raise" && !UUID_PATTERN.test(input.variationOrderId ?? "")) ||
      !isRecord(input.command)) return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) => dependencies.requestVariationOrderCommand(token, input));
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    if (!isRecord(data) || data.outcome !== "committed" && data.outcome !== "historical-result" ||
        !isRecord(data.reference) || data.reference.recordType !== "variation-order" && data.reference.recordType !== "variation-order-decision" ||
        !UUID_PATTERN.test(data.reference.recordId ?? "") || !Number.isSafeInteger(data.reference.businessVersion) || data.reference.businessVersion < 1 ||
        typeof data.state !== "string" || !UUID_PATTERN.test(data.eventId ?? "")) return { status: "unavailable" };
    return { status: data.outcome === "historical-result" ? "replayed" : "committed", data };
  } catch { return { status: "unavailable" }; }
}
