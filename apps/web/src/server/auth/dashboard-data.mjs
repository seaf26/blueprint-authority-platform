const TOKEN_EXPIRY_SKEW_MS = 30_000;

function accessTokenIsFresh(session, now) {
  if (typeof session?.access_token !== "string" || session.access_token.length === 0) return false;
  if (typeof session.access_token_expires_at !== "string") return false;
  const expiresAt = Date.parse(session.access_token_expires_at);
  return Number.isFinite(expiresAt) && expiresAt > now + TOKEN_EXPIRY_SKEW_MS;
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
    projects.push({ id: item.id, label: item.label, recordVersion: item.record_version });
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
    !Number.isSafeInteger(item.record_version) ||
    item.record_version < 1
  ) {
    return null;
  }

  return {
    id: item.id,
    label: item.label.trim(),
    companyId: item.company_id,
    recordVersion: item.record_version,
  };
}

function parseCompanySubscriptionResponse(body) {
  const item = body?.data;
  const plan = item?.accepted_plan;
  const period = item?.current_period;
  const validDateTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
  const validRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.subscription_id !== "string" ||
    !UUID_PATTERN.test(item.subscription_id) ||
    !["draft", "pending", "active", "expired", "cancelled"].includes(item.state) ||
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
    typeof item.registration_id !== "string" ||
    !UUID_PATTERN.test(item.registration_id) ||
    item.registration_state !== "registered" ||
    !Number.isSafeInteger(item.package_business_version) ||
    item.package_business_version < 1 ||
    !Number.isSafeInteger(item.registration_business_version) ||
    item.registration_business_version < 1 ||
    !Number.isSafeInteger(item.registration_record_version) ||
    item.registration_record_version < 1 ||
    !item.deadlines ||
    !validDateTime(item.deadlines.initial) ||
    !validDateTime(item.deadlines.resubmission) ||
    !validDateTime(item.deadlines.bid) ||
    !Array.isArray(item.required_evidence) ||
    item.required_evidence.length < 6 ||
    item.required_evidence.length > 7 ||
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
      !Array.isArray(requirement.accepted_media_types) ||
      requirement.accepted_media_types.length === 0 ||
      requirement.accepted_media_types.some((type) => typeof type !== "string" || type.length === 0)
    )
      return null;
    requiredEvidence.push({
      evidenceKind: requirement.evidence_kind,
      acceptedMediaTypes: [...requirement.accepted_media_types],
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
      !(attempt.score === null || (Number.isSafeInteger(attempt.score) && attempt.score >= 0)) ||
      !(
        attempt.criteria_id === null ||
        (typeof attempt.criteria_id === "string" && UUID_PATTERN.test(attempt.criteria_id))
      ) ||
      !(
        attempt.criteria_version === null ||
        (Number.isSafeInteger(attempt.criteria_version) && attempt.criteria_version >= 1)
      ) ||
      (attempt.criteria_id === null) !== (attempt.criteria_version === null) ||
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
      score: attempt.score,
      criteriaId: attempt.criteria_id,
      criteriaVersion: attempt.criteria_version,
      reason: attempt.reason,
      evaluatedAt: attempt.evaluated_at,
    });
  }

  return {
    tenderId,
    registrationId: item.registration_id,
    registrationState: item.registration_state,
    packageBusinessVersion: item.package_business_version,
    registrationBusinessVersion: item.registration_business_version,
    registrationRecordVersion: item.registration_record_version,
    deadlines: { initial: item.deadlines.initial, resubmission: item.deadlines.resubmission, bid: item.deadlines.bid },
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
      typeof item.registration_id !== "string" ||
      !UUID_PATTERN.test(item.registration_id) ||
      typeof item.package_number !== "string" ||
      item.package_number.trim().length === 0 ||
      typeof item.initial_deadline !== "string" ||
      !Number.isFinite(Date.parse(item.initial_deadline)) ||
      !Number.isSafeInteger(item.package_business_version) ||
      item.package_business_version < 1 ||
      !Number.isSafeInteger(item.registration_record_version) ||
      item.registration_record_version < 1 ||
      tenderIds.has(item.tender_id)
    )
      return null;
    tenderIds.add(item.tender_id);
    items.push({
      tenderId: item.tender_id,
      registrationId: item.registration_id,
      packageNumber: item.package_number.trim(),
      initialDeadline: item.initial_deadline,
      packageBusinessVersion: item.package_business_version,
      registrationRecordVersion: item.registration_record_version,
    });
  }
  return items;
}

