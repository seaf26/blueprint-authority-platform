import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  projectDesignDependencies,
  projectDesignDrawingRevisions,
  projectDesignDrawings,
  projectDesignConceptGate,
  projectDesignConceptHistory,
  projectDesignDrawingPrefix,
  projectDesignCeoDecisionQueue,
  projectDesignTenderReadiness,
  projectNotifications,
  permittedProjectDetails,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../_components/workspace-header";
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
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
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
  const [result, readiness, conceptGate, conceptHistory, drawingPrefix, notifications, ceoDecisionQueue, teamRegister, teamCandidates] = await Promise.all([
    projectDesignDrawings(handle, projectId),
    projectDesignTenderReadiness(handle, projectId),
    projectDesignConceptGate(handle, projectId),
    projectDesignConceptHistory(handle, projectId),
    projectDesignDrawingPrefix(handle, projectId),
    projectNotifications(handle, projectId),
    projectDesignCeoDecisionQueue(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/register`),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/disciplines/lead-candidates`),
  ]);
  const teamRows = teamRegister.status === "ok" ? ((teamRegister.data as { disciplines?: RegisterRow[] } | null)?.disciplines ?? null) : null;
  const teamCandidatesData = teamCandidates.status === "ok" ? ((teamCandidates.data as { disciplines?: LeadCandidates } | null)?.disciplines ?? null) : null;
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (readiness.status === "unauthenticated") redirect("/auth/v2/login");
  if (conceptGate.status === "unauthenticated") redirect("/auth/v2/login");
  if (conceptHistory.status === "unauthenticated") redirect("/auth/v2/login");
  if (drawingPrefix.status === "unauthenticated") redirect("/auth/v2/login");
  if (notifications.status === "unauthenticated") redirect("/auth/v2/login");
  if (ceoDecisionQueue.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={interpolate(copy.projectReference, { projectId })}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}${scopeQuery}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />

      <ProjectNotificationsPanel
        projectId={projectId}
        locale={locale}
        timeZone={timeZone}
        status={notifications.status === "ready" ? "ready" : notifications.status === "inaccessible" ? "inaccessible" : "unavailable"}
        initialItems={notifications.status === "ready" ? notifications.items.filter((item) => item.code !== "contract-programme-approved" && item.code !== "contract-programme-returned") : []}
        copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
      />

      <Card>
        <CardHeader>
          <CardTitle>{copy.registeredDrawings}</CardTitle>
          <CardDescription>{copy.registeredDrawingsDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <DrawingRegistrationForm projectId={projectId} locale={locale} copy={copy.drawingRegistration} prefix={drawingPrefix.status === "ready" ? drawingPrefix.prefix : null} />
          <div className="my-5 border-t" />
          <DrawingListContent locale={locale} result={result} projectId={projectId} scopeQuery={scopeQuery} />
        </CardContent>
      </Card>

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

      <ConceptGateSettings projectId={projectId} locale={locale} result={conceptGate} copy={copy.conceptGate} />
      <ConceptApprovalWorkspace projectId={projectId} locale={locale} timeZone={timeZone} result={conceptHistory} copy={copy.conceptApproval} />
      <DrawingPrefixSettings projectId={projectId} locale={locale} result={drawingPrefix} copy={copy.drawingPrefixSettings} />

      {teamRows ? <DesignTeamPanel projectId={projectId} locale={locale} register={teamRows} candidates={teamCandidatesData} /> : null}

      <DisciplineReadiness projectId={projectId} result={readiness} locale={locale} copy={copy.disciplineReadiness} />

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
    </div>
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

  const revisionResults = result.status === "ready"
    ? await Promise.all(result.drawings.map(async (drawing) => ({
        drawing,
        revisions: await projectDesignDrawingRevisions(handle, projectId, drawing.id),
      })))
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
