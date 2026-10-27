import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { myTenderOpenings, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Tender openings | Blueprint Authority",
  description: "Opening workspaces available to your current Owner account.",
};

const ROLE_LABELS: Record<string, string> = {
  "owner-procurement-manager": "Procurement Manager",
  "owner-tender-committee-chair": "Committee Chair",
  "owner-tender-committee-member": "Committee Member",
};

export default async function Page() {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderOpenings(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let openingContent: ReactNode;
  if (result.status === "ready" && result.openings.length === 0) {
    openingContent = (
      <Card>
        <CardHeader>
          <CardTitle>No opening workspaces available</CardTitle>
          <CardDescription>
            This account has no current Tender-scoped opening grants. Ask your company administrator to check your
            access.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status === "ready") {
    openingContent = (
      <div className="grid gap-4">
        {result.openings.map((opening) => (
          <Card key={opening.tenderId}>
            <CardHeader>
              <CardTitle>{opening.packageNumber}</CardTitle>
              <CardDescription>
                Scheduled opening {new Date(opening.openingAt).toLocaleString()} ·{" "}
                {ROLE_LABELS[opening.viewerRole] ?? "Tender committee"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">Tender {opening.tenderId}</p>
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(opening.tenderId)}/opening`}>
                  Open readiness workspace
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else {
    openingContent = (
      <Card>
        <CardHeader>
          <CardTitle>
            {result.status === "denied" ? "Owner account required" : "Tender openings could not be loaded"}
          </CardTitle>
          <CardDescription>
            {result.status === "denied"
              ? "This list is available to active Owner accounts."
              : "Refresh the page to try again."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tender openings</h1>
        <p className="text-muted-foreground text-sm">
          Only published Tenders your current Owner account can configure or attend appear here. Bid files and amounts
          are never shown.
        </p>
      </div>
      {openingContent}
    </div>
  );
}
