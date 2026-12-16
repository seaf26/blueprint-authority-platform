import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { cn } from "cn";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { commentPageCopy } from "@/lib/i18n/comment-page-copy";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, projectDesignComment, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { CommentActions } from "./comment-actions";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; commentId: string }>;
}): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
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
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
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
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
                {copy.backToInbox}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const comment = result.comment;
  const context = result.context;
  const words = commentPageCopy[locale];
  const correctionOptions = comment.eligibleCorrectionRevisions ?? [];
  const latestResponse = comment.responses.at(-1) ?? null;
  const resolutionFileVersionId = latestResponse?.correctingRevisionId
    ? (comment.latestCorrectingFileVersionId ?? null)
    : null;
  // Names, not account IDs (owner request 16 Dec 2026); the role in brackets is dropped.
  const nameOf = (accountId: string) => context.people[accountId]?.replace(/\s*\(.*\)\s*$/, "") || words.someone;
  const codeOf = (revisionId: string | null) =>
    revisionId === null
      ? null
      : (context.revisionCodes[revisionId] ??
        correctionOptions.find((option) => option.revisionId === revisionId)?.revisionCode ??
        null);
  const drawingHref = `/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(comment.drawingId)}/revisions`;
  const revisionCode = codeOf(comment.revisionId);

  const answered =
    comment.responses.some((response) => response.correctingRevisionId !== null) && comment.state !== "disputed";
  const resolved = comment.state === "resolved" || comment.state === "closed";
  const closed = comment.state === "closed";
  const steps = [
    { label: words.stepRaised, done: true },
    { label: words.stepAnswer, done: answered || resolved },
    { label: words.stepResolve, done: resolved },
    { label: words.stepClose, done: closed },
  ];
  const currentStep = steps.findIndex((step) => !step.done);

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.detailTitle}
        description={
          <>
            {copy.project} <bdi dir="auto">{projectLabel}</bdi>
          </>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={drawingHref}>{words.openDrawing}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
                {copy.backToInbox}
              </Link>
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={comment.classification === "major" ? "destructive" : "secondary"}>
              {localizedValue(copy.classification, comment.classification)}
            </Badge>
            <Badge variant="outline">{localizedValue(copy.states, comment.state)}</Badge>
          </div>
          <CardTitle className="text-lg">
            <bdi dir="ltr">{comment.drawingNumber}</bdi>
            {context.drawingTitle ? (
              <span className="text-muted-foreground font-normal">
                {" "}
                · <bdi dir="auto">{context.drawingTitle}</bdi>
              </span>
            ) : null}
            {revisionCode ? (
              <Badge className="ms-2 align-middle" variant="outline">
                <bdi dir="ltr">{revisionCode}</bdi>
              </Badge>
            ) : null}
          </CardTitle>
          <CardDescription>
            {localizedValue(copy.disciplines, comment.discipline)} ·{" "}
            {interpolate(words.raisedBy, { name: nameOf(comment.authorCustomerAccountId) })} ·{" "}
            <span dir="auto">{formatDateTime(comment.recordedAt, locale, timeZone)}</span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <blockquote
            className="border-s-4 border-destructive/60 ps-4 text-base leading-relaxed whitespace-pre-wrap"
            dir="auto"
          >
            {comment.text}
          </blockquote>

          <div className="space-y-2">
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{words.stepsTitle}</p>
            <ol className="grid gap-2 sm:grid-cols-4">
              {steps.map((step, index) => (
                <li
                  className={cn(
                    "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
                    step.done &&
                      "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
                    index === currentStep && "border-primary ring-1 ring-primary/30",
                  )}
                  key={step.label}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      step.done
                        ? "bg-emerald-600 text-white"
                        : index === currentStep
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted",
                    )}
                  >
                    {step.done ? "✓" : formatNumber(index + 1, locale)}
                  </span>
                  <span>{step.label}</span>
                </li>
              ))}
            </ol>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{words.yourTurn}</CardTitle>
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
            newRevisionHref={`${drawingHref}#new-revision`}
            resolveRevisionCode={codeOf(latestResponse?.correctingRevisionId ?? null)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{words.conversation}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {comment.responses.length === 0 ? (
            <p className="text-muted-foreground text-sm" role="status">
              {words.noConversation}
            </p>
          ) : (
            <ol className="space-y-3">
              {comment.responses.map((response) => {
                const code = codeOf(response.correctingRevisionId);
                return (
                  <li className="rounded-lg border p-4" key={`${response.cycleNumber}-${response.recordedAt}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <p className="font-medium">
                        {interpolate(words.replied, { name: nameOf(response.authorCustomerAccountId) })}
                      </p>
                      <span className="text-muted-foreground text-xs" dir="auto">
                        {formatDateTime(response.recordedAt, locale, timeZone)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-wrap" dir="auto">
                      {response.text}
                    </p>
                    {response.correctingRevisionId ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="secondary">{interpolate(words.correctedIn, { code: code ?? "—" })}</Badge>
                        <Link
                          className="text-primary underline-offset-4 hover:underline"
                          href={`${drawingHref}#revision-${encodeURIComponent(response.correctingRevisionId)}`}
                        >
                          {interpolate(words.openRevision, { code: code ?? "" }).trim()}
                        </Link>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}

          {comment.history.length > 0 ? (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{words.historyTitle}</p>
              <ol className="space-y-2">
                {comment.history.map((event) => {
                  const transition = event.transition.replace("design.comment.", "");
                  return (
                    <li
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 border-s-2 ps-3 text-sm"
                      key={`${event.transition}-${event.occurredAt}-${event.actorCustomerAccountId}`}
                    >
                      <Badge variant="outline">{localizedValue(copy.states, event.toState)}</Badge>
                      <span>
                        {copy.transitions[transition as keyof typeof copy.transitions] ?? humanize(transition)}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        · {nameOf(event.actorCustomerAccountId)} ·{" "}
                        <span dir="auto">{formatDateTime(event.occurredAt, locale, timeZone)}</span>
                      </span>
                      {event.explanation ? (
                        <p className="text-muted-foreground w-full" dir="auto">
                          {event.explanation}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}

          <details className="text-muted-foreground text-xs">
            <summary className="cursor-pointer">{words.referencesTitle}</summary>
            <dl className="mt-2 grid gap-1 break-all" dir="ltr">
              <div>
                {words.commentId}: {comment.id}
              </div>
              <div>
                {words.revisionId}: {comment.revisionId}
              </div>
              <div>{interpolate(copy.recordVersion, { version: formatNumber(comment.recordVersion, locale) })}</div>
            </dl>
          </details>
        </CardContent>
      </Card>
    </PageFrame>
  );
}
