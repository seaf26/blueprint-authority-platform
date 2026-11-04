import { cookies } from "next/headers";

import type { Metadata } from "next";

import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

import { DailyProgressReportForm } from "./daily-progress-report-form";
import { SiteCommandCenter } from "./site-command-center";
import { SiteContractorDrawingForm } from "./site-contractor-drawing-form";
import { SiteContractorDrawingHistory } from "./site-contractor-drawing-history";
import { SiteContractorDrawingReviewQueue } from "./site-contractor-drawing-review-queue";
import { SiteInspectionHistory } from "./site-inspection-history";
import { SiteInspectionQueue } from "./site-inspection-queue";
import { SiteInspectionRequestForm } from "./site-inspection-request-form";
import { SiteMeetingMinutes } from "./site-meeting-minutes";
import { SiteNcrWorkflow } from "./site-ncr-workflow";
import { SiteRfiForm } from "./site-rfi-form";
import { SiteRfiHistory } from "./site-rfi-history";
import { SiteRfiResponseQueue } from "./site-rfi-response-queue";
import { SiteRfiRoutingQueue } from "./site-rfi-routing-queue";

export const metadata: Metadata = { title: "Site inspections | Blueprint Authority" };

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const groups = dashboardMessages[locale].siteWorkspaceGroups;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <SiteCommandCenter locale={locale} />
      <details className="group border-b py-3">
        <summary className="focus-visible:ring-ring cursor-pointer list-none py-2 text-base font-semibold outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          {groups.submit}
        </summary>
        <div className="grid gap-6 pt-5">
          <section id="site-contractor-drawing-form">
            <SiteContractorDrawingForm locale={locale} />
          </section>
          <section id="site-inspection-request">
            <SiteInspectionRequestForm locale={locale} />
          </section>
          <section id="site-rfi-form">
            <SiteRfiForm />
          </section>
          <section id="site-daily-progress-report">
            <DailyProgressReportForm locale={locale} />
          </section>
          <section id="site-meeting-minutes">
            <SiteMeetingMinutes locale={locale} />
          </section>
        </div>
      </details>
      <details className="group border-b py-3">
        <summary className="focus-visible:ring-ring cursor-pointer list-none py-2 text-base font-semibold outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          {groups.review}
        </summary>
        <div className="grid gap-6 pt-5">
          <section id="site-drawing-review">
            <SiteContractorDrawingReviewQueue locale={locale} />
          </section>
          <section id="site-rfi-routing">
            <SiteRfiRoutingQueue />
          </section>
          <section id="site-rfi-response">
            <SiteRfiResponseQueue locale={locale} />
          </section>
          <section id="site-ncr-workflow">
            <SiteNcrWorkflow locale={locale} />
          </section>
          <section id="site-inspection-queue">
            <SiteInspectionQueue locale={locale} />
          </section>
        </div>
      </details>
      <details className="group border-b py-3">
        <summary className="focus-visible:ring-ring cursor-pointer list-none py-2 text-base font-semibold outline-none marker:hidden focus-visible:ring-2 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
          {groups.history}
        </summary>
        <div className="grid gap-6 pt-5">
          <section id="site-contractor-drawing-history">
            <SiteContractorDrawingHistory locale={locale} />
          </section>
          <section id="site-rfi-history">
            <SiteRfiHistory locale={locale} />
          </section>
          <section id="site-inspection-history">
            <SiteInspectionHistory locale={locale} />
          </section>
        </div>
      </details>
    </div>
  );
}
