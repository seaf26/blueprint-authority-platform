import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderAddendumWorkspace } from "@/server/auth/bff";

import { TenderAddendumActions } from "./tender-addendum-actions";

export const metadata: Metadata = { title: "Tender addenda | Blueprint Authority" };

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderAddendumWorkspace(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <Card>
        <CardHeader>
          <CardTitle>Addendum workspace unavailable</CardTitle>
          <CardDescription>
            {result.status === "denied"
              ? "A current Owner Procurement Manager grant for this Tender is required."
              : "The Tender or its current project documents could not be loaded."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  const { workspace } = result;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tender addenda</h1>
        <p className="text-muted-foreground text-sm">
          Review scope changes and issue a numbered addendum using the latest project document versions.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Current project documents</CardTitle>
          <CardDescription>Only current versions in the project document register can be selected.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {workspace.currentDocuments.length ? (
            workspace.currentDocuments.map((document) => (
              <div key={document.projectDocumentId} className="rounded-md border p-3 text-sm">
                <div className="font-medium">
                  {document.title} · {document.kind}
                </div>
                <div className="text-muted-foreground">
                  Version {document.version} · {document.filename}
                </div>
                <div className="text-muted-foreground text-xs">{document.fileVersionId}</div>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground text-sm">
              No current BOQ, conditions, or specifications are registered for this project.
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Scope changes awaiting an addendum</CardTitle>
          <CardDescription>These are responses that explicitly say the Tender scope must change.</CardDescription>
        </CardHeader>
        <CardContent>
          {workspace.pendingScopeChanges.length ? (
            <TenderAddendumActions tenderId={tenderId} workspace={workspace} />
          ) : (
            <p className="text-muted-foreground text-sm">No scope changes are waiting to be issued.</p>
          )}
        </CardContent>
      </Card>
      {workspace.bidDeadline ? (
        <p className="text-muted-foreground text-xs">
          Bid deadline: {new Date(workspace.bidDeadline).toLocaleString()}
        </p>
      ) : null}
    </div>
  );
}
