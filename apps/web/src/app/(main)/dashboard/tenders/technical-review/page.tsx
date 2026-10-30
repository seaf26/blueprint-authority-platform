import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { myTenderTechnicalReviews, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Technical bid review | Blueprint Authority",
  description: "Tender packages where your current committee grant allows technical assessment.",
};

export default async function Page() {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderTechnicalReviews(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let reviewList: ReactNode;
  if (result.status === "ready" && result.tenders.length === 0) {
    reviewList = (
      <Card>
        <CardHeader>
          <CardTitle>No technical reviews available</CardTitle>
          <CardDescription>
            No published Tender has an active technical evaluator grant for your account.
          </CardDescription>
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
              <CardDescription>Technical committee review · package v{tender.packageBusinessVersion}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">Tender {tender.tenderId}</p>
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/evaluation/technical`}>
                  Open technical review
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
            {denied
              ? "This view is available to Owner accounts with a current committee technical review grant."
              : "Refresh the page to try again."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Technical bid review</h1>
        <p className="text-muted-foreground text-sm">
          Published Tenders where your current committee grant allows weighted technical assessment.
        </p>
      </div>
      {reviewList}
    </div>
  );
}
