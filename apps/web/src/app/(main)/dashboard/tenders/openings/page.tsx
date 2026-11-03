import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { myTenderOpenings, SESSION_COOKIE } from "@/server/auth/bff";

export const metadata: Metadata = {
  title: "Tender openings | Blueprint Authority",
  description: "Opening workspaces available to your current Owner account.",
};

export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].tenderOpenings;
  const roles = {
    "owner-procurement-manager": copy.roles.procurementManager,
    "owner-tender-committee-chair": copy.roles.committeeChair,
    "owner-tender-committee-member": copy.roles.committeeMember,
  };
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderOpenings(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let openingContent: ReactNode;
  if (result.status === "ready" && result.openings.length === 0) {
    openingContent = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.emptyTitle}</CardTitle>
          <CardDescription>{copy.emptyDescription}</CardDescription>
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
                {interpolate(copy.scheduled, {
                  date: new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(opening.openingAt)),
                  role: roles[opening.viewerRole as keyof typeof roles] ?? copy.roles.committee,
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs" dir="ltr">
                {interpolate(copy.tender, { id: opening.tenderId })}
              </p>
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(opening.tenderId)}/opening`}>{copy.open}</Link>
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
          <CardTitle>{result.status === "denied" ? copy.ownerRequired : copy.unavailable}</CardTitle>
          <CardDescription>{result.status === "denied" ? copy.ownerDescription : copy.refresh}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{copy.title}</h1>
        <p className="text-muted-foreground max-w-3xl text-sm leading-6">{copy.description}</p>
      </div>
      {openingContent}
    </div>
  );
}
