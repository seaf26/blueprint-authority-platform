import { NextResponse } from "next/server";

import {
  ACTIVITY_PHASES,
  type ActivityPhase,
  activityActionKey,
  activityApiPath,
  parseActivityLog,
} from "@/app/(main)/dashboard/projects/[projectId]/activity/activity-log.mjs";
import { approvedPaymentLedger } from "@/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-ledger";
import { csvDateTime, toCsv } from "@/app/(main)/dashboard/projects/[projectId]/design/design-exports.mjs";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currencyDecimals } from "@/lib/i18n/money.mjs";
import {
  permittedProjectDetails,
  projectContracts,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTS = ["activity-log", "payment-ledger"] as const;
type ProjectList = (typeof LISTS)[number];
// The log is read 50 at a time; a log longer than 10,000 actions is refused rather than cut short silently.
const MAX_ACTIVITY_PAGES = 200;

type Rows = { header: string[]; rows: (string | number | null)[][] };
type Failure = "unauthenticated" | "inaccessible" | "unavailable";

const json = (status: string, httpStatus: number) =>
  NextResponse.json({ status }, { status: httpStatus, headers: { "Cache-Control": "private, no-store" } });

/**
 * Owner decision 2026-12-06: a project-wide list (the activity log) or a contract list (the payment ledger) downloaded
 * as CSV holds exactly the rows the reader's own session can read on screen, with the same filter. The download is recorded first; when it cannot be recorded, nothing is sent.
 */
export async function POST(request: Request, { params }: { params: Promise<{ projectId: string; list: string }> }) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) return json("invalid", 403);
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return json("unauthenticated", 401);
  const { projectId, list } = await params;
  if (!UUID.test(projectId) || !LISTS.includes(list as ProjectList)) return json("invalid", 404);
  const search = new URL(request.url).searchParams;
  const requested = list === "activity-log" ? search.get("phase") : null;
  if (requested !== null && !ACTIVITY_PHASES.includes(requested as ActivityPhase)) return json("invalid", 404);
  const phase = requested as ActivityPhase | null;
  // The payment ledger belongs to one contract of the project, named in the address.
  const contractId = list === "payment-ledger" ? search.get("contract") : null;
  if (list === "payment-ledger" && (contractId === null || !UUID.test(contractId))) return json("invalid", 404);

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") return json("unauthenticated", 401);
  // Like the screens, the project's language and time zone are used when the reader can open the project; a contract
  // party who reads only the contract (a contractor) gets their own language and UTC. The list read decides access.
  const settings = project.status === "ready" ? project.project.settings : null;
  const locale =
    settings?.uiLocale ?? resolveDashboardLocale(readCookie(request.headers.get("cookie"), "ba_locale") ?? undefined);
  const timeZone = settings?.timezone ?? "UTC";

  const outcome = contractId
    ? await ledgerRows(handle, projectId, contractId, locale, timeZone)
    : await activityRows(handle, projectId, phase, locale, timeZone);
  if (typeof outcome === "string") {
    return json(outcome, { unauthenticated: 401, inaccessible: 404, unavailable: 502 }[outcome]);
  }

  const recorded = await onboardingSessionRequest(handle, "POST", `/api/v1/projects/${projectId}/exports`, {
    list,
    rowCount: outcome.rows.length,
    ...(phase ? { phase } : {}),
    ...(contractId ? { contractId } : {}),
  });
  if (recorded.status === "unauthenticated") return json("unauthenticated", 401);
  if (recorded.status !== "ok") return json("not-recorded", 502);

  const date = csvDateTime(new Date().toISOString(), timeZone).slice(0, 10);
  const name = contractId
    ? `payment-ledger-${contractId.slice(0, 8)}-${date}.csv`
    : `activity-log${phase ? `-${phase}` : ""}-${projectId.slice(0, 8)}-${date}.csv`;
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

/** Minor units as plain main-unit text for a spreadsheet: 14250050 EGP -> "142500.50". */
function amount(minor: number | null, currency: string | null) {
  if (minor === null || !Number.isSafeInteger(minor)) return null;
  const decimals = currencyDecimals(currency);
  const digits = String(Math.abs(minor)).padStart(decimals + 1, "0");
  const whole = decimals === 0 ? digits : digits.slice(0, -decimals);
  return `${minor < 0 ? "-" : ""}${whole}${decimals === 0 ? "" : `.${digits.slice(-decimals)}`}`;
}

/** The Owner-approved certificate ledger, exactly the rows the Payments page shows this reader. */
async function ledgerRows(
  handle: string,
  projectId: string,
  contractId: string,
  locale: "en" | "ar",
  timeZone: string,
): Promise<Rows | Failure> {
  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") return "unauthenticated";
  if (contracts.status !== "ready" || !contracts.contracts.some((item) => item.id === contractId))
    return "inaccessible";
  const ledger = await approvedPaymentLedger(handle, contractId, timeZone);
  if (ledger.status !== "ready") return ledger.status;
  const copy = dashboardMessages[locale].workspace.paymentsOverview;
  const yesNo = dashboardMessages[locale].designExports;
  const c = copy.ledgerCsv;
  return {
    header: [c.ipc, c.approved, c.currency, c.amount, c.paid, c.balance, c.due, c.overdue, c.status],
    rows: ledger.rows.map((row) => [
      row.ipcId,
      csvDateTime(row.issuedAt, timeZone),
      row.currency,
      amount(row.approvedMinor, row.currency),
      amount(row.paidMinor, row.currency),
      amount(row.balanceMinor, row.currency),
      // A due date is a calendar day; keep it as written (2026-12-31), or the day in the project time zone.
      row.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate)
        ? row.dueDate
        : csvDateTime(row.dueDate, timeZone).slice(0, 10) || null,
      row.overdue ? yesNo.yes : yesNo.no,
      copy.statuses[row.status],
    ]),
  };
}

async function activityRows(
  handle: string,
  projectId: string,
  phase: ActivityPhase | null,
  locale: "en" | "ar",
  timeZone: string,
): Promise<Rows | Failure> {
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
