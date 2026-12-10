"use client";

import { ShortRef } from "@/components/short-ref";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import Link from "next/link";

import { useCanOpenSiteInspections } from "@/app/(main)/dashboard/_components/viewer-access";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { hasValidSiteQualitySeverityLabelLength } from "@/lib/site-quality-label-length.mjs";

type Ref = { recordType: string; recordId: string; businessVersion: number };
type Inspection = {
  ref: Ref;
  contractId: string;
  contractorCompanyId: string;
  state: string;
  grade: "A" | "B" | "C" | "D" | null;
  gradeDecisionRef: Ref | null;
  submittedAt: string;
  deadlineAt: string | null;
  respondedAt: string | null;
  slaOutcome: "on-time" | "overdue" | "pending" | "unconfigured";
};
type Ncr = { ref: Ref; contractId: string; severity: string | null; source: "manual" | "grade-d"; linkedInspectionId: string | null; issuedAt: string };
type Alert = { code: "grade-d" | "consultant-sla-overdue-ratio" | "critical-ncr-count"; sourceRefs: Ref[]; overdueCount?: number; inspectionCount?: number; thresholdPercent?: number; openCount?: number; alertAboveCount?: number };
type Report = {
  projectId: string;
  period: { from: string; to: string; timeZone: string };
  counts: { open: number; graded: number; gradeA: number; gradeB: number; gradeC: number; gradeD: number };
  consultantSla: { configured: number; onTime: number; overdue: number; pending: number; unconfigured: number };
  openNcrsBySeverity: Record<string, number>;
  alertRule: { businessVersion: number; criticalSeverityLabels: string[] | null; alertAboveCount: number | null; canManage: boolean };
  alerts: Alert[];
  inspections: Inspection[];
  openNcrs: Ncr[];
};
type LoadState = "idle" | "loading" | "ready" | "inaccessible" | "unavailable" | "invalid";
type QualitySummary = { key: string; label: string; count: number; records: Inspection[] };

