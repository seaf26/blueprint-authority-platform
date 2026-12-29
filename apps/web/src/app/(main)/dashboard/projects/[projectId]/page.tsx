import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { ShortRef } from "@/components/short-ref";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { projectPartsFor } from "@/navigation/sidebar/project-parts";
import { soleContractOf } from "@/navigation/sidebar/remembered-work-context.mjs";
import {
  currentCustomer,
  draftContractSiteInspectionSlaConfiguration,
  myTenderClarificationsToAnswer,
  permittedProjectDetails,
  projectContracts,
  projectDesignTenderReadiness,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { myTeamStages } from "@/server/team/my-team-stages";

import {
  type AppointmentRow,
  ConsultantAppointmentsPanel,
  type ConsultantCompany,
} from "../../_components/consultant-appointments-panel";
import { NumberTile } from "../../_components/number-tile";
import { type PartLines, PartTiles, StageBar, statusLines } from "../../_components/project-parts";
import { ChooseSoleContract } from "../../_components/work-context";
import { loadProjectStatus } from "../../_home/load-project-status";
import { homeKindFor } from "../../role-home.mjs";
import {
  DESIGN_DISCIPLINES,
  disciplineFreezeState,
  knownProjectStage,
  openFreezeBlockers,
} from "../portfolio-overview.mjs";
import { parseDesignMetrics } from "./design/design-metrics.mjs";
import { DesignProgressSummary } from "./design/design-progress-panel";
import { AskYourProjectLink } from "./project-ask-box";
import { ProjectLocaleControl } from "./project-locale-control";
import { parseProjectProfile } from "./project-profile.mjs";
import { ProjectProfileCard } from "./project-profile-card";
import { ProjectRegionalSettingsControl } from "./project-regional-settings-control";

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
  // Owner request 20 Dec 2026: someone who works on one contract of this project (a site engineer) but may not open the
  // project page itself goes straight to that contract instead of "Project unavailable".
  if (result.status === "inaccessible" && contractsResult.status === "ready") {
    const sole = soleContractOf(contractsResult.contracts);
    if (sole) redirect(`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(sole)}`);
  }

  return (
    <PageFrame locale={locale}>
      {result.status === "ready" && contractsResult.status === "ready" ? (
        <ChooseSoleContract projectId={result.project.id} contractId={soleContractOf(contractsResult.contracts)} />
      ) : null}
      <PageHeader
        locale={locale}
        breadcrumb={[
          {
            label: dashboardMessages[locale].workspace.projectList.yourProjects,
            href: `/dashboard/projects${scopeQuery}`,
          },
          { label: result.status === "ready" ? <bdi dir="auto">{result.project.label}</bdi> : copy.title },
        ]}
        title={result.status === "ready" ? <bdi dir="auto">{result.project.label}</bdi> : copy.title}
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
          onboardingSessionRequest(
            handle,
            "GET",
            `/api/v1/projects/${encodeURIComponent(result.project.id)}/design-appointments`,
          ),
          onboardingSessionRequest(handle, "GET", "/api/v1/consultant-companies"),
          projectDesignTenderReadiness(handle, result.project.id),
          onboardingSessionRequest(
            handle,
            "GET",
            `/api/v1/projects/${encodeURIComponent(result.project.id)}/design/metrics`,
          ),
          // Stitch M1 project profile; the API leaves the budget out for people outside the owner's company.
          onboardingSessionRequest(handle, "GET", `/api/v1/projects/${encodeURIComponent(result.project.id)}/profile`),
          // Stitch team workload: answers only for the company's managers (owner decision 2026-12-06).
          onboardingSessionRequest(
            handle,
            "GET",
            `/api/v1/projects/${encodeURIComponent(result.project.id)}/design/team-workload`,
          ),
        ])
      : [null, null, null, null, null, null];
  const canSeeWorkload = workloadResult?.status === "ok";
  // Owner report 2026-12-10: the Overview says where the project stands and leads into each part, like its Home card.
  // An outside design company opens it through one discipline's Design view, which offers only that view.
  const account = result.status === "ready" && !scopeQuery ? await currentCustomer(handle) : null;
  const companyTypes = account?.status === "ready" ? account.customer.companyTypes : [];
  // Owner request 11 Dec 2026: the consultant project director answers bidder questions; this is their way in.
  const questionTenders = companyTypes.includes("Consultant")
    ? await myTenderClarificationsToAnswer(handle).then((answer) =>
        answer.status === "ready" && result.status === "ready"
          ? answer.tenders.filter((tender) => tender.projectId === result.project.id)
          : [],
      )
    : [];
  const projectStatus =
    result.status === "ready" && account?.status === "ready"
      ? await loadProjectStatus(
          handle,
          result.project.id,
          contractsResult.status === "ready" ? contractsResult.contracts : null,
          Date.now(),
        )
      : null;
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

  const shownMetrics = designMetrics && designMetrics.projectId === result.project.id ? designMetrics : null;
  const cardCopy = roleHomeCopy[locale].projects;
  const parts = account
    ? projectPartsFor(locale, {
        projectId: result.project.id,
        contractId: contracts
          ? soleContractOf(contractsResult.status === "ready" ? contractsResult.contracts : [])
          : undefined,
        contractCount: contracts?.length ?? null,
        companyTypes,
        myStages: await myTeamStages(handle),
      })
    : [];
  const stage = knownProjectStage(readinessResult, contractsResult, homeKindFor(companyTypes) === "owner");
  const figures = statusLines(projectStatus, cardCopy.status, numbers);
  const frozen = readiness
    ? DESIGN_DISCIPLINES.filter((discipline) => disciplineFreezeState(readiness, discipline) === "frozen").length
    : null;
  const blockers = readiness ? openFreezeBlockers(readiness) : 0;
  // The tender can be published only once every discipline is frozen, so the Design tile says how far that is.
  const lines: PartLines =
    frozen === null
      ? figures
      : {
          ...figures,
          design: [
            ...(figures.design ?? []),
            {
              label: copy.frozenLine,
              value: interpolate(copy.frozenOf, {
                done: numbers.format(frozen),
                total: numbers.format(DESIGN_DISCIPLINES.length),
              }),
              note: blockers > 0 ? interpolate(copy.blockersNote, { count: numbers.format(blockers) }) : null,
            },
          ],
        };

  // Layout A (owner 16 Dec 2026, "do the project overview page the same way" as Home): number tiles across the top,
  // then where the project stands, its contracts and tender beside a side column of profile, consultants and settings.
  const partUrl = (id: string) =>
    parts.find((part) => part.id === id)?.url ?? `/dashboard/projects/${encodeURIComponent(result.project.id)}`;
  const statusCopy = cardCopy.status;
  const n = (value: number) => numbers.format(value);
  const tiles: {
    key: string;
    label: string;
    value: string;
    href: string;
    note?: string | null;
    tone?: "danger" | "warning";
  }[] = [];
  const design = projectStatus?.design;
  if (design && design.approvedPercent !== null)
    tiles.push({
      key: "design",
      label: statusCopy.design,
      value: `${n(design.approvedPercent)}%`,
      href: partUrl("design"),
      note: design.awaitingCeo > 0 ? interpolate(statusCopy.awaitingCeo, { count: n(design.awaitingCeo) }) : null,
      tone: design.awaitingCeo > 0 ? "warning" : undefined,
    });
  const site = projectStatus?.site;
  if (site) {
    tiles.push({
      key: "ncrs",
      label: statusCopy.ncrs,
      value: n(site.openNcrs),
      href: partUrl("site"),
      note: site.lateNcrs > 0 ? interpolate(statusCopy.late, { count: n(site.lateNcrs) }) : null,
      tone: site.lateNcrs > 0 ? "danger" : undefined,
    });
    if (site.openRfis !== null)
      tiles.push({ key: "rfis", label: statusCopy.rfis, value: n(site.openRfis), href: partUrl("site") });
  }
  const payments = projectStatus?.payments;
  if (payments)
    tiles.push({
      key: "payments",
      label: statusCopy.payments,
      value: n(payments.certificates),
      href: partUrl("payments"),
      note:
        payments.certificates > 0
          ? interpolate(statusCopy.paidOf, { paid: n(payments.paid), total: n(payments.certificates) })
          : null,
    });
  if (projectStatus && projectStatus.firstTimePass !== null && tiles.length < 4)
    tiles.push({
      key: "pass",
      label: statusCopy.pass,
      value: `${n(projectStatus.firstTimePass)}%`,
      href: partUrl("site"),
      note: statusCopy.passNote,
    });
  const shownTiles = tiles.slice(0, 4);

  return (
    <>
      {shownTiles.length > 0 ? (
        <section aria-label={statusCopy.title}>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="overview-tiles">
            {shownTiles.map((tile) => (
              <NumberTile
                href={tile.href}
                key={tile.key}
                label={tile.label}
                note={tile.note}
                tone={tile.tone}
                value={tile.value}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          {parts.length > 0 ? (
            <section
              aria-labelledby="overview-where"
              className="bg-card flex flex-col gap-5 rounded-lg border p-5 md:p-6"
            >
              <h2 className="text-lg font-semibold" id="overview-where">
                {copy.whereTitle}
              </h2>
              {stage ? <StageBar copy={cardCopy} numbers={numbers} stage={stage} /> : null}
              <PartTiles copy={cardCopy} lines={lines} parts={parts} projectLabel={result.project.label} />
            </section>
          ) : null}

          {/* Spec 353: shows only for managers while the AI assistant is on. */}
          <AskYourProjectLink locale={locale} projectId={result.project.id} />

          {shownMetrics || canSeeWorkload || parts.length === 0 ? (
            <Card id="drawings" className="scroll-mt-16">
              <CardHeader>
                <CardTitle>{copy.design}</CardTitle>
                <CardDescription>{copy.designDescription}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <DesignProgressSummary locale={locale} metrics={shownMetrics} />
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
          ) : null}

          <Card id="tender" className="scroll-mt-16">
            <CardHeader>
              <CardTitle>{copy.tender}</CardTitle>
              <CardDescription>{copy.tenderDescription}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link
                  href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/${homeKindFor(companyTypes) === "owner" ? "tenders" : "tenders/new"}`}
                >
                  {homeKindFor(companyTypes) === "owner" ? copy.openTenders : copy.prepareTender}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/documents`}>
                  {copy.manageDocuments}
                </Link>
              </Button>
              {questionTenders.map((tender) => (
                <Button asChild key={tender.tenderId} variant={tender.waiting > 0 ? "default" : "outline"}>
                  <Link
                    href={`/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/documents?projectId=${encodeURIComponent(tender.projectId)}#clarifications`}
                  >
                    {interpolate(copy.bidderQuestions, { tender: tender.packageNumber, count: String(tender.waiting) })}
                  </Link>
                </Button>
              ))}
            </CardContent>
          </Card>

          <Card id="contracts" className="scroll-mt-16">
            <CardHeader>
              <CardTitle>{copy.contracts}</CardTitle>
              <CardDescription>{copy.contractsDescription}</CardDescription>
              <CardAction>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/site-quality`}>
                    {copy.siteQualityDashboard}
                  </Link>
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3">
              {contractsResult.status === "ready" && contractsResult.contracts.length === 0 ? (
                <p className="text-muted-foreground text-sm">{copy.noContracts}</p>
              ) : null}
              {contractsResult.status === "ready"
                ? contractsResult.contracts.map((contract) => (
                    <div key={contract.id} className="space-y-3 rounded-md border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <p className="font-medium">
                            <Link
                              className="underline-offset-4 hover:underline"
                              href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}`}
                              dir="auto"
                            >
                              {interpolate(copy.contract, {
                                id: contract.id.slice(0, 8),
                                version: contract.businessVersion,
                              })}
                            </Link>
                          </p>
                          <p className="text-muted-foreground text-xs" dir="auto">
                            {interpolate(copy.programme, {
                              state: copy.contractStates[contract.state],
                              status: copy.programmeStatuses[contract.programmeStatus],
                            })}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={contract.siteActivation === "Available" ? "default" : "secondary"}>
                            {`${copy.site} ${contract.siteActivation === "Available" ? copy.siteAvailable : copy.siteLocked}`}
                          </Badge>
                          <Button asChild size="sm">
                            <Link
                              href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}`}
                            >
                              {copy.openContract}
                            </Link>
                          </Button>
                        </div>
                      </div>
                      {/* UX plan step 4 (owner request 11 Dec 2026): the contract's pages show at once, not behind a fold. */}
                      <div>
                        <p className="text-muted-foreground text-sm font-medium">{copy.moreForContract}</p>
                        <div className="flex flex-wrap gap-2 pt-3">
                          <Button asChild size="sm" variant="outline">
                            <Link
                              href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/handover`}
                            >
                              {copy.handover}
                            </Link>
                          </Button>
                          <Button asChild size="sm" variant="outline">
                            <Link
                              href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/programme`}
                            >
                              {copy.contractProgramme}
                            </Link>
                          </Button>
                          <Button asChild size="sm" variant="outline">
                            <Link
                              href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/draft`}
                            >
                              {onboardingMessages[locale].contractDraft.title}
                            </Link>
                          </Button>
                          {contract.state === "Draft" || contract.state === "Active" ? (
                            <Button asChild size="sm" variant="outline">
                              <Link
                                href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/appointments`}
                              >
                                {onboardingMessages[locale].appointments.execution.open}
                              </Link>
                            </Button>
                          ) : null}
                          {contract.state === "Active" ? (
                            <Button asChild size="sm" variant="outline">
                              <Link
                                href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/completion`}
                              >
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
                              <Link
                                href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/site-inspection-sla/history`}
                              >
                                {dashboardMessages[locale].workspace.siteInspectionSlaHistory.open}
                              </Link>
                            </Button>
                          ) : null}
                          {contract.state === "Active" ? (
                            <Button asChild size="sm" variant="outline">
                              <Link
                                href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/penalty-candidates`}
                              >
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
                      </div>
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
        </div>

        <aside className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-20">
          {profile && result.status === "ready" ? (
            <ProjectProfileCard
              locale={locale}
              projectId={result.project.id}
              profile={profile}
              defaultCurrency={result.project.settings.currency}
            />
          ) : null}

          {designAppointments?.status === "ok" && result.status === "ready" ? (
            <ConsultantAppointmentsPanel
              kind="design"
              targetId={result.project.id}
              locale={locale}
              copy={onboardingMessages[locale]}
              appointments={(designAppointments.data as { items?: AppointmentRow[] } | null)?.items ?? []}
              companies={
                consultantCompanies?.status === "ok"
                  ? ((consultantCompanies.data as { items?: ConsultantCompany[] } | null)?.items ?? [])
                  : []
              }
            />
          ) : null}

          <Card id="settings" className="scroll-mt-16">
            <CardHeader>
              <CardTitle>{copy.regionalSettings}</CardTitle>
              <CardDescription>{copy.regionalSettingsDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              <details>
                <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-sm font-medium">
                  {copy.showSettings}
                </summary>
                <div className="grid items-start gap-x-8 gap-y-6 pt-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-muted-foreground text-xs">{copy.presentationLanguage}</p>
                    <p className="text-sm font-medium">
                      {locale === "ar" ? copy.languageArabic : copy.languageEnglish}
                    </p>
                    {result.project.settings.canManage ? (
                      <ProjectLocaleControl
                        key={result.project.settings.settingsVersion}
                        projectId={result.project.id}
                        settingsVersion={result.project.settings.settingsVersion}
                        locale={result.project.settings.savedUiLocale}
                        copy={copy}
                      />
                    ) : (
                      <p className="text-sm font-medium">
                        {(result.project.settings.savedUiLocale ?? locale) === "ar"
                          ? copy.languageArabic
                          : copy.languageEnglish}
                      </p>
                    )}
                  </div>
                  {result.project.settings.canManage ? (
                    <ProjectRegionalSettingsControl
                      key={result.project.settings.settingsVersion}
                      projectId={result.project.id}
                      settingsVersion={result.project.settings.settingsVersion}
                      timezone={result.project.settings.timezone}
                      currency={result.project.settings.currency}
                      country={result.project.settings.country}
                      copy={copy}
                    />
                  ) : (
                    <>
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
                    </>
                  )}
                  <div className="space-y-1 border-t pt-4">
                    <p className="text-muted-foreground text-xs">{copy.settingsVersion}</p>
                    <Badge variant="secondary">v{result.project.settings.settingsVersion}</Badge>
                  </div>
                  <div className="space-y-1 border-t pt-4">
                    <p className="text-muted-foreground text-xs">{copy.projectId}</p>
                    <p className="text-sm">
                      <ShortRef id={result.project.id} /> · {copy.recordVersion}{" "}
                      <bdi dir="ltr">{result.project.recordVersion}</bdi>
                    </p>
                  </div>
                </div>
              </details>
            </CardContent>
          </Card>
        </aside>
      </div>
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
