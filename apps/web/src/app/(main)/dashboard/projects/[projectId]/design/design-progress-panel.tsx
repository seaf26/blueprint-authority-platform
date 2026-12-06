import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";

import {
  type CombinedDesignMetrics,
  type DesignMetricCounts,
  type DesignMetrics,
  metricsCoverage,
  reviewDuration,
} from "./design-metrics.mjs";

function formatters(locale: DashboardLocale, timeZone: string) {
  const intlLocale = locale === "ar" ? "ar-EG" : "en-GB";
  return {
    number: new Intl.NumberFormat(intlLocale),
    days: new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 1 }),
    percent: new Intl.NumberFormat(intlLocale, { style: "percent" }),
    date: new Intl.DateTimeFormat(intlLocale, { dateStyle: "medium", timeZone }),
  };
}

function percentText(counts: Pick<DesignMetricCounts, "approvedPercent">, percent: Intl.NumberFormat) {
  return counts.approvedPercent === null ? "—" : percent.format(counts.approvedPercent / 100);
}

function daysText(
  counts: Pick<DesignMetricCounts, "averageReviewDays">,
  days: Intl.NumberFormat,
  copy: { daysValue: string; hoursValue: string; underHour: string },
) {
  const duration = reviewDuration(counts.averageReviewDays);
  if (duration === null) return "—";
  if (duration.unit === "under-hour") return copy.underHour;
  return interpolate(duration.unit === "days" ? copy.daysValue : copy.hoursValue, {
    value: days.format(duration.value),
  });
}

