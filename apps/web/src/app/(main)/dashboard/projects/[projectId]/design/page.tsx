import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache, Suspense } from "react";

import { cn } from "cn";
import { Lock, LockOpen } from "lucide-react";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { PageFrame } from "@/components/app/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  projectDesignDependencies,
  projectDesignDrawingRevisionsMany,
  projectDesignDrawings,
  projectDesignConceptGate,
  projectDesignConceptHistory,
  projectDesignDrawingPrefix,
  projectDesignCeoDecisionQueue,
  projectDesignTenderReadiness,
  projectDesignComments,
  projectNotifications,
  permittedProjectDetails,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { FreezeChip } from "../../../_components/freeze-chip";
import { parseDesignMetrics } from "./design-metrics.mjs";
import { DesignProgressPanel } from "./design-progress-panel";
import { ExportCsvButton } from "./export-csv-button";
import { WorkspaceHeader } from "../../../_components/workspace-header";
import { DESIGN_DISCIPLINES, type DesignDiscipline, disciplineFreezeState } from "../../portfolio-overview.mjs";
import { ProjectNotificationsPanel } from "../project-notifications-panel";
import { DrawingRegistrationForm } from "./drawing-registration-form";
import { ConceptGateSettings } from "./concept-gate-settings";
import { ConceptApprovalWorkspace } from "./concept-approval-workspace";
import { DrawingPrefixSettings } from "./drawing-prefix-settings";
import { DisciplineReadiness } from "./discipline-readiness";
import { DesignTeamPanel, type LeadCandidates, type RegisterRow } from "./design-team-panel";
import { TransmittalComposer } from "./transmittal-composer";
import { DesignDependencyCloseForm } from "./dependency-close-form";
import { DesignDependencyRecordForm } from "./dependency-record-form";
import {
  commentCountsByDrawing,
  firstGateBlocker,
  freezeBlockersByDrawing,
  frozenDrawingIds,
  latestRevision,
} from "./drawings-overview.mjs";

// One combined revisions read for all of the project's drawings per request, shared by the register and the
// transmittal composer (the key is the comma-joined drawing ids, so both callers hit the same cached read).
const drawingRevisionsByKey = cache((handle: string, projectId: string, drawingIdsKey: string) =>
  projectDesignDrawingRevisionsMany(handle, projectId, drawingIdsKey === "" ? [] : drawingIdsKey.split(",")),
);
const drawingRevisionsFor = (handle: string, projectId: string, drawings: readonly { id: string }[]) =>
  drawingRevisionsByKey(handle, projectId, drawings.map((drawing) => drawing.id).join(","));

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].workspace.design;
  return {
    title: `${copy.title} | Blueprint Authority`,
    description: copy.registeredDrawingsDescription,
  };
}

