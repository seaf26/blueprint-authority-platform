"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { SiteEvidencePreview } from "../site-evidence-preview";
import { deriveSitePeriodReport } from "../site-period-report-model.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Queue<T> = { status: "loading" | "ready" | "inaccessible" | "unavailable"; items: T[] };
type Summary = { ref: { recordId: string; businessVersion: number }; reportDate: string; submittedAt: string };
type ReportDetail = { content: Record<string, unknown> };
type ReportSummary = Summary & { detail: ReportDetail | null };
type ProgressReport = ReportSummary & { content: Record<string, unknown> | null };
type Meeting = { ref: { recordId: string }; meetingDate: string; meetingType: string; openActions: Action[] };
type Action = { ref: { recordId: string }; title: string; state: string; dueDate: string };
type Inspection = { id: string; activity: string; state: string; submitted_at: string; due_at: string | null };
type Rfi = { id: string; subject: string; submittedAt: string };
type ReportRfi = Rfi & { queue: "routing" | "response" };
type Ncr = { ref: { recordId: string }; description: string; issuedAt: string; deadlineAt: string; state: string };
type Drawing = {
  ref: { recordId: string };
  drawingNumber: string;
  title: string;
  discipline: string;
  submittedAt: string;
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
  rfis: ReportRfi[];
  unavailableSections: string[];
};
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
const today = () => new Date().toLocaleDateString("en-CA");
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toLocaleDateString("en-CA");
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

