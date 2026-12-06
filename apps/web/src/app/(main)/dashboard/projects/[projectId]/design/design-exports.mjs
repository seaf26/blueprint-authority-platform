// Owner decision 2026-12-06 (reports and exports): anyone who can see a design list may download exactly those rows
// as CSV, and every download is recorded in the activity log. These helpers only shape what the list reads returned.

export const EXPORT_LISTS = Object.freeze(["drawings", "comments", "transmittals", "approval-log", "review-times"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];
// A cell starting with one of these could run as a formula when the file is opened in a spreadsheet.
const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV cell: empty for null, formula starts neutralised with a leading apostrophe, quoted when needed. */
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The whole file: a byte-order mark so spreadsheets read Arabic as UTF-8, then CRLF-separated rows. */
export function toCsv(header, rows) {
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** A sortable date and time in the project's time zone, the same in every language: 2026-12-05 09:00. */
export function csvDateTime(iso, timeZone) {
  if (typeof iso !== "string" || !Number.isFinite(Date.parse(iso))) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

/** An ASCII file name: list, the start of the project ID, and the day it was made (UTC). */
export function exportFileName(list, projectId, at) {
  return `${list}-${String(projectId).slice(0, 8).toLowerCase()}-${at.toISOString().slice(0, 10)}.csv`;
}

/** The approval log read; null when any part is not understood, so no half list is shown or exported. */
export function parseApprovalLog(value) {
  if (!value || typeof value !== "object" || typeof value.projectId !== "string" || !UUID.test(value.projectId)) {
    return null;
  }
  if (!Number.isInteger(value.disciplines) || value.disciplines < 1 || value.disciplines > 5) return null;
  if (typeof value.truncated !== "boolean" || !Array.isArray(value.items) || value.items.length > 500) return null;
  const text = (item) => typeof item === "string" && item.length > 0;
  const nullableText = (item) => item === null || typeof item === "string";
  const items = [];
  for (const row of value.items) {
    if (!row || typeof row !== "object") return null;
    if (![row.decisionId, row.drawingId, row.revisionId].every((id) => typeof id === "string" && UUID.test(id)))
      return null;
    if (!text(row.drawingNumber) || typeof row.drawingTitle !== "string" || !text(row.revisionCode)) return null;
    if (!DISCIPLINES.includes(row.discipline) || !["approved", "rejected"].includes(row.decision)) return null;
    if (!nullableText(row.reason) || !nullableText(row.technicalSignerLabel) || !nullableText(row.decidedByLabel))
      return null;
    if (typeof row.decidedAt !== "string" || !Number.isFinite(Date.parse(row.decidedAt))) return null;
    const received = row.receivedAt ?? null;
    if (received !== null && (typeof received !== "string" || !Number.isFinite(Date.parse(received)))) return null;
    const days = row.reviewDays ?? null;
    if (days !== null && (typeof days !== "number" || !Number.isFinite(days) || days < 0)) return null;
    if ((received === null) !== (days === null)) return null;
    items.push({
      decisionId: row.decisionId,
      drawingId: row.drawingId,
      drawingNumber: row.drawingNumber,
      drawingTitle: row.drawingTitle,
      discipline: row.discipline,
      revisionId: row.revisionId,
      revisionCode: row.revisionCode,
      decision: row.decision,
      reason: row.reason,
      technicalSignerLabel: row.technicalSignerLabel,
      decidedByLabel: row.decidedByLabel,
      decidedAt: row.decidedAt,
      receivedAt: received,
      reviewDays: days,
    });
  }
  return { projectId: value.projectId, disciplines: value.disciplines, truncated: value.truncated, items };
}

/**
 * The review-time report: decided reviews with a recorded receipt, per discipline and overall. Review time runs from
 * the Owner's first recorded receipt of the revision to the CEO's decision, the same rule as the dashboard average.
 */
export function reviewTimeSummary(items) {
  const reviewed = items.filter((item) => item.reviewDays !== null);
  const summarise = (rows) =>
    rows.length === 0
      ? { decided: 0, averageDays: null, longestDays: null }
      : {
          decided: rows.length,
          averageDays: Math.round((rows.reduce((sum, row) => sum + row.reviewDays, 0) / rows.length) * 1000) / 1000,
          longestDays: Math.max(...rows.map((row) => row.reviewDays)),
        };
  return {
    disciplines: DISCIPLINES.map((discipline) => ({
      discipline,
      ...summarise(reviewed.filter((row) => row.discipline === discipline)),
    })).filter((row) => row.decided > 0),
    overall: summarise(reviewed),
    reviews: reviewed,
    withoutReceipt: items.length - reviewed.length,
  };
}
