import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { ProjectSiteQualityWorkspace } from "./project-site-quality-workspace";

type Props = { params: Promise<{ projectId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].siteCommandCenter.qualityDashboard;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

export default async function ProjectSiteQualityPage({ params }: Props) {
  const { projectId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = await projectDashboardLocale(handle, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].siteCommandCenter.qualityDashboard;
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <WorkspaceHeader locale={locale} title={copy.title} description={copy.description} />
      <ProjectSiteQualityWorkspace projectId={projectId} locale={locale} timeZone={timeZone} />
    </main>
  );
}