export function SitePeriodReport({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const projectId = search.get("projectId") ?? "";
  const contractId = search.get("contractId") ?? "";
  const copy = dashboardMessages[locale].sitePeriodReport;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [startDate, setStartDate] = useState(daysAgo(6));
  const [endDate, setEndDate] = useState(today());
  const [data, setData] = useState<ReportData>(emptyReportData);
  const [dataScope, setDataScope] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [detailFailures, setDetailFailures] = useState(false);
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
      readQueue<Ncr>(`${base}/site-ncrs`),
      readQueue<Drawing>(`${base}/site-contractor-drawings/review-queue`),
      readQueue<Meeting>(`${base}/site-meeting-minutes/history`),
    ]);
    let failedDetail = false;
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
              return { ...item, detail: null };
            }
            return { ...item, detail: result.report as ReportDetail };
          } catch {
            failedDetail = true;
            return { ...item, detail: null };
          }
        }),
      );
      reportItems.push(...details);
    }
    if (requestId !== requestRef.current) return;
    setData({
      reports: reports.status === "ready" ? { status: "ready", items: reportItems } : { ...reports, items: [] },
      inspections,
      routingRfis,
      responseRfis,
      ncrs,
      drawings,
      meetingDetails,
    });
    setDataScope(scope);
    setDetailFailures(failedDetail);
    setBusy(false);
  }, [base, endDate, projectId, scope, startDate, validContext]);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    void load();
    return () => {
      requestRef.current += 1;
    };
  }, [load]);

  const currentData = dataScope === scope ? data : emptyReportData();
  const report = useMemo(
    () => deriveSitePeriodReport(currentData, startDate, endDate) as PeriodReport,
    [currentData, endDate, startDate],
  );
  const context = `projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}`;
  const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium" }).format(date);
  };
  const status = Object.values(currentData).some((queue) => queue.status === "loading");
  const hasPartial = detailFailures || Object.values(currentData).some((queue) => queue.status !== "ready");
  const printPaper = (
    <ReportPaper
      copy={copy}
      previewCopy={previewCopy}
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
    <main dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div data-site-print-hide className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{copy.description}</p>
          <p className="text-muted-foreground mt-1 text-xs">{copy.contract.replace("{id}", contractId.slice(0, 8))}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/site?${context}`}>{dashboardMessages[locale].siteCommandCenter.title}</Link>
        </Button>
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
              setStartDate(today());
              setEndDate(today());
            }}
          >
            {copy.today}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setStartDate(daysAgo(6));
              setEndDate(today());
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
    </main>
  );
}

function ReportPaper({
  copy,
  previewCopy,
  report,
  projectId,
  contractId,
  context,
  formatDate,
}: {
  copy: (typeof dashboardMessages)[DashboardLocale]["sitePeriodReport"];
  previewCopy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  report: PeriodReport;
  projectId: string;
  contractId: string;
  context: string;
  formatDate: (value: string) => string;
}) {
  const section = (title: string, children: React.ReactNode, empty = false) => (
    <section className="border-t py-4">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {empty ? <p className="text-muted-foreground text-sm">{copy.noRecords}</p> : children}
    </section>
  );
  const reportTitle = report.invalidRange
    ? copy.invalidRange
    : `${copy.title} · ${formatDate(report.startDate ?? "")} – ${formatDate(report.endDate ?? "")}`;

  return (
    <article data-print-paper className="text-foreground space-y-3">
      <header className="flex flex-col gap-1 pb-3">
        <p className="text-muted-foreground text-xs">
          {copy.project.replace("{id}", projectId.slice(0, 8))} ·{" "}
          {copy.contract.replace("{id}", contractId.slice(0, 8))}
        </p>
        <h1 className="text-2xl font-bold">{reportTitle}</h1>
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
              <p className="mt-2 font-medium">{copy.completedActivities}</p>
              <List values={list(item.content?.completedActivities)} empty={copy.noRecords} />
              <p className="mt-2 font-medium">{copy.issues}</p>
              <List values={[...list(item.content?.issues), ...list(item.content?.delays)]} empty={copy.noRecords} />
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
              <Link
                className="mt-2 inline-block text-sm underline"
                href={`/dashboard/site?${context}#site-daily-progress-report`}
              >
                {copy.openWorkflow}
              </Link>
            </div>
          ))}
        </div>,
        report.progressReports.length === 0,
      )}
      {section(copy.issues, <List values={report.issues} empty={copy.noRecords} />, report.issues.length === 0)}
      {section(
        copy.inspections,
        <div className="space-y-2">
          {report.inspections.map((item) => (
            <RecordLine
              key={item.id}
              title={item.activity}
              detail={`${copy.submitted.replace("{date}", formatDate(item.submitted_at))}${item.due_at ? ` · ${copy.due.replace("{date}", formatDate(item.due_at))}` : ""}`}
              href={`/dashboard/site/inspections/${encodeURIComponent(item.id)}?${context}`}
              label={copy.openWorkflow}
            />
          ))}
        </div>,
        report.inspections.length === 0,
      )}
      {section(
        copy.actions,
        <div className="space-y-2">
          {report.actions.map((item) => (
            <RecordLine
              key={item.ref.recordId}
              title={item.title}
              detail={`${item.meeting.meetingType} · ${copy.due.replace("{date}", formatDate(item.dueDate))}`}
              href={`/dashboard/site?${context}&meetingMinutesId=${encodeURIComponent(item.meeting.ref.recordId)}#site-meeting-minutes`}
              label={copy.openWorkflow}
            />
          ))}
        </div>,
        report.actions.length === 0,
      )}
      {section(
        copy.drawings,
        <div className="space-y-2">
          {report.drawings.map((item) => (
            <RecordLine
              key={item.ref.recordId}
              title={`${item.drawingNumber} · ${item.title}`}
              detail={item.discipline}
              href={`/dashboard/site?${context}#site-drawing-${encodeURIComponent(item.ref.recordId)}`}
              label={copy.openWorkflow}
            />
          ))}
        </div>,
        report.drawings.length === 0,
      )}
      {section(
        copy.rfis,
        <div className="space-y-2">
          {report.rfis.map((item) => (
            <RecordLine
              key={item.id}
              title={item.subject}
              detail={copy.submitted.replace("{date}", formatDate(item.submittedAt))}
              href={`/dashboard/site?${context}#site-rfi-${item.queue}-${encodeURIComponent(item.id)}`}
              label={copy.openWorkflow}
            />
          ))}
        </div>,
        report.rfis.length === 0,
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
        return <li key={`${value}-${occurrence}`}>{value}</li>;
      })}
    </ul>
  ) : (
    <p className="text-muted-foreground text-sm">{empty}</p>
  );
}

function RecordLine({ title, detail, href, label }: { title: string; detail: string; href: string; label: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm">
      <span className="font-medium">{title}</span>
      <span className="text-muted-foreground">{detail}</span>
      <Link className="underline" href={href}>
        {label}
      </Link>
    </div>
  );
}

function list(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}
