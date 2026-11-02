import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { myTenderRegistrations, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "My Tenders | Blueprint Authority",
  description: "Tender registrations available to your current Contractor account.",
};

export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderRegistrations(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let tenderContent: ReactNode;
  if (result.status === "ready" && result.registrations.length === 0) {
    tenderContent = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.noRegistrationsTitle}</CardTitle>
          <CardDescription>{copy.noRegistrationsDescription}</CardDescription>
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
                {interpolate(copy.initialDue, {
                  date: new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(registration.initialDeadline)),
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">
                {interpolate(copy.tenderLabel, { id: registration.tenderId })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/prequalification`}>
                    {copy.openRequirements}
                  </Link>
                </Button>
                <Button asChild>
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/documents`}>
                    {copy.issuedDocuments}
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
          <CardTitle>{result.status === "denied" ? copy.contractorRequiredTitle : copy.loadErrorTitle}</CardTitle>
          <CardDescription>
            {result.status === "denied" ? copy.contractorRequiredDescription : copy.loadErrorDescription}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{dashboardMessages[locale].nav.myTenders}</h1>
          <p className="text-muted-foreground text-sm">{copy.myRegistrationsIntro}</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard/tenders/browse">{copy.title}</Link>
        </Button>
      </div>

      {tenderContent}
    </div>
  );
}
