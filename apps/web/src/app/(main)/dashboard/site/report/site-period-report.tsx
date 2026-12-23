"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { createPortal } from "react-dom";

import { useCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";
import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { dailyReportSheetCopy } from "@/lib/site/daily-report-sheet";

import { SiteEvidencePreview } from "../site-evidence-preview";
import {
  createSiteMeetingFallback,
  deriveSitePeriodReport,
  formatSiteReportDate,
} from "../site-period-report-model.mjs";
import { SiteVoiceNotesPlayer } from "../site-voice-notes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Queue<T> = { status: "loading" | "ready" | "inaccessible" | "unavailable"; items: T[] };
type Summary = { ref: { recordId: string; businessVersion: number }; reportDate: string; submittedAt: string };
type ReportDetail = { content: Record<string, unknown> };
type ReportSummary = Summary & { detail: ReportDetail | null };
type ProgressReport = ReportSummary & { content: Record<string, unknown> | null };
type OpenAction = {
  ref: { recordId: string; businessVersion: number };
  title: string;
  ownerAccountId: string;
  state: "open";
  dueDate: string;
};
type MeetingHistory = {
  ref: { recordId: string; businessVersion: number };
  meetingDate: string;
  meetingType: string;
  openActions: OpenAction[];
};
type Meeting = {
  ref: { recordId: string; businessVersion: number };
  meetingDate: string;
  meetingType: string;
  actions: Action[];
};
type Action = {
  ref: { recordId: string; businessVersion: number };
  title: string;
  state: "open" | "completed";
  dueDate: string;
  completionEvidenceFileVersionIds: string[];
  completedAt: string | null;
};
type Inspection = {
  id: string;
  activity: string;
  state: string;
  submitted_at: string;
  due_at: string | null;
  evidenceFileVersionIds: string[];
};
type RfiAttachment = { fileVersionId: string; filename: string };
type Rfi = {
  id: string;
  businessVersion: number;
  subject: string;
  submittedAt: string;
  questionAttachments: RfiAttachment[];
  answerAttachments: RfiAttachment[];
};
type ReportRfi = Rfi & { queue: "routing" | "response" };
type Ncr = {
  ref: { recordId: string; businessVersion: number };
  discipline: string;
  location: string;
  description: string;
  correctiveAction: string;
  severity: string;
  issuedAt: string;
  deadlineAt: string;
  state: "open" | "closed";
  evidence: Array<{ kind: "ncr" | "response" | "decision"; fileVersionId: string }>;
};
type Drawing = {
  ref: { recordId: string };
  drawingNumber: string;
  title: string;
  discipline: string;
  submittedAt: string;
  sourceFileVersionId: string;
};
type ReportData = {
  reports: Queue<ReportSummary>;
  inspections: Queue<Inspection>;
  routingRfis: Queue<Rfi>;
  responseRfis: Queue<Rfi>;
  ncrs: Queue<Ncr>;
  drawings: Queue<Drawing>;
  meetingDetails: Queue<Meeting>;
};
type PeriodReport = {
  invalidRange: boolean;
  startDate?: string;
  endDate?: string;
  progressReports: ProgressReport[];
  completedActivities: string[];
  issues: string[];
  inspections: Inspection[];
  actions: Array<Action & { meeting: Meeting }>;
  drawings: Drawing[];
  ncrs: Ncr[];
  rfis: ReportRfi[];
  unavailableSections: string[];
  refusedSections: string[];
  incompleteSections: string[];
};
type DetailFailureSections = { reportDetails: boolean; meetingDetails: boolean };
const noDetailFailures: DetailFailureSections = { reportDetails: false, meetingDetails: false };
const emptyQueue = <T,>(): Queue<T> => ({ status: "loading", items: [] });
const emptyReportData = (): ReportData => ({
  reports: emptyQueue(),
  inspections: emptyQueue(),
  routingRfis: emptyQueue(),
  responseRfis: emptyQueue(),
  ncrs: emptyQueue(),
  drawings: emptyQueue(),
  meetingDetails: emptyQueue(),
});
function dateInputValue(date: Date, timeZone: string) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { ...options, timeZone }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    if (values.year && values.month && values.day) return `${values.year}-${values.month}-${values.day}`;
  } catch {
    // A malformed or obsolete project zone falls back to UTC without breaking report access.
  }
  const parts = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

