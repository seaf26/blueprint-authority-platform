import type { ReactNode } from "react";

import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { permittedProjectDetails, SESSION_COOKIE, tenderOpportunities } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { RegisterInterestButton } from "./register-interest-button";
import { TenderSummary, type TenderSummaryData } from "./tender-summary";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${dashboardMessages[locale].opportunities.title} | Blueprint Authority` };
}

function formatDate(value: string | null, locale: "en" | "ar", timeZone: string): string {
  if (!value) return "—";
  return formatProjectDateTime(value, locale, timeZone);
}

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].opportunities;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await tenderOpportunities(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  let content: ReactNode;
  if (result.status === "denied") {
    content = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.accessTitle}</CardTitle>
          <CardDescription>{copy.accessDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.status !== "ready") {
    content = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.unavailableTitle}</CardTitle>
          <CardDescription>{copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else if (result.opportunities.length === 0) {
    content = (
      <Card>
        <CardHeader>
          <CardTitle>{copy.emptyTitle}</CardTitle>
          <CardDescription>{copy.emptyDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  } else {
    const projectIds = [...new Set(result.opportunities.map((opportunity) => opportunity.projectId))];
    const projectSettings = new Map(
      await Promise.all(
        projectIds.map(async (projectId) => {
          const project = await permittedProjectDetails(handle, projectId);
          return [projectId, project.status === "ready" ? project.project.settings : null] as const;
        }),
      ),
    );
    const summaries = new Map(
      await Promise.all(
        result.opportunities.map(async (opportunity) => {
          const response = await onboardingSessionRequest(
            handle,
            "GET",
            `/api/v1/tenders/${encodeURIComponent(opportunity.tenderId)}/summary`,
          );
          return [
            opportunity.tenderId,
            response.status === "ok" ? (response.data as TenderSummaryData | null) : null,
          ] as const;
        }),
      ),
    );
    content = (
      <div className="grid gap-4">
        {result.opportunities.map((opportunity) => {
          const settings = projectSettings.get(opportunity.projectId);
          const projectLocale = settings?.uiLocale ?? locale;
          const timeZone = settings?.timezone ?? "UTC";
          const projectCopy = dashboardMessages[projectLocale].opportunities;
          const summary = summaries.get(opportunity.tenderId);
          return (
            <Card key={opportunity.tenderId} lang={projectLocale} dir={projectLocale === "ar" ? "rtl" : "ltr"}>
              <CardHeader>
                <CardTitle dir="auto">{opportunity.projectLabel}</CardTitle>
                {summary?.boqTitle ? <p dir="auto">{summary.boqTitle}</p> : null}
                <CardDescription dir="auto">{opportunity.packageNumber}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <h3 className="font-medium">{projectCopy.scope}</h3>
                    <p className="text-muted-foreground text-sm">
                      {opportunity.scope.kind === "full_project" ? (
                        projectCopy.fullProject
                      ) : (
                        <>
                          {projectCopy.sections}: <bdi dir="auto">{opportunity.scope.sections.join(", ")}</bdi>
                        </>
                      )}
                    </p>
                  </div>
                  <div>
                    <h3 className="font-medium">{projectCopy.requirements}</h3>
                    <ul className="text-muted-foreground list-inside list-disc text-sm">
                      {opportunity.requiredEvidence.map((item) => {
                        const kind = String(item);
                        const label =
                          projectCopy.evidenceLabels[kind as keyof typeof projectCopy.evidenceLabels] ?? kind;
                        const formats = opportunity.acceptedEvidenceFormats[kind] ?? [];
                        return (
                          <li key={kind} dir="auto">
                            <span>{label}</span>
                            <span className="text-muted-foreground ms-1 text-xs">
                              · {projectCopy.acceptedFormats}: <bdi dir="ltr">{formats.join(", ")}</bdi>
                              {" · "}
                              {opportunity.requiredEvidenceExpiry[kind]
                                ? projectCopy.expiryRequired
                                : projectCopy.expiryOptional}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground">{projectCopy.published}</dt>
                    <dd>{formatDate(opportunity.issuedAt, projectLocale, timeZone)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{projectCopy.prequalificationDue}</dt>
                    <dd>{formatDate(opportunity.initialDeadline, projectLocale, timeZone)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{projectCopy.resubmissionDue}</dt>
                    <dd>{formatDate(opportunity.resubmissionDeadline, projectLocale, timeZone)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{projectCopy.bidDue}</dt>
                    <dd>{formatDate(opportunity.bidDeadline, projectLocale, timeZone)}</dd>
                  </div>
                </dl>
                {summary ? <TenderSummary summary={summary} locale={projectLocale} /> : null}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {opportunity.registered ? (
                    <>
                      <p role="status" className="text-sm font-medium">
                        {projectCopy.registered}
                      </p>
                      <Button asChild variant="outline">
                        <Link href="/dashboard/tenders">{projectCopy.openRegistration}</Link>
                      </Button>
                      <Button asChild variant="outline">
                        <Link href={`/dashboard/tenders/${encodeURIComponent(opportunity.tenderId)}/status`}>
                          {dashboardMessages[projectLocale].tenderStatus.title}
                        </Link>
                      </Button>
                    </>
                  ) : (
                    <>
                      <RegisterInterestButton
                        tenderId={opportunity.tenderId}
                        businessVersion={opportunity.businessVersion}
                        recordVersion={opportunity.recordVersion}
                        locale={projectLocale}
                        canRegister={opportunity.canRegister}
                      />
                      <Button asChild variant="outline">
                        <Link href={`/dashboard/tenders/${encodeURIComponent(opportunity.tenderId)}/status`}>
                          {dashboardMessages[projectLocale].tenderStatus.title}
                        </Link>
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={copy.description}
        breadcrumb={[
          { label: dashboardMessages[locale].nav.myTenders, href: "/dashboard/tenders" },
          { label: copy.title },
        ]}
      />
      {content}
    </PageFrame>
  );
}