/** Stitch diagram M6/M7: design progress numbers on the Drawings page, with one row per readable discipline. */
export function DesignProgressPanel({
  locale,
  timeZone,
  metrics,
}: {
  locale: DashboardLocale;
  timeZone: string;
  metrics: DesignMetrics | null;
}) {
  const copy = dashboardMessages[locale].designMetrics;
  if (!metrics) return null;
  const { number, days, date, percent } = formatters(locale, timeZone);
  const totals = metrics.totals;
  const tiles = [
    {
      label: copy.approved,
      value: percentText(totals, percent),
      note:
        totals.drawings === 0
          ? copy.noDrawings
          : interpolate(copy.approvedNote, {
              approved: number.format(totals.approved),
              drawings: number.format(totals.drawings),
            }),
    },
    {
      label: copy.inReview,
      value: number.format(totals.inReview),
      note: interpolate(copy.inReviewNote, { count: number.format(totals.awaitingCeo) }),
    },
    { label: copy.needsResubmission, value: number.format(totals.needsResubmission), note: copy.needsResubmissionNote },
    {
      label: copy.openComments,
      value: number.format(totals.openComments),
      note: interpolate(copy.openCommentsNote, { count: number.format(totals.openMajorComments) }),
    },
    {
      label: copy.averageReview,
      value: daysText(totals, days, copy),
      note:
        totals.decidedReviews === 0
          ? copy.noDecided
          : interpolate(copy.averageReviewNote, { count: number.format(totals.decidedReviews) }),
    },
  ];

  return (
    <Card id="design-progress" className="scroll-mt-16">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>
          {copy.description}{" "}
          {metricsCoverage(metrics) === "all"
            ? copy.coverageAll
            : interpolate(copy.coverageSome, { count: number.format(totals.disciplines) })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-md border px-4 py-3">
              <dt className="text-muted-foreground text-xs">{tile.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{tile.value}</dd>
              <dd className="text-muted-foreground mt-1 text-xs">{tile.note}</dd>
            </div>
          ))}
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <caption className="sr-only">{copy.tableCaption}</caption>
            <thead className="bg-muted/40 text-muted-foreground text-xs">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{copy.columnDiscipline}</th>
                <th className="px-3 py-2 text-end font-medium">{copy.columnDrawings}</th>
                <th className="px-3 py-2 text-end font-medium">{copy.columnApproved}</th>
                <th className="px-3 py-2 text-end font-medium">{copy.columnInReview}</th>
                <th className="px-3 py-2 text-end font-medium">{copy.columnResubmit}</th>
                <th className="px-3 py-2 text-end font-medium">{copy.columnComments}</th>
                <th className="px-3 py-2 text-end font-medium">{copy.columnReview}</th>
                <th className="px-3 py-2 text-start font-medium">{copy.columnLastSubmission}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {metrics.disciplines.map((row) => (
                <tr key={row.discipline}>
                  <th scope="row" className="px-3 py-2 text-start font-medium">
                    {copy.disciplines[row.discipline]}
                  </th>
                  <td className="px-3 py-2 text-end tabular-nums">{number.format(row.drawings)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{percentText(row, percent)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{number.format(row.inReview)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{number.format(row.needsResubmission)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">
                    {number.format(row.openComments)}
                    {row.openMajorComments > 0
                      ? ` (${interpolate(copy.majorShort, { count: number.format(row.openMajorComments) })})`
                      : ""}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">{daysText(row, days, copy)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {row.lastSubmissionAt ? date.format(new Date(row.lastSubmissionAt)) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground text-xs leading-5">{copy.method}</p>
      </CardContent>
    </Card>
  );
}

/** A short version for the project home's Drawings card: approved share, average review time, waiting for the CEO. */
export function DesignProgressSummary({ locale, metrics }: { locale: DashboardLocale; metrics: DesignMetrics | null }) {
  if (!metrics) return null;
  const copy = dashboardMessages[locale].designMetrics;
  const { number, days, percent } = formatters(locale, "UTC");
  const items = [
    { label: copy.approved, value: percentText(metrics.totals, percent) },
    { label: copy.averageReview, value: daysText(metrics.totals, days, copy) },
    { label: copy.awaitingCeo, value: number.format(metrics.totals.awaitingCeo) },
    { label: copy.openComments, value: number.format(metrics.totals.openComments) },
  ];
  return (
    <dl aria-label={copy.title} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-muted-foreground text-xs">{item.label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** All-projects numbers on the portfolio page: a separate card, so the shared stat strip keeps its three tiles. */
export function PortfolioDesignNumbers({
  locale,
  combined,
  listedProjects,
  morePages,
}: {
  locale: DashboardLocale;
  combined: CombinedDesignMetrics | null;
  listedProjects: number;
  morePages: boolean;
}) {
  if (!combined) return null;
  const copy = dashboardMessages[locale].designMetrics;
  const { number, days, percent } = formatters(locale, "UTC");
  const tiles = [
    {
      label: copy.totalDrawings,
      value: number.format(combined.drawings),
      note: interpolate(copy.totalDrawingsNote, {
        count: number.format(combined.projects),
        total: number.format(listedProjects),
      }),
    },
    {
      label: copy.approved,
      value: percentText(combined, percent),
      note:
        combined.drawings === 0
          ? copy.noDrawings
          : interpolate(copy.approvedNote, {
              approved: number.format(combined.approved),
              drawings: number.format(combined.drawings),
            }),
    },
    {
      label: copy.averageReview,
      value: daysText(combined, days, copy),
      note:
        combined.decidedReviews === 0
          ? copy.noDecided
          : interpolate(copy.averageReviewNote, { count: number.format(combined.decidedReviews) }),
    },
    {
      label: copy.awaitingCeo,
      value: number.format(combined.awaitingCeo),
      note: interpolate(copy.awaitingCeoNote, { count: number.format(combined.inReview) }),
    },
  ];
  return (
    <Card id="portfolio-design-numbers">
      <CardHeader>
        <CardTitle>{copy.portfolioTitle}</CardTitle>
        <CardDescription>
          {copy.portfolioDescription}
          {combined.partial ? ` ${copy.portfolioPartial}` : ""}
          {morePages ? ` ${copy.portfolioNextPage}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-md border px-4 py-3">
              <dt className="text-muted-foreground text-xs">{tile.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{tile.value}</dd>
              <dd className="text-muted-foreground mt-1 text-xs">{tile.note}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-xs leading-5">{copy.portfolioMethod}</p>
      </CardContent>
    </Card>
  );
}

/** One project's design progress in the portfolio table; a dash when the reader cannot see its design work. */
export function DesignProgressCell({ locale, metrics }: { locale: DashboardLocale; metrics: DesignMetrics | null }) {
  const copy = dashboardMessages[locale].designMetrics;
  if (!metrics) return <span className="text-muted-foreground">—</span>;
  const { days, percent } = formatters(locale, "UTC");
  return (
    <div className="space-y-0.5 whitespace-nowrap">
      <p className="font-medium tabular-nums">
        {metrics.totals.drawings === 0
          ? copy.noDrawings
          : interpolate(copy.approvedShort, { value: percentText(metrics.totals, percent) })}
      </p>
      {metrics.totals.decidedReviews > 0 ? (
        <p className="text-muted-foreground text-xs tabular-nums">
          {interpolate(copy.reviewShort, { value: daysText(metrics.totals, days, copy) })}
        </p>
      ) : null}
    </div>
  );
}
