import Link from "next/link";

import { cn } from "cn";

import { WhenCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";
import { Fold } from "@/components/app/fold";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";

import { StatCards } from "../_components/stat-cards";
import { WorkspaceHeader } from "../_components/workspace-header";
import { contractInspectionFigures, GRADES, type QualityReport } from "./inspection-figures.mjs";

/** Rows shown in the register before pointing to the full project report. */
const REGISTER_LIMIT = 25;

/** Stitch's W-05 inspections record for the Owner side, built from the project Site quality report. */
export function InspectionsOverview({
  locale,
  timeZone,
  projectId,
  contractId,
  report,
  period,
}: {
  locale: DashboardLocale;
  timeZone: string;
  projectId: string;
  contractId: string;
  report: QualityReport;
  period: { from: string; to: string };
}) {
  const copy = dashboardMessages[locale].workspace.inspectionsOverview;
  const figures = contractInspectionFigures(report, contractId);
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const percent = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { style: "percent", maximumFractionDigits: 1 });
  const qualityPath = `/dashboard/projects/${encodeURIComponent(projectId)}/site-quality?from=${period.from}&to=${period.to}`;
  const contractPath = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;
  const shown = figures.inspections.slice(0, REGISTER_LIMIT);

  return (
    <>
      <WorkspaceHeader
        locale={locale}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={
          <>
            <Button asChild variant="outline">
              <Link href={contractPath}>{copy.openContract}</Link>
            </Button>
            <Button asChild>
              <Link href={qualityPath}>{copy.openReport}</Link>
            </Button>
          </>
        }
      />
      <p className="text-muted-foreground -mt-3 text-sm">
        {interpolate(copy.scope, {
          ref: contractId.slice(0, 8),
          from: formatProjectDate(`${period.from}T12:00:00Z`, locale, "UTC"),
          to: formatProjectDate(`${period.to}T12:00:00Z`, locale, "UTC"),
        })}
      </p>

      <StatCards
        label={copy.statsLabel}
        cards={[
          {
            id: "in-time",
            label: copy.statInTime,
            value: format.format(figures.sla.onTime + figures.sla.pending),
            note: interpolate(copy.statInTimeNote, { pending: format.format(figures.sla.pending) }),
          },
          {
            id: "overdue",
            label: copy.statOverdue,
            value: format.format(figures.sla.overdue),
            note: copy.statOverdueNote,
          },
          {
            id: "pass-rate",
            label: copy.statPassRate,
            value: figures.passRate === null ? "—" : percent.format(figures.passRate),
            note: interpolate(copy.statPassRateNote, { passed: format.format(figures.passed), graded: format.format(figures.graded) }),
          },
          {
            id: "ncrs",
            label: copy.statNcrs,
            value: format.format(figures.openNcrs),
            note: interpolate(copy.statNcrsNote, { gradeD: format.format(figures.openGradeDNcrs) }),
          },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>{copy.registerTitle}</CardTitle>
          <CardDescription>
            {interpolate(copy.registerCount, { shown: format.format(shown.length), total: format.format(figures.total) })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {shown.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.registerEmpty}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs">
                    <th className="py-2 pe-4 text-start font-medium">{copy.columns.request}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.columns.submitted}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.columns.due}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.columns.answered}</th>
                    <th className="py-2 pe-4 text-start font-medium">{copy.columns.clock}</th>
                    <th className="py-2 text-start font-medium">{copy.columns.grade}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((item) => (
                    <tr key={item.ref.recordId} className="border-b last:border-0">
                      <td className="py-2.5 pe-4">
                        <WhenCanOpenSiteInspections
                          fallback={
                            <span className="font-mono text-xs font-medium" dir="ltr">
                              {item.ref.recordId.slice(0, 8)}
                            </span>
                          }
                        >
                          <Link
                            className="font-mono text-xs font-medium underline-offset-4 hover:underline"
                            dir="ltr"
                            href={`/dashboard/site/inspections/${encodeURIComponent(item.ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}`}
                          >
                            {item.ref.recordId.slice(0, 8)}
                          </Link>
                        </WhenCanOpenSiteInspections>
                      </td>
                      <td className="py-2.5 pe-4 whitespace-nowrap">{formatProjectDateTime(item.submittedAt, locale, timeZone)}</td>
                      <td className="py-2.5 pe-4 whitespace-nowrap">
                        {item.deadlineAt ? formatProjectDateTime(item.deadlineAt, locale, timeZone) : "—"}
                      </td>
                      <td className="py-2.5 pe-4 whitespace-nowrap">
                        {item.respondedAt ? formatProjectDateTime(item.respondedAt, locale, timeZone) : "—"}
                      </td>
                      <td className={cn("py-2.5 pe-4 whitespace-nowrap", item.slaOutcome === "overdue" && "font-semibold")}>
                        {copy.clockOutcomes[item.slaOutcome]}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        {item.grade ? interpolate(copy.gradeLabel, { grade: copy.letters[item.grade], title: copy.grades[item.grade].title }) : copy.notGraded}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      <Fold title={copy.explainTitle}>
        <Card>
          <CardHeader>
            <CardTitle>{copy.clockTitle}</CardTitle>
            <CardDescription className="max-w-3xl leading-6">{copy.clockDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-4">
              {(["onTime", "pending", "overdue", "unconfigured"] as const).map((bucket) => (
                <div key={bucket} className="rounded-md border p-3">
                  <dt className="text-muted-foreground text-xs">{copy.clockBuckets[bucket]}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{format.format(figures.sla[bucket])}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{copy.gradesTitle}</CardTitle>
            <CardDescription className="max-w-3xl leading-6">{copy.gradesDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {GRADES.map((grade) => (
                <li key={grade} className="space-y-2 rounded-md border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex size-8 items-center justify-center rounded-md border text-sm font-semibold",
                        (grade === "A" || grade === "B") && "border-foreground bg-foreground text-background",
                      )}
                    >
                      {copy.letters[grade]}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {interpolate(copy.gradeCount, { count: format.format(figures.grades[grade]) })}
                    </span>
                  </div>
                  <p className="text-sm font-medium">{copy.grades[grade].title}</p>
                  <p className="text-muted-foreground text-xs leading-5">{copy.grades[grade].meaning}</p>
                  <p className="text-xs font-medium leading-5">{copy.grades[grade].payment}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

      </Fold>
    </>
  );
}
