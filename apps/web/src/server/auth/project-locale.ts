import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails } from "@/server/auth/bff";

export async function projectDashboardLocale(
  handle: string | undefined,
  projectId: string,
  fallback: DashboardLocale,
): Promise<DashboardLocale> {
  if (!handle) return fallback;
  const result = await permittedProjectDetails(handle, projectId);
  return result.status === "ready" ? result.project.settings.uiLocale ?? fallback : fallback;
}
