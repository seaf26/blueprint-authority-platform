import { NextResponse } from "next/server";

import {
  ACTIVITY_PHASES,
  type ActivityPhase,
  activityActionKey,
  activityApiPath,
  parseActivityLog,
} from "@/app/(main)/dashboard/projects/[projectId]/activity/activity-log.mjs";
import { csvDateTime, toCsv } from "@/app/(main)/dashboard/projects/[projectId]/design/design-exports.mjs";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  permittedProjectDetails,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTS = ["activity-log"] as const;
type ProjectList = (typeof LISTS)[number];
// The log is read 50 at a time; a log longer than 10,000 actions is refused rather than cut short silently.
const MAX_ACTIVITY_PAGES = 200;

type Rows = { header: string[]; rows: (string | number | null)[][] };

const json = (status: string, httpStatus: number) =>
  NextResponse.json({ status }, { status: httpStatus, headers: { "Cache-Control": "private, no-store" } });

/**
 * Owner decision 2026-12-06: a project-wide list downloaded as CSV holds exactly the rows the reader's own session can
 * read on screen, with the same filter. The download is recorded first; when it cannot be recorded, nothing is sent.
 */
export async function POST(request: Request, { params }: { params: Promise<{ projectId: string; list: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return json("invalid", 403);
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return json("unauthenticated", 401);
  const { projectId, list } = await params;
  if (!UUID.test(projectId) || !LISTS.includes(list as ProjectList)) return json("invalid", 404);
  const requested = new URL(request.url).searchParams.get("phase");
  if (requested !== null && !ACTIVITY_PHASES.includes(requested as ActivityPhase)) return json("invalid", 404);
  const phase = requested as ActivityPhase | null;

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") return json("unauthenticated", 401);
  if (project.status !== "ready") return json("inaccessible", 404);
  const locale =
    project.project.settings.uiLocale ??
    resolveDashboardLocale(readCookie(request.headers.get("cookie"), "ba_locale") ?? undefined);
  const timeZone = project.project.settings.timezone ?? "UTC";

  const outcome = await activityRows(handle, projectId, phase, locale, timeZone);
  if (typeof outcome === "string") {
    return json(outcome, { unauthenticated: 401, inaccessible: 404, unavailable: 502 }[outcome]);
  }

  const recorded = await onboardingSessionRequest(handle, "POST", `/api/v1/projects/${projectId}/exports`, {
    list: "activity-log",
    rowCount: outcome.rows.length,
    ...(phase ? { phase } : {}),
  });
  if (recorded.status === "unauthenticated") return json("unauthenticated", 401);
  if (recorded.status !== "ok") return json("not-recorded", 502);

  const date = csvDateTime(new Date().toISOString(), timeZone).slice(0, 10);
  const name = `activity-log${phase ? `-${phase}` : ""}-${projectId.slice(0, 8)}-${date}.csv`;
  return new NextResponse(toCsv(outcome.header, outcome.rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Export-Rows": String(outcome.rows.length),
    },
  });
}

async function activityRows(
  handle: string,
  projectId: string,
  phase: ActivityPhase | null,
  locale: "en" | "ar",
  timeZone: string,
): Promise<Rows | "unauthenticated" | "inaccessible" | "unavailable"> {
  const copy = dashboardMessages[locale].activityLog;
  const columns = copy.csvColumns;
  const rows: Rows["rows"] = [];
  let before: string | null = null;
  let ownerView = false;
  for (let page = 0; ; page++) {
    if (page >= MAX_ACTIVITY_PAGES) return "unavailable";
    const result = await onboardingSessionRequest(handle, "GET", activityApiPath(projectId, { phase, before }));
    if (result.status === "unauthenticated") return "unauthenticated";
    if (result.status === "failed" && result.httpStatus === 404) return "inaccessible";
    const log = result.status === "ok" ? parseActivityLog(result.data) : null;
    if (!log || log.projectId !== projectId) return "unavailable";
    ownerView = log.viewerSide === "owner";
    for (const item of log.items) {
      const key = activityActionKey(item.action);
      const label =
        key && key in copy.actions
          ? copy.actions[key as keyof typeof copy.actions]
          : interpolate(copy.actions.fallback, { phase: copy.phases[item.phase] });
      rows.push([
        csvDateTime(item.occurredAt, timeZone),
        copy.phases[item.phase],
        label,
        item.action,
        item.actorLabel ?? copy.unknownActor,
        item.companyLabel ?? copy.unknownCompany,
        item.side === "owner" ? copy.sideOwner : copy.sideOther,
        item.recordId,
        item.contractId,
      ]);
    }
    if (log.nextCursor === null) break;
    before = log.nextCursor;
  }
  // Only the owner's view mixes companies, so only the owner's file carries the side column, as on screen.
  const header = [
    columns.when,
    columns.phase,
    columns.action,
    columns.code,
    columns.person,
    columns.company,
    columns.side,
    columns.record,
    columns.contract,
  ];
  if (ownerView) return { header, rows };
  return {
    header: header.filter((_, index) => index !== 6),
    rows: rows.map((row) => row.filter((_, index) => index !== 6)),
  };
}
