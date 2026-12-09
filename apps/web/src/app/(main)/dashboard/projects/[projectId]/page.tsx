import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatStrip } from "@/components/app/stat-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShortRef } from "@/components/short-ref";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import {
  draftContractSiteInspectionSlaConfiguration,
  permittedProjectDetails,
  projectContracts,
  projectDesignTenderReadiness,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { DESIGN_DISCIPLINES, disciplineFreezeState, openFreezeBlockers, projectStage } from "../portfolio-overview.mjs";

import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { soleContractOf } from "@/navigation/sidebar/remembered-work-context.mjs";

import { ChooseSoleContract } from "../../_components/work-context";
import { type AppointmentRow, ConsultantAppointmentsPanel, type ConsultantCompany } from "../../_components/consultant-appointments-panel";
import { parseDesignMetrics } from "./design/design-metrics.mjs";
import { DesignProgressSummary } from "./design/design-progress-panel";
import { ProjectLocaleControl } from "./project-locale-control";
import { parseProjectProfile } from "./project-profile.mjs";
import { ProjectProfileCard } from "./project-profile-card";
import { ProjectRegionalSettingsControl } from "./project-regional-settings-control";
import { projectDashboardLocale } from "@/server/auth/project-locale";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  const copy = dashboardMessages[locale].workspace.projectOverview;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

type ProjectDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const userLocale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let locale = userLocale;
  let copy = dashboardMessages[locale].workspace.projectOverview;
  const { projectId } = await params;
  const query = await searchParams;
  const phase = query.phase;
  const discipline = query.design_discipline;
  const supportedDisciplines: ProjectDiscipline[] = ["architectural", "structural", "mep", "low-current", "civil"];
  const validScope =
    (phase === undefined && discipline === undefined) ||
    (phase === "Design" &&
      typeof discipline === "string" &&
      supportedDisciplines.includes(discipline as ProjectDiscipline));
  if (!validScope) return <ProjectOverviewStatus locale={locale} message={copy.invalidFilter} />;
  const selectors =
    phase === "Design" && typeof discipline === "string"
      ? { phase: "Design" as const, designDiscipline: discipline as ProjectDiscipline }
      : {};
  const scopeQuery =
    phase === "Design" && typeof discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(discipline)}`
      : "";
  if (!handle) redirect("/auth/v2/login");

  const result = await permittedProjectDetails(handle, projectId, selectors);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "ready") locale = result.project.settings.uiLocale ?? userLocale;
  copy = dashboardMessages[locale].workspace.projectOverview;
  const contractsResult = await projectContracts(handle, projectId);
  if (contractsResult.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <PageFrame locale={locale}>
      {result.status === "ready" && contractsResult.status === "ready" ? (
        <ChooseSoleContract projectId={result.project.id} contractId={soleContractOf(contractsResult.contracts)} />
      ) : null}
      <PageHeader
        locale={locale}
        breadcrumb={[
          { label: dashboardMessages[locale].workspace.projectList.yourProjects, href: `/dashboard/projects${scopeQuery}` },
          { label: result.status === "ready" ? <bdi dir="auto">{result.project.label}</bdi> : copy.title },
        ]}
        title={result.status === "ready" ? <bdi dir="auto">{result.project.label}</bdi> : copy.title}
        meta={
          result.status === "ready" ? (
            <span className="text-xs">
              {copy.projectId} <ShortRef id={result.project.id} /> · {copy.recordVersion} <bdi dir="ltr">{result.project.recordVersion}</bdi>
            </span>
          ) : undefined
        }
        description={copy.description}
      />

      <ProjectOverviewContent
        result={result}
        contractsResult={contractsResult}
        scopeQuery={scopeQuery}
        locale={locale}
        handle={handle}
      />
    </PageFrame>
  );
}

async function ProjectOverviewContent({
  result,
  contractsResult,
  scopeQuery,
  locale,
  handle,
}: {
  result: Awaited<ReturnType<typeof permittedProjectDetails>>;
  contractsResult: Awaited<ReturnType<typeof projectContracts>>;
  scopeQuery: string;
  locale: DashboardLocale;
  handle: string;
}) {
  const copy = dashboardMessages[locale].workspace.projectOverview;
  const draftSlaConfigurations = new Map(
    await Promise.all(
      contractsResult.status === "ready"
        ? contractsResult.contracts
            .filter((contract) => contract.state === "Draft" && contract.siteActivation === "Locked")
            .map(
              async (contract) =>
                [contract.id, await draftContractSiteInspectionSlaConfiguration(handle, contract.id)] as const,
            )
        : [],
    ),
  );
  // The Owner Project Manager also sees the Design Consultant panel; everyone else gets a 403 and no panel.
  const [designAppointments, consultantCompanies, readinessResult, metricsResult, profileResult, workloadResult] =
    result.status === "ready"
      ? await Promise.all([
          onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(result.project.id)}/design-appointments`),
          onboardingSessionRequest(handle, "GET", "/api/v1/consultant-companies"),
          projectDesignTenderReadiness(handle, result.project.id),
          onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(result.project.id)}/design/metrics`),
          // Stitch M1 project profile; the API leaves the budget out for people outside the owner's company.
          onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(result.project.id)}/profile`),
          // Stitch team workload: answers only for the company's managers (owner decision 2026-12-06).
          onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(result.project.id)}/design/team-workload`),
        ])
      : [null, null, null, null, null, null];
  const canSeeWorkload = workloadResult?.status === "ok";
  // Stitch diagram M6/M7 design numbers, counted over the disciplines this reader can see.
  const designMetrics = metricsResult?.status === "ok" ? parseDesignMetrics(metricsResult.data) : null;
  const profile =
    profileResult?.status === "ok" && result.status === "ready"
      ? parseProjectProfile(profileResult.data, result.project.id)
      : null;
  // Read with the viewer's own permissions; a role that cannot see design status gets "—".
  const readiness = readinessResult?.status === "ready" ? readinessResult : null;
  const contracts = contractsResult.status === "ready" ? contractsResult.contracts : null;
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  if (result.status === "inaccessible") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.unavailable}</CardTitle>
          <CardDescription>{copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (result.status === "unavailable") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.loadFailed}</CardTitle>
          <CardDescription>{copy.refresh}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (result.status === "unauthenticated") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.signIn}</CardTitle>
          <CardDescription>{copy.sessionExpired}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <>
      <StatStrip
        label={copy.statsLabel}
        tiles={[
          {
            id: "frozen",
            label: copy.statFrozen,
            value: readiness
              ? `${numbers.format(DESIGN_DISCIPLINES.filter((discipline) => disciplineFreezeState(readiness, discipline) === "frozen").length)} / ${numbers.format(DESIGN_DISCIPLINES.length)}`
              : copy.notVisible,
            note: copy.statFrozenNote,
          },
          {
            id: "blockers",
            label: copy.statBlockers,
            value: readiness ? numbers.format(openFreezeBlockers(readiness)) : copy.notVisible,
            note: copy.statBlockersNote,
          },
          {
            id: "contracts",
            label: copy.statContracts,
            value: contracts ? numbers.format(contracts.length) : copy.notVisible,
            note: contracts
              ? interpolate(copy.statContractsNote, {
                  active: numbers.format(contracts.filter((contract) => contract.state === "Active").length),
                  sites: numbers.format(
                    contracts.filter((contract) => contract.state === "Active" && contract.siteActivation === "Available").length,
                  ),
                })
              : undefined,
          },
        ]}
      />

      {profile && result.status === "ready" ? (
        <ProjectProfileCard
          locale={locale}
          projectId={result.project.id}
          profile={profile}
          defaultCurrency={result.project.settings.currency}
        />
      ) : null}

      <Card id="drawings" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{copy.design}</CardTitle>
          <CardDescription>{copy.designDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <DesignProgressSummary
            locale={locale}
            metrics={designMetrics && designMetrics.projectId === result.project.id ? designMetrics : null}
          />
          <Button asChild>
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/design${scopeQuery}`}>
              {copy.openDrawings}
            </Link>
          </Button>
          {canSeeWorkload ? (
            <Button asChild variant="outline" className="ms-2">
              <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/design/workload`}>
                {dashboardMessages[locale].teamWorkload.openLink}
              </Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card id="tender" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{copy.tender}</CardTitle>
          <CardDescription>{copy.tenderDescription}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/tenders/new`}>
              {copy.prepareTender}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/documents`}>
              {copy.manageDocuments}
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card id="contracts" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{copy.contracts}</CardTitle>
          <CardDescription>{copy.contractsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <p className="max-w-2xl text-muted-foreground text-sm">{copy.siteQualityDashboardDescription}</p>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/site-quality`}>
                {copy.siteQualityDashboard}
              </Link>
            </Button>
          </div>
          {contractsResult.status === "ready" && contractsResult.contracts.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noContracts}</p>
          ) : null}
          {contractsResult.status === "ready"
            ? contractsResult.contracts.map((contract) => (
                <div
                  key={contract.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="space-y-1">
                    <p className="font-medium">
                      <Link
                        className="underline-offset-4 hover:underline"
                        href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}`}
                        dir="auto">
                        {interpolate(copy.contract, { id: contract.id.slice(0, 8), version: contract.businessVersion })}
                      </Link>
                    </p>
                    <p className="text-muted-foreground text-xs" dir="auto">
                      {interpolate(copy.programme, {
                        state: copy.contractStates[contract.state],
                        status: copy.programmeStatuses[contract.programmeStatus],
                      })}
                    </p>
                  </div>
                  <Badge variant={contract.siteActivation === "Available" ? "default" : "secondary"}>
                    {`${copy.site} ${contract.siteActivation === "Available" ? copy.siteAvailable : copy.siteLocked}`}
                  </Badge>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/handover`}
                    >
                      {copy.handover}
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/programme`}>
                      {copy.contractProgramme}
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/draft`}>
                      {onboardingMessages[locale].contractDraft.title}
                    </Link>
                  </Button>
                  {contract.state === "Draft" || contract.state === "Active" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/appointments`}>
                        {onboardingMessages[locale].appointments.execution.open}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/completion`}>
                        {copy.contractCompletion}
                      </Link>
                    </Button>
                  ) : null}
                  {draftSlaConfigurations.get(contract.id)?.status === "ready" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/site-inspection-sla`}
                      >
                        {dashboardMessages[locale].workspace.siteInspectionSla.configure}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/site-inspection-sla/history`}>
                        {dashboardMessages[locale].workspace.siteInspectionSlaHistory.open}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/penalty-candidates`}>
                        {dashboardMessages[locale].workspace.penaltyCandidates.open}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" && contract.siteActivation === "Available" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/team`}
                      >
                        {dashboardMessages[locale].nav.contractTeam}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" && contract.siteActivation === "Available" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/payments`}
                      >
                        {copy.quantityClaim}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" && contract.siteActivation === "Available" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/site?contractId=${encodeURIComponent(contract.id)}&projectId=${encodeURIComponent(result.project.id)}`}
                      >
                        {dashboardMessages[locale].nav.siteCommandCenter}
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ))
            : null}
          {contractsResult.status === "denied" || contractsResult.status === "inaccessible" ? (
            <p className="text-muted-foreground text-sm">{copy.contractAccessDenied}</p>
          ) : null}
          {contractsResult.status === "unavailable" ? (
            <p className="text-muted-foreground text-sm">{copy.contractLoadFailed}</p>
          ) : null}
        </CardContent>
      </Card>

      {designAppointments?.status === "ok" && result.status === "ready" ? (
        <ConsultantAppointmentsPanel
          kind="design"
          targetId={result.project.id}
          locale={locale}
          copy={onboardingMessages[locale]}
          appointments={(designAppointments.data as { items?: AppointmentRow[] } | null)?.items ?? []}
          companies={consultantCompanies?.status === "ok" ? ((consultantCompanies.data as { items?: ConsultantCompany[] } | null)?.items ?? []) : []}
        />
      ) : null}

      <Card id="settings" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{copy.regionalSettings}</CardTitle>
          <CardDescription>{copy.regionalSettingsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">{copy.presentationLanguage}</p>
            <p className="text-sm font-medium">{locale === "ar" ? copy.languageArabic : copy.languageEnglish}</p>
            {result.project.settings.canManage ? <ProjectLocaleControl
              key={result.project.settings.settingsVersion}
              projectId={result.project.id}
              settingsVersion={result.project.settings.settingsVersion}
              locale={result.project.settings.uiLocale}
              copy={copy}
            /> : <p className="text-sm font-medium">{locale === "ar" ? copy.languageArabic : copy.languageEnglish}</p>}
          </div>
          {result.project.settings.canManage ? <ProjectRegionalSettingsControl
            key={result.project.settings.settingsVersion}
            projectId={result.project.id}
            settingsVersion={result.project.settings.settingsVersion}
            timezone={result.project.settings.timezone}
            currency={result.project.settings.currency}
            country={result.project.settings.country}
            copy={copy}
          /> : <>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs">{copy.timezone}</p>
              <p className="text-sm font-medium" dir="ltr">
                {result.project.settings.timezone ?? copy.regionalUnset}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs">{copy.country}</p>
              <p className="text-sm font-medium" dir="ltr">
                {result.project.settings.country ?? copy.regionalUnset}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs">{copy.currency}</p>
              <p className="text-sm font-medium" dir="ltr">
                {result.project.settings.currency ?? copy.regionalUnset}
              </p>
            </div>
          </>}
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">{copy.settingsVersion}</p>
            <Badge variant="secondary">v{result.project.settings.settingsVersion}</Badge>
          </div>
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-sm">{copy.otherPhases}</p>
    </>
  );
}

function ProjectOverviewStatus({ message, locale }: { message: string; locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].workspace.projectOverview;
  return (
    <div className="mx-auto w-full max-w-5xl" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/projects">{copy.action}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
