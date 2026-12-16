import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { permittedProjectDetails, projectDesignComments, projectDesignDrawingRevisions, projectDesignDrawings, SESSION_COOKIE } from "@/server/auth/bff";
import type { DesignComment } from "@/server/auth/dashboard-data.mjs";

import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { parseDrawingManageView } from "../../../drawing-manage-data";
import { DrawingManageActions } from "./drawing-manage-actions";
import { DrawingWorkspace, type WorkspaceComments } from "./drawing-workspace";
import { RevisionReservationForm } from "./revision-reservation-form";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string; drawingId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].workspace.design.revisionHistory;
  return {
    title: `${copy.title} | Blueprint Authority`,
    description: copy.description,
  };
}

type PageProps = {
  params: Promise<{ projectId: string; drawingId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[]; revision?: string | string[] }>;
};

/** This project's design comments, a few pages at most; the workspace keeps the ones on this drawing. */
async function loadWorkspaceComments(handle: string, projectId: string): Promise<WorkspaceComments> {
  const comments: DesignComment[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 8; page += 1) {
    const result = await projectDesignComments(handle, projectId, cursor, 100);
    if (result.status === "inaccessible" || result.status === "unauthenticated") return { status: "hidden" };
    if (result.status !== "ready") return comments.length > 0 ? { status: "ready", comments } : { status: "unavailable" };
    comments.push(...result.comments);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return { status: "ready", comments };
}

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.design.revisionHistory;
  const { projectId, drawingId } = await params;
  const query = await searchParams;
  const scopeQuery =
    query.phase === "Design" && typeof query.design_discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(query.design_discipline)}`
      : "";
  if (!handle) redirect("/auth/v2/login");

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[locale].workspace.design.revisionHistory;

  const [result, register, comments, manage] = await Promise.all([
    projectDesignDrawingRevisions(handle, projectId, drawingId),
    projectDesignDrawings(handle, projectId),
    loadWorkspaceComments(handle, projectId),
    // Owner decision 16 Dec 2026: what this viewer may do with the drawing (edit, ask to delete, approve a delete).
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/drawings/${drawingId}/manage`),
  ]);
  const manageView = manage.status === "ok" ? parseDrawingManageView(manage.data) : null;
  const selectedRevisionId = typeof query.revision === "string" ? query.revision : null;
  const basePath = `/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(drawingId)}/revisions${scopeQuery}`;
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const drawing = register.status === "ready" ? register.drawings.find((item) => item.id === drawingId) : undefined;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={drawing ? oneLanguage(drawing.title, locale) : copy.title}
        description={
          drawing ? (
            <>
              <bdi dir="ltr">{drawing.drawingNumber}</bdi> · {disciplines[drawing.discipline] ?? drawing.discipline} · {copy.title}
            </>
          ) : (
            <bdi dir="auto">{interpolate(copy.drawing, { drawingId: drawingId.slice(0, 8) })}</bdi>
          )
        }
        actions={
          <div className="flex flex-wrap items-start gap-2">
            {manageView ? (
              <DrawingManageActions
                projectId={projectId}
                drawingId={drawingId}
                locale={locale}
                view={manageView}
                registerHref={`/dashboard/projects/${encodeURIComponent(projectId)}/design${scopeQuery}`}
              />
            ) : null}
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design${scopeQuery}`}>
                {copy.backToRegister}
              </Link>
            </Button>
          </div>
        }
      />

      {result.status === "ready" && result.revisions.length > 0 ? (
        <DrawingWorkspace
          locale={locale}
          timeZone={timeZone}
          projectId={result.projectId}
          drawingId={result.drawingId}
          canSubmit={result.canSubmit}
          approvers={result.approvers}
          revisions={result.revisions}
          selectedRevisionId={selectedRevisionId}
          basePath={basePath}
          comments={comments}
          sheet={
            drawing
              ? {
                  scale: drawing.scale,
                  sheetSize: drawing.sheetSize,
                  projection: drawing.projection,
                  cadReference: drawing.cadReference,
                  recordVersion: drawing.recordVersion,
                }
              : null
          }
        />
      ) : (
        <RevisionListContent locale={locale} result={result} />
      )}
    </PageFrame>
  );
}

function RevisionListContent({
  locale,
  result,
}: {
  locale: DashboardLocale;
  result: Awaited<ReturnType<typeof projectDesignDrawingRevisions>>;
}) {
  const copy = dashboardMessages[locale].workspace.design.revisionHistory;
  if (result.status === "inaccessible") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.inaccessible}
      </p>
    );
  }
  if (result.status === "unavailable") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.unavailable}
      </p>
    );
  }
  if (result.status === "unauthenticated") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {dashboardMessages[locale].workspace.design.sessionExpired}
      </p>
    );
  }
  if (result.revisions.length === 0) {
    return (
      <div className="space-y-4">
        <RevisionReservationForm projectId={result.projectId} drawingId={result.drawingId} revisions={result.revisions} locale={locale} copy={copy.revisionReservation} />
        <div className="rounded-lg border border-dashed p-8 text-center">
          <p className="font-medium">{copy.noRevisions}</p>
          <p className="text-muted-foreground mt-1 text-sm">{copy.reserveHint}</p>
        </div>
      </div>
    );
  }

  // Drawings with revisions are shown by the drawing workspace.
  return null;
}
