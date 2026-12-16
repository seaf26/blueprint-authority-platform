import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import type { Metadata } from "next";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";

import { AiAssistant } from "./ai-assistant";
import { aiAssistantCopy } from "./assistant-copy";

type Props = { params: Promise<{ projectId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = aiAssistantCopy[locale];
  return { title: copy.title, description: copy.description };
}

/**
 * Owner request 16 Dec 2026: the project's AI assistant page (Ask and Agent tabs). Which tabs show is decided by the
 * same API checks the boxes used before, so a person who may use neither sees a plain "not available" line.
 */
export default async function Page({ params }: Props) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  if (!UUID.test(projectId)) notFound();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  // Owner decision 10 Dec 2026: the viewer's own English/Arabic choice wins over the project's language.
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);

  // People who reach the project only through a contract (site managers, resident engineers) may not read the
  // project record; the page still works for them, without the project's name.
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "unauthenticated") redirect("/auth/v2/login");
  const label = project.status === "ready" ? project.project.label : "";

  return <AiAssistant locale={locale} projectId={projectId} projectLabel={label} />;
}
