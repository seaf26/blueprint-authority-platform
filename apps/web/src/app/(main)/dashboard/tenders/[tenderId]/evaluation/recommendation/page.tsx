import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE, tenderEvaluationQueue } from "@/server/auth/bff";

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await tenderEvaluationQueue(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.queue.projectId);
      if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
    }
  }
  const copy = dashboardMessages[locale].technical;
  return { title: copy.recommendationPageTitle, description: copy.recommendationPageDescription };
}

export default async function Page() {
  const cookieStore = await cookies();
  if (!cookieStore.get(SESSION_COOKIE)?.value) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technical;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>{copy.recommendationUnavailableTitle}</CardTitle>
          <CardDescription>{copy.recommendationDeferred}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
