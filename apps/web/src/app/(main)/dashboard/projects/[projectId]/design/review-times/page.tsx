import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { permittedProjectLabel } from "@/server/auth/project-label";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { csvDateTime, parseApprovalLog, reviewTimeSummary } from "../design-exports.mjs";
import { reviewDuration } from "../design-metrics.mjs";
import { PrintableReviewTimes, type ReviewRow, type ReviewSummaryRow } from "./printable-review-times";

import { oneLanguage } from "@/lib/i18n/one-language.mjs";

type Props = { params: Promise<{ projectId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = UUID.test(projectId)
    ? await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback)
    : fallback;
  const copy = dashboardMessages[locale].designExports.reviewTimes;
  return { title: copy.metadataTitle, description: copy.description };
}

/**
 * Stitch M7 "Avg. review time": the review-time report, from the approval log the reader can already see. Review
 * time runs from the Owner's first recorded receipt of a revision to the CEO's decision, as on the dashboard.
 */
export default async function Page({ params }: Props) {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (!UUID.test(projectId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [project, result] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    onboardingSessionRequest(handle, "GET", `/api/v1/projects/${projectId}/design/approval-log`),
  ]);
  if (project.status === "unauthenticated" || result.status === "unauthenticated") redirect("/auth/v2/login");
  // A design consultant may read the decisions but not the project's details record: use defaults then.
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? (project.project.settings.timezone ?? "UTC") : "UTC";
  const projectLabel =
    project.status === "ready"
      ? project.project.label
      : ((await permittedProjectLabel(handle, projectId)) ?? projectId.slice(0, 8));
  const log = result.status === "ok" ? parseApprovalLog(result.data) : null;
  if (!log || log.projectId !== projectId) return <Unavailable locale={locale} />;

  const exportsCopy = dashboardMessages[locale].designExports;
  const copy = exportsCopy.reviewTimes;
  const disciplines = dashboardMessages[locale].workspace.design.disciplines;
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 1 });
  const duration = (days: number | null) => durationText(days, number, dashboardMessages[locale].designMetrics);
  const report = reviewTimeSummary(log.items);

  const summary: ReviewSummaryRow[] = [
    ...report.disciplines.map((row) => ({
      key: row.discipline,
      discipline: disciplines[row.discipline],
      decided: number.format(row.decided),
      average: duration(row.averageDays),
      longest: duration(row.longestDays),
    })),
    {
      key: "overall",
      discipline: copy.overall,
      decided: number.format(report.overall.decided),
      average: duration(report.overall.averageDays),
      longest: duration(report.overall.longestDays),
    },
  ];
  const reviews: ReviewRow[] = report.reviews.map((item) => ({
    id: item.decisionId,
    drawingNumber: item.drawingNumber,
    drawingTitle: oneLanguage(item.drawingTitle, locale),
    discipline: disciplines[item.discipline],
    revisionCode: item.revisionCode,
    received: csvDateTime(item.receivedAt, timeZone),
    decided: csvDateTime(item.decidedAt, timeZone),
    decision: exportsCopy.decisions[item.decision],
    days: duration(item.reviewDays),
  }));
  const notes = [
    log.disciplines < 5 ? interpolate(copy.coverageSome, { count: number.format(log.disciplines) }) : null,
    report.withoutReceipt > 0
      ? interpolate(copy.withoutReceipt, { count: number.format(report.withoutReceipt) })
      : null,
    log.truncated ? copy.truncated : null,
  ].filter((note): note is string => note !== null);

  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/approval-log`}>
              {copy.backToApprovalLog}
            </Link>
          </Button>
        }
      />
      <PrintableReviewTimes
        locale={locale}
        projectId={projectId}
        projectLabel={projectLabel}
        printedOn={csvDateTime(new Date().toISOString(), timeZone)}
        summary={summary}
        reviews={reviews}
        notes={notes}
      />
    </PageFrame>
  );
}

function durationText(
  days: number | null,
  number: Intl.NumberFormat,
  copy: { daysValue: string; hoursValue: string; underHour: string },
) {
  const value = reviewDuration(days);
  if (value === null) return "—";
  if (value.unit === "under-hour") return copy.underHour;
  return interpolate(value.unit === "days" ? copy.daysValue : copy.hoursValue, { value: number.format(value.value) });
}

function Unavailable({ locale }: { locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].designExports.reviewTimes;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableTitle}</CardTitle>
        <CardDescription>{copy.unavailableBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}
