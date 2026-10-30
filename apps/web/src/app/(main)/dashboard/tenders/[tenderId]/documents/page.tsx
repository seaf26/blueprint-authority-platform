import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  issuedTenderDocuments,
  mySealedTenderBid,
  SESSION_COOKIE,
  tenderClarifications,
  tenderCommitteeClarifications,
} from "@/server/auth/bff";
import { TenderCommitteeClarificationInbox } from "./tender-committee-clarification-inbox";

import { TenderBidActions } from "./tender-bid-actions";
import { TenderClarificationAnswer } from "./tender-clarification-answer";
import { TenderDocumentActions } from "./tender-document-actions";

export const metadata: Metadata = {
  title: "Issued Tender documents | Blueprint Authority",
  description: "Read and download exact file versions issued for your Tender package.",
};

const labels: Record<string, string> = {
  boq: "Bill of Quantities",
  conditions: "Contract conditions",
  specifications: "Specifications",
  drawings: "Drawing",
  bidBondRules: "Bid bond rules",
  penaltyRules: "Penalty rules",
};

function documentErrorTitle(status: string): string {
  if (status === "denied") return "Tender document access not allowed";
  if (status === "inaccessible") return "Tender documents unavailable";
  return "Documents could not be loaded";
}

function documentErrorDescription(status: string): string {
  if (status === "inaccessible")
    return "The current company, role, registration, or qualification does not have access to this package.";
  return "The exact issued documents could not be verified. Refresh the page to try again.";
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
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
    clarificationResult.status === "unauthenticated"
    || committeeResult.status === "unauthenticated"
  )
    redirect("/auth/v2/login");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Issued Tender documents</h1>
          <p className="text-muted-foreground text-sm">This package shows the exact versions issued to your company.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard/tenders">My Tenders</Link>
        </Button>
      </div>

      {result.status === "ready" ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="secondary">Package version {result.package.packageBusinessVersion}</Badge>
            <span className="text-muted-foreground text-sm">
              Issued {new Date(result.package.issuedAt).toLocaleString()}
            </span>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Package files</CardTitle>
              <CardDescription>Downloads are limited to these issued file versions and are recorded.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.package.documents.map((document, index) => (
                <div
                  key={document.fileVersionId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium">
                      {labels[document.kind] ?? document.kind}
                      {document.kind !== "drawings" && index > 0 ? ` ${index + 1}` : ""}
                    </p>
                    {document.source ? (
                      <p className="text-muted-foreground text-xs">
                        Revision {document.source.revisionCode} · {document.source.revisionId}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground truncate text-xs">Version ID: {document.fileVersionId}</p>
                  </div>
                  <Button asChild size="sm">
                    <a
                      href={`/api/tenders/${encodeURIComponent(tenderId)}/documents/${encodeURIComponent(document.fileVersionId)}/download`}
                    >
                      Download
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
                <CardTitle>Clarifications</CardTitle>
                <CardDescription>
                  {clarificationResult.inbox.viewerRole === "requester"
                    ? "Only questions submitted by your current account are shown."
                    : "This queue is available because the API recognizes the current appointed Project Director role."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {clarificationResult.inbox.clarifications.length ? (
                  clarificationResult.inbox.clarifications.map((item) => (
                    <div key={item.id} className="space-y-1 rounded-md border p-3 text-sm">
                      <p className="font-medium">{item.questionText}</p>
                      <p className="text-muted-foreground">
                        Status: {item.status} · Asked {new Date(item.askedAt).toLocaleString()}
                      </p>
                      <p className="text-muted-foreground text-xs">Exact issued version: {item.sourceFileVersionId}</p>
                      {item.response ? (
                        <p className="text-muted-foreground">
                          Official response: {item.response.status} · {item.response.answerText}
                        </p>
                      ) : null}
                      {clarificationResult.inbox.viewerRole === "project-director" ? (
                        <TenderClarificationAnswer tenderId={tenderId} item={item} />
                      ) : null}
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground text-sm">No clarifications are available to this account.</p>
                )}
                {clarificationResult.inbox.viewerRole === "project-director" ? (
                  <p className="text-muted-foreground text-sm">
                    A response marked as a scope change stays pending until an Owner publishes a numbered addendum.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
          {bidResult.status === "ready" ? (
            <TenderBidActions tenderId={tenderId} initialBid={bidResult.bid} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Bid workspace unavailable</CardTitle>
                <CardDescription>
                  Current company qualification and bid-submission permission are required.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{documentErrorTitle(result.status)}</CardTitle>
            <CardDescription>{documentErrorDescription(result.status)}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}
