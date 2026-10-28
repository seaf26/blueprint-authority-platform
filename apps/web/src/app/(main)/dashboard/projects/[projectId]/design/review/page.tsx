import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  projectDesignEligibleReviewers,
  projectDesignReceiptInbox,
  projectDesignReviewQueue,
  SESSION_COOKIE,
} from "@/server/auth/bff";

import { ReceiptForm } from "./receipt-form";

export const metadata: Metadata = {
  title: "Design transmittal review | Blueprint Authority",
  description: "Record Design package receipt or review the exact versions assigned to your account.",
};

type PageProps = { params: Promise<{ projectId: string }> };

export default async function Page({ params }: PageProps) {
  const { projectId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [inbox, reviewers, queue] = await Promise.all([
    projectDesignReceiptInbox(handle, projectId),
    projectDesignEligibleReviewers(handle, projectId),
    projectDesignReviewQueue(handle, projectId),
  ]);
  if ([inbox.status, reviewers.status, queue.status].includes("unauthenticated")) redirect("/auth/v2/login");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Design transmittal review</h1>
          <p className="text-muted-foreground text-sm">Project {projectId}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design`}>Drawing register</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sent packages awaiting receipt</CardTitle>
          <CardDescription>
            An Owner Document Controller records the receipt and assigns reviewers. Receipt uses server time; review timing is not shown until the project SLA is configured.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {inbox.status === "ready" ? (
            inbox.items.length > 0 ? (
              <ReceiptForm projectId={projectId} inboxItems={inbox.items} reviewers={reviewers} />
            ) : (
              <p className="text-muted-foreground text-sm" role="status">No sent packages are waiting for receipt.</p>
            )
          ) : (
            <p className="text-muted-foreground text-sm" role="status">
              The receipt inbox is not available to your current account. Owner Document Controller access is required.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>My assigned review queue</CardTitle>
            <Badge variant="secondary">Assigned packages only</Badge>
          </div>
          <CardDescription>
            This list is limited to packages assigned to your current Owner Technical Reviewer account. It shows exact version references, not file links.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {queue.status === "ready" ? (
            queue.items.length > 0 ? (
              <div className="space-y-4">
                {queue.items.map((item) => (
                  <div className="rounded-md border p-4" key={item.transmittalId}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{item.issueNumber}</p>
                      <Badge variant="secondary">Under review</Badge>
                    </div>
                    <p className="text-muted-foreground mt-1 text-sm">
                      Sent {new Date(item.sentAt).toLocaleString()} · Received {new Date(item.receivedAt).toLocaleString()} · Package version {item.sourceBusinessVersion}
                    </p>
                    <ul className="mt-3 space-y-1 text-sm">
                      {item.includedRevisions.map((revision) => (
                        <li key={revision.revisionId} className="break-all">
                          {revision.discipline.replaceAll("-", " ")} · {revision.revisionCode} · File version {revision.fileVersionId}
                        </li>
                      ))}
                    </ul>
                    <p className="text-muted-foreground mt-2 break-all text-xs">Cover letter version {item.coverLetterFileVersionId}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm" role="status">No packages are assigned to your review queue.</p>
            )
          ) : (
            <p className="text-muted-foreground text-sm" role="status">
              The review queue is not available to your current account. Owner Technical Reviewer access is required.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
