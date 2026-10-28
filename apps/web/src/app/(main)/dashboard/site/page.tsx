import type { Metadata } from "next";

import { DailyProgressReportForm } from "./daily-progress-report-form";
import { SiteContractorDrawingForm } from "./site-contractor-drawing-form";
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

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <SiteContractorDrawingForm />
      <SiteContractorDrawingReviewQueue />
      <SiteInspectionRequestForm />
      <SiteRfiForm />
      <SiteRfiRoutingQueue />
      <SiteRfiResponseQueue />
      <SiteRfiHistory />
      <SiteNcrWorkflow />
      <DailyProgressReportForm />
      <SiteMeetingMinutes />
      <SiteInspectionQueue />
      <SiteInspectionHistory />
    </div>
  );
}
