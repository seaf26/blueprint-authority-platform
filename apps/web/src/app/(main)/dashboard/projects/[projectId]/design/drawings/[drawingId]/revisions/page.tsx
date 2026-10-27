import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { projectDesignDrawingRevisions, SESSION_COOKIE } from "@/server/auth/bff";

import { DecisionControls } from "./decision-controls";
import { EvidenceUploadForm } from "./evidence-upload-form";

export const metadata: Metadata = {
  title: "Design revision history | Blueprint Authority",
  description: "Revision identities and evidence status for a permitted Design drawing.",
};

type PageProps = {
  params: Promise<{ projectId: string; drawingId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const { projectId, drawingId } = await params;
  const query = await searchParams;
  const scopeQuery =
    query.phase === "Design" && typeof query.design_discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(query.design_discipline)}`
      : "";
  if (!handle) redirect("/auth/v2/login");

  const result = await projectDesignDrawingRevisions(handle, projectId, drawingId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Revision history</h1>
          <p className="text-muted-foreground text-sm">Drawing {drawingId}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design${scopeQuery}`}>
            Drawing register
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Revisions</CardTitle>
          <CardDescription>
            Current Design access is rechecked by the API. Uploading stores a private evidence version and attaches that
            exact version to the revision. Files cannot be opened or downloaded from this page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RevisionListContent result={result} />
        </CardContent>
      </Card>
    </div>
  );
}

function RevisionListContent({ result }: { result: Awaited<ReturnType<typeof projectDesignDrawingRevisions>> }) {
  if (result.status === "inaccessible") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        This drawing is missing or unavailable to your current account.
      </p>
    );
  }
  if (result.status === "unavailable") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Revision history could not be loaded. Refresh the page to try again.
      </p>
    );
  }
  if (result.status === "unauthenticated") {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        Your session has expired. Sign in again to continue.
      </p>
    );
  }
  if (result.revisions.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="font-medium">No revisions have been reserved for this drawing.</p>
        <p className="text-muted-foreground mt-1 text-sm">Reserve a revision before adding its evidence file.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left">
            <th className="py-3 pr-4 font-medium">Revision</th>
            <th className="py-3 pr-4 font-medium">Status</th>
            <th className="py-3 pr-4 font-medium">Evidence version</th>
            <th className="py-3 pr-4 font-medium">Uploader account ID</th>
            <th className="py-3 pr-4 font-medium">Evidence uploaded</th>
            <th className="py-3 pr-4 font-medium">Created</th>
            <th className="py-3 font-medium">Record</th>
            <th className="py-3 pl-4 font-medium">Evidence action</th>
            <th className="py-3 pl-4 font-medium">Review decision</th>
          </tr>
        </thead>
        <tbody>
          {result.revisions.map((revision) => (
            <tr className="border-b last:border-0" key={revision.revisionId}>
              <td className="py-3 pr-4 font-medium">{revision.revisionCode}</td>
              <td className="py-3 pr-4">
                <Badge variant="secondary">
                  {{
                    awaiting_evidence: "Waiting for evidence",
                    draft: "Draft ready for sign-off",
                    "pending-ceo-approval": "Pending CEO decision",
                    approved: "CEO approved",
                    rejected: "CEO rejected",
                  }[revision.status] ?? "Unknown"}
                </Badge>
              </td>
              <td className="py-3 pr-4 break-all">{revision.fileVersionId ?? "Not attached"}</td>
              <td className="py-3 pr-4 break-all">{revision.evidenceUploaderActorId ?? "Not recorded"}</td>
              <td className="py-3 pr-4">
                {revision.evidenceUploadedAt ? new Date(revision.evidenceUploadedAt).toLocaleString() : "Not recorded"}
              </td>
              <td className="py-3 pr-4">{new Date(revision.createdAt).toLocaleString()}</td>
              <td className="py-3">v{revision.recordVersion}</td>
              <td className="py-3 pl-4">
                {revision.status === "awaiting_evidence" ? (
                  <EvidenceUploadForm
                    projectId={result.projectId}
                    drawingId={result.drawingId}
                    revisionId={revision.revisionId}
                  />
                ) : (
                  <span className="text-muted-foreground">Attached</span>
                )}
              </td>
              <td className="py-3 pl-4">
                <DecisionControls projectId={result.projectId} drawingId={result.drawingId} revision={revision} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
