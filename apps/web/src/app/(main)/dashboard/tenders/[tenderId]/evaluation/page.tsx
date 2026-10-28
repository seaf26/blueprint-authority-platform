import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderEvaluationQueue } from "@/server/auth/bff";

import { TenderPrequalificationDecisionForm } from "./decision-form";

export const metadata: Metadata = {
  title: "Tender evaluator queue | Blueprint Authority",
  description: "Review submitted Tender prequalification evidence using current Owner permissions.",
};

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderEvaluationQueue(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  if (result.status !== "ready") {
    const denied = result.status === "denied";
    return (
      <div className="mx-auto w-full max-w-5xl">
        <Card>
          <CardHeader>
            <CardTitle>{denied ? "Evaluator access required" : "Tender unavailable"}</CardTitle>
            <CardDescription>
              {denied
                ? "Your current account does not have the Owner Technical Evaluator grant for this Tender."
                : "Submission evidence could not be loaded. Refresh the page to try again."}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (result.queue.submissions.length === 0) {
    return (
      <div className="mx-auto w-full max-w-5xl">
        <Card>
          <CardHeader>
            <CardTitle>No submissions awaiting review</CardTitle>
            <CardDescription>The queue lists submitted attempts without a recorded decision.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Prequalification review</h1>
          <p className="text-muted-foreground text-sm">
            Submitted evidence bundles for this Tender, visible to an Owner Technical Evaluator with current access.
          </p>
        </div>
        <Badge variant="secondary">Tender {tenderId.slice(0, 8)}</Badge>
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Active project criteria</CardTitle>
            <CardDescription>
              {result.queue.criteria
                ? `Exact criteria version ${result.queue.criteria.version} for this Project and Work Field.`
                : "No active criteria are configured for this Project and Work Field. Evaluation decisions are disabled."}
            </CardDescription>
          </CardHeader>
          {result.queue.criteria ? (
            <CardContent>
              <pre className="bg-muted max-h-80 overflow-auto rounded-md p-3 text-xs whitespace-pre-wrap">
                {JSON.stringify(result.queue.criteria.document, null, 2)}
              </pre>
            </CardContent>
          ) : null}
        </Card>
        {result.queue.submissions.map((submission) => (
          <Card key={submission.attemptId}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle>Submission {submission.attemptNumber}</CardTitle>
                  <CardDescription>
                    Contractor company {submission.companyId} · submitted{" "}
                    {new Date(submission.submittedAt).toLocaleString()}
                  </CardDescription>
                </div>
                <Badge variant="outline">{submission.evidence.length} exact versions</Badge>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {submission.evidence.map((version) => (
                <div key={version.fileVersionId} className="rounded-md border p-3">
                  <p className="font-medium">{version.evidenceKind}</p>
                  <p className="text-muted-foreground mt-1 text-sm break-all">{version.filename}</p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {version.mediaType} · version {version.fileVersionId.slice(0, 8)}
                  </p>
                  {version.expiresAt ? (
                    <p className="text-muted-foreground mt-1 text-xs">Expires {version.expiresAt}</p>
                  ) : null}
                  <a
                    className="text-primary mt-3 inline-flex text-sm font-medium underline-offset-4 hover:underline"
                    href={`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/evidence/${encodeURIComponent(version.fileVersionId)}/download`}
                  >
                    Download exact evidence version
                  </a>
                </div>
              ))}
              <div className="sm:col-span-2">
                <TenderPrequalificationDecisionForm
                  attemptId={submission.attemptId}
                  attemptVersion={submission.attemptNumber}
                  criteria={result.queue.criteria}
                  packageBusinessVersion={submission.packageBusinessVersion}
                  registrationRecordVersion={submission.registrationRecordVersion}
                  tenderId={tenderId}
                />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
