import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { myTenderTechnicalReviews, SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technicalList;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technicalList;
  const result = await myTenderTechnicalReviews(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let reviewList: ReactNode;
  if (result.status === "ready" && result.tenders.length === 0) {
    reviewList = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.emptyTitle}</CardTitle>
          <CardDescription>{copy.emptyDescription}</CardDescription>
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
                {interpolate(copy.cardDescription, { version: tender.packageBusinessVersion })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs" dir="ltr">
                {copy.tender} {tender.tenderId}
              </p>
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/evaluation/technical`}>
                  {copy.open}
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
          <CardTitle>{denied ? copy.deniedTitle : copy.unavailableTitle}</CardTitle>
          <CardDescription>{denied ? copy.deniedDescription : copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      {reviewList}
    </div>
  );
}
