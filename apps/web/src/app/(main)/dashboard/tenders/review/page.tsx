import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { myTenderEvaluations, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Prequalification review | Blueprint Authority",
  description: "Tender packages your current Owner evaluator grants allow you to review.",
};

export default async function Page() {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderEvaluations(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let reviewList: ReactNode;
  if (result.status === "ready" && result.tenders.length === 0) {
    reviewList = (
      <Card>
        <CardHeader>
          <CardTitle>No Tender reviews available</CardTitle>
          <CardDescription>No published Tender has a current evaluator grant for your account.</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status === "ready") {
    reviewList = (
      <div className="grid gap-4">
        {result.tenders.map((tender) => (
          <Card key={tender.tenderId}>
            <CardHeader>
              <CardTitle>{tender.packageNumber}</CardTitle>
              <CardDescription>
                Initial prequalification deadline {new Date(tender.initialDeadline).toLocaleString()}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">Tender {tender.tenderId}</p>
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/evaluation`}>
                  Review submissions
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else {
    const denied = result.status === "denied";
    reviewList = (
      <Card>
        <CardHeader>
          <CardTitle>{denied ? "Evaluator access required" : "Tenders could not be loaded"}</CardTitle>
          <CardDescription>
            {denied ? "This view is available only to Owner Technical Evaluators." : "Refresh the page to try again."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Prequalification review</h1>
        <p className="text-muted-foreground text-sm">
          Published Tender packages where your current Owner Technical Evaluator grant allows review.
        </p>
      </div>
      {reviewList}
    </div>
  );
}
