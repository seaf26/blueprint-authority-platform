import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Plus } from "lucide-react";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { transmittalComposeCopy } from "@/lib/i18n/transmittal-compose-copy";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { ExportCsvButton } from "../export-csv-button";
import {
  daysInReview,
  filterTransmittals,
  parseTransmittalRegister,
  TRANSMITTAL_DISCIPLINES,
  TRANSMITTAL_STAGES,
  type TransmittalFilters,
  type TransmittalSummary,
  type TransmittalViewerSide,
  transmittalCounts,
  transmittalFilters,
  transmittalRecordHref,
  transmittalRegisterHref,
} from "./transmittal-register.mjs";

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
  const copy = dashboardMessages[locale].transmittalRegister;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

/** Stitch S05: the project's transmittal register, from real transmittals only. */
export default async function Page({ params, searchParams }: Props) {
  const [{ projectId }, query, cookieStore] = await Promise.all([params, searchParams, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/transmittals`),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  if (result.status === "failed" && result.httpStatus === 404) return <Unavailable locale={locale} />;
  const register = result.status === "ok" ? parseTransmittalRegister(result.data) : null;
  if (register && register.projectId !== projectId) return <Unavailable locale={locale} />;

  const copy = dashboardMessages[locale].transmittalRegister;
  const filters = transmittalFilters(query);
  const design = `/dashboard/projects/${encodeURIComponent(projectId)}/design`;

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <>
            {/* Owner request 16 Dec 2026: the consultant's document controller starts a package from here. */}
            {register?.canCompose ? (
              <Button asChild>
                <Link href={`${design}#compose-transmittal`}>
                  <Plus aria-hidden />
                  {transmittalComposeCopy[locale].newTransmittal}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={design}>{copy.backToDrawings}</Link>
            </Button>
            <Button asChild variant={register?.canCompose ? "outline" : "default"}>
              <Link href={`${design}/review`}>{copy.openReview}</Link>
            </Button>
          </>
        }
      />
      {register ? (
        <Register
          locale={locale}
          timeZone={timeZone}
          projectId={projectId}
          viewerSide={register.viewerSide}
          items={register.items}
          truncated={register.truncated}
          filters={filters}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.loadErrorTitle}</CardTitle>
            <CardDescription>{copy.loadErrorBody}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}

function Register({
  locale,
  timeZone,
  projectId,
  viewerSide,
  items,
  truncated,
  filters,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  viewerSide: TransmittalViewerSide;
  items: TransmittalSummary[];
  truncated: boolean;
  filters: TransmittalFilters;
}) {
  const copy = dashboardMessages[locale].transmittalRegister;
  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const counts = transmittalCounts(items);
  const visible = filterTransmittals(items, filters);
  const now = Date.now();
  const tiles = [
    { label: copy.countAwaitingReceipt, value: counts["awaiting-receipt"] },
    { label: copy.countUnderReview, value: counts["under-review"] },
    { label: copy.countOverdue, value: counts.overdue },
    { label: copy.countDecided, value: counts.decided },
  ];

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-md border px-4 py-3">
            <dt className="text-muted-foreground text-xs">{tile.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{numberFormat.format(tile.value)}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label={copy.filterStatus} className="flex flex-col gap-3">
        <FilterRow
          label={copy.filterStatus}
          allLabel={copy.filterAll}
          options={TRANSMITTAL_STAGES.filter((stage) => viewerSide === "consultant" || stage !== "draft").map(
            (stage) => ({ value: stage, label: copy.stages[stage] }),
          )}
          current={filters.stage}
          href={(stage) =>
            transmittalRegisterHref(projectId, { ...filters, stage: stage as TransmittalFilters["stage"] })
          }
        />
        <FilterRow
          label={copy.filterDiscipline}
          allLabel={copy.filterAll}
          options={TRANSMITTAL_DISCIPLINES.map((discipline) => ({
            value: discipline,
            label: copy.disciplines[discipline],
          }))}
          current={filters.discipline}
          href={(discipline) =>
            transmittalRegisterHref(projectId, {
              ...filters,
              discipline: discipline as TransmittalFilters["discipline"],
            })
          }
        />
      </nav>

      <div className="flex justify-end">
        <ExportCsvButton locale={locale} projectId={projectId} list="transmittals" />
      </div>

      <Card className="overflow-hidden p-0">
        {visible.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm" role="status">
            {items.length === 0 ? copy.empty : copy.emptyFiltered}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs">
                <tr>
                  <th className="px-4 py-2 text-start font-medium">{copy.columnNumber}</th>
                  <th className="px-4 py-2 text-start font-medium">{copy.columnDisciplines}</th>
                  <th className="px-4 py-2 text-start font-medium">{copy.columnSent}</th>
                  <th className="px-4 py-2 text-start font-medium">{copy.columnReceived}</th>
                  <th className="px-4 py-2 text-start font-medium">{copy.columnReview}</th>
                  <th className="px-4 py-2 text-start font-medium">{copy.columnStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map((item) => (
                  <Row key={item.id} locale={locale} timeZone={timeZone} projectId={projectId} item={item} now={now} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {truncated ? <p className="text-muted-foreground text-sm">{copy.truncated}</p> : null}
      <p className="text-muted-foreground text-sm leading-6">{copy.reviewNote}</p>
    </>
  );
}

function FilterRow({
  label,
  allLabel,
  options,
  current,
  href,
}: {
  label: string;
  allLabel: string;
  options: { value: string; label: string }[];
  current: string | null;
  href: (value: string | null) => string;
}) {
  const chip = "rounded-full border px-3 py-1 text-xs transition-colors";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground w-24 text-xs">{label}</span>
      {[{ value: null, label: allLabel }, ...options].map((option) => {
        const active = option.value === current;
        return (
          <Link
            key={option.value ?? "all"}
            href={href(option.value)}
            aria-current={active ? "page" : undefined}
            className={active ? `${chip} border-foreground bg-foreground text-background` : `${chip} hover:bg-muted`}
          >
            {option.label}
          </Link>
        );
      })}
    </div>
  );
}

function Row({
  locale,
  timeZone,
  projectId,
  item,
  now,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  item: TransmittalSummary;
  now: number;
}) {
  const copy = dashboardMessages[locale].transmittalRegister;
  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone });
  const days = daysInReview(item, now);
  const dayText = reviewDays(days, copy, numberFormat);
  const drawings =
    item.drawingCount === 1
      ? copy.drawingOne
      : interpolate(copy.drawings, { count: numberFormat.format(item.drawingCount) });

  return (
    <tr className="hover:bg-muted/30 align-top">
      <td className="px-4 py-3">
        <Link
          className="font-medium underline-offset-4 hover:underline"
          href={transmittalRecordHref(projectId, item.id)}
        >
          {item.issueNumber ? <bdi dir="ltr">{item.issueNumber}</bdi> : copy.draftNumber}
        </Link>
        <p className="text-muted-foreground mt-1 text-xs">
          {drawings}
          {item.hiddenDrawingCount > 0
            ? ` · ${interpolate(copy.hiddenDrawings, { count: numberFormat.format(item.hiddenDrawingCount) })}`
            : ""}
        </p>
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1">
          {item.disciplines.map((discipline) => (
            <Badge key={discipline} variant="outline">
              {copy.disciplines[discipline]}
            </Badge>
          ))}
        </div>
      </td>
      <td className="px-4 py-3 whitespace-nowrap">{item.sentAt ? date.format(new Date(item.sentAt)) : copy.notSent}</td>
      <td className="px-4 py-3 whitespace-nowrap">
        {item.receivedAt ? date.format(new Date(item.receivedAt)) : null}
        {!item.receivedAt && item.stage === "awaiting-receipt" ? (
          <span className="text-muted-foreground">{copy.awaitingReceipt}</span>
        ) : null}
        {!item.receivedAt && item.stage !== "awaiting-receipt" ? "—" : null}
      </td>
      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
        {dayText}
        {item.overdue ? (
          <Badge className="ms-2" variant="destructive">
            {copy.overdue}
          </Badge>
        ) : null}
      </td>
      <td className="px-4 py-3">
        <Badge variant={item.stage === "decided" ? "default" : "secondary"}>{copy.stages[item.stage]}</Badge>
      </td>
    </tr>
  );
}

function reviewDays(
  days: number | null,
  copy: { lessThanDay: string; dayOne: string; days: string },
  numberFormat: Intl.NumberFormat,
) {
  if (days === null) return "—";
  if (days === 0) return copy.lessThanDay;
  if (days === 1) return copy.dayOne;
  return interpolate(copy.days, { count: numberFormat.format(days) });
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].transmittalRegister;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}
