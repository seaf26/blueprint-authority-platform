const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(["assigned", "returned", "approved", "overdue"]);
const SYSTEM_NOTICE_CODES = new Set([
  "grade-dispute-decision-recorded",
  "grade-d-ncr-recorded",
  "grade-d-ncr-response-submitted",
  "grade-d-ncr-closed",
  "grade-d-ncr-instructions-ready",
  "manual-ncr-response-submitted",
  "rfi-response-issued",
  "meeting-action-completed",
  "shop-drawing-first-rejection-warning",
  "shop-drawing-second-rejection-warning",
  "shop-drawing-third-rejection-escalation",
  "site-inspection-sla-breach-recorded",
  "site-team-change-approved",
  "site-team-change-rejected",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isAllowedTargetPath(targetPath) {
  if (targetPath.startsWith("/dashboard/site?")) return true;
  // The monthly quality report notice (spec 340s) links to its own page.
  const report = /^\/dashboard\/site\/quality-report\?projectId=([0-9a-f-]{36})&contractId=([0-9a-f-]{36})&month=\d{4}-\d{2}$/i.exec(targetPath);
  if (report && report.slice(1).every((id) => UUID.test(id))) return true;
  const target = /^\/dashboard\/site\/inspections\/([0-9a-f-]{36})\?projectId=([0-9a-f-]{36})&contractId=([0-9a-f-]{36})$/i.exec(targetPath);
  if (target && target.slice(1).every((id) => UUID.test(id))) return true;
  const teamChange = /^\/dashboard\/projects\/([0-9a-f-]{36})\/contracts\/([0-9a-f-]{36})\/team#site-team-change-([0-9a-f-]{36})$/i.exec(targetPath);
  return Boolean(teamChange && teamChange.slice(1).every((id) => UUID.test(id)));
}

/** Validate and project an authorized Site notification snapshot for UI use. */
export function parseSiteNotificationInbox(value) {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    value.items.length > 50 ||
    !Array.isArray(value.mutedCategories) ||
    value.mutedCategories.some((category) => !CATEGORIES.has(category)) ||
    new Set(value.mutedCategories).size !== value.mutedCategories.length ||
    !Number.isSafeInteger(value.unreadCount) ||
    value.unreadCount < 0
  ) {
    return null;
  }

  const items = [];
  for (const item of value.items) {
    if (
      !isRecord(item) ||
      !UUID.test(item.id ?? "") ||
      !CATEGORIES.has(item.category) ||
      typeof item.title !== "string" ||
      item.title.trim().length === 0 ||
      item.title.length > 255 ||
      (item.systemNoticeCode !== null &&
        (typeof item.systemNoticeCode !== "string" || !SYSTEM_NOTICE_CODES.has(item.systemNoticeCode))) ||
      typeof item.targetPath !== "string" ||
      !isAllowedTargetPath(item.targetPath) ||
      (item.readAt !== null && (typeof item.readAt !== "string" || !Number.isFinite(Date.parse(item.readAt)))) ||
      typeof item.occurredAt !== "string" ||
      !Number.isFinite(Date.parse(item.occurredAt))
    ) {
      return null;
    }

    items.push({
      id: item.id,
      category: item.category,
      title: item.title.trim(),
      systemNoticeCode: item.systemNoticeCode,
      targetPath: item.targetPath,
      readAt: item.readAt,
      occurredAt: item.occurredAt,
    });
  }

  return { items, unreadCount: value.unreadCount, mutedCategories: [...value.mutedCategories] };
}