const today = (timeZone: string) => dateInputValue(new Date(), timeZone);
const daysAgo = (days: number, timeZone: string) => {
  const current = today(timeZone).split("-").map(Number);
  const date = new Date(Date.UTC(current[0], current[1] - 1, current[2] - days));
  return dateInputValue(date, "UTC");
};

async function readQueue<T>(path: string): Promise<Queue<T>> {
  try {
    const response = await fetch(path, { cache: "no-store" });
    if ([401, 403, 404].includes(response.status)) return { status: "inaccessible", items: [] };
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.status !== "ready" || !Array.isArray(result.items))
      return { status: "unavailable", items: [] };
    return { status: "ready", items: result.items as T[] };
  } catch {
    return { status: "unavailable", items: [] };
  }
}

async function readAllNcrPages(path: string): Promise<Queue<Ncr>> {
  const items: Ncr[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;
  do {
    try {
      const query: string = cursor === null ? "" : `?${new URLSearchParams({ cursor }).toString()}`;
      const response: Response = await fetch(`${path}${query}`, { cache: "no-store" });
      if ([401, 403, 404].includes(response.status)) return { status: "inaccessible", items: [] };
      const result: { status?: unknown; items?: unknown; nextCursor?: string | null } | null = await response
        .json()
        .catch(() => null);
      if (
        !response.ok ||
        result?.status !== "ready" ||
        !Array.isArray(result.items) ||
        (result.nextCursor !== null && typeof result.nextCursor !== "string")
      )
        return { status: "unavailable", items: [] };
      items.push(...(result.items as Ncr[]));
      cursor = result.nextCursor ?? null;
      if (cursor !== null && (seenCursors.has(cursor) || !cursor)) return { status: "unavailable", items: [] };
      if (cursor !== null) seenCursors.add(cursor);
    } catch {
      return { status: "unavailable", items: [] };
    }
  } while (cursor !== null);

  return { status: "ready", items };
}

export function SitePeriodReport({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const projectId = search.get("projectId") ?? "";
  const contractId = search.get("contractId") ?? "";
  const copy = dashboardMessages[locale].sitePeriodReport;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [startDate, setStartDate] = useState(() => daysAgo(6, timeZone));
  const [endDate, setEndDate] = useState(() => today(timeZone));
  const [data, setData] = useState<ReportData>(emptyReportData);
  const [dataScope, setDataScope] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [detailFailures, setDetailFailures] = useState(false);
  const [detailFailureSections, setDetailFailureSections] = useState<DetailFailureSections>(noDetailFailures);
  const [mounted, setMounted] = useState(false);
  const requestRef = useRef(0);
  const validContext = UUID.test(projectId) && UUID.test(contractId);
  const base = `/api/contracts/${encodeURIComponent(contractId)}`;
  const scope = `${projectId}:${contractId}:${startDate}:${endDate}`;

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setData(emptyReportData());
    setDataScope(null);
    setDetailFailures(false);
    setDetailFailureSections(noDetailFailures);
    if (!validContext || startDate > endDate) {
      setBusy(false);
      return;
    }
    setBusy(true);
    const [reports, inspections, routingRfis, responseRfis, ncrs, drawings, meetingDetails] = await Promise.all([
      readQueue<Summary>(`${base}/daily-reports`),
      readQueue<Inspection>(`${base}/site-inspections`),
      readQueue<Rfi>(`${base}/site-rfi-routing-options`),
      readQueue<Rfi>(`${base}/site-rfi-response-options`),
      readAllNcrPages(`${base}/site-ncrs`),
      readQueue<Drawing>(`${base}/site-contractor-drawings/review-queue`),
      readQueue<MeetingHistory>(`${base}/site-meeting-minutes/history`),
    ]);
    let failedDetail = false;
    let failedReportDetail = false;
    let failedMeetingDetail = false;
    const selectedRfis = [...routingRfis.items, ...responseRfis.items].filter((item, index, items) => {
      const date = item.submittedAt.slice(0, 10);
      return (
        items.findIndex((candidate) => candidate.id === item.id) === index &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        date >= startDate &&
        date <= endDate
      );
    });
    const rfiDetails = await Promise.all(
      selectedRfis.map(async (item) => {
        try {
          const query = new URLSearchParams({ projectId });
          const response = await fetch(`${base}/site-rfis/${encodeURIComponent(item.id)}?${query.toString()}`, {
            cache: "no-store",
          });
          const result = await response.json().catch(() => null);
          const rfi = result?.rfi;
          const validAttachments = (value: unknown): value is RfiAttachment[] =>
            Array.isArray(value) &&
            value.every(
              (entry) =>
                entry &&
                typeof entry === "object" &&
                UUID.test(entry.fileVersionId ?? "") &&
                typeof entry.filename === "string" &&
                entry.filename.trim(),
            ) &&
            new Set(value.map((entry) => entry.fileVersionId)).size === value.length;
          if (
            !response.ok ||
            result?.status !== "ready" ||
            rfi?.id !== item.id ||
            rfi?.businessVersion !== item.businessVersion ||
            rfi?.scope?.projectId !== projectId ||
            rfi?.scope?.contractId !== contractId ||
            !validAttachments(rfi.questionAttachments) ||
            !validAttachments(rfi.answerAttachments)
          ) {
            failedDetail = true;
            return [item.id, { questionAttachments: [], answerAttachments: [] }] as const;
          }
          return [
            item.id,
            { questionAttachments: rfi.questionAttachments, answerAttachments: rfi.answerAttachments },
          ] as const;
        } catch {
          failedDetail = true;
          return [item.id, { questionAttachments: [], answerAttachments: [] }] as const;
        }
      }),
    );
    const evidenceByRfi = new Map(rfiDetails);
    const enrichRfis = (queue: Queue<Rfi>): Queue<Rfi> => ({
      ...queue,
      items: queue.items.map((item) => ({
        ...item,
        questionAttachments: evidenceByRfi.get(item.id)?.questionAttachments ?? [],
        answerAttachments: evidenceByRfi.get(item.id)?.answerAttachments ?? [],
      })),
    });
    const reportRoutingRfis = enrichRfis(routingRfis);
    const reportResponseRfis = enrichRfis(responseRfis);
    let inspectionItems = inspections.items;
    if (inspections.status === "ready") {
      const selectedInspections = inspections.items.filter((item) =>
        [item.submitted_at, item.due_at].some((value) => {
          const date = typeof value === "string" ? value.slice(0, 10) : "";
          return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= startDate && date <= endDate;
        }),
      );
      const inspectionDetails = await Promise.all(
        selectedInspections.map(async (item) => {
          try {
            const query = new URLSearchParams({ projectId });
            const response = await fetch(
              `${base}/site-inspections/${encodeURIComponent(item.id)}?${query.toString()}`,
              { cache: "no-store" },
            );
            const result = await response.json().catch(() => null);
            const evidenceFileVersionIds = result?.inspection?.evidenceFileVersionIds;
            if (
              !response.ok ||
              result?.status !== "ready" ||
              result.inspection?.ref?.recordId !== item.id ||
              !Array.isArray(evidenceFileVersionIds) ||
              evidenceFileVersionIds.some((id: unknown) => typeof id !== "string" || !UUID.test(id)) ||
              new Set(evidenceFileVersionIds).size !== evidenceFileVersionIds.length
            ) {
              failedDetail = true;
              return [item.id, []] as const;
            }
            return [item.id, evidenceFileVersionIds] as const;
          } catch {
            failedDetail = true;
            return [item.id, []] as const;
          }
        }),
      );
      const evidenceByInspection = new Map<string, string[]>();
      for (const [inspectionId, evidenceFileVersionIds] of inspectionDetails)
        evidenceByInspection.set(inspectionId, [...evidenceFileVersionIds]);
      inspectionItems = inspections.items.map((item) => ({
        ...item,
        evidenceFileVersionIds: evidenceByInspection.get(item.id) ?? [],
      }));
    }
    let meetings: Queue<Meeting> = { ...meetingDetails, items: [] };
    if (meetingDetails.status === "ready") {
      const detailedMeetings = await Promise.all(
        meetingDetails.items.map(async (summary) => {
          const fallback: Meeting = createSiteMeetingFallback(summary);
          try {
            const response = await fetch(`${base}/site-meeting-minutes/${encodeURIComponent(summary.ref.recordId)}`, {
              cache: "no-store",
            });
            const result = await response.json().catch(() => null);
            const item = result?.item;
            if (
              !response.ok ||
              result?.status !== "ready" ||
              item?.ref?.recordId !== summary.ref.recordId ||
              item?.ref?.businessVersion !== summary.ref.businessVersion ||
              item?.contractId !== contractId ||
              item?.meetingDate !== summary.meetingDate ||
              item?.meetingType !== summary.meetingType ||
              !Array.isArray(item.actions)
            ) {
              failedDetail = true;
              failedMeetingDetail = true;
              return fallback;
            }
            const actionIds = new Set<string>();
            const actions: Action[] = [];
            for (const action of item.actions) {
              const evidence = action?.completionEvidenceFileVersionIds;
              const ref = action?.ref;
              const validDate =
                typeof action?.dueDate === "string" &&
                /^\d{4}-\d{2}-\d{2}$/.test(action.dueDate) &&
                Number.isFinite(Date.parse(`${action.dueDate}T00:00:00Z`)) &&
                new Date(`${action.dueDate}T00:00:00Z`).toISOString().slice(0, 10) === action.dueDate;
              const validCompletedAt =
                action?.completedAt === null ||
                (typeof action?.completedAt === "string" &&
                  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(action.completedAt) &&
                  Number.isFinite(Date.parse(action.completedAt)));
              if (
                ref?.recordType !== "site-meeting-action" ||
                !UUID.test(ref.recordId ?? "") ||
                !Number.isSafeInteger(ref.businessVersion) ||
                ref.businessVersion < 1 ||
                actionIds.has(ref.recordId) ||
                typeof action?.title !== "string" ||
                !action.title.trim() ||
                !validDate ||
                !["open", "completed"].includes(action.state) ||
                !Array.isArray(evidence) ||
                evidence.some((id: unknown) => typeof id !== "string" || !UUID.test(id)) ||
                new Set(evidence).size !== evidence.length ||
                !validCompletedAt ||
                (action.state === "open" && (action.completedAt !== null || evidence.length !== 0)) ||
                (action.state === "completed" && (action.completedAt === null || evidence.length === 0))
              ) {
                failedDetail = true;
                failedMeetingDetail = true;
                return fallback;
              }
              actionIds.add(ref.recordId);
              actions.push({
                ref: { recordId: ref.recordId, businessVersion: ref.businessVersion },
                title: action.title,
                state: action.state,
                dueDate: action.dueDate,
                completionEvidenceFileVersionIds: [...evidence],
                completedAt: action.completedAt,
              });
            }
            return { ...fallback, actions };
          } catch {
            failedDetail = true;
            failedMeetingDetail = true;
            return fallback;
          }
        }),
      );
      meetings = { status: "ready", items: detailedMeetings };
    }
    const reportItems: ReportSummary[] = [];
    if (reports.status === "ready") {
      const selected = reports.items.filter((item) => item.reportDate >= startDate && item.reportDate <= endDate);
      const details = await Promise.all(
        selected.map(async (item) => {
          try {
            const query = new URLSearchParams({ projectId });
            const response = await fetch(
              `${base}/daily-reports/${encodeURIComponent(item.ref.recordId)}?${query.toString()}`,
              { cache: "no-store" },
            );
            const result = await response.json().catch(() => null);
            if (!response.ok || result?.status !== "ready" || !result.report?.content) {
              failedDetail = true;
              failedReportDetail = true;
              return { ...item, detail: null };
            }
            return { ...item, detail: result.report as ReportDetail };
          } catch {
            failedDetail = true;
            failedReportDetail = true;
            return { ...item, detail: null };
          }
        }),
      );
      reportItems.push(...details);
    }
    if (requestId !== requestRef.current) return;
    setData({
      reports: reports.status === "ready" ? { status: "ready", items: reportItems } : { ...reports, items: [] },
      inspections: { ...inspections, items: inspectionItems },
      routingRfis: reportRoutingRfis,
      responseRfis: reportResponseRfis,
      ncrs,
      drawings,
      meetingDetails: meetings,
    });
    setDataScope(scope);
    setDetailFailures(failedDetail);
    setDetailFailureSections({ reportDetails: failedReportDetail, meetingDetails: failedMeetingDetail });
    setBusy(false);
  }, [base, contractId, endDate, projectId, scope, startDate, validContext]);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    setStartDate(daysAgo(6, timeZone));
    setEndDate(today(timeZone));
  }, [timeZone]);
  useEffect(() => {
    void load();
    return () => {
      requestRef.current += 1;
    };
  }, [load]);

  const currentData = dataScope === scope ? data : emptyReportData();
  const report = useMemo(
    () =>
      deriveSitePeriodReport(
        currentData,
        startDate,
        endDate,
        dataScope === scope ? detailFailureSections : noDetailFailures,
      ) as PeriodReport,
    [currentData, dataScope, detailFailureSections, endDate, scope, startDate],
  );
  const context = `projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}`;
  const formatDate = (value: string) => formatSiteReportDate(value, locale, timeZone);
  const status = Object.values(currentData).some((queue) => queue.status === "loading");
  const hasPartial =
    detailFailures ||
    Object.values(currentData).some((queue) => queue.status !== "ready" && queue.status !== "inaccessible");
  const printPaper = (
    <ReportPaper
      copy={copy}
      previewCopy={previewCopy}
      locale={locale}
      report={report}
      projectId={projectId}
      contractId={contractId}
      context={context}
      formatDate={formatDate}
    />
  );

  if (!validContext) {
    return (
      <Card dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.selectContract}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <PageFrame locale={locale}>
      <div data-site-print-hide>
        <PageHeader
          locale={locale}
          title={copy.title}
          description={copy.description}
          breadcrumb={[
            { label: dashboardMessages[locale].siteCommandCenter.title, href: `/dashboard/site?${context}` },
            { label: copy.title },
          ]}
          meta={
            <span className="text-muted-foreground text-xs">
              {copy.contract.replace("{id}", contractId.slice(0, 8))}
            </span>
          }
        />
      </div>
      <Card data-site-print-hide>
        <CardContent className="flex flex-wrap items-end gap-4 pt-6">
          <Label>
            {copy.startDate}
            <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </Label>
          <Label>
            {copy.endDate}
            <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </Label>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setStartDate(today(timeZone));
              setEndDate(today(timeZone));
            }}
          >
            {copy.today}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setStartDate(daysAgo(6, timeZone));
              setEndDate(today(timeZone));
            }}
          >
            {copy.lastSevenDays}
          </Button>
          <Button type="button" onClick={() => void load()} disabled={busy || startDate > endDate}>
            {copy.refresh}
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()} disabled={busy || report.invalidRange}>
            {copy.print}
          </Button>
        </CardContent>
      </Card>
      {report.invalidRange ? (
        <p role="alert" className="text-destructive text-sm">
          {copy.invalidRange}
        </p>
      ) : null}
      {status || busy ? (
        <p role="status" className="text-muted-foreground text-sm">
          {copy.loading}
        </p>
      ) : null}
      {!status && hasPartial ? (
        <p role="status" className="text-muted-foreground text-sm">
          {copy.partial}
        </p>
      ) : null}
      <div className="bg-card rounded-xl border p-4 shadow-sm md:p-6">{printPaper}</div>
      {mounted ? createPortal(<div data-site-print-root>{printPaper}</div>, document.body) : null}
    </PageFrame>
  );
}

