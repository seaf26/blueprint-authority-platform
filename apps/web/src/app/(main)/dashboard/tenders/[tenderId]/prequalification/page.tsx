import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE, tenderPrequalification } from "@/server/auth/bff";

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
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.intro}</p>
        </div>
        <Badge variant="secondary" dir="auto">{locale === "ar" ? "المناقصة" : "Tender"} {tenderId.slice(0, 8)}</Badge>
      </div>

      {result.status === "ready" ? (
        <TenderPrequalificationWorkspace workspace={result.workspace} locale={locale} timeZone={timeZone} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{errorTitle}</CardTitle>
            <CardDescription>{errorDescription}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
}
