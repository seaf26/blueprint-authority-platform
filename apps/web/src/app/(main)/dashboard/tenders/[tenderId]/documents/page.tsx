import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  issuedTenderDocuments,
  mySealedTenderBid,
  SESSION_COOKIE,
  tenderClarifications,
  tenderCommitteeClarifications,
} from "@/server/auth/bff";

import { TenderBidActions } from "./tender-bid-actions";
import { TenderClarificationAnswer } from "./tender-clarification-answer";
import { TenderCommitteeClarificationInbox } from "./tender-committee-clarification-inbox";
import { TenderDocumentActions } from "./tender-document-actions";

export const metadata: Metadata = {
  title: "Issued Tender documents | Blueprint Authority",
  description: "Read and download exact file versions issued for your Tender package.",
};

function formatDate(value: string, locale: "en" | "ar"): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].issuedDocuments;
  if (!handle) redirect("/auth/v2/login");
  const [result, bidResult, clarificationResult, committeeResult] = await Promise.all([
    issuedTenderDocuments(handle, tenderId),
    mySealedTenderBid(handle, tenderId),
    tenderClarifications(handle, tenderId),
    tenderCommitteeClarifications(handle, tenderId),
  ]);
  if (
    result.status === "unauthenticated" ||
    bidResult.status === "unauthenticated" ||
    clarificationResult.status === "unauthenticated" ||
    committeeResult.status === "unauthenticated"
  )
    redirect("/auth/v2/login");
  let documentError: string = copy.documentFailed;
  let documentErrorCopy: string = copy.documentFailedDescription;
  if (result.status === "denied") documentError = copy.documentDenied;
  if (result.status === "inaccessible") {
    documentError = copy.documentUnavailable;
    documentErrorCopy = copy.documentUnavailableDescription;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.intro}</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard/tenders">{copy.myTenders}</Link>
        </Button>
      </div>

      {result.status === "ready" ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="secondary">
              {interpolate(copy.packageVersion, { version: result.package.packageBusinessVersion })}
            </Badge>
            <span className="text-muted-foreground text-sm">
              {interpolate(copy.issued, { date: formatDate(result.package.issuedAt, locale) })}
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
                        {interpolate(copy.revision, {
                          code: document.source.revisionCode,
                          id: document.source.revisionId,
                        })}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground truncate text-xs">
                      {interpolate(copy.versionId, { id: document.fileVersionId })}
                    </p>
                  </div>
                  <Button asChild size="sm">
                    <a
                      href={`/api/tenders/${encodeURIComponent(tenderId)}/documents/${encodeURIComponent(document.fileVersionId)}/download`}
                    >
                      {copy.download}
                    </a>
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
          <TenderDocumentActions tenderId={tenderId} packageData={result.package} />
          {committeeResult.status === "ready" ? (
            <TenderCommitteeClarificationInbox tenderId={tenderId} requests={committeeResult.requests} />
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
                    <div key={item.id} className="space-y-1 rounded-md border p-3 text-sm">
                      <p className="font-medium">{item.questionText}</p>
                      <p className="text-muted-foreground">
                        {interpolate(copy.asked, { status: item.status, date: formatDate(item.askedAt, locale) })}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {interpolate(copy.exactVersion, { id: item.sourceFileVersionId })}
                      </p>
                      {item.response ? (
                        <p className="text-muted-foreground">
                          {interpolate(copy.officialResponse, {
                            status: item.response.status,
                            answer: item.response.answerText,
                          })}
                        </p>
                      ) : null}
                      {clarificationResult.inbox.viewerRole === "project-director" ? (
                        <TenderClarificationAnswer tenderId={tenderId} item={item} />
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
            <TenderBidActions tenderId={tenderId} initialBid={bidResult.bid} locale={locale} />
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
