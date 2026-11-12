import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE, tenderCommitteeClarificationHistory, tenderTechnicalReview } from "@/server/auth/bff";

import { TenderTechnicalReviewWorkspace } from "./technical-review-workspace";

export async function generateMetadata({ params }: { params: Promise<{ tenderId: string }> }): Promise<Metadata> {
  const [{ tenderId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (handle) {
    const result = await tenderTechnicalReview(handle, tenderId);
    if (result.status === "ready") {
      const project = await permittedProjectDetails(handle, result.workspace.projectId);
      if (project.status === "ready") locale = resolveDashboardLocale(project.project.settings.uiLocale ?? locale);
    }
  }
  const copy = dashboardMessages[locale].technical;
  return {
    title: copy.technicalPageTitle,
    description: copy.technicalPageDescription,
  };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].technical;
  const [review, history] = await Promise.all([
    tenderTechnicalReview(handle, tenderId),
    tenderCommitteeClarificationHistory(handle, tenderId),
  ]);
  if (review.status === "unauthenticated" || history.status === "unauthenticated") redirect("/auth/v2/login");
  if (review.status !== "ready") {
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <Card>
          <CardHeader>
            <CardTitle>{review.status === "denied" ? copy.reviewAccessTitle : copy.reviewUnavailableTitle}</CardTitle>
            <CardDescription>{copy.reviewAccessDescription}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }
  const project = await permittedProjectDetails(handle, review.workspace.projectId);
  const projectLocale = project.status === "ready"
    ? resolveDashboardLocale(project.project.settings.uiLocale ?? locale)
    : locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  return (
    <TenderTechnicalReviewWorkspace
      workspace={review.workspace}
      history={history.status === "ready" ? history.requests : []}
      locale={projectLocale}
      timeZone={timeZone}
    />
  );
}