function parseIssuedTenderDocumentsResponse(body, tenderId) {
  const item = body?.data;
  if (
    !item ||
    typeof item !== "object" ||
    item.package_id !== tenderId ||
    !Number.isSafeInteger(item.package_business_version) ||
    item.package_business_version < 1 ||
    !Number.isSafeInteger(item.package_record_version) ||
    item.package_record_version < 1 ||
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
      addendum.supersedes_number !== undefined &&
      (!Number.isSafeInteger(addendum.supersedes_number) || addendum.supersedes_number < 1)
    )
      return null;
    addenda.push({
      number: addendum.number,
      businessVersion: addendum.business_version,
      issuedAt: addendum.issued_at,
      acknowledged: addendum.acknowledged,
      ...(addendum.supersedes_number === undefined ? {} : { supersedesNumber: addendum.supersedes_number }),
      changedFileVersionIds: [...addendum.changed_file_version_ids],
    });
    previousNumber = addendum.number;
  }

  return {
    packageId: item.package_id,
    packageBusinessVersion: item.package_business_version,
    packageRecordVersion: item.package_record_version,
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

const TENDER_EVIDENCE_FORMAT_KINDS = [
  "companyRegistration",
  "projectHistory",
  "employeeCount",
  "equipment",
  "financialStatements",
  "solvencyLetter",
];
const MIME_TYPE_PATTERN = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/;

function tenderPublicationPayloadIsValid(projectId, input) {
  const allowedKeys = [
    "commandId",
    "workFieldId",
    "scope",
    "boqFileVersionId",
    "specificationFileVersionIds",
    "conditionFileVersionIds",
    "proposedPenaltyText",
    "bidBondRequired",
    "bidBondRequirementText",
    "requiredEvidenceFormats",
    "prequalification",
    "bidDeadline",
    "openingAt",
  ].sort();
  if (
    !UUID_PATTERN.test(projectId ?? "") ||
    !input ||
    typeof input !== "object" ||
    JSON.stringify(Object.keys(input).sort()) !== JSON.stringify(allowedKeys) ||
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
    (input.bidBondRequired
      ? typeof input.bidBondRequirementText !== "string" ||
        input.bidBondRequirementText.trim().length === 0 ||
        input.bidBondRequirementText.length > 10000
      : input.bidBondRequirementText !== null) ||
    !input.requiredEvidenceFormats ||
    typeof input.requiredEvidenceFormats !== "object" ||
    Array.isArray(input.requiredEvidenceFormats) ||
    !input.prequalification ||
    typeof input.prequalification !== "object" ||
    Array.isArray(input.prequalification) ||
    ![
      JSON.stringify(Object.keys(input.prequalification).sort()) ===
        JSON.stringify(["initialDeadline", "resubmissionDeadline"]),
      JSON.stringify(Object.keys(input.prequalification).sort()) ===
        JSON.stringify(["clarificationDeadline", "initialDeadline", "resubmissionDeadline"]),
    ].some(Boolean) ||
    !(
      input.prequalification.clarificationDeadline === undefined ||
      input.prequalification.clarificationDeadline === null ||
      (typeof input.prequalification.clarificationDeadline === "string" &&
        Number.isFinite(Date.parse(input.prequalification.clarificationDeadline)))
    ) ||
    ![
      input.prequalification.initialDeadline,
      input.prequalification.resubmissionDeadline,
      input.bidDeadline,
      input.openingAt,
    ].every((date) => typeof date === "string" && Number.isFinite(Date.parse(date)))
  )
    return false;
  const expectedFormatKinds = input.bidBondRequired
    ? [...TENDER_EVIDENCE_FORMAT_KINDS, "bidBond"]
    : TENDER_EVIDENCE_FORMAT_KINDS;
  const formatKinds = Object.keys(input.requiredEvidenceFormats).sort();
  if (JSON.stringify(formatKinds) !== JSON.stringify([...expectedFormatKinds].sort())) return false;
  return expectedFormatKinds.every(
    (kind) =>
      Array.isArray(input.requiredEvidenceFormats[kind]) &&
      input.requiredEvidenceFormats[kind].length > 0 &&
      input.requiredEvidenceFormats[kind].length <= 10 &&
      input.requiredEvidenceFormats[kind].every(
        (format) => typeof format === "string" && MIME_TYPE_PATTERN.test(format),
      ) &&
      new Set(input.requiredEvidenceFormats[kind]).size === input.requiredEvidenceFormats[kind].length,
  );
}

function parseMyTenderEvaluationsResponse(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.data)) return null;
  const items = [];
  const tenderIds = new Set();
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.tender_id !== "string" ||
      !UUID_PATTERN.test(item.tender_id) ||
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
    items.push({
      tenderId: item.tender_id,
      packageNumber: item.package_number.trim(),
      packageBusinessVersion: item.package_business_version,
      initialDeadline: item.initial_deadline,
    });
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
      tenderIds.has(item.tender_id) ||
      typeof item.package_number !== "string" ||
      item.package_number.trim().length === 0 ||
      typeof item.opening_at !== "string" ||
      !Number.isFinite(Date.parse(item.opening_at)) ||
      !["owner-procurement-manager", "owner-tender-committee-chair", "owner-tender-committee-member"].includes(
        item.viewer_role,
      )
    )
      return null;
    tenderIds.add(item.tender_id);
    openings.push({
      tenderId: item.tender_id,
      packageNumber: item.package_number.trim(),
      openingAt: item.opening_at,
      viewerRole: item.viewer_role,
    });
  }
  return openings;
}