function ReportPaper({
  copy,
  previewCopy,
  locale,
  report,
  projectId,
  contractId,
  context,
  formatDate,
}: {
  copy: (typeof dashboardMessages)[DashboardLocale]["sitePeriodReport"];
  previewCopy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  locale: DashboardLocale;
  report: PeriodReport;
  projectId: string;
  contractId: string;
  context: string;
  formatDate: (value: string) => string;
}) {
  const canOpenInspections = useCanOpenSiteInspections();
  const sourceUnavailable = (...sources: string[]) =>
    sources.some((source) => report.unavailableSections.includes(source));
  // A section whose sources this person may not read at all is left out (show only what the viewer can use).
  const refused = (...sources: string[]) => sources.every((source) => report.refusedSections.includes(source));
  const issuesIncomplete =
    sourceUnavailable("reports", "routingRfis", "responseRfis", "ncrs") || report.incompleteSections.includes("issues");
  const section = (title: string, children: React.ReactNode, empty = false, incomplete = false, hidden = false) =>
    hidden ? null : (
      <section className="border-t py-4">
        <h2 className="mb-2 text-lg font-semibold">{title}</h2>
        {incomplete ? (
          <p role="status" className="text-muted-foreground text-sm">
            {copy.sourcesIncomplete}
          </p>
        ) : null}
        {empty ? incomplete ? null : <p className="text-muted-foreground text-sm">{copy.noRecords}</p> : children}
      </section>
    );
  const reportTitle = report.invalidRange
    ? copy.invalidRange
    : `${copy.title} · ${formatDate(report.startDate ?? "")} – ${formatDate(report.endDate ?? "")}`;
  const ncrCopy = dashboardMessages[locale].siteNcrWorkflow;

  return (
    <article data-print-paper lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="text-foreground space-y-3">
      <header className="flex flex-col gap-1 pb-3">
        <p className="text-muted-foreground text-xs">
          {copy.project.replace("{id}", projectId.slice(0, 8))} ·{" "}
          {copy.contract.replace("{id}", contractId.slice(0, 8))}
        </p>
        <h1 className="font-semibold text-2xl tracking-tight">{reportTitle}</h1>
        <p className="text-muted-foreground text-xs">
          {copy.created.replace("{date}", formatDate(new Date().toISOString()))}
        </p>
      </header>
      {section(
        copy.progress,
        <div className="space-y-4">
          {report.progressReports.map((item) => (
            <div className="rounded-md border p-3" key={item.ref.recordId}>
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-semibold">{formatDate(item.reportDate)}</h3>
                <span className="text-muted-foreground text-xs">
                  {copy.issued.replace("{date}", formatDate(item.submittedAt))} · v{item.ref.businessVersion}
                </span>
              </div>
              {item.content ? (
                <>
                  <p className="mt-2 font-medium">{copy.completedActivities}</p>
                  <List values={list(item.content.completedActivities)} empty={copy.noRecords} />
                  <p className="mt-2 font-medium">{copy.issues}</p>
                  <List values={[...list(item.content.issues), ...list(item.content.delays)]} empty={copy.noRecords} />
                </>
              ) : (
                <p role="status" className="text-muted-foreground mt-2 text-sm">
                  {copy.detailUnavailable}
                </p>
              )}
              {list(item.content?.photoFileVersionIds).map((fileVersionId) => (
                <div key={fileVersionId} className="mt-2">
                  <SiteEvidencePreview
                    closeLabel={previewCopy.closePreview}
                    downloadLabel={previewCopy.openOrDownloadFile}
                    failedLabel={previewCopy.previewFailed}
                    href={`/api/contracts/${encodeURIComponent(contractId)}/daily-reports/${encodeURIComponent(item.ref.recordId)}/photos/${encodeURIComponent(fileVersionId)}`}
                    label={`${copy.evidence} · ${fileVersionId.slice(0, 8)}`}
                    loadingLabel={previewCopy.previewLoading}
                    previewLabel={previewCopy.previewFile}
                    unsupportedLabel={previewCopy.previewUnsupported}
                  />
                </div>
              ))}
              <div className="mt-2 print:hidden">
                <SiteVoiceNotesPlayer
                  contractId={contractId}
                  recordType="daily-report"
                  recordId={item.ref.recordId}
                  locale={locale}
                />
              </div>
              <Link
                className="mt-2 inline-block text-sm underline"
                href={`/dashboard/site?${context}#site-daily-progress-report`}
              >
                {copy.openWorkflow}
              </Link>
              <Link
                className="mt-2 ms-4 inline-block text-sm underline print:hidden"
                href={`/dashboard/site/daily-reports/${encodeURIComponent(item.ref.recordId)}/print?${new URLSearchParams({ projectId, contractId }).toString()}`}
              >
                {dailyReportSheetCopy[locale].print}
              </Link>
            </div>
          ))}
        </div>,
        report.progressReports.length === 0,
        sourceUnavailable("reports") || report.incompleteSections.includes("progressReports"),
        refused("reports"),
      )}
      {section(
        copy.issues,
        <div className="space-y-3">
          {report.issues.length > 0 ? <List values={report.issues} empty={copy.noRecords} /> : null}
          {report.ncrs.length > 0 ? (
            <div className="space-y-2">
              <h3 className="font-medium">{copy.ncrs}</h3>
              {report.ncrs.map((item) => (
                <div className="rounded-md border p-3" key={item.ref.recordId}>
                  <RecordLine
                    title={item.description}
                    detail={`${dashboardMessages[locale].siteNcrWorkflow.history.states[item.state]} · ${copy.issued.replace("{date}", formatDate(item.issuedAt))} · ${copy.due.replace("{date}", formatDate(item.deadlineAt))}`}
                    href={`/dashboard/site?${context}#site-ncr-${encodeURIComponent(item.ref.recordId)}`}
                    label={copy.openWorkflow}
                  />
                  <p className="mt-2 text-sm">
                    {ncrCopy.raise.severity}: <bdi dir="auto">{item.severity}</bdi>
                    <span className="mx-2">·</span>
                    {ncrCopy.raise.discipline}:{" "}
                    <bdi dir="auto">
                      {ncrCopy.raise.disciplines[item.discipline as keyof typeof ncrCopy.raise.disciplines] ??
                        item.discipline}
                    </bdi>
                    <span className="mx-2">·</span>
                    {ncrCopy.raise.location}: <bdi dir="auto">{item.location}</bdi>
                  </p>
                  <p className="mt-1 text-sm" dir="auto">
                    {ncrCopy.history.requiredAction.replace("{action}", "")}
                    <bdi dir="auto">{item.correctiveAction}</bdi>
                  </p>
                  {(Array.isArray(item.evidence) ? item.evidence : []).map((entry, index) => (
                    <div className="mt-2" key={`${entry.kind}:${entry.fileVersionId}`}>
                      <SiteEvidencePreview
                        closeLabel={previewCopy.closePreview}
                        downloadLabel={previewCopy.openOrDownloadFile}
                        failedLabel={previewCopy.previewFailed}
                        href={`/api/contracts/${encodeURIComponent(contractId)}/site-ncrs/${encodeURIComponent(item.ref.recordId)}/evidence/${entry.kind}/${encodeURIComponent(entry.fileVersionId)}`}
                        label={`${copy.evidence} · ${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1)}`}
                        loadingLabel={previewCopy.previewLoading}
                        previewLabel={previewCopy.previewFile}
                        unsupportedLabel={previewCopy.previewUnsupported}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
          {report.issues.length === 0 && report.ncrs.length === 0 && !issuesIncomplete ? (
            <p className="text-muted-foreground text-sm">{copy.noRecords}</p>
          ) : null}
        </div>,
        report.issues.length === 0 && report.ncrs.length === 0,
        issuesIncomplete,
        refused("reports", "routingRfis", "responseRfis", "ncrs"),
      )}
      {section(
        copy.inspections,
        <div className="space-y-2">
          {report.inspections.map((item) => (
            <div key={item.id} className="space-y-2">
              <RecordLine
                title={item.activity}
                detail={`${copy.submitted.replace("{date}", formatDate(item.submitted_at))}${item.due_at ? ` · ${copy.due.replace("{date}", formatDate(item.due_at))}` : ""}`}
                href={
                  canOpenInspections ? `/dashboard/site/inspections/${encodeURIComponent(item.id)}?${context}` : null
                }
                label={copy.openWorkflow}
              />
              {item.evidenceFileVersionIds.length ? (
                <div className="flex flex-wrap gap-2 ps-2">
                  {item.evidenceFileVersionIds.map((fileVersionId, index) => (
                    <SiteEvidencePreview
                      key={fileVersionId}
                      closeLabel={previewCopy.closePreview}
                      downloadLabel={previewCopy.openOrDownloadFile}
                      failedLabel={previewCopy.previewFailed}
                      href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(item.id)}/evidence/${encodeURIComponent(fileVersionId)}`}
                      label={`${copy.evidence} · ${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1)}`}
                      loadingLabel={previewCopy.previewLoading}
                      previewLabel={previewCopy.previewFile}
                      unsupportedLabel={previewCopy.previewUnsupported}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>,
        report.inspections.length === 0,
        sourceUnavailable("inspections"),
        refused("inspections"),
      )}
      {section(
        copy.actions,
        <div className="space-y-2">
          {report.actions.map((item) => (
            <div key={item.ref.recordId} className="space-y-2">
              <RecordLine
                title={item.title}
                detail={`${item.meeting.meetingType} · ${copy.due.replace("{date}", formatDate(item.dueDate))} · ${copy.actionStates[item.state]}${item.completedAt ? ` · ${copy.actionCompleted.replace("{date}", formatDate(item.completedAt))}` : ""}`}
                href={`/dashboard/site?${context}&meetingMinutesId=${encodeURIComponent(item.meeting.ref.recordId)}#site-meeting-minutes`}
                label={copy.openWorkflow}
              />
              {item.completionEvidenceFileVersionIds.map((fileVersionId, index) => (
                <SiteEvidencePreview
                  key={fileVersionId}
                  closeLabel={previewCopy.closePreview}
                  downloadLabel={previewCopy.openOrDownloadFile}
                  failedLabel={previewCopy.previewFailed}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-meeting-minutes/${encodeURIComponent(item.meeting.ref.recordId)}/actions/${encodeURIComponent(item.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                  label={`${copy.evidence} · ${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1)}`}
                  loadingLabel={previewCopy.previewLoading}
                  previewLabel={previewCopy.previewFile}
                  unsupportedLabel={previewCopy.previewUnsupported}
                />
              ))}
            </div>
          ))}
        </div>,
        report.actions.length === 0,
        sourceUnavailable("meetingDetails") || report.incompleteSections.includes("actions"),
        refused("meetingDetails"),
      )}
      {section(
        copy.drawings,
        <div className="space-y-2">
          {report.drawings.map((item) => (
            <div className="space-y-2 rounded-md border p-3" key={item.ref.recordId}>
              <RecordLine
                title={`${item.drawingNumber} · ${item.title}`}
                detail={`${item.discipline} · ${formatDate(item.submittedAt)}`}
                href={`/dashboard/site?${context}#site-drawing-${encodeURIComponent(item.ref.recordId)}`}
                label={copy.openWorkflow}
              />
              <SiteEvidencePreview
                closeLabel={previewCopy.closePreview}
                downloadLabel={previewCopy.openOrDownloadFile}
                failedLabel={previewCopy.previewFailed}
                href={`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawings/${encodeURIComponent(item.ref.recordId)}/source/${encodeURIComponent(item.sourceFileVersionId)}/content`}
                label={`${item.drawingNumber} · ${item.title}`}
                loadingLabel={previewCopy.previewLoading}
                previewLabel={previewCopy.previewFile}
                unsupportedLabel={previewCopy.previewUnsupported}
              />
            </div>
          ))}
        </div>,
        report.drawings.length === 0,
        sourceUnavailable("drawings"),
        refused("drawings"),
      )}
      {section(
        copy.rfis,
        <div className="space-y-2">
          {report.rfis.map((item) => (
            <div key={item.id} className="space-y-2">
              <RecordLine
                title={item.subject}
                detail={copy.submitted.replace("{date}", formatDate(item.submittedAt))}
                href={`/dashboard/site?${context}#site-rfi-${item.queue}-${encodeURIComponent(item.id)}`}
                label={copy.openWorkflow}
              />
              {[
                ...item.questionAttachments.map((attachment) => ({ ...attachment, kind: "question" as const })),
                ...item.answerAttachments.map((attachment) => ({ ...attachment, kind: "answer" as const })),
              ].map((attachment) => (
                <SiteEvidencePreview
                  key={`${attachment.kind}:${attachment.fileVersionId}`}
                  closeLabel={previewCopy.closePreview}
                  downloadLabel={previewCopy.openOrDownloadFile}
                  failedLabel={previewCopy.previewFailed}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-rfis/${encodeURIComponent(item.id)}/attachments/${attachment.kind}/${encodeURIComponent(attachment.fileVersionId)}`}
                  label={`${copy[attachment.kind === "question" ? "questionEvidence" : "answerEvidence"]} · ${attachment.filename}`}
                  loadingLabel={previewCopy.previewLoading}
                  previewLabel={previewCopy.previewFile}
                  unsupportedLabel={previewCopy.previewUnsupported}
                />
              ))}
            </div>
          ))}
        </div>,
        report.rfis.length === 0,
        sourceUnavailable("routingRfis", "responseRfis"),
        refused("routingRfis", "responseRfis"),
      )}
      <p className="text-muted-foreground border-t pt-3 text-xs">
        {copy.project.replace("{id}", projectId)} · {copy.contract.replace("{id}", contractId)}
      </p>
    </article>
  );
}

function List({ values, empty }: { values: string[]; empty: string }) {
  const seen = new Map<string, number>();
  return values.length ? (
    <ul className="list-disc ps-5 text-sm">
      {values.map((value) => {
        const occurrence = seen.get(value) ?? 0;
        seen.set(value, occurrence + 1);
        return (
          <li key={`${value}-${occurrence}`} dir="auto">
            {value}
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="text-muted-foreground text-sm">{empty}</p>
  );
}

/** With no `href` (a record this person cannot open) the line has no link. */
function RecordLine({
  title,
  detail,
  href,
  label,
}: {
  title: string;
  detail: string;
  href: string | null;
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm">
      <span className="font-medium" dir="auto">
        {title}
      </span>
      <span className="text-muted-foreground" dir="auto">
        {detail}
      </span>
      {href === null ? null : (
        <Link className="underline" href={href}>
          {label}
        </Link>
      )}
    </div>
  );
}

function list(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}
