import { cookies } from "next/headers";

import type { Metadata } from "next";

import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";

import { SitePeriodReport } from "./site-period-report";
import { projectTimeZone } from "@/server/project-time-zone";

type Props = { searchParams: Promise<{ projectId?: string; contractId?: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [cookieStore, query] = await Promise.all([cookies(), searchParams]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle && query.projectId && UUID.test(query.projectId)) {
    const project = await permittedProjectDetails(handle, query.projectId);
    if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  }
  return { title: dashboardMessages[locale].sitePageMetadata.reportTitle };
}

export default async function Page({ searchParams }: Props) {
  const [cookieStore, query] = await Promise.all([cookies(), searchParams]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let timeZone = "UTC";
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle && query.projectId && UUID.test(query.projectId)) {
    const project = await permittedProjectDetails(handle, query.projectId);
    if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
    timeZone = await projectTimeZone(handle, query.projectId, project.status === "ready" ? project.project.settings.timezone : null);
  }
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <SitePeriodReport locale={locale} timeZone={timeZone} />
    </div>
  );
}