const isoDate = (date: Date, timeZone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

export function ProjectSiteQualityWorkspace({ projectId, locale, timeZone, reportPeriod }: {
  projectId: string;
  locale: DashboardLocale;
  timeZone: string;
  reportPeriod: { from: string; to: string } | null;
}) {
  const canOpenInspections = useCanOpenSiteInspections();
  const copy = dashboardMessages[locale].siteCommandCenter.qualityDashboard;
  const fallbackPeriod = useMemo(() => {
    const end = new Date();
    const localEnd = isoDate(end, timeZone);
    const start = new Date(`${localEnd}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 29);
    return { from: isoDate(start, "UTC"), to: localEnd };
  }, [timeZone]);
  const initialPeriod = reportPeriod ?? fallbackPeriod;
  const [from, setFrom] = useState(initialPeriod.from);
  const [to, setTo] = useState(initialPeriod.to);
  const [report, setReport] = useState<Report | null>(null);
  const [state, setState] = useState<LoadState>("idle");
  const [severityLabels, setSeverityLabels] = useState<string[]>([]);
  const [severityDraft, setSeverityDraft] = useState("");
  const [alertAboveCount, setAlertAboveCount] = useState("");
  const [rulePending, setRulePending] = useState(false);
  const [ruleMessage, setRuleMessage] = useState<string | null>(null);

  const load = useCallback(async (fromDate: string, toDate: string) => {
    setState("loading");
    setReport(null);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site/quality-dashboard?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`, { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (response.status === 401) { setState("inaccessible"); return; }
      if (response.status === 403 || response.status === 404) { setState("inaccessible"); return; }
      if (response.status === 422) { setState("invalid"); return; }
      if (!response.ok || result?.status !== "ready" || result.data?.projectId !== projectId) { setState("unavailable"); return; }
      setReport(result.data as Report);
      setSeverityLabels(result.data.alertRule.criticalSeverityLabels ?? []);
      setAlertAboveCount(result.data.alertRule.alertAboveCount == null ? "" : String(result.data.alertRule.alertAboveCount));
      setState("ready");
    } catch {
      setState("unavailable");
    }
  }, [projectId]);

  useEffect(() => { void load(initialPeriod.from, initialPeriod.to); }, [initialPeriod, load]);
  useEffect(() => {
    if (!report || !window.location.hash) return;
    let id: string;
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    if (!target) return;
    target.closest("details")?.setAttribute("open", "");
    target.scrollIntoView({ block: "start" });
  }, [report]);
  const formatDate = (value: string | null) => value ? formatProjectDateTime(value, locale, timeZone) : copy.slaUnconfigured;
  const formatOpenNcrAge = (value: string) => {
    const issuedAt = new Date(value).getTime();
    const elapsedSeconds = (Date.now() - issuedAt) / 1000;
    if (!Number.isFinite(issuedAt) || elapsedSeconds < 0) return null;

    const unit = elapsedSeconds < 60 ? "second" : elapsedSeconds < 3600 ? "minute" : elapsedSeconds < 86400 ? "hour" : "day";
    const divisor = unit === "second" ? 1 : unit === "minute" ? 60 : unit === "hour" ? 3600 : 86400;
    const amount = unit === "second" ? Math.floor(elapsedSeconds) : Math.floor(elapsedSeconds / divisor);
    const age = new Intl.RelativeTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { numeric: "auto" }).format(-amount, unit);
    return <> · <span className="sr-only">{copy.issued}: {formatDate(value)}. </span><time dateTime={value}>{age}</time></>;
  };
  const number = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { maximumFractionDigits: 0 }).format(value);
  const statusLabel = (value: Inspection["slaOutcome"]) => ({
    "on-time": copy.slaOnTime, overdue: copy.slaOverdueStatus, pending: copy.slaPending, unconfigured: copy.slaUnconfigured,
  })[value];
  const qualitySummaries: QualitySummary[] = report ? [
    { key: "open", label: copy.open, count: report.counts.open, records: report.inspections.filter((item) => item.state === "open") },
    { key: "graded", label: copy.graded, count: report.counts.graded, records: report.inspections.filter((item) => item.grade !== null) },
    { key: "consultant-sla-overdue", label: copy.overdue, count: report.consultantSla.overdue, records: report.inspections.filter((item) => item.slaOutcome === "overdue") },
    { key: "grade-d", label: copy.gradeD, count: report.counts.gradeD, records: report.inspections.filter((item) => item.grade === "D") },
    { key: "grade-a", label: copy.gradeA, count: report.counts.gradeA, records: report.inspections.filter((item) => item.grade === "A") },
    { key: "grade-b", label: copy.gradeB, count: report.counts.gradeB, records: report.inspections.filter((item) => item.grade === "B") },
    { key: "grade-c", label: copy.gradeC, count: report.counts.gradeC, records: report.inspections.filter((item) => item.grade === "C") },
  ] : [];
  const slaSummaries: QualitySummary[] = report ? [
    { key: "sla-configured", label: copy.configured, count: report.consultantSla.configured, records: report.inspections.filter((item) => item.slaOutcome !== "unconfigured") },
    { key: "sla-on-time", label: copy.onTime, count: report.consultantSla.onTime, records: report.inspections.filter((item) => item.slaOutcome === "on-time") },
    { key: "sla-overdue", label: copy.slaOverdue, count: report.consultantSla.overdue, records: report.inspections.filter((item) => item.slaOutcome === "overdue") },
    { key: "sla-pending", label: copy.pending, count: report.consultantSla.pending, records: report.inspections.filter((item) => item.slaOutcome === "pending") },
    { key: "sla-unconfigured", label: copy.unconfigured, count: report.consultantSla.unconfigured, records: report.inspections.filter((item) => item.slaOutcome === "unconfigured") },
  ] : [];
  const inspectionHref = (item: Inspection) => `/dashboard/site/inspections/${encodeURIComponent(item.ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(item.contractId)}`;
  // Owner decision 2026-12-09: people who cannot open an inspection follow a Grade D NCR to the Site page instead.
  const ncrHref = (item: Ncr) => item.source === "grade-d" && item.linkedInspectionId && canOpenInspections
    ? `/dashboard/site/inspections/${encodeURIComponent(item.linkedInspectionId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(item.contractId)}`
    : item.source === "manual"
      ? `/dashboard/site?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(item.contractId)}&section=review#site-ncr-${encodeURIComponent(item.ref.recordId)}`
      : `/dashboard/site?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(item.contractId)}#site-ncr-${encodeURIComponent(item.ref.recordId)}`;

  function addSeverityLabel() {
    const label = severityDraft.trim();
    if (!label) return;
    if (!hasValidSiteQualitySeverityLabelLength(label) || severityLabels.length >= 20) {
      setRuleMessage(copy.severityLimit);
      return;
    }
    if (severityLabels.some((current) => current.toLocaleLowerCase("en-US") === label.toLocaleLowerCase("en-US"))) {
      setRuleMessage(copy.ruleDuplicate);
      return;
    }
    setSeverityLabels((current) => [...current, label]);
    setSeverityDraft("");
    setRuleMessage(null);
  }

  async function saveAlertRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report?.alertRule.canManage || rulePending) return;
    const labels = severityLabels;
    const threshold = alertAboveCount.trim() === "" ? null : Number(alertAboveCount);
    const normalizedLabels = labels.map((label) => label.toLocaleLowerCase("en-US"));
    if (new Set(normalizedLabels).size !== normalizedLabels.length) {
      setRuleMessage(copy.ruleDuplicate);
      return;
    }
    if ((labels.length === 0) !== (threshold === null) || (threshold !== null && (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > 1_000_000))) {
      setRuleMessage(copy.ruleInvalid);
      return;
    }
    const csrf = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
    let csrfValue: string | null = null;
    try { csrfValue = csrf ? decodeURIComponent(csrf.slice("blueprint-csrf=".length)) : null; } catch { csrfValue = null; }
    if (!csrfValue) { setRuleMessage(copy.refreshSession); return; }
    setRulePending(true);
    setRuleMessage(null);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site/quality-alert-rule`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfValue },
        body: JSON.stringify({
          commandId: crypto.randomUUID(), expectedBusinessVersion: report.alertRule.businessVersion,
          criticalSeverityLabels: labels.length === 0 ? null : labels, alertAboveCount: threshold,
        }),
      });
      if (response.ok) { setRuleMessage(copy.ruleSaved); await load(from, to); }
      else if (response.status === 401) setRuleMessage(copy.refreshSession);
      else if (response.status === 403 || response.status === 404) setRuleMessage(copy.ruleDenied);
      else if (response.status === 422) setRuleMessage(copy.ruleInvalid);
      else if (response.status === 409) { setRuleMessage(copy.ruleConflict); await load(from, to); }
      else setRuleMessage(copy.ruleUnavailable);
    } catch { setRuleMessage(copy.ruleUnavailable); }
    finally { setRulePending(false); }
  }

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void load(from, to); }}>
            <label className="grid gap-1 text-sm">
              <span>{copy.from}</span>
              <input className="h-10 rounded-md border bg-background px-3" type="date" value={from} onChange={(event) => setFrom(event.target.value)} required />
            </label>
            <label className="grid gap-1 text-sm">
              <span>{copy.to}</span>
              <input className="h-10 rounded-md border bg-background px-3" type="date" value={to} onChange={(event) => setTo(event.target.value)} required />
            </label>
            <Button disabled={state === "loading"} type="submit">{state === "loading" ? copy.loading : copy.run}</Button>
          </form>
        </CardContent>
      </Card>

      {state === "loading" || state === "idle" ? <p className="text-muted-foreground text-sm" role="status">{copy.loading}</p> : null}
      {state === "inaccessible" ? <p className="text-muted-foreground text-sm" role="status">{copy.inaccessible}</p> : null}
      {state === "invalid" ? <p className="text-destructive text-sm" role="alert">{copy.invalidPeriod}</p> : null}
      {state === "unavailable" ? <p className="text-destructive text-sm" role="alert">{copy.unavailable}</p> : null}

      {report ? <>
        <Card>
          <CardHeader><CardTitle>{copy.ruleTitle}</CardTitle><CardDescription>{copy.ruleDescription}</CardDescription></CardHeader>
          <CardContent>
            {report.alertRule.canManage ? <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end" onSubmit={saveAlertRule}>
              <div className="grid gap-2 text-sm">
                <label className="grid gap-1" htmlFor="critical-severity-input"><span>{copy.criticalLabels}</span></label>
                <div className="flex flex-wrap gap-2">
                  <input
                    className="h-10 min-w-48 flex-1 rounded-md border bg-background px-3"
                    id="critical-severity-input"
                    maxLength={32}
                    disabled={rulePending}
                    value={severityDraft}
                    onChange={(event) => setSeverityDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addSeverityLabel();
                      }
                    }}
                    placeholder={copy.labelsPlaceholder}
                  />
                  <Button disabled={rulePending || !severityDraft.trim() || severityLabels.length >= 20} onClick={addSeverityLabel} type="button" variant="outline">{copy.addSeverity}</Button>
                </div>
                <p className="text-muted-foreground text-xs">{copy.severityLabelHelp}</p>
                {severityLabels.length ? <ul className="flex flex-wrap gap-2" aria-label={copy.criticalLabels}>
                  {severityLabels.map((label, index) => <li key={`${index}-${label}`}>
                    <Badge className="gap-1" variant="secondary">
                      <bdi dir="auto">{label}</bdi>
                      <Button
                        aria-label={copy.removeSeverity.replace("{label}", label)}
                        className="h-5 min-w-5 px-1"
                        disabled={rulePending}
                        onClick={() => {
                          setSeverityLabels((current) => current.filter((_, currentIndex) => currentIndex !== index));
                          setRuleMessage(null);
                        }}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >×</Button>
                    </Badge>
                  </li>)}
                </ul> : null}
              </div>
              <label className="grid gap-1 text-sm"><span>{copy.alertAboveCount}</span><input className="h-10 rounded-md border bg-background px-3" disabled={rulePending} min="0" max="1000000" step="1" type="number" value={alertAboveCount} onChange={(event) => setAlertAboveCount(event.target.value)} /></label>
              <Button disabled={rulePending} type="submit">{rulePending ? copy.ruleSaving : copy.ruleSave}</Button>
            </form> : <p className="text-sm text-muted-foreground">{report.alertRule.criticalSeverityLabels ? copy.ruleConfigured : copy.ruleUnset}</p>}
            {ruleMessage ? <p className="mt-3 text-sm text-muted-foreground" role="status">{ruleMessage}</p> : null}
          </CardContent>
        </Card>
        {report.alerts.length ? <Card>
          <CardHeader><CardTitle>{copy.alertsTitle}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {report.alerts.map((alert, index) => <div className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between" key={`${alert.code}-${index}`}>
              <p className="text-sm font-medium">{alert.code === "grade-d" ? copy.gradeDAlert : alert.code === "consultant-sla-overdue-ratio"
                ? copy.overdueRatioAlert.replace("{overdue}", number(alert.overdueCount ?? 0)).replace("{total}", number(alert.inspectionCount ?? 0))
                : copy.criticalNcrAlert.replace("{count}", number(alert.openCount ?? 0)).replace("{threshold}", number(alert.alertAboveCount ?? 0))}</p>
              <div className="flex flex-wrap gap-2">{alert.sourceRefs.map((ref) => {
                const inspection = report.inspections.find((item) => item.ref.recordId === ref.recordId);
                if (inspection) return canOpenInspections ? <Button asChild key={ref.recordId} size="sm" variant="outline"><Link href={inspectionHref(inspection)}>{copy.openRecord}</Link></Button> : null;
                const ncr = report.openNcrs.find((item) => item.ref.recordId === ref.recordId);
                if (!ncr) return null;
                return <Button asChild key={ref.recordId} size="sm" variant="outline"><Link href={ncrHref(ncr)}>{copy.openRecord}</Link></Button>;
              })}</div>
            </div>)}
          </CardContent>
        </Card> : null}
        <section aria-label={copy.inspectionsTitle} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {qualitySummaries.map((summary) => <Card key={summary.key}>
            <CardContent className="p-0">
              <details>
                <summary aria-controls={`site-quality-${summary.key}-records`} aria-label={`${summary.label}: ${number(summary.count)}`} className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="text-muted-foreground text-sm">{summary.label}</span>
                  <span className="text-2xl font-semibold tabular-nums">{number(summary.count)}</span>
                </summary>
                <div className="border-t p-3" id={`site-quality-${summary.key}-records`}>
                  {summary.records.length ? <ul className="grid gap-2">
                    {summary.records.map((item) => <li key={item.ref.recordId}>
                      {canOpenInspections ? <Link aria-label={`${copy.openRecord}: ${item.ref.recordId} v${item.ref.businessVersion}`} className="text-sm text-primary underline-offset-4 hover:underline" href={inspectionHref(item)}>
                        <ShortRef id={item.ref.recordId} /> <bdi dir="ltr">v{item.ref.businessVersion}</bdi> · {copy.openRecord}
                      </Link> : <span className="text-sm"><ShortRef id={item.ref.recordId} /> <bdi dir="ltr">v{item.ref.businessVersion}</bdi></span>}
                    </li>)}
                  </ul> : <p className="text-muted-foreground text-sm">{copy.noInspections}</p>}
                </div>
              </details>
            </CardContent>
          </Card>)}
        </section>

        <Card>
          <CardHeader><CardTitle>{copy.consultantSla}</CardTitle><CardDescription><bdi dir="ltr">{report.period.from} – {report.period.to} · {report.period.timeZone}</bdi></CardDescription></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {slaSummaries.map((summary) => <div className="rounded-md border" key={summary.key}>
              <details>
                <summary aria-controls={`site-quality-${summary.key}-records`} aria-label={`${summary.label}: ${number(summary.count)}`} className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="text-muted-foreground text-sm">{summary.label}</span>
                  <span className="text-xl font-semibold tabular-nums">{number(summary.count)}</span>
                </summary>
                <div className="border-t p-3" id={`site-quality-${summary.key}-records`}>
                  {summary.records.length ? <ul className="grid gap-2">
                    {summary.records.map((item) => <li key={item.ref.recordId}>
                      {canOpenInspections ? <Link aria-label={`${copy.openRecord}: ${item.ref.recordId} v${item.ref.businessVersion}`} className="text-sm text-primary underline-offset-4 hover:underline" href={inspectionHref(item)}>
                        <ShortRef id={item.ref.recordId} /> <bdi dir="ltr">v{item.ref.businessVersion}</bdi> · {copy.openRecord}
                      </Link> : <span className="text-sm"><ShortRef id={item.ref.recordId} /> <bdi dir="ltr">v{item.ref.businessVersion}</bdi></span>}
                    </li>)}
                  </ul> : <p className="text-muted-foreground text-sm">{copy.noInspections}</p>}
                </div>
              </details>
            </div>)}
          </CardContent>
        </Card>

        <section aria-label={copy.ncrTitle} id="site-quality-open-ncr-records">
        <Card>
          <CardHeader><CardTitle>{copy.ncrTitle}</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {Object.entries(report.openNcrsBySeverity).length ? Object.entries(report.openNcrsBySeverity).map(([severity, count]) => {
              const records = report.openNcrs.filter((item) => (item.severity ?? "unassigned") === severity);
              const id = `site-quality-ncr-${encodeURIComponent(severity)}`;
              return <details className="rounded-md border px-3 py-1.5" key={severity}>
                <summary aria-controls={id} aria-label={`${severity === "unassigned" ? copy.severityUnassigned : severity}: ${number(count)}`} className="cursor-pointer list-none text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <bdi dir="auto">{severity === "unassigned" ? copy.severityUnassigned : severity}</bdi> · {number(count)}
                </summary>
                <div className="mt-2 border-t pt-2" id={id}>
                  {records.length ? <ul className="grid gap-2">
                    {records.map((item) => <li key={item.ref.recordId}>
                      <Link aria-label={`${copy.openRecord}: ${item.ref.recordId} v${item.ref.businessVersion}`} className="text-sm text-primary underline-offset-4 hover:underline" href={ncrHref(item)}>
                        <ShortRef id={item.ref.recordId} /> <bdi dir="ltr">v{item.ref.businessVersion}</bdi> · {copy.openRecord}
                      </Link>
                    </li>)}
                  </ul> : <p className="text-muted-foreground text-sm">{copy.noNcrs}</p>}
                </div>
              </details>;
            }) : <p className="text-muted-foreground text-sm">{copy.noNcrs}</p>}
          </CardContent>
        </Card>
        </section>

        <Card>
          <CardHeader><CardTitle>{copy.inspectionsTitle}</CardTitle><CardDescription>{copy.description}</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {report.inspections.length ? report.inspections.map((item) => <div className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between" key={item.ref.recordId}>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium"><bdi dir="ltr">{item.contractorCompanyId}</bdi> · {item.grade ? `${copy.statusGraded} · ${copy[`grade${item.grade}`]}` : copy.statusOpen}</p>
                <p className="text-muted-foreground text-xs">{copy.submitted}: {formatDate(item.submittedAt)} · {copy.deadline}: {formatDate(item.deadlineAt)} · {copy.responded}: {formatDate(item.respondedAt)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={item.slaOutcome === "overdue" ? "destructive" : "outline"}>{statusLabel(item.slaOutcome)}</Badge>
                {canOpenInspections ? <Button asChild size="sm" variant="outline"><Link href={inspectionHref(item)}>{copy.openRecord}</Link></Button> : null}
              </div>
            </div>) : <p className="text-muted-foreground text-sm">{copy.noInspections}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{copy.ncrRecordsTitle}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {report.openNcrs.length ? report.openNcrs.map((item) => <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3" key={item.ref.recordId}>
              <div className="space-y-1"><p className="text-sm font-medium">{copy.ncrSeverity}: <bdi dir="auto">{item.severity ?? copy.severityUnassigned}</bdi></p><p className="text-muted-foreground text-xs">{copy.issued}: <time dateTime={item.issuedAt}>{formatDate(item.issuedAt)}</time>{formatOpenNcrAge(item.issuedAt)}</p></div>
              <Button asChild size="sm" variant="outline"><Link href={ncrHref(item)}>{copy.openRecord}</Link></Button>
            </div>) : <p className="text-muted-foreground text-sm">{copy.noNcrs}</p>}
          </CardContent>
        </Card>
      </> : null}
    </div>
  );
}

