import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE, tenderEvaluationConfigurationWorkspace } from "@/server/auth/bff";

import { ConfigureTenderEvaluation } from "./configure-evaluation";

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (handle) {
    const result = await tenderEvaluationConfigurationWorkspace(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.workspace.projectId);
      if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
    }
  }
  return { title: dashboardMessages[locale].technical.configurationTitle };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const result = await tenderEvaluationConfigurationWorkspace(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready") return <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
    <Card><CardHeader>
      <CardTitle>{dashboardMessages[locale].technical.configurationTitle}</CardTitle>
      <CardDescription>{result.status === "denied" ? dashboardMessages[locale].technical.configurationDenied : dashboardMessages[locale].technical.configurationUnavailable}</CardDescription>
    </CardHeader></Card>
  </div>;
  const project = await permittedProjectDetails(handle, result.workspace.projectId);
  const projectLocale = project.status === "ready" ? resolveDashboardLocale(project.project.settings.uiLocale ?? locale) : locale;
  return <ConfigureTenderEvaluation tenderId={tenderId} locale={projectLocale} workspace={result.workspace} copy={dashboardMessages[projectLocale].technical} />;
}