function parseTenderEvaluationCriteria(rawCriteria) {
  if (rawCriteria === null) return null;
  if (
    !rawCriteria ||
    typeof rawCriteria !== "object" ||
    Array.isArray(rawCriteria) ||
    typeof rawCriteria.id !== "string" ||
    !UUID_PATTERN.test(rawCriteria.id) ||
    !Number.isSafeInteger(rawCriteria.version) ||
    rawCriteria.version < 1 ||
    !rawCriteria.document ||
    typeof rawCriteria.document !== "object" ||
    Array.isArray(rawCriteria.document)
  )
    return undefined;
  return { id: rawCriteria.id, version: rawCriteria.version, document: rawCriteria.document };
}

function parseTenderEvaluationQueueResponse(body, tenderId) {
  const criteria = parseTenderEvaluationCriteria(body?.data?.criteria);
  if (
    !body?.data ||
    typeof body.data !== "object" ||
    body.data.tender_id !== tenderId ||
    criteria === undefined ||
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
          (typeof version.expires_at === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(version.expires_at))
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
  return { tenderId, criteria, submissions };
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

async function requestWithCurrentSession(sessionHandle, dependencies, request) {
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
    const formatsAreValid =
      formats &&
      typeof formats === "object" &&
      !Array.isArray(formats) &&
      Object.values(formats).every(
        (value) => Array.isArray(value) && value.every((format) => typeof format === "string"),
      );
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
      typeof item.scope.kind !== "string" ||
      !Array.isArray(item.scope.sections) ||
      !Array.isArray(item.required_evidence) ||
      !item.required_evidence.every((kind) => typeof kind === "string") ||
      !item.accepted_evidence_formats ||
      Array.isArray(item.accepted_evidence_formats) ||
      typeof item.accepted_evidence_formats !== "object" ||
      !formatsAreValid ||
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
      scope: { kind: item.scope.kind, sections: item.scope.sections },
      issuedAt: item.issued_at ?? null,
      initialDeadline: item.initial_deadline ?? null,
      resubmissionDeadline: item.resubmission_deadline ?? null,
      bidDeadline: item.bid_deadline ?? null,
      requiredEvidence: item.required_evidence,
      acceptedEvidenceFormats: formats,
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
    const data = (await result.response.json())?.data;
    if (!Array.isArray(data)) return { status: "unavailable" };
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
        typeof item.requested_at !== "string" ||
        !(item.response_deadline === null || typeof item.response_deadline === "string") ||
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
          typeof response.submitted_at !== "string"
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
    return { status: "ready", requests };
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
    !Array.isArray(item.pending_scope_changes)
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
  return {
    tenderId,
    projectId: item.project_id,
    packageBusinessVersion: item.package_business_version,
    packageRecordVersion: item.package_record_version,
    bidDeadline: item.bid_deadline,
    currentDocuments: documents,
    pendingScopeChanges: changes,
  };
}

function parseTenderOpeningWorkspace(body, tenderId) {
  const item = body?.data;
  if (
    !item ||
    item.tender_id !== tenderId ||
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
    new Set(input.affectedFileVersionIds).size !== input.affectedFileVersionIds.length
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
      ? { status: "published", number: record.number, businessVersion: record.business_version }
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

export async function loadMyTenderEvaluations(sessionHandle, dependencies) {
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestMyTenderEvaluations(token),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const items = parseMyTenderEvaluationsResponse(await result.response.json());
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
        specification_file_version_ids: input.specificationFileVersionIds,
        condition_file_version_ids: input.conditionFileVersionIds,
        proposed_penalty_text: input.proposedPenaltyText,
        bid_bond_required: input.bidBondRequired,
        ...(input.bidBondRequired ? { bid_bond_requirement_text: input.bidBondRequirementText } : {}),
        required_evidence_formats: input.requiredEvidenceFormats,
        prequalification: {
          initial_deadline: input.prequalification.initialDeadline,
          resubmission_deadline: input.prequalification.resubmissionDeadline,
          clarification_deadline: input.prequalification.clarificationDeadline ?? null,
        },
        bid_deadline: input.bidDeadline,
        opening_at: input.openingAt,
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
    input.evidenceFileVersionIds.length < 6 ||
    input.evidenceFileVersionIds.length > 7 ||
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
    !UUID_PATTERN.test(input.criteriaId ?? "") ||
    !Number.isSafeInteger(input.criteriaVersion) ||
    input.criteriaVersion < 1 ||
    !["Pass", "Fail"].includes(input.decision) ||
    !Number.isSafeInteger(input.score) ||
    input.score < 0 ||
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
      !Number.isSafeInteger(data.package_version) ||
      !Number.isSafeInteger(data.package_record_version) ||
      !Number.isSafeInteger(data.configuration_version) ||
      !Array.isArray(data.criteria) ||
      !Array.isArray(data.bids)
    )
      return { status: "unavailable" };
    const criteria = data.criteria.map((item) => ({
      criterionId: item.criterion_id,
      label: item.label,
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
        packageVersion: data.package_version,
        packageRecordVersion: data.package_record_version,
        configurationVersion: data.configuration_version,
        criteria,
        bids,
      },
    };
  } catch {
    return { status: "unavailable" };
  }
}

function parseTenderTechnicalRecommendation(data, tenderId) {
  if (
    !data ||
    data.tender_id !== tenderId ||
    typeof data.can_decide !== "boolean" ||
    !Number.isSafeInteger(data.package_version) ||
    !Number.isSafeInteger(data.configuration_version)
  )
    return null;
  if (data.recommendation === null) {
    return {
      tenderId,
      packageVersion: data.package_version,
      configurationVersion: data.configuration_version,
      canDecide: data.can_decide,
      recommendation: null,
    };
  }
  const recommendation = data.recommendation;
  const allowedStatuses = ["pending-approval", "approved", "returned", "rejected"];
  const allowedDispositions = ["preferred", "alternative", "clarification_required"];
  if (
    !UUID_PATTERN.test(recommendation?.recommendation_id ?? "") ||
    !Number.isSafeInteger(recommendation.recommendation_version) ||
    !Number.isSafeInteger(recommendation.package_version) ||
    !Number.isSafeInteger(recommendation.configuration_version) ||
    !allowedStatuses.includes(recommendation.status) ||
    recommendation.award_created !== false ||
    !Array.isArray(recommendation.items) ||
    (recommendation.decision_rationale !== null && typeof recommendation.decision_rationale !== "string")
  )
    return null;
  const items = recommendation.items.map((item) => ({
    bidId: item.bid_id,
    bidVersion: item.bid_version,
    assessmentId: item.assessment_id,
    assessmentVersion: item.assessment_version,
    position: item.position,
    disposition: item.disposition,
    rationale: item.rationale,
  }));
  if (
    items.some(
      (item) =>
        !UUID_PATTERN.test(item.bidId ?? "") ||
        !UUID_PATTERN.test(item.assessmentId ?? "") ||
        !Number.isSafeInteger(item.bidVersion) ||
        !Number.isSafeInteger(item.assessmentVersion) ||
        !Number.isSafeInteger(item.position) ||
        !allowedDispositions.includes(item.disposition) ||
        typeof item.rationale !== "string",
    )
  )
    return null;
  return {
    tenderId,
    packageVersion: data.package_version,
    configurationVersion: data.configuration_version,
    canDecide: data.can_decide,
    recommendation: {
      recommendationId: recommendation.recommendation_id,
      recommendationVersion: recommendation.recommendation_version,
      packageVersion: recommendation.package_version,
      configurationVersion: recommendation.configuration_version,
      status: recommendation.status,
      items,
      decisionRationale: recommendation.decision_rationale,
      awardCreated: false,
    },
  };
}

export async function loadTenderTechnicalRecommendation(sessionHandle, dependencies, tenderId) {
  if (!UUID_PATTERN.test(tenderId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestTenderTechnicalRecommendation(token, tenderId),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const workspace = parseTenderTechnicalRecommendation((await result.response.json())?.data, tenderId);
    return workspace ? { status: "ready", workspace } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function createTenderTechnicalRecommendation(sessionHandle, dependencies, input) {
  if (
    !UUID_PATTERN.test(input?.tenderId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !Number.isSafeInteger(input.packageVersion) ||
    !Number.isSafeInteger(input.configurationVersion) ||
    !Array.isArray(input.items) ||
    !input.items.length
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestCreateTenderTechnicalRecommendation(token, input),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "invalid" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const recommendationId = (await result.response.json())?.data?.recommendation_id;
    return UUID_PATTERN.test(recommendationId ?? "")
      ? { status: "created", recommendationId }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function decideTenderTechnicalRecommendation(sessionHandle, dependencies, input) {
  if (
    !UUID_PATTERN.test(input?.tenderId ?? "") ||
    !UUID_PATTERN.test(input?.recommendationId ?? "") ||
    typeof input.commandId !== "string" ||
    !/^[A-Za-z0-9._:-]{3,128}$/.test(input.commandId) ||
    !["approved", "returned", "rejected"].includes(input.decision) ||
    typeof input.rationale !== "string" ||
    !input.rationale.trim()
  )
    return { status: "invalid" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestDecideTenderTechnicalRecommendation(token, input),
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
    return data?.status === input.decision && data?.award_created === false
      ? { status: "decided", decision: data.status }
      : { status: "unavailable" };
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
    !["technical", "financial", "team_cv"].includes(input.envelope) ||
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
    if (!UUID_PATTERN.test(data?.draft_id ?? "") || data?.envelope !== input.envelope) return { status: "unavailable" };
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
  if (result.response.status === 422) return { status: "invalid" };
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = new Set(["architectural", "structural", "mep", "low-current", "civil"]);
const COMMENT_STATES = new Set(["open", "in-progress", "resolved", "closed", "disputed", "on-hold"]);
const COMMENT_ACTIONS = new Set([
  "design.comment.respond",
  "design.comment.resolve",
  "design.comment.close",
  "design.comment.dispute",
]);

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
    !(
      body.page.nextCursor === null ||
      (typeof body.page.nextCursor === "string" &&
        body.page.nextCursor.length <= 512 &&
        /^dc1_[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(body.page.nextCursor))
    )
  )
    return null;
  const comments = body.data.comments.map((item) => parseCommentRecord(item, projectId));
  if (comments.some((item) => item === null)) return null;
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
    return parsed === null ? { status: "unavailable" } : { status: "ready", comment: parsed };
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
      status: item.status,
      recordVersion: item.record_version,
      businessRevision: item.business_revision,
      registeredAt: item.registered_at,
    });
  }

  return { drawings };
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

function parseProjectDocuments(body) {
  if (!Array.isArray(body?.data)) return null;
  const documents = [];
  for (const item of body.data) {
    if (
      !item ||
      typeof item !== "object" ||
      !UUID_PATTERN.test(item.id) ||
      !["boq", "conditions", "specifications"].includes(item.kind) ||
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
    !["boq", "conditions", "specifications"].includes(input?.kind) ||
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

function parseDesignTenderReadiness(body, projectId) {
  const data = body?.data;
  if (
    !data ||
    typeof data !== "object" ||
    typeof data.ready !== "boolean" ||
    !Array.isArray(data.missing) ||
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
    const includedRevisions = item.includedRevisions.map((revision) => {
      if (
        !revision ||
        typeof revision !== "object" ||
        ![revision.drawingId, revision.revisionId, revision.fileVersionId].every(
          (id) => typeof id === "string" && UUID_PATTERN.test(id),
        ) ||
        !Number.isSafeInteger(revision.businessVersion) ||
        revision.businessVersion < 1
      )
        return null;
      return {
        drawingId: revision.drawingId,
        revisionId: revision.revisionId,
        businessVersion: revision.businessVersion,
        fileVersionId: revision.fileVersionId,
      };
    });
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
  const missing = new Set(data.missing);
  if (
    missing.size !== data.missing.length ||
    data.ready !== (missing.size === 0) ||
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
    !Array.isArray(body.data.revisions)
  )
    return null;

  const revisions = [];
  for (const item of body.data.revisions) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.revision_id !== "string" ||
      !UUID_PATTERN.test(item.revision_id) ||
      item.drawing_id !== drawingId ||
      typeof item.revision_code !== "string" ||
      item.revision_code.trim().length === 0 ||
      !["awaiting_evidence", "draft", "pending-ceo-approval", "approved", "rejected"].includes(item.status) ||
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
      (item.evidence_uploader_actor_id === null) !== (item.evidence_uploaded_at === null) ||
      (item.status === "awaiting_evidence" &&
        (item.evidence_uploader_actor_id !== null || item.evidence_uploaded_at !== null)) ||
      !Number.isSafeInteger(item.record_version) ||
      item.record_version < 1 ||
      !Number.isSafeInteger(item.business_version) ||
      item.business_version < 1 ||
      typeof item.created_at !== "string" ||
      !Number.isFinite(Date.parse(item.created_at))
    )
      return null;

    revisions.push({
      revisionId: item.revision_id,
      revisionCode: item.revision_code,
      status: item.status,
      fileVersionId: item.file_version_id,
      evidenceUploaderActorId: item.evidence_uploader_actor_id,
      evidenceUploadedAt: item.evidence_uploaded_at,
      recordVersion: item.record_version,
      businessVersion: item.business_version,
      createdAt: item.created_at,
    });
  }

  return { projectId, drawingId, revisions };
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
      item.record_version < 1
    )
      return { status: "unavailable" };

    return { status: "ready", project: { id: item.id, label: item.label, recordVersion: item.record_version } };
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
        typeof item.state !== "string" ||
        typeof item.programme_status !== "string" ||
        !["Locked", "Available"].includes(item.site_activation)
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
    const items = (await result.response.json())?.data?.items;
    if (
      !Array.isArray(items) ||
      !items.every((item) => item && UUID_PATTERN.test(item.id ?? "") && item.state === "open")
    )
      return { status: "unavailable" };
    return { status: "ready", items };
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
    designRevisionRef,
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
  if (
    !drawingRef ||
    !reviewRef ||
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
    typeof value.decidedAt !== "string" ||
    !Number.isFinite(Date.parse(value.decidedAt))
  )
    return null;
  return {
    drawingRef,
    reviewRef,
    decision: value.decision,
    reason: value.reason.trim(),
    discipline: value.discipline,
    drawingNumber: value.drawingNumber.trim(),
    title: value.title.trim(),
    seriesRevision: value.seriesRevision,
    decidedAt: value.decidedAt,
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
    const items = (await result.response.json())?.data?.items;
    if (!Array.isArray(items)) return { status: "unavailable" };
    const safeItems = items.map(parseSiteContractorDrawing);
    return safeItems.some((item) => item === null) ? { status: "unavailable" } : { status: "ready", items: safeItems };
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
  if (result.response.status === 409) return { status: "conflict" };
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
      const lines = [];
      for (const line of item.lines) {
        const conditions = parseOpenGradeBConditions(line?.conditions);
        if (
          !isRecord(line) ||
          !UUID_PATTERN.test(line.workItemId ?? "") ||
          typeof line.unit !== "string" ||
          !line.unit.trim() ||
          line.unit.length > 32 ||
          typeof line.submittedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.submittedQuantity) ||
          conditions === null
        )
          return { status: "unavailable" };
        lines.push({
          workItemId: line.workItemId,
          unit: line.unit,
          submittedQuantity: line.submittedQuantity,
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
        const conditions = parseOpenGradeBConditions(line?.conditions);
        if (
          !isRecord(line) ||
          !UUID_PATTERN.test(line.workItemId ?? "") ||
          typeof line.unit !== "string" ||
          !line.unit.trim() ||
          line.unit.length > 32 ||
          typeof line.submittedQuantity !== "string" ||
          !CANONICAL_PAYMENT_DECIMAL_PATTERN.test(line.submittedQuantity) ||
          conditions === null
        )
          return { status: "unavailable" };
        lines.push({
          workItemId: line.workItemId,
          unit: line.unit,
          submittedQuantity: line.submittedQuantity,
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
  };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcQsCertification(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "blocked" };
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
  if (result.response.status === 403) return { status: "denied" };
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

export async function submitPaymentIpcClaim(sessionHandle, dependencies, input) {
  if (
    !isRecord(input) ||
    !UUID_PATTERN.test(input.contractId ?? "") ||
    !UUID_PATTERN.test(input.commandId ?? "") ||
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
  const normalized = { contractId: input.contractId, commandId: input.commandId, lines };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestPaymentIpcClaimSubmission(token, normalized),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) return { status: "blocked" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    return isRecord(data) && data.state === "submitted"
      ? { status: data.outcome === "historical-result" ? "replayed" : "submitted" }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function loadSiteNcrs(sessionHandle, dependencies, contractId) {
  if (!UUID_PATTERN.test(contractId ?? "")) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(sessionHandle, dependencies, (token) =>
    dependencies.requestSiteNcrs(token, contractId),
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
        typeof item.deadlineAt !== "string" ||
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
        deadlineAt: item.deadlineAt,
        evidenceCount: item.evidenceCount,
        evidence: item.evidence.map((entry) => ({ kind: entry.kind, fileVersionId: entry.fileVersionId })),
        latestResponseRef:
          latest === null ? null : { recordId: latest.recordId, businessVersion: latest.businessVersion },
      });
    }
    return { status: "ready", items: safeItems };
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
    const payload = (await result.response.json())?.data;
    if (
      !Array.isArray(payload?.items) ||
      !Array.isArray(payload.mutedCategories) ||
      !payload.mutedCategories.every((category) =>
        ["assigned", "returned", "approved", "overdue"].includes(category),
      ) ||
      !Number.isSafeInteger(payload.unreadCount) ||
      payload.unreadCount < 0
    ) {
      return { status: "unavailable" };
    }
    const items = payload.items.map((item) => {
      if (
        !isRecord(item) ||
        !UUID_PATTERN.test(item.id ?? "") ||
        !["assigned", "returned", "approved", "overdue"].includes(item.category) ||
        typeof item.title !== "string" ||
        item.title.trim().length === 0 ||
        item.title.length > 255 ||
        typeof item.targetPath !== "string" ||
        !item.targetPath.startsWith("/dashboard/site?") ||
        (item.readAt !== null && (typeof item.readAt !== "string" || Number.isNaN(Date.parse(item.readAt)))) ||
        typeof item.occurredAt !== "string" ||
        Number.isNaN(Date.parse(item.occurredAt))
      )
        return null;
      return {
        id: item.id,
        category: item.category,
        title: item.title.trim(),
        targetPath: item.targetPath,
        readAt: item.readAt,
        occurredAt: item.occurredAt,
      };
    });
    if (items.some((item) => item === null)) return { status: "unavailable" };
    return { status: "ready", items, unreadCount: payload.unreadCount, mutedCategories: payload.mutedCategories };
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
  return result.response.ok ? { status: "submitted" } : { status: "unavailable" };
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

function parseSiteFileIds(value) {
  return Array.isArray(value) && value.every((id) => typeof id === "string" && UUID_PATTERN.test(id)) ? value : null;
}

function parseSiteInspection(value) {
  if (!isRecord(value)) return null;
  const ref = parseSiteRef(value.ref, "inspection-request");
  const drawingRef = parseSiteRef(value.drawingRef, "shop-drawing");
  const linkedNcrRef = value.linkedNcrRef === undefined ? null : parseSiteRef(value.linkedNcrRef, "ncr");
  const linkedRfiAnswerRef =
    value.linkedRfiAnswerRef === undefined ? null : parseSiteRef(value.linkedRfiAnswerRef, "site-rfi-answer");
  const evidenceFileVersionIds = parseSiteFileIds(value.evidenceFileVersionIds);
  if (!Array.isArray(value.correctionHistory) || value.correctionHistory.length === 0) return null;
  const correctionHistory = value.correctionHistory.map((entry) => {
    if (!isRecord(entry)) return null;
    const entryRef = parseSiteRef(entry.ref, "inspection-request");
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
      (entry.predecessorRef !== null && !predecessorRef) ||
      !["submitted", "claimed", "accepted", "correction-required", "rejected"].includes(entry.state) ||
      [gradeCDecision, gradeABOutcome, gradeDDecision].filter((grade) => grade !== null).length > 1
    )
      return null;
    return { ref: entryRef, predecessorRef, state: entry.state, gradeCDecision, gradeABOutcome, gradeDDecision };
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
  if (submittedAt === null || dueAt === undefined) return null;
  const result = {
    ref,
    scope: { projectId: value.scope.projectId, contractId: value.scope.contractId },
    workItemId: value.workItemId,
    locationGrid: value.locationGrid,
    activity: value.activity,
    inspectionType: value.inspectionType,
    discipline: value.discipline,
    state: value.state,
    submittedAt,
    dueAt,
    drawingRef,
    evidenceFileVersionIds,
    correctionHistory,
  };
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
      if (
        !canReview ||
        !canClose ||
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
    const data = parseSiteInspection((await result.response.json())?.data);
    return data?.ref.recordId === input.inspectionId &&
      data.correctionHistory.at(-1)?.ref.recordId === input.inspectionId &&
      data.correctionHistory.at(-1)?.ref.businessVersion === data.ref.businessVersion &&
      data.scope.projectId === input.projectId &&
      data.scope.contractId === input.contractId
      ? { status: "ready", inspection: data }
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
  const evidenceFileVersionIds = parseSiteFileIds(value.evidenceFileVersionIds);
  if (
    !ref ||
    !decision ||
    !decisionRef ||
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
    evidenceFileVersionIds.length === 0 ||
    new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
  )
    return null;
  return {
    ref,
    scope: { projectId: value.scope.projectId, contractId: value.scope.contractId },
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

export async function submitSiteInspection(sessionHandle, dependencies, input) {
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
  return result.response.ok ? { status: "submitted" } : { status: "unavailable" };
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
  if (result.response.status === 422) return { status: "blocked" };
  if (!result.response.ok) return { status: "unavailable" };
  try {
    const data = (await result.response.json())?.data;
    const allowedRoles = ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"];
    if (
      !data ||
      !UUID_PATTERN.test(data.result_id ?? "") ||
      data.ref?.recordType !== "site-handover" ||
      data.ref.recordId !== input.handoverId ||
      data.ref.businessVersion !== input.expectedHandoverVersion ||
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