type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[]; discipline?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.design;
  const { projectId } = await params;
  if (!handle) redirect("/auth/v2/login");
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[locale].workspace.design;
  const query = await searchParams;
  const scopeQuery =
    query.phase === "Design" && typeof query.design_discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(query.design_discipline)}`
      : "";
  const disciplineFilter = DESIGN_DISCIPLINES.find((discipline) => discipline === query.discipline) ?? null;
  const [result, readiness, conceptGate, conceptHistory, drawingPrefix, notifications, ceoDecisionQueue, teamRegister, teamCandidates, comments, metricsResult, transmittalsProbe, approvalLogProbe] = await Promise.all([
    projectDesignDrawings(handle, projectId),
    projectDesignTenderReadiness(handle, projectId),
    projectDesignConceptGate(handle, projectId),
    projectDesignConceptHistory(handle, projectId),
    projectDesignDrawingPrefix(handle, projectId),
    projectNotifications(handle, projectId),
    projectDesignCeoDecisionQueue(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/register`),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/disciplines/lead-candidates`),
    projectDesignComments(handle, projectId, null, 100),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/metrics`),
    // Owner decision 2026-12-09: show register links only to people who can open them.
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/transmittals`),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/approval-log`),
  ]);
  const canOpenComments = comments.status === "ready";
  const canOpenTransmittals = transmittalsProbe.status === "ok";
  const canOpenApprovalLog = approvalLogProbe.status === "ok";
  // Stitch diagram M6/M7 numbers; a reader who cannot see any discipline simply gets no panel.
  const metrics = metricsResult.status === "ok" ? parseDesignMetrics(metricsResult.data) : null;
  const teamRows = teamRegister.status === "ok" ? ((teamRegister.data as { disciplines?: RegisterRow[] } | null)?.disciplines ?? null) : null;
  const teamCandidatesData = teamCandidates.status === "ok" ? ((teamCandidates.data as { disciplines?: LeadCandidates } | null)?.disciplines ?? null) : null;
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (readiness.status === "unauthenticated") redirect("/auth/v2/login");
  if (conceptGate.status === "unauthenticated") redirect("/auth/v2/login");
  if (conceptHistory.status === "unauthenticated") redirect("/auth/v2/login");
  if (drawingPrefix.status === "unauthenticated") redirect("/auth/v2/login");
  if (notifications.status === "unauthenticated") redirect("/auth/v2/login");
  if (ceoDecisionQueue.status === "unauthenticated") redirect("/auth/v2/login");
  if (comments.status === "unauthenticated") redirect("/auth/v2/login");
  const overview = copy.drawingsOverview;
  const readinessRecord = readiness.status === "ready" ? readiness : null;
  const drawings = result.status === "ready" ? result.drawings : [];

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={overview.eyebrow}
        title={overview.title}
        description={overview.description}
        action={
          <>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}${scopeQuery}`}>
                {dashboardMessages[locale].workspace.projectOverview.action}
              </Link>
            </Button>
            {canOpenComments ? (
              <Button asChild variant="outline">
                <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>{overview.openComments}</Link>
              </Button>
            ) : null}
            {canOpenTransmittals ? (
              <Button asChild variant="outline">
                <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/transmittals`}>{overview.openTransmittals}</Link>
              </Button>
            ) : null}
            {canOpenApprovalLog ? (
              <Button asChild variant="outline">
                <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/approval-log`}>
                  {dashboardMessages[locale].designExports.openApprovalLog}
                </Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/review${scopeQuery}`}>{overview.openReview}</Link>
            </Button>
          </>
        }
      />

      <TenderGateBanner locale={locale} readiness={readinessRecord} />
      <DisciplineStrip locale={locale} readiness={readinessRecord} drawings={drawings} leads={teamRows} />
      <DesignProgressPanel locale={locale} timeZone={timeZone} metrics={metrics && metrics.projectId === projectId ? metrics : null} />

      <Card id="register" className="scroll-mt-16">
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>{overview.registerTitle}</CardTitle>
            <CardDescription>{overview.registerDescription}</CardDescription>
          </div>
          <ExportCsvButton locale={locale} projectId={projectId} list="drawings" />
        </CardHeader>
        <CardContent className="space-y-4">
          <DisciplineFilter locale={locale} projectId={projectId} scopeQuery={scopeQuery} drawings={drawings} active={disciplineFilter} />
          <Suspense fallback={<DrawingListContent locale={locale} result={result} projectId={projectId} scopeQuery={scopeQuery} />}>
            <DrawingRegisterSection
              handle={handle}
              locale={locale}
              projectId={projectId}
              scopeQuery={scopeQuery}
              result={result}
              readiness={readinessRecord}
              comments={comments.status === "ready" ? comments : null}
              discipline={disciplineFilter}
            />
          </Suspense>
        </CardContent>
      </Card>

      <DrawingRegistrationForm projectId={projectId} locale={locale} copy={copy.drawingRegistration} prefix={drawingPrefix.status === "ready" ? drawingPrefix.prefix : null} />

      <div id="readiness" className="scroll-mt-16">
        <DisciplineReadiness projectId={projectId} result={readiness} locale={locale} copy={copy.disciplineReadiness} />
      </div>

      <ProjectNotificationsPanel
        projectId={projectId}
        locale={locale}
        timeZone={timeZone}
        status={notifications.status === "ready" ? "ready" : notifications.status === "inaccessible" ? "inaccessible" : "unavailable"}
        initialItems={notifications.status === "ready" ? notifications.items.filter((item) => item.code !== "contract-programme-approved" && item.code !== "contract-programme-returned") : []}
        copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
      />

      {ceoDecisionQueue.status === "ready" ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.ceoDecisionQueue.title}</CardTitle>
            <CardDescription>{copy.ceoDecisionQueue.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/revision-decisions`}>{copy.ceoDecisionQueue.open}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Suspense fallback={<DesignDependencyPanel projectId={projectId} locale={locale} timeZone={timeZone} result={null} />}>
        <DesignDependencySection handle={handle} locale={locale} timeZone={timeZone} projectId={projectId} />
      </Suspense>

      <Suspense fallback={<TransmittalComposer projectId={projectId} locale={locale} revisions={[]} loadStatus="loading" copy={copy.transmittalComposer} previewCopy={copy.revisionHistory} />}>
        <TransmittalRevisionSection handle={handle} locale={locale} projectId={projectId} result={result} />
      </Suspense>

      <Card>
        <CardHeader>
          <CardTitle>{copy.transmittalReview}</CardTitle>
          <CardDescription>{copy.transmittalReviewDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/review${scopeQuery}`}>
              {copy.openReviewWorkspace}
            </Link>
          </Button>
        </CardContent>
      </Card>

      {canOpenComments ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.reviewComments}</CardTitle>
            <CardDescription>{copy.reviewCommentsDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
                {copy.openCommentInbox}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <ConceptGateSettings projectId={projectId} locale={locale} result={conceptGate} copy={copy.conceptGate} />
      <ConceptApprovalWorkspace projectId={projectId} locale={locale} timeZone={timeZone} result={conceptHistory} copy={copy.conceptApproval} />
      <DrawingPrefixSettings projectId={projectId} locale={locale} result={drawingPrefix} copy={copy.drawingPrefixSettings} />

      {teamRows ? <DesignTeamPanel projectId={projectId} locale={locale} register={teamRows} candidates={teamCandidatesData} /> : null}
    </PageFrame>
  );
}

