import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE, tenderEvaluationQueue } from "@/server/auth/bff";

import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { evaluatorAnswers } from "@/server/tender-prequal-questions";

import { PrequalAnswersReview } from "./prequal-answers-review";
import { TenderReviewWorkspace } from "./tender-review-workspace";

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
  return { title: copy.evaluatorPageTitle, description: copy.evaluatorPageDescription };
}

export default async function Page({ params }: { params: Promise<{ tenderId: string }> }) {
  const { tenderId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!handle) redirect("/auth/v2/login");
  const copy = dashboardMessages[locale].technical;
  const result = await tenderEvaluationQueue(handle, tenderId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");

  if (result.status !== "ready") {
    const denied = result.status === "denied";
    return (
      <PageFrame locale={locale}>
        <Card>
          <CardHeader>
            <CardTitle>{denied ? copy.queueAccessTitle : copy.queueUnavailableTitle}</CardTitle>
            <CardDescription>{denied ? copy.queueAccessDescription : copy.queueUnavailableDescription}</CardDescription>
          </CardHeader>
        </Card>
      </PageFrame>
    );
  }

  const [project, answers, namesResult] = await Promise.all([
    permittedProjectDetails(handle, result.queue.projectId),
    evaluatorAnswers(handle, tenderId),
    onboardingSessionRequest(handle, "GET", `/api/v1/tenders/${encodeURIComponent(tenderId)}/boq-title`),
  ]);
  // Owner request 19 Dec 2026: name the project, the BOQ and each company instead of showing ids.
  const names =
    namesResult.status === "ok"
      ? (namesResult.data as { boqTitle?: unknown; companies?: Record<string, unknown> } | null)
      : null;
  const boqTitle = typeof names?.boqTitle === "string" && names.boqTitle.trim() !== "" ? names.boqTitle : null;
  const companyNames: Record<string, string> = {};
  for (const [id, label] of Object.entries(names?.companies ?? {})) if (typeof label === "string") companyNames[id] = label;
  const projectLabel = project.status === "ready" ? project.project.label : null;
  const projectLocale = project.status === "ready" ? project.project.settings.uiLocale ?? locale : locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  const projectCopy = dashboardMessages[projectLocale].technical;

  return (
    <PageFrame locale={projectLocale}>
      {projectLabel || boqTitle ? (
        <div className="space-y-1">
          {projectLabel ? <p className="text-muted-foreground text-sm">{projectLabel}</p> : null}
          {boqTitle ? (
            <h1 className="text-xl font-semibold" dir="auto">
              {boqTitle}
            </h1>
          ) : null}
        </div>
      ) : null}
      <Link
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
        href={`/dashboard/tenders/${encodeURIComponent(tenderId)}/evaluation/technical`}
      >
        {projectCopy.openTechnicalReview}
      </Link>
      <Link
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
        href="/dashboard/tenders/review"
      >
        {projectCopy.backToReviewQueue}
      </Link>
      <TenderReviewWorkspace
        companyNames={companyNames}
        locale={projectLocale}
        queue={result.queue}
        tenderId={tenderId}
        timeZone={timeZone}
      />
      {answers ? <PrequalAnswersReview locale={projectLocale} data={answers} tenderId={tenderId} /> : null}
    </PageFrame>
  );
}
