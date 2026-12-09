import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { FolderOpen } from "lucide-react";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatStrip } from "@/components/app/stat-strip";
import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentAccessGrants, permittedProjects, projectContracts, projectDesignTenderReadiness, SESSION_COOKIE } from "@/server/auth/bff";
import { listedProjects } from "@/server/auth/listed-projects";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { FreezeChip } from "../_components/freeze-chip";
import { RuleBanner } from "../_components/rule-banner";
import { combineDesignMetrics, parseDesignMetrics } from "../projects/[projectId]/design/design-metrics.mjs";
import { DesignProgressCell, PortfolioDesignNumbers } from "../projects/[projectId]/design/design-progress-panel";
import { PermittedProjectSiteQualitySummaries } from "../projects/permitted-project-site-quality-summaries";
import {
  DESIGN_DISCIPLINES,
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

  // Owner decision 2026-12-09: projects reached only through a tender or contract role are listed too and open there.
  const grants = await currentAccessGrants(handle);
  const projects = await listedProjects(handle, result.projects, grants.status === "ready" ? grants.grants : null, {
    complete: !selectedDiscipline && result.nextCursor === null,
    fallbackLabel: (projectId) => interpolate(dashboardMessages[locale].nav.projectFallbackLabel, { ref: projectId.slice(0, 8) }),
  });

  // Each project's design readiness and contracts, read with the viewer's own permissions; anything they cannot see stays null.
  const rows = await Promise.all(
    projects.map(async (project) => {
      // A role-only project has no project-wide records to read for this person.
      if (project.reach.kind !== "project") return { project, readiness: null, contracts: null, metrics: null };
      const [readiness, contracts, metricsResult] = await Promise.all([
        projectDesignTenderReadiness(handle, project.id),
        projectContracts(handle, project.id),
        onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(project.id)}/design/metrics`),
      ]);
      const metrics = metricsResult.status === "ok" ? parseDesignMetrics(metricsResult.data) : null;
      return {
        project,
        readiness: readiness.status === "ready" ? readiness : null,
        contracts: contracts.status === "ready" ? contracts.contracts : null,
        metrics: metrics && metrics.projectId === project.id ? metrics : null,
      };
    }),
  );
  const totals = portfolioTotals(rows);
  const designNumbers = combineDesignMetrics(rows.flatMap((row) => (row.metrics ? [row.metrics] : [])));
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.overviewTitle}
        description={copy.overviewDescription}
        actions={<Button asChild><Link href="/dashboard/projects/new">{copy.createProject}</Link></Button>}
      />

      {showTemplateNotice ? (
        <Alert>
          <AlertTitle>{copy.templateNoticeTitle}</AlertTitle>
          <AlertDescription>{copy.templateNoticeDescription}</AlertDescription>
        </Alert>
      ) : null}

      <RuleBanner title={copy.ruleTitle}>{copy.ruleText}</RuleBanner>

      <StatStrip
        label={copy.statsLabel}
        tiles={[
          {
            id: "projects",
            label: copy.statProjects,
            value: result.nextCursor
              ? interpolate(copy.statProjectsMore, { count: numbers.format(projects.length) })
              : numbers.format(projects.length),
            note: copy.statProjectsNote,
          },
          {
            id: "frozen",
            label: copy.statFrozen,
            value: totals.disciplines > 0 ? `${numbers.format(totals.frozen)} / ${numbers.format(totals.disciplines)}` : copy.notVisible,
            note: copy.statFrozenNote,
          },
          { id: "contracts", label: copy.statContracts, value: numbers.format(totals.activeContracts), note: copy.statContractsNote },
        ]}
      />

      <PortfolioDesignNumbers
        locale={locale}
        combined={designNumbers}
        listedProjects={projects.length}
        morePages={Boolean(result.nextCursor)}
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
          {projects.length === 0 ? (
            <EmptyState description={copy.noProjectsHelp} icon={FolderOpen} title={copy.noProjects} />
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b text-start text-xs uppercase tracking-wide">
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnProject}</th>
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnFreeze}</th>
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnBlockers}</th>
                      <th className="py-2 pe-4 text-start font-medium">
                        {dashboardMessages[locale].designMetrics.columnProgress}
                      </th>
                      <th className="py-2 pe-4 text-start font-medium">{copy.columnStage}</th>
                      <th className="py-2 text-end font-medium">{copy.columnAction}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ project, readiness, contracts, metrics }) => {
                      const blockers = readiness ? openFreezeBlockers(readiness) : null;
                      return (
                        <tr key={project.id} className="border-b align-top last:border-0">
                          <td className="py-3 pe-4">
                            <div className="min-w-0 space-y-1">
                              <Link
                                className="block truncate font-semibold underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                href={project.reach.kind === "project" ? `${project.href}${scopeQuery}` : project.href}
                              >
                                {project.label}
                              </Link>
                              <details className="text-xs">
                                <summary className="text-muted-foreground w-fit cursor-pointer">{copy.projectIdentifier}</summary>
                                <bdi className="mt-1 block break-all text-muted-foreground" dir="ltr">{project.id}</bdi>
                              </details>
                              <p className="text-muted-foreground text-xs">
                                {interpolate(copy.recordVersion, { version: project.recordVersion })}
                              </p>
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
                          <td className="py-3 pe-4">
                            <DesignProgressCell locale={locale} metrics={metrics} />
                          </td>
                          <td className="py-3 pe-4">{copy.stages[projectStage(readiness, contracts)]}</td>
                          <td className="py-3 text-end">
                            <Button asChild size="sm" variant="outline">
                              <Link href={project.reach.kind === "project" ? `${project.href}${scopeQuery}` : project.href}>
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
    </PageFrame>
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
