import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import {
  currentCustomer,
  issuedTenderDocuments,
  mySealedTenderBid,
  myTenderRegistrations,
  permittedProjectDetails,
  projectNotifications,
  SESSION_COOKIE,
  tenderClarifications,
  tenderCommitteeClarifications,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { ProjectNotificationsPanel } from "../../../projects/[projectId]/project-notifications-panel";
import { TenderIssuedFilePreview } from "./private-file-preview";
import { TenderBidActions } from "./tender-bid-actions";
import { TenderClarificationChat } from "./tender-clarification-chat";
import { TenderCommitteeClarificationInbox } from "./tender-committee-clarification-inbox";
import { TenderDocumentActions } from "./tender-document-actions";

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
  const [result, bidResult, clarificationResult, committeeResult, registrationResult, me, summary, bidRules] = await Promise.all([
    issuedTenderDocuments(handle, tenderId),
    mySealedTenderBid(handle, tenderId),
    tenderClarifications(handle, tenderId),
    tenderCommitteeClarifications(handle, tenderId),
    myTenderRegistrations(handle),
    currentCustomer(handle),
    onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/summary`),
    onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/bid-rules`),
  ]);
  const alternativesAllowed =
    bidRules.status === "ok" && (bidRules.data as { alternatives_allowed?: unknown } | null)?.alternatives_allowed === true;
  const questionsCloseAt =
    summary.status === "ok" ? (summary.data as { questionsCloseAt?: string | null } | null)?.questionsCloseAt : undefined;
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
  // The project director may answer bidder questions without access to the issued files (19 Dec 2026).
  const directorInbox =
    result.status !== "ready" &&
    clarificationResult.status === "ready" &&
    clarificationResult.inbox.viewerRole === "project-director"
      ? clarificationResult.inbox
      : null;
  let documentError: string = copy.documentFailed;
  let documentErrorCopy: string = copy.documentFailedDescription;
  if (result.status === "denied") documentError = copy.documentDenied;
  if (result.status === "inaccessible") {
    documentError = copy.documentUnavailable;
    documentErrorCopy = copy.documentUnavailableDescription;
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={directorInbox ? copy.clarifications : copy.title}
        description={directorInbox ? copy.directorDescription : copy.intro}
        breadcrumb={[
          { label: copy.myTenders, href: "/dashboard/tenders" },
          { label: directorInbox ? copy.clarifications : copy.title },
        ]}
        actions={
          <Button asChild variant="outline">
            <Link href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/status`}>{copy.statusOverview}</Link>
          </Button>
        }
      />
      {result.status === "ready" ? (
        <ProjectNotificationsPanel
          projectId={result.package.projectId}
          locale={locale}
          timeZone={timeZone}
          status={
            notifications?.status === "ready"
              ? "ready"
              : notifications?.status === "inaccessible"
                ? "inaccessible"
                : "unavailable"
          }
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
          <TenderDocumentActions
            part="addenda"
            copy={copy}
            locale={locale}
            packageNumber={packageNumber}
            tenderId={tenderId}
            packageData={result.package}
          />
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
              alternativesAllowed={alternativesAllowed}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{copy.bidUnavailable}</CardTitle>
                <CardDescription>{copy.bidRequired}</CardDescription>
              </CardHeader>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>{copy.files}</CardTitle>
              <CardDescription>{copy.filesIntro}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.package.documents.map((document, index) => (
                <div key={document.fileVersionId} className="rounded-md border p-3">
                  <TenderIssuedFilePreview
                    heading={
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium">
                          {copy[document.kind as keyof typeof copy] ?? document.kind}
                          {document.kind !== "drawings" && index > 0 ? ` ${index + 1}` : ""}
                        </p>
                        <details className="text-muted-foreground text-xs">
                          <summary className="w-fit cursor-pointer">{copy.fileReference}</summary>
                          {document.source ? (
                            <p className="text-muted-foreground text-xs">
                              {copy.revision}: <bdi dir="ltr">{document.source.revisionCode}</bdi>
                              {" · "}
                              <bdi className="break-all" dir="ltr">
                                {document.source.revisionId}
                              </bdi>
                            </p>
                          ) : null}
                          {document.kind === "drawings" &&
                          typeof document.source?.designPackageId === "string" &&
                          document.source.designPackageId.length > 0 &&
                          typeof document.source.designPackageVersion === "number" ? (
                            <p className="text-muted-foreground text-xs">
                              {copy.designPackageId}:{" "}
                              <bdi className="break-all" dir="ltr">
                                {document.source.designPackageId}
                              </bdi>
                              {" · "}
                              {copy.designPackageVersion}: <bdi dir="ltr">{document.source.designPackageVersion}</bdi>
                            </p>
                          ) : null}
                          <code className="mt-1 block break-all" dir="ltr">
                            {interpolate(copy.versionId, { id: document.fileVersionId })}
                          </code>
                        </details>
                      </div>
                    }
                    drawing={
                      document.kind === "drawings" && document.source?.drawingId
                        ? {
                            projectId: result.package.projectId,
                            drawingId: document.source.drawingId,
                            revisionId: document.source.revisionId,
                            revisionCode: document.source.revisionCode,
                            copy: dashboardMessages[locale].workspace.design.revisionHistory.viewer,
                          }
                        : undefined
                    }
                    // The BOQ sheet is already open above, in the pricing table.
                    openOnView={!(document.kind === "boq" && bidResult.status === "ready")}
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
          {clarificationResult.status === "ready" ? (
            <section id="clarifications" className="scroll-mt-24">
              <TenderClarificationChat
                questionsCloseAt={questionsCloseAt}
                tenderId={tenderId}
                locale={locale}
                timeZone={timeZone}
                initialInbox={clarificationResult.inbox}
                packageData={result.package}
                packageNumber={packageNumber}
                socket={clarificationSocket()}
                accountId={me.status === "ready" ? me.customer.id : null}
                title={copy.clarifications}
                description={
                  clarificationResult.inbox.viewerRole === "requester"
                    ? copy.requesterDescription
                    : copy.directorDescription
                }
              />
            </section>
          ) : (
            <Card id="clarifications" className="scroll-mt-24">
              <CardHeader>
                <CardTitle>{copy.clarifications}</CardTitle>
              </CardHeader>
              <CardContent>
                <TenderDocumentActions
                  part="chat"
                  copy={copy}
                  locale={locale}
                  packageNumber={packageNumber}
                  tenderId={tenderId}
                  packageData={result.package}
                />
              </CardContent>
            </Card>
          )}
          {committeeResult.status === "ready" ? (
            <TenderCommitteeClarificationInbox
              locale={locale}
              requests={committeeResult.requests}
              serverTime={committeeResult.serverTime}
              tenderId={tenderId}
              timeZone={timeZone}
            />
          ) : null}
        </>
      ) : directorInbox ? (
        <section id="clarifications" className="scroll-mt-24">
          <TenderClarificationChat
            tenderId={tenderId}
            locale={locale}
            timeZone={timeZone}
            initialInbox={directorInbox}
            packageNumber={packageNumber}
            socket={clarificationSocket()}
            accountId={me.status === "ready" ? me.customer.id : null}
            title={copy.clarifications}
            description={copy.directorDescription}
          />
        </section>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{documentError}</CardTitle>
            <CardDescription>{documentErrorCopy}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}

/** Instant tender questions use the team chat's WebSocket server (owner request 19 Dec 2026). */
function clarificationSocket(): { key: string; url: string | null } | null {
  const key = process.env.TEAM_CHAT_SOCKET_KEY?.trim();
  if (!key) return null;
  const url = process.env.TEAM_CHAT_SOCKET_URL?.trim();
  return { key, url: url ? url : null };
}
