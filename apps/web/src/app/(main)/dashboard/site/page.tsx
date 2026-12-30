import { cookies } from "next/headers";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { AskYourProjectLink } from "../projects/[projectId]/project-ask-box";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDateInputValue } from "@/lib/i18n/project-date";
import { siteCreateCopy } from "@/lib/i18n/site-create-copy";
import { permittedProjectDetails, projectSiteQualityDashboard, SESSION_COOKIE } from "@/server/auth/bff";

import { DailyProgressReportForm } from "./daily-progress-report-form";
import { overviewPeriod, type QualityReport } from "./inspection-figures.mjs";
import { InspectionsOverview } from "./inspections-overview";
import { SiteCommandCenter } from "./site-command-center";
import { SiteContractorDrawingEscalations } from "./site-contractor-drawing-escalations";
import { SiteContractorDrawingForm } from "./site-contractor-drawing-form";
import { SiteContractorDrawingHistory } from "./site-contractor-drawing-history";
import { SiteContractorDrawingReviewQueue } from "./site-contractor-drawing-review-queue";
import { SiteCreateForms } from "./site-create-forms";
import { SiteDrawingsOnPhone } from "./site-drawings-on-phone";
import { SiteInspectionHistory } from "./site-inspection-history";
import { SiteInspectionQueue } from "./site-inspection-queue";
import { SiteInspectionRequestForm } from "./site-inspection-request-form";
import { SiteMachineBreakdownForm } from "./site-machine-breakdown-form";
import { SiteMaterialRequestForm } from "./site-material-request";
import { SiteMeetingMinutes } from "./site-meeting-minutes";
import { SiteNcrWorkflow } from "./site-ncr-workflow";
import { SiteOutboxList } from "./site-outbox";
import { SiteRfiForm } from "./site-rfi-form";
import { SiteRfiHistory } from "./site-rfi-history";
import { SiteRfiResponseQueue } from "./site-rfi-response-queue";
import { SiteRfiRoutingQueue } from "./site-rfi-routing-queue";
import { projectTimeZone } from "@/server/project-time-zone";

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
  // Owner decision 10 Dec 2026: review queues always show; each create form opens from its own button.
  // Links into a form (a drawing pin, a report, a notification) name it after "#"; `section` is no longer needed.
  const projectId = typeof projectIdValue === "string" ? projectIdValue : null;
  const contractId = typeof params.contractId === "string" && UUID.test(params.contractId) ? params.contractId : null;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  // The Owner overview (Stitch W-05) appears only when the project's Site quality report is readable to this account.
  let overview: { report: QualityReport; period: { from: string; to: string } } | null = null;
  if (handle && projectId && UUID.test(projectId)) {
    const project = await permittedProjectDetails(handle, projectId);
    if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
    timeZone = await projectTimeZone(handle, projectId, project.status === "ready" ? project.project.settings.timezone : null);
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
      {/* Spec 353, owner 11 Dec 2026: the site's own managers ask here, as they cannot open the project Overview.
          Owner 11 Dec: below the waiting site work, so that work stays first on a phone. */}
      {projectId && UUID.test(projectId) ? (
        <AskYourProjectLink
          forRoles={["execution-resident-engineer", "contractor-site-manager"]}
          locale={locale}
          projectId={projectId}
        />
      ) : null}
      <SiteCreateForms
        copy={siteCreateCopy[locale]}
        forms={[
          { id: "site-contractor-drawing-form", node: <SiteContractorDrawingForm locale={locale} /> },
          { id: "site-inspection-request", node: <SiteInspectionRequestForm locale={locale} timeZone={timeZone} /> },
          { id: "site-rfi-form", node: <SiteRfiForm locale={locale} /> },
          {
            id: "site-daily-progress-report",
            node: (
              <DailyProgressReportForm
                locale={locale}
                timeZone={timeZone}
                initialReportDate={projectDateInputValue(timeZone)}
              />
            ),
          },
          // Spec 376: anyone from the contractor on the site says a machine has stopped, also with no signal.
          { id: "site-machine-breakdown", node: <SiteMachineBreakdownForm locale={locale} /> },
          // Spec 364: asking for material works without signal, so it sits here with the other site forms.
          { id: "site-material-request", node: <SiteMaterialRequestForm locale={locale} timeZone={timeZone} /> },
          { id: "site-meeting-minutes", node: <SiteMeetingMinutes locale={locale} timeZone={timeZone} /> },
        ]}
      />
      <section aria-labelledby="site-review-title" className="hidden gap-6 border-b pb-6 has-[>section>*]:grid">
        <h2 className="text-lg font-semibold" id="site-review-title">
          {groups.review}
        </h2>
        <section id="site-drawing-review" className="empty:hidden">
          <SiteContractorDrawingEscalations locale={locale} timeZone={timeZone} />
          <SiteContractorDrawingReviewQueue locale={locale} timeZone={timeZone} />
        </section>
        <section id="site-rfi-routing" className="empty:hidden">
          <SiteRfiRoutingQueue locale={locale} timeZone={timeZone} />
        </section>
        <section id="site-rfi-response" className="empty:hidden">
          <SiteRfiResponseQueue locale={locale} />
        </section>
        <section id="site-ncr-workflow" className="empty:hidden">
          <SiteNcrWorkflow locale={locale} timeZone={timeZone} />
        </section>
        <section id="site-inspection-queue" className="empty:hidden">
          <SiteInspectionQueue locale={locale} timeZone={timeZone} />
        </section>
      </section>
      {/* UX plan step 4 (owner request 11 Dec 2026): disputing a grade, resubmitting and answering an NCR start here,
          so the history shows at once instead of behind a fold. */}
      <section aria-labelledby="site-history-title" className="hidden border-b py-3 has-[>div>section>*]:block">
        <h2 id="site-history-title" className="py-2 text-base font-semibold">
          {groups.history}
        </h2>
        <div className="grid grid-cols-1 gap-6 pt-5">
          <section id="site-contractor-drawing-history" className="empty:hidden">
            <SiteContractorDrawingHistory locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-rfi-history" className="empty:hidden">
            <SiteRfiHistory locale={locale} timeZone={timeZone} />
          </section>
          <section id="site-inspection-history" className="empty:hidden">
            <SiteInspectionHistory locale={locale} timeZone={timeZone} />
          </section>
        </div>
      </section>
    </PageFrame>
  );
}
