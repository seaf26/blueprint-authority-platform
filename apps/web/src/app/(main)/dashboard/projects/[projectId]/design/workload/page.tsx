import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { parseTeamWorkload, type TeamWorkload, waitingDays } from "./team-workload.mjs";

type Props = { params: Promise<{ projectId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].teamWorkload;
  return { title: copy.metadataTitle, description: copy.description };
}

/**
 * Stitch team workload: open design work per person in the reader's own company. Owner decision 2026-12-06: own
 * company only, and only the Owner CEO or Project Manager, or the consultant's Project Director, may open it.
 */
export default async function Page({ params }: Props) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} reason="unavailable" />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/team-workload`),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  // The consultant's project director may read the workload but not the project's details record: use defaults then.
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  if (result.status === "failed" && result.httpStatus === 403) return <Unavailable locale={locale} reason="managers" />;
  const workload = result.status === "ok" ? parseTeamWorkload(result.data, projectId) : null;
  if (!workload) return <Unavailable locale={locale} reason="unavailable" />;

  const copy = dashboardMessages[locale].teamWorkload;
  return (
    <PageFrame locale={locale}>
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
      <Workload locale={locale} workload={workload} timeZone={timeZone} />
    </PageFrame>
  );
}

function Workload({
  locale,
  workload,
  timeZone,
}: {
  locale: DashboardLocale;
  workload: TeamWorkload;
  timeZone: string;
}) {
  const copy = dashboardMessages[locale].teamWorkload;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;
  const roleNames: Record<string, string> = onboardingMessages[locale].giveRole.roleNames;
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone });
  const now = Date.now();
  const tiles = [
    { label: copy.people, value: workload.totals.people },
    { label: copy.toAnswer, value: workload.totals.toAnswer, hint: copy.toAnswerHint },
    { label: copy.toClose, value: workload.totals.toClose, hint: copy.toCloseHint },
    { label: copy.reviews, value: workload.totals.reviews, hint: copy.reviewsHint },
  ];
  const coverage =
    workload.disciplines.length < 5
      ? interpolate(copy.coverageSome, {
          list: workload.disciplines.map((d) => disciplines[d]).join(locale === "ar" ? "، " : ", "),
        })
      : copy.coverageAll;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Card key={tile.label} className="gap-1 py-4">
            <CardHeader className="px-4">
              <CardDescription>{tile.label}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{number.format(tile.value)}</CardTitle>
            </CardHeader>
            {tile.hint ? (
              <CardContent className="px-4">
                <p className="text-muted-foreground text-xs">{tile.hint}</p>
              </CardContent>
            ) : null}
          </Card>
        ))}
      </div>
      <p className="text-muted-foreground text-sm">{coverage}</p>
      <Card>
        <CardHeader>
          <CardTitle>{copy.tableTitle}</CardTitle>
          <CardDescription>{copy.tableDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {workload.people.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.empty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-start text-xs">
                    <th scope="col" className="py-2 pe-4 text-start font-medium">
                      {copy.person}
                    </th>
                    <th scope="col" className="py-2 pe-4 text-end font-medium">
                      {copy.toAnswer}
                    </th>
                    <th scope="col" className="py-2 pe-4 text-end font-medium">
                      {copy.toClose}
                    </th>
                    <th scope="col" className="py-2 pe-4 text-end font-medium">
                      {copy.reviews}
                    </th>
                    <th scope="col" className="py-2 pe-4 text-start font-medium">
                      {copy.oldest}
                    </th>
                    <th scope="col" className="py-2 text-start font-medium">
                      {copy.disciplines}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {workload.people.map((person) => {
                    const days = waitingDays(person.oldestSince, now);
                    return (
                      <tr key={person.id} className="border-b align-top last:border-0">
                        <th scope="row" className="py-3 pe-4 text-start font-medium">
                          <bdi>{person.name || copy.unnamed}</bdi>
                          {person.roles.length > 0 ? (
                            <span className="text-muted-foreground block text-xs font-normal">
                              {person.roles.map((role) => roleNames[role] ?? role).join(locale === "ar" ? "، " : ", ")}
                            </span>
                          ) : null}
                        </th>
                        <td className="py-3 pe-4 text-end tabular-nums">
                          {number.format(person.toAnswer)}
                          {person.majorToAnswer > 0 ? (
                            <span className="text-muted-foreground block text-xs">
                              {interpolate(copy.major, { count: number.format(person.majorToAnswer) })}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 pe-4 text-end tabular-nums">{number.format(person.toClose)}</td>
                        <td className="py-3 pe-4 text-end tabular-nums">{number.format(person.reviews)}</td>
                        <td className="py-3 pe-4">
                          {person.oldestSince === null || days === null ? (
                            <span className="text-muted-foreground">{copy.nothingWaiting}</span>
                          ) : (
                            <>
                              {date.format(new Date(person.oldestSince))}
                              <span className="text-muted-foreground block text-xs">
                                {days === 0
                                  ? copy.today
                                  : interpolate(days === 1 ? copy.oneDay : copy.days, { count: number.format(days) })}
                              </span>
                            </>
                          )}
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-1">
                            {person.leads.map((d) => (
                              <Badge key={`lead-${d}`}>{interpolate(copy.leads, { discipline: disciplines[d] })}</Badge>
                            ))}
                            {person.disciplines
                              .filter((d) => !person.leads.includes(d))
                              .map((d) => (
                                <Badge key={d} variant="outline">
                                  {disciplines[d]}
                                </Badge>
                              ))}
                            {person.leads.length === 0 && person.disciplines.length === 0 ? (
                              <span className="text-muted-foreground">—</span>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-muted-foreground text-xs">{copy.noTarget}</p>
    </div>
  );
}

function Unavailable({ locale, reason }: { locale: DashboardLocale; reason: "managers" | "unavailable" }) {
  const copy = dashboardMessages[locale].teamWorkload;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{reason === "managers" ? copy.managersOnlyTitle : copy.unavailableTitle}</CardTitle>
        <CardDescription>{reason === "managers" ? copy.managersOnlyBody : copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}
