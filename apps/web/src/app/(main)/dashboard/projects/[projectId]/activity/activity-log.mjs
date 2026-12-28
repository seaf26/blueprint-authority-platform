// Stitch S15: project activity log helpers. The API decides who sees what (owner decision 2026-12-06:
// the owner company sees every company's actions, others only their own); these helpers only read and present it.

export const ACTIVITY_PHASES = Object.freeze(["project", "design", "tender", "contract", "site", "payments"]);

/** Action codes with their own plain-language label. Anything else falls back to a phase label plus the code. */
export const ACTIVITY_ACTION_KEYS = Object.freeze([
  "project.created",
  "project.settings.locale.changed",
  "project.settings.regional.changed",
  "appointed",
  "ended",
  "design.discipline.configure",
  "design.discipline.freeze",
  "design.discipline.unfreeze",
  "design.drawing.register",
  "design.drawing.submit",
  "design.revision.reserve",
  "design.revision.attach-evidence",
  "design.signoff.record",
  "design.ceo.approve",
  "design.ceo.reject",
  "design.transmittal.draft.create",
  "design.transmittal.cover-letter.attach",
  "design.transmittal.issue",
  "design.transmittal.receive",
  "design.export.drawings",
  "design.export.comments",
  "design.export.transmittals",
  "design.export.approval-log",
  "design.export.review-times",
  "project.export.activity-log",
  "project.profile.changed",
  "design.comment.raise",
  "design.comment.respond",
  "design.comment.close",
  "design.concept.submit",
  "design.concept.approve",
  "design.dependency.record",
  "design.dependency.close",
  "tender.publish",
  "tender.register",
  "tender.prequalification.submit",
  "tender.prequalification.evidence-upload",
  "tender.prequalification.evaluate",
  "tender.bid.submit",
  "tender.bid.evidence-upload",
  "tender.bid.financial-envelope-upload",
  "tender.evaluation.configure",
  "tender.technical-assessment.record",
  "tender.opening.configure",
  "tender.opening.attend",
  "tender.export.award-report",
  "contracts.site-handover.create",
  "contracts.site-handover.attach",
  "contracts.site-handover.revise",
  "contracts.site-handover.sign",
  "site.ir.submit",
  "site.ir.claim",
  "site.ir.reassign",
  "site.ir.send",
  "site.ir.grade-a",
  "site.ir.grade-b",
  "site.ir.grade-c",
  "site.ir.grade-d",
  "site.drawing.submit",
  "site.drawing.review",
  "site.daily-report.submit",
  "payments.ipc.submit",
  "payments.ipc.qs-certify",
  "payments.ipc.re-certify",
  "payments.ipc.owner-approve",
  "payments.ipc.payment.installment.verify",
  "payments.ipc.receipt.confirm",
  "payments.ipc.variation-claim",
  "payments.ipc.variation-check",
  "payments.ipc.variation-certify",
  "payments.ipc.variation-send-back",
  "payments.variation-order.propose",
  "payments.export.payment-ledger",
  "payments.export.payment-accounting",
  "design.site-note.created",
  "design.site-note.withdrawn",
  "contracts.draft.created",
  "contracts.draft.saved",
  "contracts.draft.boq-set",
  "contracts.draft.terms-set",
  "contracts.draft.payment-rules-set",
  "contracts.activated",
  "contracts.signature-recorded",
  "contracts.site-handover.created",
  "contracts.site-handover.revised",
  "contracts.site-handover.attachment-added",
  "contracts.site-handover.signature-recorded",
  "contracts.programme.decision",
  "contracts.programme.milestone-date-variance.recorded",
  "contracts.practical-completion-certificate",
  "contracts.completion-configuration",
  "contracts.defect",
  "contracts.defect-correction",
  "contracts.defect-closure-decision",
  "contracts.site-inspection-sla.configured",
  "contracts.team-chat.message-posted",
  "payments.ipc.draft.save",
  "payments.ipc.draft.submit",
  "payments.ipc.draft.discard",
  "payments.ipc.approved-payable-set",
  "payments.ipc.owner-dispute",
  "payments.ipc.owner-dispute.re-review",
  "payments.ipc.quantity-dispute.submit",
  "payments.ipc.quantity-dispute.re-review",
  "payments.ipc.quantity-dispute.escalate",
  "payments.ipc.quantity-dispute.owner-resolve",
  "payments.ipc.re-return-to-qs",
  "payments.variation-order.owner-value-approve",
  "payments.variation-order.re-scope-approve",
  "payments.contract.advance.approve",
  "payments.contract.retention.approve",
  "payments.contract.settlement.approve",
  "payments.contract.payment.transfer",
  "payments.contract.payment.receipt",
  "payments.contract.file.download",
  "payments.contract.rules.prepare",
  "payments.contract.rules.confirm",
  "payments.contract.rules.refuse",
  "payments.contract.rules.withdraw",
  "site.daily-report.issue",
  "site.daily-report.revise",
  "site.drawing.dispute",
  "site.drawing.markup.create",
  "site.drawing.markup.update",
  "site.drawing.markup.share",
  "site.drawing.markup.discard",
  "site.ir.coordinate",
  "site.ir.correction-resubmit",
  "site.ir.dispute",
  "site.ir.dispute.review",
  "site.ir.dispute.escalate",
  "site.ir.dispute.finalize",
  "site.ir.dispute.release",
  "site.meeting.issue",
  "site.meeting.followup.issue",
  "site.meeting.action.complete",
  "site.ncr.raise",
  "site.ncr.respond",
  "site.ncr.review",
  "site.ncr.close",
  "site.ncr.deadline.change",
  "site.grade-d-ncr.respond",
  "site.grade-d-ncr.review",
  "site.grade-d-ncr.close",
  "site.rfi.submit",
  "site.rfi.assign",
  "site.rfi.answer",
  "site.outage.verify",
  "site.quality.alert-rule.configure",
  "site.team.change.request",
  "site.team.change.review",
  "site.team.cv.upload",
  "site.team.member.commence",
  "tender.addendum.publish",
  "tender.addendum.acknowledge",
  "tender.bid-deadline.extend",
  "tender.bid.revise",
  "tender.bid.team-cv-upload",
  "tender.clarification.submit",
  "tender.clarification.answer",
  "tender.bidder-clarification.request",
  "tender.bidder-clarification.portal-response.submit",
  "tender.evaluation.criteria-amend",
  "tender.prequalification.submit-late",
  "tender.alternative.created",
  "tender.alternative.evidence-uploaded",
  "tender.alternative.decision-recorded",
  "tender.work-field.created",
  "tender.criteria-version.created",
  "tender.criteria-version.activated",
  "tender.award.approve",
  "tender.loa.issued",
  "tender.loa.respond",
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURSOR = /^[A-Za-z0-9_-]{1,200}$/;
const VIEWER_SIDES = new Set(["owner", "participant"]);
const SIDES = new Set(["owner", "other"]);

const isUuid = (value) => typeof value === "string" && UUID.test(value);
const isNullableUuid = (value) => value === null || isUuid(value);
const isNullableString = (value) => value === null || typeof value === "string";

/** One activity row; null when it does not have the documented shape. */
export function parseActivityItem(value) {
  if (!value || typeof value !== "object") return null;
  const v = value;
  if (
    !isUuid(v.eventId) ||
    !ACTIVITY_PHASES.includes(v.phase) ||
    typeof v.action !== "string" ||
    v.action.length === 0 ||
    typeof v.occurredAt !== "string" ||
    !Number.isFinite(Date.parse(v.occurredAt)) ||
    !isNullableString(v.actorLabel) ||
    !isNullableString(v.companyLabel) ||
    !SIDES.has(v.side) ||
    !isNullableUuid(v.recordId) ||
    !isNullableUuid(v.contractId)
  ) {
    return null;
  }
  return {
    id: v.eventId,
    phase: v.phase,
    action: v.action,
    occurredAt: v.occurredAt,
    actorLabel: v.actorLabel,
    companyLabel: v.companyLabel,
    side: v.side,
    recordId: v.recordId,
    contractId: v.contractId,
  };
}

/** One page of the log; null when any part is not understood, so the page never shows half an answer. */
export function parseActivityLog(value) {
  if (!value || typeof value !== "object" || !VIEWER_SIDES.has(value.viewerSide) || !Array.isArray(value.items)) {
    return null;
  }
  if (typeof value.projectId !== "string" || !(value.nextCursor === null || CURSOR.test(value.nextCursor))) return null;
  const items = value.items.map(parseActivityItem);
  if (items.includes(null)) return null;
  return { projectId: value.projectId, viewerSide: value.viewerSide, items, nextCursor: value.nextCursor };
}

/** The phase filter and page cursor from the address bar; anything unexpected is ignored. */
export function activityQuery(searchParams) {
  const first = (value) => (Array.isArray(value) ? value[0] : value);
  const phase = first(searchParams?.phase);
  const before = first(searchParams?.before);
  return {
    phase: typeof phase === "string" && ACTIVITY_PHASES.includes(phase) ? phase : null,
    before: typeof before === "string" && CURSOR.test(before) ? before : null,
  };
}

export function activityLogHref(projectId, { phase = null, before = null } = {}) {
  const params = new URLSearchParams();
  if (phase) params.set("phase", phase);
  if (before) params.set("before", before);
  const query = params.toString();
  return `/dashboard/projects/${encodeURIComponent(projectId)}/activity${query ? `?${query}` : ""}`;
}

/** The API path for one page; only known values are passed on. */
export function activityApiPath(projectId, query) {
  const params = new URLSearchParams();
  if (query.phase) params.set("phase", query.phase);
  if (query.before) params.set("before", query.before);
  const suffix = params.toString();
  return `/api/v1/projects/${encodeURIComponent(projectId)}/activity${suffix ? `?${suffix}` : ""}`;
}

/** Which copy entry names this action: its own label, a generic file label, or null for the phase fallback. */
export function activityActionKey(action) {
  if (ACTIVITY_ACTION_KEYS.includes(action)) return action;
  if (action.endsWith(".download.completed")) return "file-downloaded";
  if (action.endsWith(".preview.completed") || action.endsWith(".viewer.opened")) return "file-opened";
  return null;
}

/**
 * Where a row can take the reader. Pages still check access themselves; this only builds the address.
 * Owner decision 2026-12-09: a transmittal row gets no link when the reader cannot open transmittals.
 */
export function activityRecordHref(projectId, item, links = { canOpenTransmittals: true }) {
  const project = `/dashboard/projects/${encodeURIComponent(projectId)}`;
  if (item.action.startsWith("design.transmittal.") && item.recordId) {
    return links.canOpenTransmittals ? `${project}/design/transmittals/${encodeURIComponent(item.recordId)}` : null;
  }
  if (item.contractId) {
    const contract = `${project}/contracts/${encodeURIComponent(item.contractId)}`;
    return item.phase === "payments" ? `${contract}/payments` : contract;
  }
  return null;
}

function dayKeyFormatter(timeZone) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone });
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" });
  }
}

/** Rows grouped by calendar day in the project time zone, keeping the API's newest-first order. */
export function groupActivityByDay(items, timeZone) {
  const format = dayKeyFormatter(timeZone);
  const groups = [];
  for (const item of items) {
    const day = format.format(new Date(item.occurredAt));
    const last = groups.at(-1);
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}
