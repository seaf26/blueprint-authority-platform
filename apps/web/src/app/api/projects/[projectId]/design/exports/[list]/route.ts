import { NextResponse } from "next/server";

import {
  csvDateTime,
  EXPORT_LISTS,
  type ExportList,
  exportFileName,
  parseApprovalLog,
  reviewTimeSummary,
  toCsv,
} from "@/app/(main)/dashboard/projects/[projectId]/design/design-exports.mjs";
import { latestRevision } from "@/app/(main)/dashboard/projects/[projectId]/design/drawings-overview.mjs";
import { parseTransmittalRegister } from "@/app/(main)/dashboard/projects/[projectId]/design/transmittals/transmittal-register.mjs";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  permittedProjectDetails,
  projectDesignComments,
  projectDesignDrawingRevisionsMany,
  projectDesignDrawings,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Comments are read 100 at a time; a register longer than this is refused rather than cut short silently.
const MAX_COMMENT_PAGES = 100;

type Rows = { header: string[]; rows: (string | number | null)[][] };
type Outcome = Rows | "unauthenticated" | "inaccessible" | "unavailable";

const json = (status: string, httpStatus: number) =>
  NextResponse.json({ status }, { status: httpStatus, headers: { "Cache-Control": "private, no-store" } });

/**
 * Owner decision 2026-12-06: a design list downloaded as CSV holds exactly the rows the reader's own session can read
 * on screen. The download is recorded first; when it cannot be recorded, nothing is sent.
 */
export async function POST(request: Request, { params }: { params: Promise<{ projectId: string; list: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return json("invalid", 403);
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return json("unauthenticated", 401);
  const { projectId, list } = await params;
  if (!UUID.test(projectId) || !EXPORT_LISTS.includes(list as ExportList)) return json("invalid", 404);
  const exportList = list as ExportList;

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") return json("unauthenticated", 401);
  if (project.status !== "ready") return json("inaccessible", 404);
  const locale =
    project.project.settings.uiLocale ??
    resolveDashboardLocale(readCookie(request.headers.get("cookie"), "ba_locale") ?? undefined);
  const timeZone = project.project.settings.timezone ?? "UTC";

  const outcome = await readRows(handle, projectId, exportList, locale, timeZone);
  if (outcome === "unauthenticated") return json("unauthenticated", 401);
  if (outcome === "inaccessible") return json("inaccessible", 404);
  if (outcome === "unavailable") return json("unavailable", 502);

  const recorded = await onboardingSessionRequest(handle, "POST", `/api/v1/projects/${projectId}/design/exports`, {
    list: exportList,
    format: "csv",
    rowCount: outcome.rows.length,
  });
  if (recorded.status === "unauthenticated") return json("unauthenticated", 401);
  if (recorded.status !== "ok") return json("not-recorded", 502);

  return new NextResponse(toCsv(outcome.header, outcome.rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(exportList, projectId, new Date())}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Export-Rows": String(outcome.rows.length),
    },
  });
}

