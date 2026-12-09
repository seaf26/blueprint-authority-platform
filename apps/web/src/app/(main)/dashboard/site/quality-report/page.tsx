import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { RecordPaper } from "@/components/site-forms/record-paper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { monthName, qualityReportCopy, qualityReportPaper, reportMonth } from "@/lib/site/quality-report";
import { contractLetterhead, siteFormsContext } from "@/server/site-forms";
import { qualityReport } from "@/server/site-quality-report";

type Props = {
  searchParams: Promise<{
    projectId?: string | string[];
    contractId?: string | string[];
    month?: string | string[];
  }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${qualityReportCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Monthly quality report of one contract (spec 342): month picker, headline figures, and the sheet as printed. */
export default async function Page({ searchParams }: Props) {
  const query = await searchParams;
  const context = await siteFormsContext(query);
  const { locale, projectId, contractId, handle, timeZone } = context;
  const copy = qualityReportCopy[locale];
  const month = reportMonth(query.month, timeZone);
  const [report, letterhead] =
    projectId && contractId
      ? await Promise.all([qualityReport(handle, contractId, month), contractLetterhead(handle, contractId)])
      : [null, null];
  const formTitles = Object.fromEntries(context.definitions.map((definition) => [definition.type, definition.title]));

  if (!projectId || !contractId) {
    return (
      <PageFrame locale={locale}>
        <Card>
          <CardHeader>
            <CardTitle>{copy.pageTitle}</CardTitle>
            <CardDescription>{copy.pickContract}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/dashboard/site">{copy.openInspections}</Link>
            </Button>
          </CardContent>
        </Card>
      </PageFrame>
    );
  }

  const printHref = `/dashboard/site/records/print?${new URLSearchParams({ projectId, contractId, kind: "quality-report", id: month }).toString()}`;
  const tiles = report
    ? [
        { label: copy.tileInspections, value: String(report.inspections.submitted) },
        {
          label: copy.tileFirstPass,
          value: report.inspections.firstTimePassRate === null ? copy.none : `${report.inspections.firstTimePassRate}%`,
        },
        { label: copy.tileOpenNcrs, value: String(report.ncrs.openAtEnd) },
        { label: copy.tilePoured, value: String(report.concrete.volume) },
        {
          label: copy.tileItp,
          value: report.itp?.compliancePercent == null ? copy.none : `${report.itp.compliancePercent}%`,
        },
      ]
    : [];

  return (
    <PageFrame locale={locale}>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>
              {copy.pageTitle} · {monthName(month, locale)}
            </CardTitle>
            <CardDescription>{copy.intro}</CardDescription>
          </CardHeader>
          <CardContent>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="contractId" value={contractId} />
              <label className="flex flex-col gap-1 text-sm">
                {copy.month}
                <input
                  type="month"
                  name="month"
                  defaultValue={month}
                  required
                  className="bg-background h-9 rounded-md border px-3 text-sm"
                />
              </label>
              <Button type="submit" variant="outline">
                {copy.show}
              </Button>
              {report ? (
                <Button asChild>
                  <Link href={printHref}>{copy.print}</Link>
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
        {report ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {tiles.map((tile) => (
                <Card key={tile.label} className="gap-1 py-4">
                  <CardContent className="flex flex-col gap-1 px-4">
                    <span className="text-muted-foreground text-xs">{tile.label}</span>
                    <span className="text-2xl font-semibold tabular-nums">{tile.value}</span>
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className="form-paper-preview">
              <RecordPaper
                doc={qualityReportPaper(report, formTitles, locale)}
                letterhead={letterhead}
                locale={locale}
              />
            </div>
          </>
        ) : (
          <Card>
            <CardHeader>
              <CardDescription>{copy.failed}</CardDescription>
            </CardHeader>
          </Card>
        )}
      </div>
    </PageFrame>
  );
}
