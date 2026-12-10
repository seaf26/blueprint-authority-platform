import { cookies } from "next/headers";

import type { Metadata } from "next";

import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDateInputValue } from "@/lib/i18n/project-date";
import { permittedProjectDetails, projectSiteQualityDashboard, SESSION_COOKIE } from "@/server/auth/bff";

import { DailyProgressReportForm } from "./daily-progress-report-form";
import { InspectionsOverview } from "./inspections-overview";
import { overviewPeriod, type QualityReport } from "./inspection-figures.mjs";
import { SiteCommandCenter } from "./site-command-center";
import { SiteContractorDrawingForm } from "./site-contractor-drawing-form";
import { SiteContractorDrawingEscalations } from "./site-contractor-drawing-escalations";
import { SiteContractorDrawingHistory } from "./site-contractor-drawing-history";
import { SiteContractorDrawingReviewQueue } from "./site-contractor-drawing-review-queue";
import { SiteInspectionHistory } from "./site-inspection-history";
import { SiteInspectionQueue } from "./site-inspection-queue";
import { SiteInspectionRequestForm } from "./site-inspection-request-form";
import { SiteDrawingsOnPhone } from "./site-drawings-on-phone";
import { SiteOutboxList } from "./site-outbox";
import { SiteMeetingMinutes } from "./site-meeting-minutes";
import { SiteNcrWorkflow } from "./site-ncr-workflow";
import { SiteRfiForm } from "./site-rfi-form";
import { SiteRfiHistory } from "./site-rfi-history";
import { SiteRfiResponseQueue } from "./site-rfi-response-queue";
import { SiteRfiRoutingQueue } from "./site-rfi-routing-queue";
import { PageFrame } from "@/components/app/page-frame";

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  return { title: dashboardMessages[locale].sitePageMetadata.workspaceTitle };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[]; section?: string | string[] }>;
}) {
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let timeZone = "UTC";
  const params = await searchParams;
  const projectIdValue = params.projectId;
  const openReview = params.section === "review";
  // A pin on a drawing opens the RFI form here (spec 348 phase 5).
  const openSubmit = params.section === "submit";
  const projectId = typeof projectIdValue === "string" ? projectIdValue : null;
  const contractId = typeof params.contractId === "string" && UUID.test(params.contractId) ? params.contractId : null;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  // The Owner overview (Stitch W-05) appears only when the project's Site quality report is readable to this account.
  let overview: { report: QualityReport; period: { from: string; to: string } } | null = null;
  if (handle && projectId && UUID.test(projectId)) {
    const project = await permittedProjectDetails(handle, projectId);
    if (project.status === "ready") {
      locale = project.project.settings.uiLocale ?? locale;
      timeZone = project.project.settings.timezone ?? "UTC";
    }
    if (contractId && project.status === "ready") {
      const period = overviewPeriod(projectDateInputValue(timeZone));
      const quality = await projectSiteQualityDashboard(handle, projectId, period.from, period.to);
      if (quality.status === "ready") overview = { report: quality.data as unknown as QualityReport, period };
    }
  }
  const groups = dashboardMessages[locale].siteWorkspaceGroups;
  return (
    <PageFrame locale={locale}>
      <SiteOutboxList locale={locale} timeZone={timeZone} />
      <SiteDrawingsOnPhone locale={locale} timeZone={timeZone} />
      {/* Owner request 10 Dec 2026: waiting inspections, RFIs and NCRs come first, the record follows. */}
      <SiteCommandCenter locale={locale} timeZone={timeZone}>
        {overview && projectId && contractId ? (
          <InspectionsOverview
            locale={locale}
            timeZone={timeZone}
            projectId={projectId}
            contractId={contractId}
            report={overview.report}
            period={overview.period}
          />
        ) : null}
      </SiteCommandCenter>
      <details open={openSubmit} className="group border-b py-3">
        <summary className="focus-visible:ring-ring cursor-pointer list-none py-2 text-base font-semibold outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          {groups.submit}
        </summary>
        <div className="grid grid-cols-1 gap-6 pt-5">
          <section id="site-contractor-drawing-form">
            <SiteContractorDrawingForm locale={locale} />
          </section>
          <section id="site-inspection-request">
            <SiteInspectionRequestForm locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-rfi-form">
            <SiteRfiForm locale={locale} />
          </section>
          <section id="site-daily-progress-report">
            <DailyProgressReportForm locale={locale} timeZone={timeZone} initialReportDate={projectDateInputValue(timeZone)} />
          </section>
          <section id="site-meeting-minutes">
            <SiteMeetingMinutes locale={locale} timeZone={timeZone} />
          </section>
        </div>
      </details>
      <details open={openReview} className="group border-b py-3">
        <summary className="focus-visible:ring-ring cursor-pointer list-none py-2 text-base font-semibold outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          {groups.review}
        </summary>
        <div className="grid grid-cols-1 gap-6 pt-5">
          <section id="site-drawing-review">
            <SiteContractorDrawingEscalations locale={locale} timeZone={timeZone} />
            <SiteContractorDrawingReviewQueue locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-rfi-routing">
            <SiteRfiRoutingQueue locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-rfi-response">
            <SiteRfiResponseQueue locale={locale} />
          </section>
          <section id="site-ncr-workflow">
            <SiteNcrWorkflow locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-inspection-queue">
            <SiteInspectionQueue locale={locale} timeZone={timeZone} />
          </section>
        </div>
      </details>
      <details className="group border-b py-3">
        <summary className="focus-visible:ring-ring cursor-pointer list-none py-2 text-base font-semibold outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          {groups.history}
        </summary>
        <div className="grid grid-cols-1 gap-6 pt-5">
          <section id="site-contractor-drawing-history">
            <SiteContractorDrawingHistory locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-rfi-history">
            <SiteRfiHistory locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-inspection-history">
            <SiteInspectionHistory locale={locale} timeZone={timeZone} />
          </section>
        </div>
      </details>
    </PageFrame>
  );
}
