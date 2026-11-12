import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { permittedProjectDetails, projectDesignComment, SESSION_COOKIE } from "@/server/auth/bff";

import { CommentActions } from "./comment-actions";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string; commentId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  return { title: dashboardMessages[locale].workspace.design.commentWorkspace.detailMetadataTitle };
}

type PageProps = { params: Promise<{ projectId: string; commentId: string }> };

function humanize(value: string) {
  return value.replaceAll("-", " ").replaceAll("_", " ");
}

function localizedValue(map: Record<string, string>, value: string) {
  return map[value] ?? humanize(value);
}

function formatDateTime(value: string, locale: DashboardLocale, timeZone: string) {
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
}

function formatNumber(value: number, locale: DashboardLocale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
}

export default async function Page({ params }: PageProps) {
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.design.commentWorkspace;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const { projectId, commentId } = await params;
  if (!handle) redirect("/auth/v2/login");
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const projectLabel = project.status === "ready" ? project.project.label : "—";
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[locale].workspace.design.commentWorkspace;
  const result = await projectDesignComment(handle, projectId, commentId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  if (result.status !== "ready") {
    const inaccessible = result.status === "inaccessible";
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
        <Card>
          <CardHeader>
            <CardTitle>{inaccessible ? copy.unavailableTitle : copy.loadFailedTitle}</CardTitle>
            <CardDescription>{inaccessible ? copy.inaccessibleDetail : copy.retry}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>{copy.backToInbox}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const comment = result.comment;
  const correctionOptions = comment.eligibleCorrectionRevisions ?? [];
  const latestResponse = comment.responses.at(-1) ?? null;
  const resolutionFileVersionId = latestResponse?.correctingRevisionId
    ? (comment.latestCorrectingFileVersionId ?? null)
    : null;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.detailTitle}</h1>
          <p className="text-muted-foreground text-sm">{copy.project} <bdi dir="auto">{projectLabel}</bdi></p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>{copy.backToInbox}</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle><bdi dir="ltr">{comment.drawingNumber}</bdi></CardTitle>
            <Badge variant={comment.classification === "major" ? "destructive" : "secondary"}>
              {localizedValue(copy.classification, comment.classification)}
            </Badge>
            <Badge variant="outline">{localizedValue(copy.states, comment.state)}</Badge>
          </div>
          <CardDescription>
            {localizedValue(copy.disciplines, comment.discipline)} · {copy.revision} <bdi dir="ltr">{comment.revisionId}</bdi> ·{" "}
            {interpolate(copy.recordVersion, { version: formatNumber(comment.recordVersion, locale) })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm whitespace-pre-wrap" dir="auto">{comment.text}</p>
          <p className="text-muted-foreground text-xs">
            {copy.raisedBy} <bdi dir="ltr">{comment.authorCustomerAccountId}</bdi>
          </p>
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">{copy.exactRevision}</p>
            <p className="text-muted-foreground mt-1 break-all"><bdi dir="ltr">{comment.revisionId}</bdi></p>
            <p className="text-muted-foreground mt-2 text-xs">{copy.privateRevisionNote}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.responses}</CardTitle>
          <CardDescription>{copy.responsesDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {comment.responses.length === 0 ? (
            <p className="text-muted-foreground text-sm" role="status">{copy.noResponses}</p>
          ) : (
            <ol className="space-y-4">
              {comment.responses.map((response) => {
                const revision = response.correctingRevisionId
                  ? correctionOptions.find((candidate) => candidate.revisionId === response.correctingRevisionId)
                  : null;
                return (
                  <li className="rounded-md border p-4" key={`${response.cycleNumber}-${response.recordedAt}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{interpolate(copy.responseCycle, { cycle: formatNumber(response.cycleNumber, locale) })}</p>
                      <span className="text-muted-foreground text-xs" dir="auto">{formatDateTime(response.recordedAt, locale, timeZone)}</span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-wrap" dir="auto">{response.text}</p>
                    <p className="text-muted-foreground mt-2 text-xs">
                      {copy.responseBy} <bdi dir="ltr">{response.authorCustomerAccountId}</bdi>
                    </p>
                    {response.correctingRevisionId ? (
                      <p className="text-muted-foreground mt-2 text-xs break-all">
                        {copy.correctingRevision} {" "}
                        <bdi dir="ltr">{revision?.revisionCode ?? response.correctingRevisionId} · {response.correctingRevisionId}</bdi>
                        {" "}
                        <Link
                          className="ms-2 underline"
                          href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(comment.drawingId)}/revisions#revision-${encodeURIComponent(response.correctingRevisionId)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {copy.openCorrectingRevisionPreview}
                        </Link>
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.history}</CardTitle>
          <CardDescription>{copy.historyDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {comment.history.length === 0 ? (
            <p className="text-muted-foreground text-sm" role="status">{copy.noHistory}</p>
          ) : (
            <ol className="space-y-3">
              {comment.history.map((event) => {
                const transition = event.transition.replace("design.comment.", "");
                return (
                  <li
                    className="flex flex-col gap-1 border-s ps-4 text-sm"
                    key={`${event.transition}-${event.occurredAt}-${event.actorCustomerAccountId}`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{localizedValue(copy.states, event.toState)}</Badge>
                      <span>{copy.transitions[transition as keyof typeof copy.transitions] ?? humanize(transition)}</span>
                    </div>
                    <span className="text-muted-foreground text-xs" dir="auto">{formatDateTime(event.occurredAt, locale, timeZone)}</span>
                    <span className="text-muted-foreground text-xs">
                      {copy.historyActor} <bdi dir="ltr">{event.actorCustomerAccountId}</bdi>
                    </span>
                    {event.explanation ? <p className="text-muted-foreground" dir="auto">{event.explanation}</p> : null}
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.availableActions}</CardTitle>
          <CardDescription>{copy.actionsDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <CommentActions
            locale={locale}
            copy={copy}
            projectId={projectId}
            commentId={comment.id}
            recordVersion={comment.recordVersion}
            businessVersion={comment.businessVersion}
            viewerActions={comment.viewerActions}
            correctionOptions={correctionOptions}
            resolveFileVersionId={resolutionFileVersionId}
          />
          {comment.viewerActions.includes("design.comment.resolve") && !resolutionFileVersionId ? (
            <p className="text-muted-foreground mt-3 text-xs" role="status">{copy.resolveUnavailable}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
