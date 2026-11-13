import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import {
  issuedTenderDocuments,
  mySealedTenderBid,
  myTenderRegistrations,
  permittedProjectDetails,
  projectNotifications,
  SESSION_COOKIE,
  tenderClarifications,
  tenderCommitteeClarifications,
} from "@/server/auth/bff";

import { TenderBidActions } from "./tender-bid-actions";
import { TenderClarificationAnswer } from "./tender-clarification-answer";
import { TenderClarificationResponse } from "./tender-clarification-response";
import { TenderCommitteeClarificationInbox } from "./tender-committee-clarification-inbox";
import { TenderDocumentActions } from "./tender-document-actions";
import { TenderIssuedFilePreview } from "./private-file-preview";
import { ProjectNotificationsPanel } from "../../../projects/[projectId]/project-notifications-panel";

const TENDER_ADDENDUM_NOTICE_CODES = ["tender-addendum-issued", "tender-clarification-answered"] as const;

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await issuedTenderDocuments(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.package.projectId);
      if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
    }
  }
  const copy = dashboardMessages[locale].issuedDocuments;
  return { title: copy.pageTitle, description: copy.pageDescription };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].issuedDocuments;
  if (!handle) redirect("/auth/v2/login");
  const [result, bidResult, clarificationResult, committeeResult, registrationResult] = await Promise.all([
    issuedTenderDocuments(handle, tenderId),
    mySealedTenderBid(handle, tenderId),
    tenderClarifications(handle, tenderId),
    tenderCommitteeClarifications(handle, tenderId),
    myTenderRegistrations(handle),
  ]);
  if (
    result.status === "unauthenticated" ||
    bidResult.status === "unauthenticated" ||
    clarificationResult.status === "unauthenticated" ||
    committeeResult.status === "unauthenticated" ||
    registrationResult.status === "unauthenticated"
  )
    redirect("/auth/v2/login");
  let timeZone = "UTC";
  let notifications: Awaited<ReturnType<typeof projectNotifications>> | null = null;
  if (result.status === "ready") {
    const [project, inbox] = await Promise.all([
      permittedProjectDetails(handle, result.package.projectId),
      projectNotifications(handle, result.package.projectId),
    ]);
    notifications = inbox;
    if (inbox.status === "unauthenticated") redirect("/auth/v2/login");
    if (project.status === "ready") {
      locale = project.project.settings.uiLocale ?? locale;
      timeZone = project.project.settings.timezone ?? "UTC";
      copy = dashboardMessages[locale].issuedDocuments;
    }
  }
  const packageNumber =
    registrationResult.status === "ready"
      ? (registrationResult.registrations.find((registration) => registration.tenderId === tenderId)?.packageNumber ??
        null)
      : null;
  let documentError: string = copy.documentFailed;
  let documentErrorCopy: string = copy.documentFailedDescription;
  if (result.status === "denied") documentError = copy.documentDenied;
  if (result.status === "inaccessible") {
    documentError = copy.documentUnavailable;
    documentErrorCopy = copy.documentUnavailableDescription;
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.intro}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/status`}>{copy.statusOverview}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard/tenders">{copy.myTenders}</Link>
          </Button>
        </div>
      </div>
      {result.status === "ready" ? (
        <ProjectNotificationsPanel
          projectId={result.package.projectId}
          locale={locale}
          timeZone={timeZone}
          status={notifications?.status === "ready" ? "ready" : notifications?.status === "inaccessible" ? "inaccessible" : "unavailable"}
          initialItems={notifications?.status === "ready" ? notifications.items : []}
          allowedCodes={TENDER_ADDENDUM_NOTICE_CODES}
          copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
        />
      ) : null}

      {result.status === "ready" ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="secondary">
              {interpolate(copy.packageVersion, { version: result.package.packageBusinessVersion })}
            </Badge>
            <span className="text-muted-foreground text-sm">
              {interpolate(copy.issued, { date: formatProjectDateTime(result.package.issuedAt, locale, timeZone) })}
            </span>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{copy.files}</CardTitle>
              <CardDescription>{copy.filesIntro}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.package.documents.map((document, index) => (
                <div
                  key={document.fileVersionId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium">
                      {copy[document.kind as keyof typeof copy] ?? document.kind}
                      {document.kind !== "drawings" && index > 0 ? ` ${index + 1}` : ""}
                    </p>
                    {document.source ? (
                      <p className="text-muted-foreground text-xs">
                        {copy.revision}: <bdi dir="ltr">{document.source.revisionCode}</bdi>
                        {" · "}
                        <bdi className="break-all" dir="ltr">{document.source.revisionId}</bdi>
                      </p>
                    ) : null}
                    {document.kind === "drawings" &&
                    typeof document.source?.designPackageId === "string" &&
                    document.source.designPackageId.length > 0 &&
                    typeof document.source.designPackageVersion === "number" ? (
                      <p className="text-muted-foreground text-xs">
                        {copy.designPackageId}: <bdi className="break-all" dir="ltr">{document.source.designPackageId}</bdi>
                        {" · "}
                        {copy.designPackageVersion}: <bdi dir="ltr">{document.source.designPackageVersion}</bdi>
                      </p>
                    ) : null}
                    <details className="text-muted-foreground text-xs">
                      <summary className="w-fit cursor-pointer">{copy.fileReference}</summary>
                      <code className="mt-1 block break-all" dir="ltr">{interpolate(copy.versionId, { id: document.fileVersionId })}</code>
                    </details>
                  </div>
                  <TenderIssuedFilePreview
                    copy={copy}
                    fileLabel={copy[document.kind as keyof typeof copy] ?? document.kind}
                    fileVersionId={document.fileVersionId}
                    locale={locale}
                    tenderId={tenderId}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
          <TenderDocumentActions
            copy={copy}
            locale={locale}
            packageNumber={packageNumber}
            tenderId={tenderId}
            packageData={result.package}
          />
          {committeeResult.status === "ready" ? (
            <TenderCommitteeClarificationInbox
              locale={locale}
              requests={committeeResult.requests}
              serverTime={committeeResult.serverTime}
              tenderId={tenderId}
              timeZone={timeZone}
            />
          ) : null}
          {clarificationResult.status === "ready" ? (
            <Card>
              <CardHeader>
                <CardTitle>{copy.clarifications}</CardTitle>
                <CardDescription>
                  {clarificationResult.inbox.viewerRole === "requester"
                    ? copy.requesterDescription
                    : copy.directorDescription}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {clarificationResult.inbox.clarifications.length ? (
                  clarificationResult.inbox.clarifications.map((item) => (
                    <div id={`clarification-${item.id}`} key={item.id} className="space-y-1 rounded-md border p-3 text-sm scroll-mt-24">
                        <p className="font-medium" dir="auto">{item.questionText}</p>
                      <p className="text-muted-foreground">
                        {interpolate(copy.asked, { status: item.status, date: formatProjectDateTime(item.askedAt, locale, timeZone) })}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {interpolate(copy.exactVersion, { id: item.sourceFileVersionId })}
                      </p>
                      {item.response ? (
                        <TenderClarificationResponse
                          answeredAtLabel={formatProjectDateTime(item.response.answeredAt, locale, timeZone)}
                          copy={copy}
                          locale={locale}
                          response={item.response}
                        />
                      ) : null}
                      {clarificationResult.inbox.viewerRole === "requester" && item.status === "scope_change_pending" && !item.response ? (
                        <p role="status" className="text-muted-foreground text-sm">{copy.scopeChangePendingForRequester}</p>
                      ) : null}
                      {clarificationResult.inbox.viewerRole === "project-director" ? (
                        <TenderClarificationAnswer tenderId={tenderId} item={item} locale={locale} />
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground text-sm">{copy.noClarifications}</p>
                )}
                {clarificationResult.inbox.viewerRole === "project-director" ? (
                  <p className="text-muted-foreground text-sm">{copy.scopeChange}</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          {bidResult.status === "ready" ? (
            <TenderBidActions
              tenderId={tenderId}
              initialBid={bidResult.bid}
              locale={locale}
              timeZone={timeZone}
              previewCopy={{
                closePreview: copy.closePreview,
                download: copy.download,
                previewFailed: copy.previewFailed,
                previewFile: copy.previewFile,
                previewLoading: copy.previewLoading,
                previewTitle: copy.previewTitle,
                previewUnsupported: copy.previewUnsupported,
              }}
              outstandingAddenda={result.package.addenda
                .filter((addendum) => !addendum.acknowledged)
                .map((addendum) => addendum.number)}
              alternativesAllowed={result.package.alternativesAllowed}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{copy.bidUnavailable}</CardTitle>
                <CardDescription>{copy.bidRequired}</CardDescription>
              </CardHeader>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{documentError}</CardTitle>
            <CardDescription>{documentErrorCopy}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}
