import type { ReactNode } from "react";

import { cookies } from "next/headers";

import { type SectionTab, SectionTabs } from "@/components/app/section-tabs";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDesignCeoDecisionQueue, projectDesignComments, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

/**
 * Owner pick 9 Dec 2026: every Design page sits under one row of tabs. A tab appears only when the API lets this person
 * open that page (owner decision 9 Dec: show links only to pages people can open).
 */
export default async function DesignLayout({
  children,
  params,
}: Readonly<{ children: ReactNode; params: Promise<{ projectId: string }> }>) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  // The tabs speak the same language as the Design pages, which follow the project's language.
  const locale = await projectDashboardLocale(
    handle,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  const copy = dashboardMessages[locale].nav;
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}/design`;

  const [comments, transmittals, approvalLog, workload, decisions] = handle
    ? await Promise.all([
        projectDesignComments(handle, projectId, null, 1),
        onboardingSessionRequest(
          handle,
          "GET",
          `/api/v1/projects/${encodeURIComponent(projectId)}/design/transmittals`,
        ),
        onboardingSessionRequest(
          handle,
          "GET",
          `/api/v1/projects/${encodeURIComponent(projectId)}/design/approval-log`,
        ),
        onboardingSessionRequest(
          handle,
          "GET",
          `/api/v1/projects/${encodeURIComponent(projectId)}/design/team-workload`,
        ),
        projectDesignCeoDecisionQueue(handle, projectId),
      ])
    : [null, null, null, null, null];

  const tabs: SectionTab[] = [
    { id: "drawings", label: copy.designDrawings, href: base },
    { id: "review", label: copy.designReview, href: `${base}/review` },
    ...(comments?.status === "ready"
      ? [{ id: "comments", label: copy.designComments, href: `${base}/comments`, nested: true }]
      : []),
    ...(transmittals?.status === "ok"
      ? [{ id: "transmittals", label: copy.designTransmittals, href: `${base}/transmittals`, nested: true }]
      : []),
    ...(approvalLog?.status === "ok"
      ? [
          { id: "approval-log", label: copy.designApprovalLog, href: `${base}/approval-log` },
          { id: "review-times", label: copy.designReviewTimes, href: `${base}/review-times` },
        ]
      : []),
    ...(decisions?.status === "ready"
      ? [{ id: "decisions", label: copy.designDecisions, href: `${base}/revision-decisions` }]
      : []),
    ...(workload?.status === "ok" ? [{ id: "workload", label: copy.designWorkload, href: `${base}/workload` }] : []),
  ];

  return (
    <>
      <div dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
        <SectionTabs label={copy.sectionPages} tabs={tabs} />
      </div>
      {children}
    </>
  );
}
