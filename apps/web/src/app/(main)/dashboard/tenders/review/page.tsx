import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { myTenderEvaluations, permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].prequalificationReview;
  return { title: copy.queuePageTitle, description: copy.queuePageDescription };
}

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].prequalificationReview;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderEvaluations(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const tenderPresentation = result.status === "ready"
    ? await Promise.all(result.tenders.map(async (tender) => {
        const projectResult = await permittedProjectDetails(handle, tender.projectId);
        const projectLocale = projectResult.status === "ready"
          ? resolveDashboardLocale(projectResult.project.settings.uiLocale ?? locale)
          : locale;
        return {
          ...tender,
          locale: projectLocale,
          timeZone: projectResult.status === "ready" ? projectResult.project.settings.timezone : "UTC",
          copy: dashboardMessages[projectLocale].prequalificationReview,
        };
      }))
    : [];

  let reviewList: ReactNode;
  if (result.status === "ready" && result.tenders.length === 0) {
    reviewList = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.queueEmptyTitle}</CardTitle>
          <CardDescription>{copy.queueEmptyDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status === "ready") {
    reviewList = (
      <div className="grid gap-4">
        {tenderPresentation.map((tender) => (
          <Card key={tender.tenderId} lang={tender.locale} dir={tender.locale === "ar" ? "rtl" : "ltr"}>
            <CardHeader>
              <CardTitle>{tender.packageNumber}</CardTitle>
              <CardDescription>
                {tender.copy.queueDeadline.replace("{date}", formatProjectDateTime(tender.initialDeadline, tender.locale, tender.timeZone ?? "UTC"))}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">{copy.queueTenderReference.replace("{id}", tender.tenderId)}</p>
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(tender.tenderId)}/evaluation`}>
                  {tender.copy.queueReviewAction}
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
          <CardTitle>{denied ? copy.queueDeniedTitle : copy.queueUnavailableTitle}</CardTitle>
          <CardDescription>
            {denied ? copy.queueDeniedDescription : copy.queueUnavailableDescription}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.queueHeading}</h1>
        <p className="text-muted-foreground text-sm">
          {copy.queueIntro}
        </p>
      </div>
      {reviewList}
    </div>
  );
}
