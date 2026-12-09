import { cookies } from "next/headers";

import type { Metadata } from "next";

import { PrintableSheet } from "@/components/site-forms/printable-sheet";
import { RecordPaper } from "@/components/site-forms/record-paper";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { changeLogPaper } from "@/lib/site/change-log";
import { concretePaper } from "@/lib/site/concrete";
import {
  changeRequestPaper,
  changeValuePaper,
  drawingPaper,
  irLogPaper,
  irPaper,
  itpPaper,
  meetingPaper,
  ncrLogPaper,
  ncrPaper,
  type PaperDoc,
  RECORD_KINDS,
  type RecordKind,
  recordsCopy,
  rfiPaper,
} from "@/lib/site/forms/record-papers";
import { type Label, projectDay, siteFormsCopy } from "@/lib/site/forms/site-forms";
import { qualityReportPaper } from "@/lib/site/quality-report";
import { risksPaper } from "@/lib/site/risks";
import { concreteView } from "@/server/site-concrete";
import { changeRequests, contractLetterhead, siteFormsContext } from "@/server/site-forms";
import { itpPlan } from "@/server/site-itp";
import { qualityReport } from "@/server/site-quality-report";
import {
  drawingRegister,
  inspectionRegister,
  meetingRegister,
  ncrRegister,
  rfiRegister,
  variationRegister,
} from "@/server/site-records";
import { riskRegister } from "@/server/site-risks";

type Query = {
  kind?: string | string[];
  id?: string | string[];
  projectId?: string | string[];
  contractId?: string | string[];
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${siteFormsCopy[locale].print} | Blueprint Authority` };
}

async function loadDoc(
  kind: RecordKind,
  id: string,
  handle: string,
  contractId: string,
  timeZone: string,
  locale: DashboardLocale,
  formTitles: Record<string, Label>,
): Promise<PaperDoc | null> {
  switch (kind) {
    case "ir":
    case "ir-log": {
      const list = await inspectionRegister(handle, contractId);
      if (!list) return null;
      if (kind === "ir-log") return irLogPaper(list, timeZone, locale);
      const item = list.find((one) => one.id === id);
      return item ? irPaper(item, timeZone, locale) : null;
    }
    case "drawing": {
      const item = (await drawingRegister(handle, contractId))?.find((one) => one.id === id);
      return item ? drawingPaper(item, timeZone, locale) : null;
    }
    case "rfi": {
      const item = (await rfiRegister(handle, contractId))?.find((one) => one.id === id);
      return item ? rfiPaper(item, item.rfiNumber, timeZone, locale) : null;
    }
    case "ncr":
    case "ncr-log": {
      const list = await ncrRegister(handle, contractId);
      if (!list) return null;
      if (kind === "ncr-log") return ncrLogPaper(list, timeZone, locale);
      const index = list.findIndex((one) => one.ref.recordId === id);
      return index < 0 ? null : ncrPaper(list[index], index + 1, timeZone, locale);
    }
    case "change-request":
    case "change-value": {
      const register = await variationRegister(handle, contractId);
      const index = register?.items.findIndex((one) => one.variationOrderId === id) ?? -1;
      if (!register || index < 0) return null;
      const build = kind === "change-request" ? changeRequestPaper : changeValuePaper;
      return build(register.items[index], index + 1, register.workItems, timeZone, locale);
    }
    case "meeting": {
      const item = (await meetingRegister(handle, contractId))?.find((one) => one.id === id);
      return item ? meetingPaper(item, timeZone, locale) : null;
    }
    case "itp": {
      const plan = await itpPlan(handle, contractId, id);
      return plan ? itpPaper(plan, formTitles, timeZone, locale) : null;
    }
    case "change-log": {
      const [requests, variations] = await Promise.all([
        changeRequests(handle, contractId),
        variationRegister(handle, contractId),
      ]);
      return variations ? changeLogPaper(requests, variations, timeZone, locale) : null;
    }
    case "risks": {
      const register = await riskRegister(handle, contractId);
      return register ? risksPaper(register, locale) : null;
    }
    case "concrete": {
      const view = await concreteView(handle, contractId);
      return view ? concretePaper(view, projectDay(new Date().toISOString(), timeZone), locale) : null;
    }
    case "quality-report": {
      const report = await qualityReport(handle, contractId, id);
      return report ? qualityReportPaper(report, formTitles, locale) : null;
    }
    default:
      return null;
  }
}

/** An existing record or log on its AMC A4 layout, ready for print → Save as PDF. */
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const context = await siteFormsContext(query);
  const { locale, timeZone, projectId, contractId, handle } = context;
  const formTitles = Object.fromEntries(context.definitions.map((definition) => [definition.type, definition.title]));
  const kind = RECORD_KINDS.find((one) => one === query.kind) ?? null;
  const id = typeof query.id === "string" ? query.id : "";
  const [doc, letterhead] =
    kind && projectId && contractId
      ? await Promise.all([
          loadDoc(kind, id, handle, contractId, timeZone, locale, formTitles),
          contractLetterhead(handle, contractId),
        ])
      : [null, null];
  const backPage =
    kind === "itp" || kind === "concrete" || kind === "quality-report" || kind === "risks" || kind === "change-log"
      ? kind.replace("change-log", "changes")
      : "records";
  const backQuery = kind === "quality-report" ? { projectId, contractId, month: id } : { projectId, contractId };
  const back =
    projectId && contractId
      ? `/dashboard/site/${backPage}?${new URLSearchParams(backQuery as Record<string, string>).toString()}`
      : "/dashboard/site";
  return (
    <PrintableSheet locale={locale} backHref={back} failed={doc ? null : recordsCopy[locale].notFound}>
      {doc ? <RecordPaper doc={doc} letterhead={letterhead} locale={locale} /> : null}
    </PrintableSheet>
  );
}