async function DesignDependencySection({
  handle,
  locale,
  timeZone,
  projectId,
}: {
  handle: string;
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
}) {
  const result = await projectDesignDependencies(handle, projectId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return <DesignDependencyPanel projectId={projectId} locale={locale} timeZone={timeZone} result={result} />;
}

function DesignDependencyPanel({
  projectId,
  locale,
  timeZone,
  result,
}: {
  projectId: string;
  locale: DashboardLocale;
  timeZone: string;
  result: Awaited<ReturnType<typeof projectDesignDependencies>> | null;
}) {
  const copy = dashboardMessages[locale].workspace.design.coordinationDependencies;
  const designCopy = dashboardMessages[locale].workspace.design;
  const numberLocale = locale === "ar" ? "ar-EG" : "en-GB";
  const formatDateTime = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    try {
      return new Intl.DateTimeFormat(numberLocale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
    } catch {
      return new Intl.DateTimeFormat(numberLocale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date);
    }
  };
  const formatOpenAge = (value: string) => {
    const recordedAt = new Date(value).getTime();
    const elapsedSeconds = (Date.now() - recordedAt) / 1000;
    if (!Number.isFinite(recordedAt) || elapsedSeconds < 0) return null;

    const unit = elapsedSeconds < 60 ? "second" : elapsedSeconds < 3600 ? "minute" : elapsedSeconds < 86400 ? "hour" : "day";
    const divisor = unit === "second" ? 1 : unit === "minute" ? 60 : unit === "hour" ? 3600 : 86400;
    const amount = unit === "second" ? Math.floor(elapsedSeconds) : Math.floor(elapsedSeconds / divisor);
    const age = new Intl.RelativeTimeFormat(numberLocale, { numeric: "auto" }).format(-amount, unit);
    return <> · <time dateTime={value}>{age}</time></>;
  };
  const disciplineLabel = (discipline: string) =>
    designCopy.disciplines[discipline as keyof typeof designCopy.disciplines] ?? discipline;

  let content: ReactNode;
  if (result === null) {
    content = <p className="text-muted-foreground text-sm" role="status">{copy.loading}</p>;
  } else if (result.status === "inaccessible") {
    content = <p className="text-muted-foreground text-sm" role="status">{copy.inaccessible}</p>;
  } else if (result.status !== "ready") {
    content = <p className="text-muted-foreground text-sm" role="status">{copy.unavailable}</p>;
  } else if (result.dependencies.length === 0) {
    content = (
      <div className="rounded-lg border border-dashed p-6 text-center">
        <p className="font-medium">{copy.emptyTitle}</p>
        <p className="text-muted-foreground mt-1 text-sm">{copy.emptyDescription}</p>
      </div>
    );
  } else {
    content = (
      <ul className="space-y-3">
        {result.dependencies.map((dependency) => (
          <li className="rounded-lg border p-4" id={`dependency-${dependency.id}`} key={dependency.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={dependency.status === "closed" ? "secondary" : "default"}>
                    {dependency.status === "closed" ? copy.statusClosed : copy.statusOpen}
                  </Badge>
                  <span className="text-sm font-medium">
                    {disciplineLabel(dependency.upstreamDiscipline)} <span aria-hidden="true">→</span>{" "}
                    {disciplineLabel(dependency.blockedDiscipline)}
                  </span>
                </div>
                <p className="text-muted-foreground text-sm" dir="auto">{dependency.reason}</p>
              </div>
              <span className="text-muted-foreground shrink-0 text-xs">
                {copy.recordVersion} {new Intl.NumberFormat(numberLocale).format(dependency.recordVersion)} · {copy.businessRevision}{" "}
                {new Intl.NumberFormat(numberLocale).format(dependency.businessRevision)}
              </span>
            </div>
            <dl className="text-muted-foreground mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
              <div className="flex min-w-0 justify-between gap-3">
                <dt>{copy.responsibleAccount}</dt>
                <dd><bdi dir="ltr">{dependency.responsibleCustomerAccountId}</bdi></dd>
              </div>
              <div className="flex min-w-0 justify-between gap-3">
                <dt>{copy.recordedBy}</dt>
                <dd><bdi dir="ltr">{dependency.recordedByCustomerAccountId}</bdi></dd>
              </div>
              <div className="flex min-w-0 justify-between gap-3">
                <dt>{copy.recordedAt}</dt>
                <dd>
                  <time dateTime={dependency.recordedAt}>{formatDateTime(dependency.recordedAt)}</time>
                  {dependency.status === "open" ? formatOpenAge(dependency.recordedAt) : null}
                </dd>
              </div>
              <div className="flex min-w-0 justify-between gap-3">
                <dt>{copy.recordId}</dt>
                <dd><bdi dir="ltr">{dependency.id}</bdi></dd>
              </div>
            </dl>
            {dependency.status === "closed" ? (
              <dl className="mt-3 grid gap-x-6 gap-y-2 rounded-md bg-muted/40 p-3 text-xs sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">{copy.resolutionLabel}</dt>
                  <dd className="mt-1 text-sm" dir="auto">{dependency.resolution}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{copy.closedBy}</dt>
                  <dd><bdi dir="ltr">{dependency.closedByCustomerAccountId}</bdi></dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{copy.closedAt}</dt>
                  <dd><time dateTime={dependency.closedAt ?? undefined}>{dependency.closedAt ? formatDateTime(dependency.closedAt) : "—"}</time></dd>
                </div>
              </dl>
            ) : null}
            {dependency.canClose ? (
              <DesignDependencyCloseForm
                projectId={projectId}
                dependencyId={dependency.id}
                recordVersion={dependency.recordVersion}
                locale={locale}
                copy={copy}
              />
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {result?.status === "ready" && result.recordablePairs.length > 0 ? (
          <DesignDependencyRecordForm
            projectId={projectId}
            locale={locale}
            pairs={result.recordablePairs}
            copy={copy}
            disciplines={designCopy.disciplines}
          />
        ) : null}
        {content}
        <p className="text-muted-foreground text-xs">{copy.readOnlyNote}</p>
      </CardContent>
    </Card>
  );
}

async function TransmittalRevisionSection({
  handle,
  locale,
  projectId,
  result,
}: {
  handle: string;
  locale: DashboardLocale;
  projectId: string;
  result: Awaited<ReturnType<typeof projectDesignDrawings>>;
}) {
  const copy = dashboardMessages[locale].workspace.design.transmittalComposer;
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  const revisionMap = result.status === "ready" ? await drawingRevisionsFor(handle, projectId, result.drawings) : null;
  const revisionResults = result.status === "ready" && revisionMap
    ? result.drawings.map((drawing) => ({ drawing, revisions: revisionMap.get(drawing.id) ?? { status: "unavailable" as const } }))
    : [];
  if (revisionResults.some(({ revisions }) => revisions.status === "unauthenticated")) redirect("/auth/v2/login");

  const loadStatus = result.status !== "ready"
    ? result.status
    : revisionResults.some(({ revisions }) => revisions.status === "inaccessible")
      ? "inaccessible"
      : revisionResults.some(({ revisions }) => revisions.status !== "ready")
        ? "unavailable"
        : "ready";
  const revisions = loadStatus === "ready"
    ? revisionResults.flatMap(({ drawing, revisions }) => revisions.status === "ready"
        ? revisions.revisions.filter((revision) => revision.fileVersionId !== null).map((revision) => ({
            drawingNumber: drawing.drawingNumber,
            drawingTitle: drawing.title,
            discipline: drawing.discipline,
            drawingId: drawing.id,
            revisionId: revision.revisionId,
            revisionCode: revision.revisionCode,
            status: revision.status,
            businessVersion: revision.businessVersion,
            fileVersionId: revision.fileVersionId as string,
          }))
        : [])
    : [];

  return <TransmittalComposer projectId={projectId} locale={locale} revisions={revisions} loadStatus={loadStatus} copy={copy} previewCopy={dashboardMessages[locale].workspace.design.revisionHistory} />;
}

function DrawingListContent({
  locale,
  result,
  projectId,
  scopeQuery,
}: {
  locale: DashboardLocale;
  result: Awaited<ReturnType<typeof projectDesignDrawings>>;
  projectId: string;
  scopeQuery: string;
}) {
  const copy = dashboardMessages[locale].workspace.design;
  if (result.status === "unauthenticated") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.sessionExpired}
      </p>
    );
  }
  if (result.status === "inaccessible") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.unavailable}
      </p>
    );
  }
  if (result.status === "unavailable") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.loadFailed}
      </p>
    );
  }
  if (result.drawings.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="font-medium">{copy.emptyTitle}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {copy.emptyDescription}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-start">
            <th className="py-3 pe-4 font-medium">{copy.table.number}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.title}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.discipline}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.type}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.scale}</th>
            <th className="py-3 pe-4 font-medium">{copy.table.state}</th>
            <th className="py-3 font-medium">{copy.table.record}</th>
          </tr>
        </thead>
        <tbody>
          {result.drawings.map((drawing) => (
            <tr className="border-b last:border-0" key={drawing.id}>
              <td className="py-3 pe-4 font-medium">
                <Link
                  className="underline-offset-4 hover:underline"
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawing.id)}/revisions${scopeQuery}`}
                >
                  {drawing.drawingNumber}
                </Link>
              </td>
              <td className="py-3 pe-4">{drawing.title}</td>
              <td className="py-3 pe-4">
                {copy.disciplines[drawing.discipline as keyof typeof copy.disciplines] ?? drawing.discipline}
              </td>
              <td className="py-3 pe-4">{drawing.drawingType}</td>
              <td className="py-3 pe-4">{drawing.scale ?? "—"}</td>
              <td className="py-3 pe-4">
                <Badge variant="secondary">
                  {copy.drawingStatuses[drawing.status as keyof typeof copy.drawingStatuses] ?? drawing.status}
                </Badge>
              </td>
              <td className="py-3">v{drawing.recordVersion}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type ReadinessRecord = Extract<Awaited<ReturnType<typeof projectDesignTenderReadiness>>, { status: "ready" }>;
type DrawingRecord = Extract<Awaited<ReturnType<typeof projectDesignDrawings>>, { status: "ready" }>["drawings"][number];
type CommentsRecord = Extract<Awaited<ReturnType<typeof projectDesignComments>>, { status: "ready" }>;

function numberFormat(locale: DashboardLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
}

/** Stitch's gate banner: whether a tender package can be prepared, and the first thing stopping it. */
function TenderGateBanner({ locale, readiness }: { locale: DashboardLocale; readiness: ReadinessRecord | null }) {
  const design = dashboardMessages[locale].workspace.design;
  const copy = design.drawingsOverview;
  if (readiness === null) {
    return (
      <section className="rounded-md border p-4 text-sm" role="status">
        <p className="font-medium">{copy.gateStatus}</p>
        <p className="text-muted-foreground">{copy.gateUnavailable}</p>
      </section>
    );
  }
  const ready = readiness.ready;
  const blocker = ready ? null : firstGateBlocker(readiness);
  let blockerLine: string | null = null;
  if (blocker) {
    const problem = copy.problems[blocker.blockerType ?? blocker.reason ?? "package-not-frozen"];
    const discipline = design.disciplines[blocker.discipline];
    blockerLine = blocker.drawingNumber
      ? interpolate(copy.gateFirstDrawing, { discipline, drawing: blocker.drawingNumber, problem })
      : interpolate(copy.gateFirstDiscipline, { discipline, problem });
  }
  const Icon = ready ? LockOpen : Lock;
  return (
    <section
      aria-labelledby="tender-gate-title"
      className={cn("flex flex-wrap items-start justify-between gap-4 rounded-md border p-4", !ready && "border-foreground border-2")}
    >
      <div className="flex min-w-0 gap-3">
        <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0 space-y-1 text-sm">
          <p className="font-semibold" id="tender-gate-title">
            {ready ? copy.gateOpenTitle : copy.gateLockedTitle}
          </p>
          <p className="text-muted-foreground">
            {ready
              ? copy.gateOpenText
              : interpolate(copy.gateLockedText, { count: numberFormat(locale).format(readiness.missing.length) })}
          </p>
          {blockerLine ? <p dir="auto">{blockerLine}</p> : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span
          className={cn(
            "rounded-full border px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide",
            !ready && "border-foreground bg-foreground text-background",
          )}
        >
          {copy.gateStatus}: {ready ? copy.gateClear : copy.gateBlocked}
        </span>
        {ready ? null : (
          <Button asChild size="sm" variant="outline">
            <a href="#readiness">{copy.jumpToBlocker}</a>
          </Button>
        )}
      </div>
    </section>
  );
}

/** Five discipline cards: freeze state, drawings, frozen set, open blockers and whether a lead is named. */
function DisciplineStrip({
  locale,
  readiness,
  drawings,
  leads,
}: {
  locale: DashboardLocale;
  readiness: ReadinessRecord | null;
  drawings: readonly DrawingRecord[];
  leads: RegisterRow[] | null;
}) {
  const design = dashboardMessages[locale].workspace.design;
  const copy = design.drawingsOverview;
  const short = dashboardMessages[locale].workspace.projectList.disciplineShort;
  const format = numberFormat(locale);
  return (
    <section aria-label={copy.disciplinesLabel} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {DESIGN_DISCIPLINES.map((discipline) => {
        const name = design.disciplines[discipline];
        const state = readiness ? disciplineFreezeState(readiness, discipline) : null;
        const drawingCount = drawings.filter((drawing) => drawing.discipline === discipline).length;
        const frozenCount = readiness?.freezeRefs.find((ref) => ref.discipline === discipline)?.includedRevisions.length ?? 0;
        const blockerCount =
          readiness?.blockers
            .find((entry) => entry.discipline === discipline)
            ?.reasons.reduce((total, reason) => total + (reason.blockers?.length ?? 0), 0) ?? 0;
        const lead = leads?.find((row) => row.discipline === discipline) ?? null;
        return (
          <Card className="py-0" key={discipline}>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{name}</p>
                {state ? <FreezeChip locale={locale} label={short[discipline]} fullLabel={name} state={state} /> : null}
              </div>
              <ul className="text-muted-foreground space-y-1 text-xs">
                <li>{interpolate(copy.drawingsCount, { count: format.format(drawingCount) })}</li>
                {readiness ? <li>{interpolate(copy.frozenCount, { count: format.format(frozenCount) })}</li> : null}
                {readiness ? (
                  <li className={cn(blockerCount > 0 && "text-foreground font-medium")}>
                    {blockerCount > 0 ? interpolate(copy.openBlockers, { count: format.format(blockerCount) }) : copy.noBlockers}
                  </li>
                ) : null}
                {lead ? <li>{lead.lead_customer_account_id ? copy.leadNamed : copy.leadNone}</li> : null}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}

/** Discipline tabs for the register; each keeps the page's Design scope and jumps back to the register. */
function DisciplineFilter({
  locale,
  projectId,
  scopeQuery,
  drawings,
  active,
}: {
  locale: DashboardLocale;
  projectId: string;
  scopeQuery: string;
  drawings: readonly DrawingRecord[];
  active: DesignDiscipline | null;
}) {
  const copy = dashboardMessages[locale].workspace.design.drawingsOverview;
  const short = dashboardMessages[locale].workspace.projectList.disciplineShort;
  const format = numberFormat(locale);
  const href = (discipline: DesignDiscipline | null) => {
    const params = new URLSearchParams(scopeQuery.startsWith("?") ? scopeQuery.slice(1) : "");
    if (discipline) params.set("discipline", discipline);
    const query = params.toString();
    return `/dashboard/projects/${encodeURIComponent(projectId)}/design${query ? `?${query}` : ""}#register`;
  };
  const tabs: Array<{ id: DesignDiscipline | null; label: string }> = [
    { id: null, label: interpolate(copy.filterAll, { count: format.format(drawings.length) }) },
    ...DESIGN_DISCIPLINES.map((discipline) => ({
      id: discipline,
      label: interpolate(copy.filterDiscipline, {
        label: short[discipline],
        count: format.format(drawings.filter((drawing) => drawing.discipline === discipline).length),
      }),
    })),
  ];
  return (
    <nav aria-label={copy.filterLabel} className="flex flex-wrap gap-2">
      {tabs.map((tab) => {
        const current = tab.id === active;
        return (
          <Link
            aria-current={current ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium",
              current ? "border-foreground bg-foreground text-background" : "hover:bg-muted",
            )}
            href={href(tab.id)}
            key={tab.id ?? "all"}
            scroll={false}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

async function DrawingRegisterSection({
  handle,
  locale,
  projectId,
  scopeQuery,
  result,
  readiness,
  comments,
  discipline,
}: {
  handle: string;
  locale: DashboardLocale;
  projectId: string;
  scopeQuery: string;
  result: Awaited<ReturnType<typeof projectDesignDrawings>>;
  readiness: ReadinessRecord | null;
  comments: CommentsRecord | null;
  discipline: DesignDiscipline | null;
}) {
  if (result.status !== "ready" || result.drawings.length === 0) {
    return <DrawingListContent locale={locale} result={result} projectId={projectId} scopeQuery={scopeQuery} />;
  }
  const copy = dashboardMessages[locale].workspace.design;
  const overview = copy.drawingsOverview;
  const shown = discipline ? result.drawings.filter((drawing) => drawing.discipline === discipline) : result.drawings;
  if (shown.length === 0) {
    return <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">{overview.emptyFilter}</p>;
  }
  const revisionMap = await drawingRevisionsFor(handle, projectId, result.drawings);
  const revisionResults = shown.map((drawing) => ({
    drawing,
    revisions: revisionMap.get(drawing.id) ?? { status: "unavailable" as const },
  }));
  if (revisionResults.some(({ revisions }) => revisions.status === "unauthenticated")) redirect("/auth/v2/login");
  const blockers = freezeBlockersByDrawing(readiness);
  const frozen = frozenDrawingIds(readiness);
  const commentCounts = comments ? commentCountsByDrawing(comments.comments) : null;
  const format = numberFormat(locale);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground border-b text-start text-xs uppercase tracking-wide">
              <th className="py-3 pe-4 text-start font-medium">{overview.columnDrawing}</th>
              <th className="py-3 pe-4 text-start font-medium">{overview.columnRevision}</th>
              <th className="py-3 pe-4 text-start font-medium">{overview.columnDiscipline}</th>
              <th className="py-3 pe-4 text-start font-medium">{overview.columnType}</th>
              <th className="py-3 pe-4 text-start font-medium">{overview.columnStatus}</th>
              <th className="py-3 pe-4 text-start font-medium">{overview.columnComments}</th>
              <th className="py-3 pe-4 text-start font-medium">{overview.columnFreeze}</th>
              <th className="py-3 text-start font-medium">{overview.columnAction}</th>
            </tr>
          </thead>
          <tbody>
            {revisionResults.map(({ drawing, revisions }) => {
              const latest = revisions.status === "ready" ? latestRevision(revisions.revisions) : null;
              const blocker = blockers.get(drawing.id);
              const counts = commentCounts?.get(drawing.id) ?? null;
              const href = `/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawing.id)}/revisions${scopeQuery}`;
              let status: string = copy.drawingStatuses[drawing.status as keyof typeof copy.drawingStatuses] ?? drawing.status;
              if (latest) status = overview.revisionStatuses[latest.status];
              else if (revisions.status === "ready") status = overview.noRevision;
              return (
                <tr className="border-b align-top last:border-0" key={drawing.id}>
                  <td className="py-3 pe-4">
                    <Link className="font-medium underline-offset-4 hover:underline" href={href}>
                      <bdi dir="ltr">{drawing.drawingNumber}</bdi>
                    </Link>
                    <p className="text-muted-foreground" dir="auto">
                      {drawing.title}
                    </p>
                    {blocker ? (
                      <span className="border-foreground mt-1 inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                        {overview.blocksFreeze}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pe-4">
                    <bdi dir="ltr">{latest?.revisionCode ?? "—"}</bdi>
                  </td>
                  <td className="py-3 pe-4">{copy.disciplines[drawing.discipline]}</td>
                  <td className="py-3 pe-4">
                    <bdi dir="auto">
                      {drawing.drawingType}
                      {drawing.scale ? ` · ${drawing.scale}` : ""}
                    </bdi>
                  </td>
                  <td className="py-3 pe-4">{status}</td>
                  <td className="py-3 pe-4 text-xs">
                    <CommentCounts locale={locale} counts={counts} available={commentCounts !== null} format={format} />
                  </td>
                  <td className="py-3 pe-4 text-xs">
                    {frozen.has(drawing.id) ? (
                      <span className="border-foreground bg-foreground text-background inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5">{overview.inFrozenSet}</span>
                    ) : (
                      <span className="text-muted-foreground whitespace-nowrap">{overview.notInFrozenSet}</span>
                    )}
                  </td>
                  <td className="py-3">
                    <Button asChild size="sm" variant="outline">
                      <Link href={href}>{overview.open}</Link>
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {comments?.nextCursor ? <p className="text-muted-foreground text-xs">{overview.commentsPartial}</p> : null}
    </div>
  );
}

function CommentCounts({
  locale,
  counts,
  available,
  format,
}: {
  locale: DashboardLocale;
  counts: { majorOpen: number; minorOpen: number; closed: number } | null;
  available: boolean;
  format: Intl.NumberFormat;
}) {
  const copy = dashboardMessages[locale].workspace.design.drawingsOverview;
  if (!available) return <span className="text-muted-foreground">{copy.commentsUnavailable}</span>;
  if (!counts) return <span className="text-muted-foreground">{copy.commentsNone}</span>;
  return (
    <ul className="space-y-0.5">
      {counts.majorOpen > 0 ? (
        <li className="font-semibold">{interpolate(copy.commentsMajorOpen, { count: format.format(counts.majorOpen) })}</li>
      ) : null}
      {counts.minorOpen > 0 ? <li>{interpolate(copy.commentsMinorOpen, { count: format.format(counts.minorOpen) })}</li> : null}
      {counts.closed > 0 ? (
        <li className="text-muted-foreground">{interpolate(copy.commentsClosed, { count: format.format(counts.closed) })}</li>
      ) : null}
    </ul>
  );
}
