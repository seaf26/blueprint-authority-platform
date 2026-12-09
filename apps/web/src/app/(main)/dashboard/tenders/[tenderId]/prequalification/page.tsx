import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE, tenderPrequalification } from "@/server/auth/bff";

import { contractorAnswers } from "@/server/tender-prequal-questions";

import { PrequalAnswers } from "./prequal-answers";
import { TenderPrequalificationWorkspace } from "./workspace";

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await tenderPrequalification(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.workspace.projectId);
      if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
    }
  }
  const copy = dashboardMessages[locale].prequalificationWorkspace;
  return {
    title: `${copy.title} | Blueprint Authority`,
    description: copy.intro,
  };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].prequalificationWorkspace;
  if (!handle) redirect("/auth/v2/login");

  const result = await tenderPrequalification(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  let timeZone = "UTC";
  if (result.status === "ready") {
    const project = await permittedProjectDetails(handle, result.workspace.projectId);
    if (project.status === "ready") {
      locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
      timeZone = project.project.settings.timezone ?? "UTC";
      copy = dashboardMessages[locale].prequalificationWorkspace;
    }
  }
  const answers = result.status === "ready" ? await contractorAnswers(handle, tenderId) : null;
  let errorTitle: string = copy.loadFailed;
  let errorDescription: string = copy.loadFailedDescription;
  if (result.status === "denied") {
    errorTitle = copy.accessDenied;
    errorDescription = copy.accessDeniedDescription;
  } else if (result.status === "inaccessible") {
    errorTitle = copy.tenderUnavailable;
    errorDescription = copy.tenderUnavailableDescription;
  }

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={copy.intro}
        meta={<Badge variant="secondary" dir="auto">{locale === "ar" ? "المناقصة" : "Tender"} {tenderId.slice(0, 8)}</Badge>}
      />

      {result.status === "ready" ? (
        <>
          <TenderPrequalificationWorkspace workspace={result.workspace} locale={locale} timeZone={timeZone} />
          {answers && answers.questions.length > 0 ? <PrequalAnswers locale={locale} initial={answers} /> : null}
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{errorTitle}</CardTitle>
            <CardDescription>{errorDescription}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
