// Stitch S05 / S06: transmittal register helpers shared by the list and the detail page.

export const TRANSMITTAL_STAGES = Object.freeze(["draft", "awaiting-receipt", "under-review", "decided"]);
export const TRANSMITTAL_DISCIPLINES = Object.freeze(["architectural", "structural", "mep", "low-current", "civil"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIDES = new Set(["owner", "consultant"]);
const DAY_MS = 86_400_000;

const isUuid = (value) => typeof value === "string" && UUID.test(value);
const isTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const isNullableTime = (value) => value === null || isTime(value);
const isNullableString = (value) => value === null || typeof value === "string";
const isCount = (value) => Number.isInteger(value) && value >= 0;

/** One register row from the API; null when it does not have the documented shape. */
export function parseTransmittalSummary(value) {
  if (!value || typeof value !== "object") return null;
  const v = value;
  if (
    !isUuid(v.transmittalId) ||
    !isNullableString(v.issueNumber) ||
    !TRANSMITTAL_STAGES.includes(v.stage) ||
    typeof v.consultantLabel !== "string" ||
    typeof v.recipientLabel !== "string" ||
    !Array.isArray(v.disciplines) ||
    !v.disciplines.every((discipline) => TRANSMITTAL_DISCIPLINES.includes(discipline)) ||
    !Number.isInteger(v.drawingCount) ||
    v.drawingCount < 1 ||
    !isCount(v.hiddenDrawingCount) ||
    !isCount(v.decidedDrawingCount) ||
    !isNullableTime(v.sentAt) ||
    !isNullableTime(v.receivedAt) ||
    !isNullableTime(v.reviewDueAt) ||
    typeof v.overdue !== "boolean"
  ) {
    return null;
  }
  return {
    id: v.transmittalId,
    issueNumber: v.issueNumber,
    stage: v.stage,
    consultantLabel: v.consultantLabel,
    recipientLabel: v.recipientLabel,
    disciplines: [...v.disciplines],
    drawingCount: v.drawingCount,
    hiddenDrawingCount: v.hiddenDrawingCount,
    decidedDrawingCount: v.decidedDrawingCount,
    sentAt: v.sentAt,
    receivedAt: v.receivedAt,
    reviewDueAt: v.reviewDueAt,
    overdue: v.overdue,
  };
}

/** The whole register read; null when any part is not understood, so the page never shows half an answer. */
export function parseTransmittalRegister(value) {
  if (!value || typeof value !== "object" || !SIDES.has(value.viewerSide) || !Array.isArray(value.items)) return null;
  if (typeof value.projectId !== "string" || typeof value.truncated !== "boolean") return null;
  const items = value.items.map(parseTransmittalSummary);
  if (items.includes(null)) return null;
  return {
    projectId: value.projectId,
    viewerSide: value.viewerSide,
    canCompose: value.canCompose === true,
    items,
    truncated: value.truncated,
  };
}

function parseDocument(value) {
  if (!value || typeof value !== "object") return null;
  if (
    !isUuid(value.revisionId) ||
    !isUuid(value.drawingId) ||
    !isNullableString(value.drawingNumber) ||
    !isNullableString(value.title) ||
    !TRANSMITTAL_DISCIPLINES.includes(value.discipline) ||
    typeof value.revisionCode !== "string" ||
    !isNullableString(value.currentStatus)
  ) {
    return null;
  }
  return {
    revisionId: value.revisionId,
    drawingId: value.drawingId,
    drawingNumber: value.drawingNumber,
    title: value.title,
    discipline: value.discipline,
    revisionCode: value.revisionCode,
    currentStatus: value.currentStatus,
  };
}

/** One transmittal record (S06); null when it does not have the documented shape. */
export function parseTransmittalRecord(value) {
  if (!value || typeof value !== "object" || !SIDES.has(value.viewerSide) || typeof value.projectId !== "string")
    return null;
  const t = value.transmittal;
  const summary = parseTransmittalSummary(t);
  if (!summary) return null;
  if (
    !isTime(t.createdAt) ||
    typeof t.createdByLabel !== "string" ||
    !isNullableString(t.issuedByLabel) ||
    !isNullableString(t.receivedByLabel) ||
    typeof t.hasCoverLetter !== "boolean" ||
    !Array.isArray(t.documents) ||
    !Array.isArray(t.reviewers)
  ) {
    return null;
  }
  const documents = t.documents.map(parseDocument);
  const reviewers = t.reviewers.map((reviewer) =>
    reviewer && typeof reviewer.label === "string" && isNullableTime(reviewer.assignedAt)
      ? { label: reviewer.label, assignedAt: reviewer.assignedAt }
      : null,
  );
  if (documents.includes(null) || reviewers.includes(null)) return null;
  return {
    projectId: value.projectId,
    viewerSide: value.viewerSide,
    transmittal: {
      ...summary,
      createdAt: t.createdAt,
      createdByLabel: t.createdByLabel,
      issuedByLabel: t.issuedByLabel,
      receivedByLabel: t.receivedByLabel,
      hasCoverLetter: t.hasCoverLetter,
      documents,
      reviewers,
    },
  };
}

/** Filters chosen in the address; anything unknown means "all". */
export function transmittalFilters(query) {
  const stage = typeof query?.stage === "string" && TRANSMITTAL_STAGES.includes(query.stage) ? query.stage : null;
  const discipline =
    typeof query?.discipline === "string" && TRANSMITTAL_DISCIPLINES.includes(query.discipline)
      ? query.discipline
      : null;
  return { stage, discipline };
}

export function filterTransmittals(items, { stage, discipline }) {
  return items.filter(
    (item) =>
      (stage === null || item.stage === stage) && (discipline === null || item.disciplines.includes(discipline)),
  );
}

/** Whole days since the owner logged receipt, only while the package is still under review; otherwise null. */
export function daysInReview(item, now) {
  if (item.stage !== "under-review" || item.receivedAt === null) return null;
  return Math.max(0, Math.floor((now - Date.parse(item.receivedAt)) / DAY_MS));
}

export function transmittalCounts(items) {
  const counts = { draft: 0, "awaiting-receipt": 0, "under-review": 0, decided: 0, overdue: 0 };
  for (const item of items) {
    counts[item.stage] += 1;
    if (item.overdue) counts.overdue += 1;
  }
  return counts;
}

export function transmittalRegisterHref(projectId, filters = {}) {
  const params = new URLSearchParams();
  if (filters.stage) params.set("stage", filters.stage);
  if (filters.discipline) params.set("discipline", filters.discipline);
  const query = params.toString();
  return `/dashboard/projects/${encodeURIComponent(projectId)}/design/transmittals${query ? `?${query}` : ""}`;
}

export function transmittalRecordHref(projectId, transmittalId) {
  return `/dashboard/projects/${encodeURIComponent(projectId)}/design/transmittals/${encodeURIComponent(transmittalId)}`;
}
