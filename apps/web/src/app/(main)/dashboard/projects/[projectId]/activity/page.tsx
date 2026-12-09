import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { ExportCsvButton } from "../design/export-csv-button";
import {
  ACTIVITY_PHASES,
  type ActivityItem,
  type ActivityLinkAccess,
  type ActivityQuery,
  type ActivityViewerSide,
  activityActionKey,
  activityApiPath,
  activityLogHref,
  activityQuery,
  activityRecordHref,
  groupActivityByDay,
  parseActivityLog,
} from "./activity-log.mjs";

type Props = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].activityLog;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

/** Stitch S15: the project's activity log, read-only, from the audit records each phase keeps. */
export default async function Page({ params, searchParams }: Props) {
  const [{ projectId }, search, cookieStore] = await Promise.all([params, searchParams, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const query = activityQuery(search);
  const [project, result, transmittalsProbe] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", activityApiPath(projectId, query)),
    // Owner decision 2026-12-09: link transmittal rows only for people who can open transmittals.
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(projectId)}/design/transmittals`),
  ]);
  const links = { canOpenTransmittals: transmittalsProbe.status === "ok" };
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  if (result.status === "failed" && result.httpStatus === 404) return <Unavailable locale={locale} />;
  const log = result.status === "ok" ? parseActivityLog(result.data) : null;
  if (log && log.projectId !== projectId) return <Unavailable locale={locale} />;

  const copy = dashboardMessages[locale].activityLog;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{copy.backToProject}</Link>
          </Button>
        }
      />
      {log ? (
        <ActivityList
          locale={locale}
          timeZone={timeZone}
          projectId={projectId}
          viewerSide={log.viewerSide}
          items={log.items}
          nextCursor={log.nextCursor}
          query={query}
          links={links}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.loadErrorTitle}</CardTitle>
            <CardDescription>{copy.loadErrorBody}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

function ActivityList({
  locale,
  timeZone,
  projectId,
  viewerSide,
  items,
  nextCursor,
  query,
  links,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  viewerSide: ActivityViewerSide;
  items: ActivityItem[];
  nextCursor: string | null;
  query: ActivityQuery;
  links: ActivityLinkAccess;
}) {
  const copy = dashboardMessages[locale].activityLog;
  const intlLocale = locale === "ar" ? "ar-EG" : "en-GB";
  const dayFormat = new Intl.DateTimeFormat(intlLocale, { dateStyle: "full", timeZone: "UTC" });
  const chip = "rounded-full border px-3 py-1 text-xs transition-colors";
  const groups = groupActivityByDay(items, timeZone);

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-muted-foreground text-sm leading-6">
          {viewerSide === "owner" ? copy.ownerNote : copy.participantNote} {copy.exportNote}
        </p>
        <ExportCsvButton
          locale={locale}
          projectId={projectId}
          list="activity-log"
          endpoint={`/api/projects/${encodeURIComponent(projectId)}/exports/activity-log${query.phase ? `?phase=${query.phase}` : ""}`}
        />
      </div>

      <nav aria-label={copy.filterPhase} className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground w-24 text-xs">{copy.filterPhase}</span>
        {[null, ...ACTIVITY_PHASES].map((phase) => {
          const active = phase === query.phase;
          return (
            <Link
              key={phase ?? "all"}
              href={activityLogHref(projectId, { phase })}
              aria-current={active ? "page" : undefined}
              className={active ? `${chip} border-foreground bg-foreground text-background` : `${chip} hover:bg-muted`}
            >
              {phase ? copy.phases[phase] : copy.filterAll}
            </Link>
          );
        })}
      </nav>

      {query.before ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">{copy.olderPageNote}</span>
          <Link
            className="underline-offset-4 hover:underline"
            href={activityLogHref(projectId, { phase: query.phase })}
          >
            {copy.backToNewest}
          </Link>
        </div>
      ) : null}

      {groups.length === 0 ? (
        <Card>
          <p className="text-muted-foreground px-4 py-6 text-sm" role="status">
            {query.phase ? copy.emptyFiltered : copy.empty}
          </p>
        </Card>
      ) : (
        groups.map((group) => (
          <section key={group.day} aria-labelledby={`day-${group.day}`} className="flex flex-col gap-2">
            <h2 id={`day-${group.day}`} className="text-sm font-semibold">
              {dayFormat.format(new Date(`${group.day}T12:00:00Z`))}
            </h2>
            <Card className="overflow-hidden p-0">
              <ol className="divide-y">
                {group.items.map((item) => (
                  <Row
                    key={item.id}
                    locale={locale}
                    timeZone={timeZone}
                    projectId={projectId}
                    item={item}
                    showSide={viewerSide === "owner"}
                    links={links}
                  />
                ))}
              </ol>
            </Card>
          </section>
        ))
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs">{interpolate(copy.timeZoneNote, { timeZone })}</p>
        {nextCursor ? (
          <Button asChild variant="outline">
            <Link href={activityLogHref(projectId, { phase: query.phase, before: nextCursor })}>{copy.loadOlder}</Link>
          </Button>
        ) : null}
      </div>
    </>
  );
}

function Row({
  locale,
  timeZone,
  projectId,
  item,
  showSide,
  links,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  item: ActivityItem;
  showSide: boolean;
  links: ActivityLinkAccess;
}) {
  const copy = dashboardMessages[locale].activityLog;
  const time = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { timeStyle: "short", timeZone });
  const key = activityActionKey(item.action);
  const label =
    key && key in copy.actions
      ? copy.actions[key as keyof typeof copy.actions]
      : interpolate(copy.actions.fallback, { phase: copy.phases[item.phase] });
  const href = activityRecordHref(projectId, item, links);

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
      <time dateTime={item.occurredAt} className="text-muted-foreground w-16 shrink-0 text-sm tabular-nums">
        {time.format(new Date(item.occurredAt))}
      </time>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-muted-foreground text-xs">
          {item.actorLabel ?? copy.unknownActor} · {item.companyLabel ?? copy.unknownCompany}
        </p>
        {key === null ? (
          <code className="text-muted-foreground text-xs" dir="ltr">
            {item.action}
          </code>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Badge variant="outline">{copy.phases[item.phase]}</Badge>
        {showSide ? (
          <Badge variant={item.side === "owner" ? "default" : "secondary"}>
            {item.side === "owner" ? copy.sideOwner : copy.sideOther}
          </Badge>
        ) : null}
        {href ? (
          <Link className="text-sm underline-offset-4 hover:underline" href={href}>
            {copy.open}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].activityLog;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}
