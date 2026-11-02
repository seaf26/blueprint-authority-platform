import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderEvaluationQueue } from "@/server/auth/bff";

import { TenderReviewWorkspace } from "./tender-review-workspace";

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

  return (
    <div className="grid gap-3">
      <Link
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/evaluation/technical`}
      >
        Open submitted bid technical review
      </Link>
      <Link
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
        href="/dashboard/tenders/review"
      >
        Back to review queue
      </Link>
      <TenderReviewWorkspace queue={result.queue} tenderId={tenderId} />
    </div>
  );
}
