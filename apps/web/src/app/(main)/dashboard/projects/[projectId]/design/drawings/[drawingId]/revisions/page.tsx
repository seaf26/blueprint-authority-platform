import { Fragment } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { permittedProjectDetails, projectDesignDrawingRevisions, SESSION_COOKIE } from "@/server/auth/bff";

import { DecisionControls } from "./decision-controls";
import { DesignRevisionEvidencePreview } from "./evidence-preview";
import { DesignRevisionSiteTools } from "./revision-site-tools";
import { DesignRevisionComparison } from "./revision-comparison";
import { EvidenceUploadForm } from "./evidence-upload-form";
import { RevisionReservationForm } from "./revision-reservation-form";
import { RaiseDesignCommentForm } from "./raise-comment-form";
import { SubmissionControls } from "./submission-controls";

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
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
};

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

  const result = await projectDesignDrawingRevisions(handle, projectId, drawingId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm" dir="auto">{interpolate(copy.drawing, { drawingId })}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design${scopeQuery}`}>
            {copy.backToRegister}
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{copy.revisions}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <RevisionListContent locale={locale} timeZone={timeZone} result={result} />
        </CardContent>
      </Card>
    </div>
  );
}

function RevisionListContent({
  locale,
  timeZone,
  result,
}: {
  locale: DashboardLocale;
  timeZone: string;
  result: Awaited<ReturnType<typeof projectDesignDrawingRevisions>>;
}) {
  const copy = dashboardMessages[locale].workspace.design.revisionHistory;
  const formatDateTime = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    try {
      return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(date);
    }
  };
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

  return (
    <div className="space-y-4">
      <RevisionReservationForm projectId={result.projectId} drawingId={result.drawingId} revisions={result.revisions} locale={locale} copy={copy.revisionReservation} />
      <DesignRevisionComparison projectId={result.projectId} drawingId={result.drawingId} revisions={result.revisions} locale={locale} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-start">
            <th className="py-3 pe-4 font-medium">{copy.revision}</th>
            <th className="py-3 pe-4 font-medium">{copy.status}</th>
            <th className="py-3 pe-4 font-medium">{copy.evidenceVersion}</th>
            <th className="py-3 pe-4 font-medium">{copy.uploader}</th>
            <th className="py-3 pe-4 font-medium">{copy.evidenceUploaded}</th>
            <th className="py-3 pe-4 font-medium">{copy.created}</th>
            <th className="py-3 font-medium">{copy.record}</th>
            <th className="py-3 ps-4 font-medium">{copy.evidenceAction}</th>
            <th className="py-3 ps-4 font-medium">{copy.reviewDecision}</th>
          </tr>
        </thead>
        <tbody>
          {result.revisions.map((revision) => {
            const statusLabel = {
              awaiting_evidence: copy.awaitingEvidence,
              draft: copy.draft,
              submitted: copy.submitted,
              "pending-ceo-approval": copy.pendingApproval,
              approved: copy.approved,
              rejected: copy.rejected,
              frozen: copy.frozen,
            }[revision.status] ?? copy.unknown;

            return (
              <Fragment key={revision.revisionId}>
              <tr id={`revision-${revision.revisionId}`} className={revision.fileVersionId ? "" : "border-b last:border-0"}>
                <td className="py-3 pe-4 font-medium" dir="auto">
                  {revision.revisionCode}
                  {revision.supersedesRevisionId ? <p className="text-muted-foreground mt-1 text-xs">{copy.supersedesRevision}: <Link className="underline" href={`#revision-${revision.supersedesRevisionId}`}>{result.revisions.find((candidate) => candidate.revisionId === revision.supersedesRevisionId)?.revisionCode ?? revision.supersedesRevisionId}</Link></p> : null}
                  {revision.supersededBy ? <p className="text-muted-foreground mt-1 text-xs">{copy.supersededBy}: <Link className="underline" href={`#revision-${revision.supersededBy.revisionId}`}>{revision.supersededBy.revisionCode}</Link></p> : null}
                </td>
                <td className="py-3 pe-4">
                  <div className="space-y-2">
                    <Badge variant="secondary">{statusLabel}</Badge>
                    {revision.submittedAt ? (
                      <p className="text-muted-foreground text-xs">{copy.submittedAt}: {formatDateTime(revision.submittedAt)}</p>
                    ) : null}
                    {revision.decisionHistory.technicalSignoff || revision.decisionHistory.ceoDecision ? (
                      <details className="text-xs">
                        <summary className="cursor-pointer">{copy.decisionHistory}</summary>
                        <div className="mt-2 grid gap-2" dir="auto">
                          {revision.decisionHistory.technicalSignoff ? (
                            <div className="grid gap-1">
                              <span className="font-medium">{copy.technicalSignoff}</span>
                              <span>{copy.sourceBusinessVersion}: {revision.decisionHistory.technicalSignoff.sourceBusinessVersion}</span>
                              <span>{copy.resultBusinessVersion}: {revision.decisionHistory.technicalSignoff.resultBusinessVersion}</span>
                              <span>{copy.signedBy}: <code dir="ltr">{revision.decisionHistory.technicalSignoff.signedByCustomerAccountId}</code></span>
                              <span>{copy.record}: <code dir="ltr">{revision.decisionHistory.technicalSignoff.recordId}</code></span>
                              <span>{copy.recordedAt}: {formatDateTime(revision.decisionHistory.technicalSignoff.recordedAt)}</span>
                            </div>
                          ) : null}
                          {revision.decisionHistory.ceoDecision ? (
                            <div className="grid gap-1">
                              <span className="font-medium">{copy.ceoDecision}: {revision.decisionHistory.ceoDecision.decision === "approved" ? copy.approved : copy.rejected}</span>
                              <span>{copy.sourceBusinessVersion}: {revision.decisionHistory.ceoDecision.sourceBusinessVersion}</span>
                              <span>{copy.decidedBy}: <code dir="ltr">{revision.decisionHistory.ceoDecision.decidedByCustomerAccountId}</code></span>
                              <span>{copy.record}: <code dir="ltr">{revision.decisionHistory.ceoDecision.recordId}</code></span>
                              <span>{copy.decidedAt}: {formatDateTime(revision.decisionHistory.ceoDecision.decidedAt)}</span>
                              {revision.decisionHistory.ceoDecision.reason ? <span>{copy.rejectionReason}: <span dir="auto">{revision.decisionHistory.ceoDecision.reason}</span></span> : null}
                            </div>
                          ) : null}
                        </div>
                      </details>
                    ) : null}
                  </div>
                </td>
                <td className="py-3 pe-4">
                  {revision.fileVersionId ? (
                    <details className="text-xs">
                      <summary className="cursor-pointer">{copy.evidenceVersion}</summary>
                      <code className="mt-1 block break-all" dir="ltr">{revision.fileVersionId}</code>
                    </details>
                  ) : copy.notAttached}
                </td>
                <td className="py-3 pe-4">
                  {revision.evidenceUploaderActorId ? (
                    <details className="text-xs">
                      <summary className="cursor-pointer">{copy.uploader}</summary>
                      <code className="mt-1 block break-all" dir="ltr">{revision.evidenceUploaderActorId}</code>
                    </details>
                  ) : copy.notRecorded}
                </td>
                <td className="py-3 pe-4">
                  {revision.evidenceUploadedAt ? formatDateTime(revision.evidenceUploadedAt) : copy.notRecorded}
                </td>
                <td className="py-3 pe-4">{formatDateTime(revision.createdAt)}</td>
                <td className="py-3">v{revision.recordVersion}</td>
                <td className="py-3 ps-4">
                  <div className="grid gap-2">
                    {revision.status === "awaiting_evidence" ? (
                      <EvidenceUploadForm
                        projectId={result.projectId}
                        drawingId={result.drawingId}
                        revisionId={revision.revisionId}
                        locale={locale}
                        copy={dashboardMessages[locale].workspace.design.revisionEvidenceUpload}
                      />
                    ) : (
                      <span className="text-muted-foreground">{copy.attached}</span>
                    )}
                    {revision.fileVersionId ? (
                      <DesignRevisionEvidencePreview
                        projectId={result.projectId}
                        drawingId={result.drawingId}
                        revisionId={revision.revisionId}
                        revisionCode={revision.revisionCode}
                        revisionStatusLabel={statusLabel}
                        locale={locale}
                        copy={copy}
                      />
                    ) : null}
                  </div>
                </td>
                <td className="py-3 ps-4">
                  <div className="grid gap-3">
                    {revision.canRaiseComment ? (
                      <RaiseDesignCommentForm
                        projectId={result.projectId}
                        drawingId={result.drawingId}
                        revisionId={revision.revisionId}
                        locale={locale}
                        timeZone={timeZone}
                      />
                    ) : null}
                    <SubmissionControls
                      projectId={result.projectId}
                      drawingId={result.drawingId}
                      revision={revision}
                      canSubmit={result.canSubmit}
                      copy={copy.submissionControls}
                    />
                    <DecisionControls
                      projectId={result.projectId}
                      drawingId={result.drawingId}
                      revision={revision}
                      canApproveCeo={revision.canApproveCeo}
                      canRejectCeo={revision.canRejectCeo}
                      locale={locale}
                      copy={copy.decisionControls}
                    />
                  </div>
                </td>
              </tr>
              {revision.fileVersionId ? (
                // The drawing viewer and Site notes need the full table width; a table cell would squeeze them.
                <tr className="border-b last:border-0">
                  <td colSpan={9} className="pb-4">
                    <DesignRevisionSiteTools
                      projectId={result.projectId}
                      drawingId={result.drawingId}
                      revisionId={revision.revisionId}
                      revisionCode={revision.revisionCode}
                      locale={locale}
                      viewerAvailable={revision.viewerAvailable === true}
                      viewerCopy={copy.viewer}
                      notesCopy={copy.siteNotes}
                    />
                  </td>
                </tr>
              ) : null}
              </Fragment>
            );
          })}
        </tbody>
        </table>
      </div>
    </div>
  );
}
