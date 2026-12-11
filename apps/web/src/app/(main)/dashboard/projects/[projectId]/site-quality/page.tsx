import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { WorkspaceHeader } from "../../../_components/workspace-header";
import { ProjectSiteQualityWorkspace } from "./project-site-quality-workspace";
import { projectTimeZone } from "@/server/project-time-zone";

type RouteProps = { params: Promise<{ projectId: string }> };
type Props = RouteProps & {
  searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
};

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function selectedReportPeriod(from: string | string[] | undefined, to: string | string[] | undefined) {
  if (typeof from !== "string" || typeof to !== "string" || !isCalendarDate(from) || !isCalendarDate(to) || from > to) return null;
  const fromDate = Date.parse(`${from}T00:00:00.000Z`);
  const toDate = Date.parse(`${to}T00:00:00.000Z`);
  return (toDate - fromDate) / 86_400_000 + 1 <= 367 ? { from, to } : null;
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].siteCommandCenter.qualityDashboard;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

export default async function ProjectSiteQualityPage({ params, searchParams }: Props) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const reportPeriod = selectedReportPeriod(query.from, query.to);
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = await projectDashboardLocale(handle, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].siteCommandCenter.qualityDashboard;
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const timeZone = await projectTimeZone(handle, projectId, project.status === "ready" ? project.project.settings.timezone : null);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <WorkspaceHeader locale={locale} title={copy.title} description={copy.description} />
      <ProjectSiteQualityWorkspace
        key={`${reportPeriod?.from ?? "default"}:${reportPeriod?.to ?? "default"}`}
        projectId={projectId}
        locale={locale}
        timeZone={timeZone}
        reportPeriod={reportPeriod}
      />
    </main>
  );
}
