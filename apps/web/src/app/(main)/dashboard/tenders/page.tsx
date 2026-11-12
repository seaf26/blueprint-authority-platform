import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { myTenderRegistrations, permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../_components/workspace-header";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  return { title: `${dashboardMessages[locale].nav.myTenders} | Blueprint Authority`, description: copy.myRegistrationsIntro };
}

export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  if (!handle) redirect("/auth/v2/login");
  const result = await myTenderRegistrations(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const registrationPresentation = result.status === "ready"
    ? await Promise.all(result.registrations.map(async (registration) => {
        const projectResult = await permittedProjectDetails(handle, registration.projectId);
        const projectLocale = projectResult.status === "ready"
          ? resolveDashboardLocale(projectResult.project.settings.uiLocale ?? locale)
          : locale;
        return {
          ...registration,
          locale: projectLocale,
          timeZone: projectResult.status === "ready" ? projectResult.project.settings.timezone : "UTC",
          copy: dashboardMessages[projectLocale].opportunities,
        };
      }))
    : [];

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
        {registrationPresentation.map((registration) => (
          <Card key={registration.tenderId} lang={registration.locale} dir={registration.locale === "ar" ? "rtl" : "ltr"}>
            <CardHeader>
              <CardTitle>{registration.packageNumber}</CardTitle>
              <CardDescription>
                {interpolate(registration.copy.initialDue, {
                  date: registration.initialDeadline
                    ? formatProjectDateTime(registration.initialDeadline, registration.locale, registration.timeZone ?? "UTC")
                    : "—",
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">
                {interpolate(registration.copy.tenderLabel, { id: registration.tenderId })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/prequalification`}>
                    {registration.copy.openRequirements}
                  </Link>
                </Button>
                <Button asChild>
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/documents`}>
                    {registration.copy.issuedDocuments}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`/dashboard/tenders/${encodeURIComponent(registration.tenderId)}/status`}>
                    {dashboardMessages[registration.locale].tenderStatus.title}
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
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={dashboardMessages[locale].nav.myTenders}
        description={copy.myRegistrationsIntro}
        action={
          <Button asChild variant="outline">
            <Link href="/dashboard/tenders/browse">{copy.title}</Link>
          </Button>
        }
      />

      {tenderContent}
    </div>
  );
}
