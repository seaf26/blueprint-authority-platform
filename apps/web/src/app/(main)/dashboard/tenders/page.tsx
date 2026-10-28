import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { myTenderRegistrations, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "My Tenders | Blueprint Authority",
  description: "Tender registrations available to your current Contractor account.",
};

export default async function Page() {
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderRegistrations(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let tenderContent: ReactNode;
  if (result.status === "ready" && result.registrations.length === 0) {
    tenderContent = (
      <Card>
        <CardHeader>
          <CardTitle>No Tender registrations available</CardTitle>
          <CardDescription>
            There are no published Tender registrations available to your current company and role.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status === "ready") {
    tenderContent = (
      <div className="grid gap-4">
        {result.registrations.map((registration) => (
          <Card key={registration.tenderId}>
            <CardHeader>
              <CardTitle>{registration.packageNumber}</CardTitle>
              <CardDescription>
                Prequalification submission due {new Date(registration.initialDeadline).toLocaleString()}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">Tender {registration.tenderId}</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/prequalification`}>
                    Open requirements
                  </Link>
                </Button>
                <Button asChild>
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/documents`}>
                    Issued documents
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else {
    tenderContent = (
      <Card>
        <CardHeader>
          <CardTitle>
            {result.status === "denied" ? "Contractor access required" : "Tenders could not be loaded"}
          </CardTitle>
          <CardDescription>
            {result.status === "denied"
              ? "This workspace is available to Contractor accounts with current Tender registration authority."
              : "Refresh the page to try again."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">My Tenders</h1>
        <p className="text-muted-foreground text-sm">
          Only registrations your current Contractor account can manage are listed.
        </p>
      </div>

      {tenderContent}
    </div>
  );
}
