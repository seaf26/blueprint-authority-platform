import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  DRAWING_STATUS_TEXT,
  disciplineText,
  GRADE_TEXT,
  IR_STATE_TEXT,
  paperNumber,
  type RecordKind,
  recordsCopy,
} from "@/lib/site/forms/record-papers";
import { projectDay, siteFormsCopy } from "@/lib/site/forms/site-forms";
import { siteFormsContext } from "@/server/site-forms";
import {
  drawingRegister,
  inspectionRegister,
  meetingRegister,
  ncrRegister,
  rfiRegister,
  variationRegister,
} from "@/server/site-records";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${recordsCopy[locale].title} | Blueprint Authority` };
}

type Row = { key: string; cells: string[]; prints: { label: string; kind: RecordKind; id: string }[] };

function Section({
  title,
  rows,
  log,
  none,
  href,
  printLabel,
}: {
  title: string;
  rows: Row[] | null;
  log: RecordKind | null;
  none: string;
  href: (kind: RecordKind, id: string | null) => string;
  printLabel: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {log && rows && rows.length > 0 ? (
          <Button asChild size="sm" variant="outline">
            <Link href={href(log, null)}>{printLabel}</Link>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {rows && rows.length > 0 ? (
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="flex flex-wrap gap-x-3">
                  {row.cells.map((cell, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells in fixed order.
                    <span key={index} className={index === 0 ? "font-medium" : "text-muted-foreground"}>
                      {cell}
                    </span>
                  ))}
                </span>
                <span className="flex gap-2">
                  {row.prints.map((one) => (
                    <Button key={one.kind} asChild size="sm" variant="ghost">
                      <Link href={href(one.kind, one.id)}>{one.label}</Link>
                    </Button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{none}</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Existing records of one contract, each with a link to its printed AMC layout (owner request 2026-12-08). */
export default async function Page({ searchParams }: Props) {
  const context = await siteFormsContext(await searchParams);
  const { locale, timeZone, projectId, contractId, handle } = context;
  const copy = recordsCopy[locale];
  if (!projectId || !contractId) {
    return (
      <PageFrame locale={locale}>
        <Card>
          <CardHeader>
            <CardTitle>{copy.title}</CardTitle>
            <CardDescription>{siteFormsCopy[locale].pickContract}</CardDescription>
          </CardHeader>
        </Card>
      </PageFrame>
    );
  }
  const [irs, drawings, rfis, ncrs, vos, meetings] = await Promise.all([
    inspectionRegister(handle, contractId),
    drawingRegister(handle, contractId),
    rfiRegister(handle, contractId),
    ncrRegister(handle, contractId),
    variationRegister(handle, contractId),
    meetingRegister(handle, contractId),
  ]);
  const day = (iso: string | null) => projectDay(iso, timeZone);
  const href = (kind: RecordKind, id: string | null) =>
    `/dashboard/site/records/print?${new URLSearchParams({ kind, ...(id ? { id } : {}), projectId, contractId }).toString()}`;
  const one = (kind: RecordKind, id: string) => [{ label: copy.print, kind, id }];

  return (
    <PageFrame locale={locale}>
      <div className="flex flex-col gap-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <Card>
          <CardHeader>
            <CardTitle>{copy.title}</CardTitle>
            <CardDescription>{copy.description}</CardDescription>
          </CardHeader>
        </Card>
        <Section
          title={copy.inspections}
          log="ir-log"
          none={copy.none}
          href={href}
          printLabel={copy.printLog}
          rows={
            irs?.map((item) => ({
              key: item.id,
              cells: [
                paperNumber("ir", item.inspectionNumber),
                day(item.submittedAt),
                item.activity,
                item.location,
                item.result
                  ? (GRADE_TEXT[item.result.grade]?.[locale] ?? item.result.grade)
                  : (IR_STATE_TEXT[item.state]?.[locale] ?? item.state),
              ],
              prints: one("ir", item.id),
            })) ?? null
          }
        />
        <Section
          title={copy.drawings}
          log={null}
          none={copy.none}
          href={href}
          printLabel={copy.printLog}
          rows={
            drawings?.map((item) => ({
              key: item.id,
              cells: [
                paperNumber("drawing", item.submittalNumber),
                `${item.drawingNumber} rev ${item.revision}`,
                item.title,
                disciplineText(item.discipline, locale),
                DRAWING_STATUS_TEXT[item.status]?.[locale] ?? item.status,
              ],
              prints: one("drawing", item.id),
            })) ?? null
          }
        />
        <Section
          title={copy.rfis}
          log={null}
          none={copy.none}
          href={href}
          printLabel={copy.printLog}
          rows={
            rfis?.map((item) => ({
              key: item.id,
              cells: [paperNumber("rfi", item.rfiNumber), day(item.submittedAt), item.subject],
              prints: one("rfi", item.id),
            })) ?? null
          }
        />
        <Section
          title={copy.ncrs}
          log="ncr-log"
          none={copy.none}
          href={href}
          printLabel={copy.printLog}
          rows={
            ncrs?.map((item, index) => ({
              key: item.ref.recordId,
              cells: [paperNumber("ncr", index + 1), day(item.issuedAt), item.location, item.description.slice(0, 80)],
              prints: one("ncr", item.ref.recordId),
            })) ?? null
          }
        />
        <Section
          title={copy.changes}
          log={null}
          none={copy.none}
          href={href}
          printLabel={copy.printLog}
          rows={
            vos?.items.map((item, index) => {
              const last = item.versions.at(-1);
              return {
                key: item.variationOrderId,
                cells: [
                  paperNumber("change-request", index + 1),
                  last?.workItem.itemCode ?? "",
                  last ? `${last.estimatedValue} ${last.currency}` : "",
                  item.state,
                ],
                prints: [
                  { label: copy.printRequest, kind: "change-request" as const, id: item.variationOrderId },
                  { label: copy.printValue, kind: "change-value" as const, id: item.variationOrderId },
                ],
              };
            }) ?? null
          }
        />
        <Section
          title={copy.meetings}
          log={null}
          none={copy.none}
          href={href}
          printLabel={copy.printLog}
          rows={
            meetings?.map((item) => ({
              key: item.id,
              cells: [paperNumber("meeting", item.number), item.meetingDate, item.meetingType],
              prints: one("meeting", item.id),
            })) ?? null
          }
        />
      </div>
    </PageFrame>
  );
}
