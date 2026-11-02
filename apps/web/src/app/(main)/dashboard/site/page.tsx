import { cookies } from "next/headers";

import type { Metadata } from "next";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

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
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <SiteCommandCenter locale={locale} />
      <section id="site-contractor-drawing-form">
        <SiteContractorDrawingForm />
      </section>
      <section id="site-drawing-review">
        <SiteContractorDrawingReviewQueue />
      </section>
      <section id="site-contractor-drawing-history">
        <SiteContractorDrawingHistory locale={locale} />
      </section>
      <section id="site-inspection-request">
        <SiteInspectionRequestForm />
      </section>
      <section id="site-rfi-form">
        <SiteRfiForm />
      </section>
      <section id="site-rfi-routing">
        <SiteRfiRoutingQueue />
      </section>
      <section id="site-rfi-response">
        <SiteRfiResponseQueue />
      </section>
      <section id="site-rfi-history">
        <SiteRfiHistory locale={locale} />
      </section>
      <section id="site-ncr-workflow">
        <SiteNcrWorkflow locale={locale} />
      </section>
      <section id="site-daily-progress-report">
        <DailyProgressReportForm locale={locale} />
      </section>
      <section id="site-meeting-minutes">
        <SiteMeetingMinutes locale={locale} />
      </section>
      <section id="site-inspection-queue">
        <SiteInspectionQueue locale={locale} />
      </section>
      <section id="site-inspection-history">
        <SiteInspectionHistory />
      </section>
    </div>
  );
}
