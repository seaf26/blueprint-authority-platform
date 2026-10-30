import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, tenderCommitteeClarificationHistory, tenderTechnicalReview } from "@/server/auth/bff";

import { TenderTechnicalReviewWorkspace } from "./technical-review-workspace";

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const [review, history] = await Promise.all([
    tenderTechnicalReview(handle, tenderId),
    tenderCommitteeClarificationHistory(handle, tenderId),
  ]);
  if (review.status === "unauthenticated" || history.status === "unauthenticated") redirect("/auth/v2/login");
  if (review.status !== "ready")
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            {review.status === "denied" ? "Committee access required" : "Technical review unavailable"}
          </CardTitle>
          <CardDescription>The technical bid workspace is unavailable for this account or Tender.</CardDescription>
        </CardHeader>
      </Card>
    );
  return (
    <TenderTechnicalReviewWorkspace
      workspace={review.workspace}
      history={history.status === "ready" ? history.requests : []}
    />
  );
}
