import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { RecordPaper } from "@/components/site-forms/record-paper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { concreteCopy, concretePaper } from "@/lib/site/concrete";
import { projectDay } from "@/lib/site/forms/site-forms";
import { concreteView } from "@/server/site-concrete";
import { contractLetterhead, siteFormsContext } from "@/server/site-forms";

import { ToleranceForm } from "./tolerance-form";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${concreteCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Poured concrete against the contract quantity, per BOQ line, and each pour against its permit (spec 343). */
export default async function Page({ searchParams }: Props) {
  const context = await siteFormsContext(await searchParams);
  const { locale, projectId, contractId, handle, timeZone } = context;
  const copy = concreteCopy[locale];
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
  const [view, letterhead] = await Promise.all([
    concreteView(handle, contractId),
    contractLetterhead(handle, contractId),
  ]);
  const printHref = `/dashboard/site/records/print?${new URLSearchParams({ projectId, contractId, kind: "concrete", id: "all" }).toString()}`;
  const tiles = view
    ? [
        { label: copy.tilePoured, value: view.totals.poured },
        { label: copy.tileContract, value: view.totals.contractQuantity },
        { label: copy.tileOverPermit, value: view.totals.overPermit },
        { label: copy.tileNoPermit, value: view.totals.noPermit },
        { label: copy.tileWithoutLine, value: view.totals.withoutLine },
      ]
    : [];
  return (
    <PageFrame locale={locale}>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{copy.pageTitle}</CardTitle>
            <CardDescription>{copy.intro}</CardDescription>
          </CardHeader>
          {view ? (
            <CardContent className="flex flex-col gap-4">
              <div>
                <Button asChild>
                  <Link href={printHref}>{copy.print}</Link>
                </Button>
              </div>
              {view.canEdit ? (
                <ToleranceForm
                  locale={locale}
                  contractId={contractId}
                  tolerancePercent={view.tolerancePercent}
                  recordVersion={view.recordVersion}
                />
              ) : (
                <p className="text-muted-foreground text-sm">
                  {view.tolerancePercent === null ? copy.toleranceNone : copy.toleranceSet(view.tolerancePercent)}
                </p>
              )}
            </CardContent>
          ) : (
            <CardContent>
              <p className="text-muted-foreground text-sm">{copy.loadFailed}</p>
            </CardContent>
          )}
        </Card>
        {view ? (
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
                doc={concretePaper(view, projectDay(new Date().toISOString(), timeZone), locale)}
                letterhead={letterhead}
                locale={locale}
              />
            </div>
          </>
        ) : null}
      </div>
    </PageFrame>
  );
}
