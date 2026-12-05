import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { cn } from "cn";
import { FolderOpen } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjects, projectContracts, projectDesignTenderReadiness, SESSION_COOKIE } from "@/server/auth/bff";

import { RuleBanner } from "../_components/rule-banner";
import { StatCards } from "../_components/stat-cards";
import { WorkspaceHeader } from "../_components/workspace-header";
import { PermittedProjectSiteQualitySummaries } from "../projects/permitted-project-site-quality-summaries";
import {
  DESIGN_DISCIPLINES,
  type DisciplineFreezeState,
  disciplineFreezeState,
  openFreezeBlockers,
  portfolioTotals,
  projectStage,
} from "../projects/portfolio-overview.mjs";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectList;
  return {
    title: copy.metadataTitle,
    description: copy.metadataDescription,
    alternates: {
      canonical: "/dashboard/projects",
    },
  };
}

const designDisciplines = ["architectural", "structural", "mep", "low-current", "civil"] as const;

type PageProps = {
  searchParams: Promise<{
    cursor?: string | string[];
    phase?: string | string[];
    design_discipline?: string | string[];
    notice?: string | string[];
  }>;
};

export default async function Page({ searchParams }: PageProps) {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectList;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const params = await searchParams;
  const showTemplateNotice = params.notice === "template-route";
  const cursorValue = params.cursor;
  const cursor = typeof cursorValue === "string" ? cursorValue : null;
  const phaseValue = params.phase;
  const disciplineValue = params.design_discipline;
  const selectedDiscipline =
    phaseValue === "Design" &&
    typeof disciplineValue === "string" &&
    designDisciplines.some((code) => code === disciplineValue)
      ? disciplineValue
      : null;
  const validScope =
    (phaseValue === undefined && disciplineValue === undefined) ||
    (phaseValue === "Design" && selectedDiscipline !== null);
  const validCursor =
    cursorValue === undefined ||
    (typeof cursorValue === "string" &&
      cursorValue.length <= 512 &&
      /^c1_[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(cursorValue));

  if (!handle) redirect("/auth/v2/login");
  if (!validCursor) return <ProjectStatus locale={locale} message={copy.invalidLink} />;
  if (!validScope) return <ProjectStatus locale={locale} message={copy.invalidFilter} />;

  const selectors = selectedDiscipline
    ? { phase: "Design" as const, designDiscipline: selectedDiscipline as (typeof designDisciplines)[number] }
    : {};
  const scopeQuery = selectedDiscipline
    ? `?phase=Design&design_discipline=${encodeURIComponent(selectedDiscipline)}`
    : "";
  const result = await permittedProjects(handle, cursor, selectors);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "unsupported") {
    return <ProjectStatus locale={locale} message={copy.unsupported} />;
  }
  if (result.status === "unavailable") {
    return <ProjectStatus locale={locale} message={copy.unavailable} />;
  }

  // Each project's design readiness and contracts, read with the viewer's own permissions; anything they cannot see stays null.
  const rows = await Promise.all(
    result.projects.map(async (project) => {
      const [readiness, contracts] = await Promise.all([
        projectDesignTenderReadiness(handle, project.id),
        projectContracts(handle, project.id),
      ]);
      return {
        project,
        readiness: readiness.status === "ready" ? readiness : null,
        contracts: contracts.status === "ready" ? contracts.contracts : null,
      };
    }),
  );
  const totals = portfolioTotals(rows);
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.overviewEyebrow}
        title={copy.overviewTitle}
        description={copy.overviewDescription}
        action={<Button asChild><Link href="/dashboard/projects/new">{copy.createProject}</Link></Button>}
      />

      {showTemplateNotice ? (
        <Alert>
          <AlertTitle>{copy.templateNoticeTitle}</AlertTitle>
          <AlertDescription>{copy.templateNoticeDescription}</AlertDescription>
        </Alert>
      ) : null}

      <RuleBanner title={copy.ruleTitle}>{copy.ruleText}</RuleBanner>

      <StatCards
        label={copy.statsLabel}
        cards={[
          {
            id: "projects",
            label: copy.statProjects,
            value: result.nextCursor
              ? interpolate(copy.statProjectsMore, { count: numbers.format(result.projects.length) })
              : numbers.format(result.projects.length),
            note: copy.statProjectsNote,
          },
          {
            id: "frozen",
            label: copy.statFrozen,
            value: totals.disciplines > 0 ? `${numbers.format(totals.frozen)} / ${numbers.format(totals.disciplines)}` : copy.notVisible,
            note: copy.statFrozenNote,
          },
          { id: "contracts", label: copy.statContracts, value: numbers.format(totals.activeContracts), note: copy.statContractsNote },
          { id: "sites", label: copy.statSites, value: numbers.format(totals.sitesActive), note: copy.statSitesNote },
        ]}
      />

      <Card>
        <CardHeader className="gap-3">
          <div className="space-y-1">
            <CardTitle>{copy.registerTitle}</CardTitle>
            <CardDescription>{copy.registerDescription}</CardDescription>
          </div>
          <nav className="flex flex-wrap items-center gap-2" aria-label={copy.filterLabel}>
            <Button asChild size="sm" variant={selectedDiscipline === null ? "default" : "outline"}>
              <Link href="/dashboard/projects">{copy.allAccess}</Link>
            </Button>
            {designDisciplines.map((code) => (
              <Button asChild key={code} size="sm" variant={selectedDiscipline === code ? "default" : "outline"}>
                <Link href={`/dashboard/projects?phase=Design&design_discipline=${encodeURIComponent(code)}`}>
                  {copy.disciplines[code]}
                </Link>
              </Button>
            ))}
          </nav>
        </CardHeader>
        <CardContent>
          {result.projects.length === 0 ? (
            <EmptyState description={copy.noProjectsHelp} icon={FolderOpen} title={copy.noProjects} />
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b text-start text-xs uppercase tracking-wide">
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnProject}</th>
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnFreeze}</th>
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnBlockers}</th>
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnStage}</th>
                      <th className="py-2 text-end font-medium">{copy.columnAction}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ project, readiness, contracts }) => {
                      const blockers = readiness ? openFreezeBlockers(readiness) : null;
                      return (
                        <tr key={project.id} className="border-b align-top last:border-0">
                          <td className="py-3 pe-4">
                            <div className="min-w-0 space-y-1">
                              <Link
                                className="block truncate font-semibold underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                href={`/dashboard/projects/${encodeURIComponent(project.id)}${scopeQuery}`}
                              >
                                {project.label}
                              </Link>
                              <details className="text-xs">
                                <summary className="text-muted-foreground w-fit cursor-pointer">{copy.projectIdentifier}</summary>
                                <bdi className="mt-1 block break-all text-muted-foreground" dir="ltr">{project.id}</bdi>
                              </details>
                              <Badge variant="secondary">
                                {interpolate(copy.recordVersion, { version: project.recordVersion })}
                              </Badge>
                            </div>
                          </td>
                          <td className="py-3 pe-4">
                            {readiness ? (
                              <ul className="flex flex-wrap gap-1.5">
                                {DESIGN_DISCIPLINES.map((discipline) => (
                                  <li key={discipline}>
                                    <FreezeChip
                                      locale={locale}
                                      label={copy.disciplineShort[discipline]}
                                      fullLabel={copy.disciplines[discipline]}
                                      state={disciplineFreezeState(readiness, discipline)}
                                    />
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-muted-foreground">{copy.notVisible}</span>
                            )}
                          </td>
                          <td className="py-3 pe-4">
                            <BlockersCell locale={locale} blockers={blockers} />
                          </td>
                          <td className="py-3 pe-4">{copy.stages[projectStage(readiness, contracts)]}</td>
                          <td className="py-3 text-end">
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/dashboard/projects/${encodeURIComponent(project.id)}${scopeQuery}`}>
                                {copy.open}
                              </Link>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-muted-foreground text-xs leading-5">{copy.legend}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {result.nextCursor ? (
        <div className="flex justify-end">
          <Button asChild variant="outline">
            <Link
              href={`/dashboard/projects${scopeQuery ? `${scopeQuery}&` : "?"}cursor=${encodeURIComponent(result.nextCursor)}`}
            >
              {copy.next}
            </Link>
          </Button>
        </div>
      ) : null}

      <PermittedProjectSiteQualitySummaries
        key={JSON.stringify(result.projects.map(({ id, label }) => [id, label]))}
        locale={locale}
        projects={result.projects.map(({ id, label }) => ({ id, label }))}
      />
    </div>
  );
}

/** Open freeze blockers for one project; "—" when the viewer's role cannot see its design status. */
function BlockersCell({ locale, blockers }: { locale: DashboardLocale; blockers: number | null }) {
  const copy = dashboardMessages[locale].workspace.projectList;
  if (blockers === null) return <span className="text-muted-foreground">{copy.notVisible}</span>;
  if (blockers === 0) return <span className="text-muted-foreground">{copy.noBlockers}</span>;
  const count = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(blockers);
  return <span className="font-medium">{interpolate(copy.blockersCount, { count })}</span>;
}

/** One discipline's freeze state as a black-and-white chip: solid when frozen, outlined otherwise, dashed when not started. */
function FreezeChip({
  locale,
  label,
  fullLabel,
  state,
}: {
  locale: DashboardLocale;
  label: string;
  fullLabel: string;
  state: DisciplineFreezeState;
}) {
  const stateLabel = dashboardMessages[locale].workspace.projectList.freezeStates[state];
  return (
    <span
      title={`${fullLabel}: ${stateLabel}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs",
        state === "frozen" && "border-foreground bg-foreground text-background",
        (state === "blocked" || state === "stale") && "border-foreground font-semibold",
        state === "none" && "text-muted-foreground border-dashed",
      )}
    >
      <span className="font-medium">{label}</span>
      <span aria-hidden="true">·</span>
      <span>{stateLabel}</span>
    </span>
  );
}

function ProjectStatus({ message, locale }: { message: string; locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].workspace.projectList;
  return (
    <div className="mx-auto w-full max-w-5xl" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/projects">{copy.reloadProjects}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
