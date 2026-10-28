import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { projectDesignComment, SESSION_COOKIE } from "@/server/auth/bff";

import { CommentActions } from "./comment-actions";

export const metadata: Metadata = {
  title: "Design comment | Blueprint Authority",
  description: "Current Design comment, responses, and workflow history.",
};

type PageProps = { params: Promise<{ projectId: string; commentId: string }> };

export default async function Page({ params }: PageProps) {
  const { projectId, commentId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await projectDesignComment(handle, projectId, commentId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  if (result.status !== "ready") {
    return (
      <div className="mx-auto w-full max-w-5xl">
        <Card>
          <CardHeader>
            <CardTitle>
              {result.status === "inaccessible" ? "Comment unavailable" : "Comment could not be loaded"}
            </CardTitle>
            <CardDescription>
              {result.status === "inaccessible"
                ? "This comment is missing or is not available under your current project access."
                : "Refresh the page to try again."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
                Back to comment inbox
              </Link>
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
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Design review comment</h1>
          <p className="text-muted-foreground text-sm">Project {projectId}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments`}>
            Back to comment inbox
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{comment.drawingNumber}</CardTitle>
            <Badge variant={comment.classification === "major" ? "destructive" : "secondary"}>
              {comment.classification}
            </Badge>
            <Badge variant="outline">{comment.state.replaceAll("-", " ")}</Badge>
          </div>
          <CardDescription className="capitalize">
            {comment.discipline.replaceAll("-", " ")} · Revision {comment.revisionId} · Record v{comment.recordVersion}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm whitespace-pre-wrap">{comment.text}</p>
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">Exact revision reference</p>
            <p className="text-muted-foreground mt-1 break-all">{comment.revisionId}</p>
            <p className="text-muted-foreground mt-2 text-xs">
              This reference identifies the revision; it does not open or download the private file.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Responses</CardTitle>
          <CardDescription>Responses and correction references recorded for this comment.</CardDescription>
        </CardHeader>
        <CardContent>
          {comment.responses.length === 0 ? (
            <p className="text-muted-foreground text-sm" role="status">
              No response has been recorded.
            </p>
          ) : (
            <ol className="space-y-4">
              {comment.responses.map((response) => {
                const revision = response.correctingRevisionId
                  ? correctionOptions.find((candidate) => candidate.revisionId === response.correctingRevisionId)
                  : null;
                return (
                  <li className="rounded-md border p-4" key={`${response.cycleNumber}-${response.recordedAt}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">Response {response.cycleNumber}</p>
                      <span className="text-muted-foreground text-xs">
                        {new Date(response.recordedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-wrap">{response.text}</p>
                    {response.correctingRevisionId ? (
                      <p className="text-muted-foreground mt-2 text-xs break-all">
                        Correcting revision: {revision?.revisionCode ?? response.correctingRevisionId} ·{" "}
                        {response.correctingRevisionId}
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
          <CardTitle>Workflow history</CardTitle>
          <CardDescription>Recorded status changes for this comment.</CardDescription>
        </CardHeader>
        <CardContent>
          {comment.history.length === 0 ? (
            <p className="text-muted-foreground text-sm" role="status">
              No workflow history is available.
            </p>
          ) : (
            <ol className="space-y-3">
              {comment.history.map((event) => (
                <li
                  className="flex flex-col gap-1 border-l pl-4 text-sm"
                  key={`${event.transition}-${event.occurredAt}-${event.actorCustomerAccountId}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{event.toState.replaceAll("-", " ")}</Badge>
                    <span>{event.transition.replaceAll("design.comment.", "").replaceAll("-", " ")}</span>
                  </div>
                  <span className="text-muted-foreground text-xs">{new Date(event.occurredAt).toLocaleString()}</span>
                  {event.explanation ? <p className="text-muted-foreground">{event.explanation}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Available actions</CardTitle>
          <CardDescription>
            Actions shown here come from current API access. The API rechecks permission and versions when you submit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CommentActions
            projectId={projectId}
            commentId={comment.id}
            recordVersion={comment.recordVersion}
            businessVersion={comment.businessVersion}
            viewerActions={comment.viewerActions}
            correctionOptions={correctionOptions}
            resolveFileVersionId={resolutionFileVersionId}
          />
          {comment.viewerActions.includes("design.comment.resolve") && !resolutionFileVersionId ? (
            <p className="text-muted-foreground mt-3 text-xs" role="status">
              The latest response has no available exact correcting file version. Resolution stays unavailable until the
              evidence reference is attached and readable.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
