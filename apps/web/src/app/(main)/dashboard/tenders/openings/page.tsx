import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { myTenderOpenings, permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].tenderOpenings;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].tenderOpenings;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderOpenings(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  const openingPresentation =
    result.status === "ready"
      ? await Promise.all(
          result.openings.map(async (opening) => {
            const projectResult = await permittedProjectDetails(handle, opening.projectId);
            const projectLocale =
              projectResult.status === "ready"
                ? resolveDashboardLocale(projectResult.project.settings.uiLocale ?? locale)
                : locale;
            const projectCopy = dashboardMessages[projectLocale].tenderOpenings;
            return {
              ...opening,
              locale: projectLocale,
              timeZone: projectResult.status === "ready" ? projectResult.project.settings.timezone : "UTC",
              copy: projectCopy,
              projectLabel: projectResult.status === "ready" ? projectResult.project.label : null,
              roleLabel:
                {
                  "owner-procurement-manager": projectCopy.roles.procurementManager,
                  "owner-tender-committee-chair": projectCopy.roles.committeeChair,
                  "owner-tender-committee-member": projectCopy.roles.committeeMember,
                }[opening.viewerRole] ?? projectCopy.roles.committee,
            };
          }),
        )
      : [];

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
        {openingPresentation.map((opening) => (
          <Card key={opening.tenderId} lang={opening.locale} dir={opening.locale === "ar" ? "rtl" : "ltr"}>
            <CardHeader>
              {/* Tenders have no title of their own: name the card by its project, with the tender code under it. */}
              <CardTitle>{opening.projectLabel ?? opening.packageNumber}</CardTitle>
              {opening.projectLabel ? (
                <p className="text-muted-foreground text-xs font-medium" dir="ltr">
                  {opening.packageNumber}
                </p>
              ) : null}
              <CardDescription>
                {interpolate(opening.copy.scheduled, {
                  date: opening.openingAt
                    ? formatProjectDateTime(opening.openingAt, opening.locale, opening.timeZone ?? "UTC")
                    : "—",
                  role: opening.roleLabel,
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild>
                <Link href={`/dashboard/tenders/${encodeURIComponent(opening.tenderId)}/opening`}>
                  {opening.copy.open}
                </Link>
              </Button>
              {opening.canReadStatus ? (
                <Button asChild variant="outline">
                  <Link href={`/dashboard/tenders/${encodeURIComponent(opening.tenderId)}/status`}>
                    {dashboardMessages[opening.locale].tenderStatus.title}
                  </Link>
                </Button>
              ) : null}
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
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={copy.description} />
      {openingContent}
    </PageFrame>
  );
}
