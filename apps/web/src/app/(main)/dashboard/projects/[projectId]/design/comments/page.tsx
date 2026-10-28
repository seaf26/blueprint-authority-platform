import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { projectDesignComments, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Design comment inbox | Blueprint Authority",
  description: "Project-scoped Design review comments visible to your current account.",
};

type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ cursor?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const { projectId } = await params;
  const query = await searchParams;
  const cursor = typeof query.cursor === "string" ? query.cursor : null;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await projectDesignComments(handle, projectId, cursor, 25);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Design review comments</h1>
          <p className="text-muted-foreground text-sm">Project {projectId}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design`}>Drawing register</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Comments available to you</CardTitle>
            <Badge variant="secondary">Current project access</Badge>
          </div>
          <CardDescription>
            This list reflects your current Design grants or direct assignment. Each action is checked again by the API
            when submitted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InboxContent projectId={projectId} result={result} />
          {result.status === "ready" && result.nextCursor ? (
            <div className="mt-4 flex justify-end border-t pt-4">
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments?cursor=${encodeURIComponent(result.nextCursor)}`}
                >
                  Next page
                </Link>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function InboxContent({
  projectId,
  result,
}: {
  projectId: string;
  result: Awaited<ReturnType<typeof projectDesignComments>>;
}) {
  if (result.status === "inaccessible") {
    return (
      <p className="text-muted-foreground text-sm" role="status">
        This project or its comment inbox is unavailable to your account.
      </p>
    );
  }
  if (result.status !== "ready") {
    return (
      <p className="text-muted-foreground text-sm" role="status">
        The comment inbox could not be loaded. Refresh the page to try again.
      </p>
    );
  }
  if (result.comments.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" role="status">
        No Design comments are available to your current account.
      </p>
    );
  }
  return (
    <div className="divide-y">
      {result.comments.map((comment) => (
        <Link
          className="hover:bg-muted/30 flex flex-col gap-3 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between sm:px-3"
          href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments/${encodeURIComponent(comment.id)}`}
          key={comment.id}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{comment.drawingNumber}</span>
              <Badge variant={comment.classification === "major" ? "destructive" : "secondary"}>
                {comment.classification}
              </Badge>
              <Badge variant="outline">{comment.state.replaceAll("-", " ")}</Badge>
            </div>
            <p className="text-muted-foreground line-clamp-2 text-sm">{comment.text}</p>
            <p className="text-muted-foreground text-xs capitalize">
              {comment.discipline.replaceAll("-", " ")} ·{" "}
              {comment.viewerSide === "workspace" ? "Workspace access" : `Assigned ${comment.viewerSide}`} · Revision{" "}
              {comment.revisionId}
            </p>
          </div>
          <span className="text-muted-foreground shrink-0 text-xs">Record v{comment.recordVersion}</span>
        </Link>
      ))}
    </div>
  );
}
