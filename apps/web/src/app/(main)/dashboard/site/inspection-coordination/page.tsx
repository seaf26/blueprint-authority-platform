import { cookies } from "next/headers";
import type { Metadata } from "next";

import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";

import { InspectionCoordinationWorkspace } from "../inspection-coordination-workspace";
import { projectTimeZone } from "@/server/project-time-zone";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = resolveDashboardLocale(store.get("ba_locale")?.value);
  return { title: dashboardMessages[locale].siteInspectionCoordination.title };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ projectId?: string | string[] }> }) {
  const store = await cookies();
  let locale = resolveDashboardLocale(store.get("ba_locale")?.value);
  let timeZone = "UTC";
  const value = (await searchParams).projectId;
  const projectId = typeof value === "string" ? value : "";
  const handle = store.get(SESSION_COOKIE)?.value;
  if (handle && UUID.test(projectId)) {
    const project = await permittedProjectDetails(handle, projectId);
    if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
    timeZone = await projectTimeZone(handle, projectId, project.status === "ready" ? project.project.settings.timezone : null);
  }
  const copy = dashboardMessages[locale].siteInspectionCoordination;
  return (
    <main lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-6xl p-4 md:p-6">
      {UUID.test(projectId)
        ? <InspectionCoordinationWorkspace projectId={projectId} locale={locale} timeZone={timeZone} />
        : <p role="status" className="rounded-lg border p-5">{copy.selectProject}</p>}
    </main>
  );
}