async function readRows(
  handle: string,
  projectId: string,
  list: ExportList,
  locale: "en" | "ar",
  timeZone: string,
): Promise<Outcome> {
  const copy = dashboardMessages[locale].designExports;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;

  if (list === "drawings") {
    const result = await projectDesignDrawings(handle, projectId);
    if (result.status !== "ready") return result.status;
    const design = dashboardMessages[locale].workspace.design;
    const statuses = design.drawingsOverview.revisionStatuses as Record<string, string>;
    const rows: Rows["rows"] = [];
    const revisionMap = await projectDesignDrawingRevisionsMany(handle, projectId, result.drawings.map((drawing) => drawing.id));
    for (const drawing of result.drawings) {
      const revisions = revisionMap.get(drawing.id) ?? { status: "unavailable" as const };
      if (revisions.status === "unauthenticated") return "unauthenticated";
      if (revisions.status !== "ready") return "unavailable";
      const latest = latestRevision(revisions.revisions);
      rows.push([
        drawing.drawingNumber,
        drawing.title,
        disciplines[drawing.discipline],
        drawing.drawingType,
        drawing.scale,
        latest?.revisionCode ?? null,
        latest ? (statuses[latest.status] ?? latest.status) : design.drawingsOverview.noRevision,
        csvDateTime(drawing.registeredAt, timeZone),
      ]);
    }
    const c = copy.drawingColumns;
    return { header: [c.number, c.title, c.discipline, c.type, c.scale, c.revision, c.status, c.registered], rows };
  }

  if (list === "comments") {
    const rows: Rows["rows"] = [];
    let cursor: string | null = null;
    for (let page = 0; ; page++) {
      if (page >= MAX_COMMENT_PAGES) return "unavailable";
      const result = await projectDesignComments(handle, projectId, cursor, 100);
      if (result.status !== "ready") return result.status;
      for (const comment of result.comments) {
        rows.push([
          comment.drawingNumber,
          disciplines[comment.discipline],
          copy.classifications[comment.classification],
          copy.commentStates[comment.state],
          comment.text,
          csvDateTime(comment.recordedAt, timeZone),
          comment.id,
        ]);
      }
      if (result.nextCursor === null) break;
      cursor = result.nextCursor;
    }
    const c = copy.commentColumns;
    return { header: [c.drawing, c.discipline, c.classification, c.state, c.text, c.recorded, c.id], rows };
  }

  if (list === "transmittals") {
    const result = await onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/transmittals`);
    if (result.status === "unauthenticated") return "unauthenticated";
    if (result.status === "failed" && result.httpStatus === 404) return "inaccessible";
    const register = result.status === "ok" ? parseTransmittalRegister(result.data) : null;
    if (!register || register.projectId !== projectId) return "unavailable";
    const stages = dashboardMessages[locale].transmittalRegister.stages;
    const rows: Rows["rows"] = register.items.map((item) => [
      item.issueNumber,
      stages[item.stage],
      item.disciplines.map((discipline) => disciplines[discipline]).join(" / "),
      item.drawingCount,
      item.consultantLabel,
      item.recipientLabel,
      csvDateTime(item.sentAt, timeZone),
      csvDateTime(item.receivedAt, timeZone),
      csvDateTime(item.reviewDueAt, timeZone),
      item.overdue ? copy.yes : copy.no,
    ]);
    const c = copy.transmittalColumns;
    return {
      header: [c.number, c.stage, c.disciplines, c.drawings, c.from, c.to, c.sent, c.received, c.due, c.overdue],
      rows,
    };
  }

  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/approval-log`);
  if (result.status === "unauthenticated") return "unauthenticated";
  if (result.status === "failed" && result.httpStatus === 404) return "inaccessible";
  const log = result.status === "ok" ? parseApprovalLog(result.data) : null;
  if (!log || log.projectId !== projectId) return "unavailable";
  if (list === "review-times") {
    // The same reviews the report page lists: decided, with a recorded receipt. Days to two decimals.
    const c = copy.reviewColumns;
    return {
      header: [c.drawing, c.title, c.discipline, c.revision, c.received, c.decided, c.decision, c.days],
      rows: reviewTimeSummary(log.items).reviews.map((item) => [
        item.drawingNumber,
        item.drawingTitle,
        disciplines[item.discipline],
        item.revisionCode,
        csvDateTime(item.receivedAt, timeZone),
        csvDateTime(item.decidedAt, timeZone),
        copy.decisions[item.decision],
        item.reviewDays.toFixed(2),
      ]),
    };
  }
  const rows: Rows["rows"] = log.items.map((item) => [
    csvDateTime(item.decidedAt, timeZone),
    item.drawingNumber,
    item.drawingTitle,
    disciplines[item.discipline],
    item.revisionCode,
    copy.decisions[item.decision],
    item.reason,
    item.technicalSignerLabel,
    item.decidedByLabel,
  ]);
  const c = copy.approvalColumns;
  return {
    header: [c.decided, c.drawing, c.title, c.discipline, c.revision, c.decision, c.reason, c.signer, c.decider],
    rows,
  };
}
