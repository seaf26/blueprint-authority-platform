import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatReviewDuration } from "@/lib/i18n/review-duration.mjs";
import {
  permittedProjectDetails,
  projectDesignEligibleReviewers,
  projectDesignReceiptInbox,
  projectDesignReviewQueue,
  projectNotifications,
  SESSION_COOKIE,
} from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { ReceiptForm } from "./receipt-form";
import { ReceiptSuccessBanner } from "./receipt-success-banner";
import { ProjectNotificationsPanel } from "../../project-notifications-panel";
import { TransmittalFilePreview } from "./transmittal-file-preview";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].workspace.design.transmittalReviewPage;
  return {
    title: `${copy.title} | Blueprint Authority`,
    description: copy.description,
  };
}

type PageProps = { params: Promise<{ projectId: string }> };

export default async function Page({ params }: PageProps) {
  const { projectId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.design.transmittalReviewPage;
  if (!handle) redirect("/auth/v2/login");

  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[locale].workspace.design.transmittalReviewPage;
  const [inbox, reviewers, queue, notifications] = await Promise.all([
    projectDesignReceiptInbox(handle, projectId),
    projectDesignEligibleReviewers(handle, projectId),
    projectDesignReviewQueue(handle, projectId),
    projectNotifications(handle, projectId),
  ]);
  if ([inbox.status, reviewers.status, queue.status, notifications.status].includes("unauthenticated")) redirect("/auth/v2/login");
  // A queue this role can never open is left out rather than shown as an empty box.
  const showInbox = inbox.status !== "inaccessible";
  const showQueue = queue.status !== "inaccessible";
  const notices =
    notifications.status === "ready"
      ? notifications.items.filter((item) => item.code !== "contract-programme-approved" && item.code !== "contract-programme-returned")
      : [];

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={<bdi dir="auto">{project.status === "ready" ? project.project.label : interpolate(copy.project, { id: projectId.slice(0, 8) })}</bdi>}
        actions={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design`}>{copy.drawingRegister}</Link>
          </Button>
        }
      />

      {!showInbox && !showQueue ? (
        <p className="text-muted-foreground rounded-md border border-dashed px-4 py-6 text-sm" role="status">{copy.nothingForRole}</p>
      ) : null}

      {showInbox ? <ReceiptSuccessBanner projectId={projectId} locale={locale} /> : null}

      {showInbox ? (
      <Card id="receive" className="scroll-mt-20">
        <CardHeader>
          <CardTitle>{copy.awaitingReceipt}</CardTitle>
          <CardDescription>{copy.receiptDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {inbox.status === "ready" ? (
            inbox.items.length > 0 ? (
              <ReceiptForm projectId={projectId} inboxItems={inbox.items} reviewers={reviewers} locale={locale} timeZone={timeZone} copy={copy} />
            ) : (
              <p className="text-muted-foreground text-sm" role="status">{copy.noAwaitingReceipt}</p>
            )
          ) : (
            <p className="text-muted-foreground text-sm" role="status">
              {copy.receiptDenied}
            </p>
          )}
        </CardContent>
      </Card>
      ) : null}

      {showQueue ? (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{copy.reviewQueue}</CardTitle>
            <Badge variant="secondary">{copy.assignedOnly}</Badge>
          </div>
          <CardDescription>
            {copy.queueDescription}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {queue.status === "ready" ? (
            queue.items.length > 0 ? (
              <div className="space-y-4">
                {queue.items.map((item) => {
                  const reviewDuration = formatReviewDuration(item.reviewDueAt, locale, Date.now());
                  return (
                    <div className="scroll-mt-20 rounded-md border p-4 target:ring-2 target:ring-primary" id={`transmittal-${item.transmittalId}`} key={item.transmittalId}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium" dir="ltr">{item.issueNumber}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{copy.underReview}</Badge>
                          <Badge variant={item.overdue === true ? "destructive" : "secondary"}>
                            {item.reviewSlaStatus === "overdue"
                              ? copy.reviewOverdue
                              : item.reviewSlaStatus === "within-sla"
                                ? copy.reviewWithinSla
                                : copy.reviewSlaNotConfigured}
                          </Badge>
                        </div>
                      </div>
                      <p className="text-muted-foreground mt-1 text-sm">
                        {interpolate(copy.sent, { date: formatDate(item.sentAt, locale, timeZone) })} · {interpolate(copy.received, { date: formatDate(item.receivedAt, locale, timeZone) })} (
                        <time dateTime={item.receivedAt}>{formatRelativeAge(item.receivedAt, locale)}</time>) · {interpolate(copy.packageVersion, { version: item.sourceBusinessVersion })}
                      </p>
                      {item.reviewDueAt ? (
                        <p className="text-muted-foreground mt-1 text-sm" dir="auto">
                          {interpolate(copy.reviewDue, { date: formatDate(item.reviewDueAt, locale, timeZone) })}
                        </p>
                      ) : null}
                      {reviewDuration ? (
                        <p className="text-muted-foreground mt-1 text-sm" dir="auto">
                          <bdi dir="auto">
                            {reviewDuration.dueNow
                              ? copy.reviewDueNow
                              : reviewDuration.lessThanMinute
                                ? reviewDuration.overdue
                                  ? copy.reviewLessThanMinuteOverdue
                                  : copy.reviewLessThanMinuteRemaining
                                : interpolate(reviewDuration.overdue ? copy.reviewOverdueDuration : copy.reviewTimeRemaining, { duration: reviewDuration.value })}
                          </bdi>
                        </p>
                      ) : null}
                      <ul className="mt-3 space-y-1 text-sm">
                        {item.includedRevisions.map((revision) => (
                          <li key={revision.revisionId} className="grid gap-2 rounded-md border p-3">
                            <div className="text-sm">
                              <span dir="auto">{copy.disciplines[revision.discipline as keyof typeof copy.disciplines] ?? revision.discipline}</span> · <span dir="auto">{revision.revisionCode}</span>
                            </div>
                            <Link
                              className="w-fit text-primary text-sm underline underline-offset-4"
                              href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/drawings/${encodeURIComponent(revision.drawingId)}/revisions#revision-${encodeURIComponent(revision.revisionId)}`}
                            >
                              {copy.openRevisionHistory}
                            </Link>
                            <details className="text-muted-foreground text-xs">
                              <summary className="cursor-pointer">{copy.fileReference}</summary>
                              <code className="mt-1 block break-all" dir="ltr">{interpolate(copy.fileVersion, { id: revision.fileVersionId })}</code>
                            </details>
                            <TransmittalFilePreview projectId={projectId} transmittalId={item.transmittalId} fileVersionId={revision.fileVersionId} label={revision.revisionCode} locale={locale} copy={copy} />
                          </li>
                        ))}
                      </ul>
                      {item.coverLetterFileVersionId ? (
                        <div className="mt-3 grid gap-2 rounded-md border p-3">
                          <p className="text-muted-foreground text-sm">{copy.coverLetter}</p>
                          <details className="text-muted-foreground text-xs">
                            <summary className="cursor-pointer">{copy.fileReference}</summary>
                            <code className="mt-1 block break-all" dir="ltr">{interpolate(copy.fileVersion, { id: item.coverLetterFileVersionId })}</code>
                          </details>
                          <TransmittalFilePreview projectId={projectId} transmittalId={item.transmittalId} fileVersionId={item.coverLetterFileVersionId} label={copy.coverLetter} locale={locale} copy={copy} />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm" role="status">{copy.noAssignedPackages}</p>
            )
          ) : (
            <p className="text-muted-foreground text-sm" role="status">
              {copy.reviewerDenied}
            </p>
          )}
        </CardContent>
      </Card>
      ) : null}

      {notices.length > 0 ? (
        <ProjectNotificationsPanel
          projectId={projectId}
          locale={locale}
          timeZone={timeZone}
          status="ready"
          initialItems={notices}
          copy={copy}
        />
      ) : null}
    </PageFrame>
  );
}

function formatDate(value: string, locale: DashboardLocale, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date);
  }
}

/** Shows elapsed time since server-recorded receipt, independently from the configured review SLA. */
function formatRelativeAge(value: string, locale: DashboardLocale): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "—";

  const differenceSeconds = (timestamp - Date.now()) / 1000;
  const absoluteSeconds = Math.abs(differenceSeconds);
  const unit = absoluteSeconds < 3600 ? "minute" : absoluteSeconds < 86_400 ? "hour" : "day";
  const divisor = unit === "minute" ? 60 : unit === "hour" ? 3600 : 86_400;
  const amount = Math.round(differenceSeconds / divisor);
  return new Intl.RelativeTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { numeric: "auto" }).format(amount, unit);
}
