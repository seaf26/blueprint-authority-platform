"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

type Project = { id: string; label: string };
type Report = {
  projectId: string;
  dataAsOf: string;
  period: { from: string; to: string; timeZone: string };
  counts: { open: number; graded: number; gradeA: number; gradeB: number; gradeC: number; gradeD: number };
  openNcrsBySeverity: Record<string, number>;
};
type Summary = { project: Project; report: Report; period: { from: string; to: string } };
type LoadState = "idle" | "loading" | "ready" | "denied" | "unavailable" | "partial" | "invalid";

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validInclusiveRange(from: string, to: string): boolean {
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) return false;
  const fromDay = Date.parse(`${from}T00:00:00.000Z`);
  const toDay = Date.parse(`${to}T00:00:00.000Z`);
  return (toDay - fromDay) / 86_400_000 + 1 <= 367;
}

function isReadySummary(value: unknown, projectId: string, from: string, to: string): value is Report {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const report = value as Record<string, unknown>;
  if (report.projectId !== projectId || typeof report.dataAsOf !== "string" || !Number.isFinite(Date.parse(report.dataAsOf))) return false;
  if (!report.period || typeof report.period !== "object" || Array.isArray(report.period)) return false;
  const period = report.period as Record<string, unknown>;
  if (period.from !== from || period.to !== to || typeof period.timeZone !== "string" || !period.timeZone) return false;
  if (!report.counts || typeof report.counts !== "object" || Array.isArray(report.counts)) return false;
  const counts = report.counts as Record<string, unknown>;
  const expectedKeys = ["open", "graded", "gradeA", "gradeB", "gradeC", "gradeD"];
  if (Object.keys(counts).sort().join(",") !== expectedKeys.sort().join(",")
    || !Object.values(counts).every((count) => Number.isSafeInteger(count) && Number(count) >= 0)) return false;
  if (!report.openNcrsBySeverity || typeof report.openNcrsBySeverity !== "object" || Array.isArray(report.openNcrsBySeverity)) return false;
  return Object.values(report.openNcrsBySeverity as Record<string, unknown>)
    .every((count) => Number.isSafeInteger(count) && Number(count) >= 0);
}

export function PermittedProjectSiteQualitySummaries({ projects, locale }: { projects: Project[]; locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].workspace.projectList.siteQualitySummaries;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [state, setState] = useState<LoadState>("idle");
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const loadingRef = useRef(false);
  const number = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 0 }).format(value);

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validInclusiveRange(from, to)) {
      setSummaries([]);
      setState("invalid");
      return;
    }
    if (projects.length === 0 || loadingRef.current) return;
    loadingRef.current = true;
    setSummaries([]);
    setState("loading");
    const results: Array<{ kind: "ready"; summary: Summary } | { kind: "denied" | "unavailable" }> = [];
    for (const project of projects) {
      try {
        const response = await fetch(
          `/api/projects/${encodeURIComponent(project.id)}/site/quality-dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
          { cache: "no-store", credentials: "same-origin" },
        );
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok || !payload || typeof payload !== "object" || Array.isArray(payload)) {
          results.push({ kind: response.status === 401 || response.status === 403 || response.status === 404 ? "denied" : "unavailable" });
          continue;
        }
        const result = payload as Record<string, unknown>;
        if (result.status !== "ready" || !isReadySummary(result.data, project.id, from, to)) {
          results.push({ kind: result.status === "denied" || result.status === "inaccessible" || result.status === "unauthenticated" ? "denied" : "unavailable" });
          continue;
        }
        results.push({ kind: "ready", summary: { project, report: result.data, period: { from, to } } });
      } catch {
        results.push({ kind: "unavailable" });
      }
    }
    const ready = results.flatMap((result) => result.kind === "ready" ? [result.summary] : []);
    const denied = results.some((result) => result.kind === "denied");
    const unavailable = results.some((result) => result.kind === "unavailable");
    setSummaries(ready);
    setState(ready.length === results.length ? "ready" : ready.length > 0 ? "partial" : denied && !unavailable ? "denied" : "unavailable");
    loadingRef.current = false;
  }

  function reset() {
    if (loadingRef.current) return;
    setFrom("");
    setTo("");
    setSummaries([]);
    setState("idle");
  }

  return (
    <section className="grid gap-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="portfolio-site-quality-title">
      <Card>
        <CardHeader>
          <CardTitle id="portfolio-site-quality-title">{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form className="flex flex-wrap items-end gap-3" noValidate onSubmit={(event) => void load(event)}>
            <label className="grid gap-1 text-sm">
              <span>{copy.from}</span>
              <input className="h-10 rounded-md border bg-background px-3" type="date" value={from} required onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="grid gap-1 text-sm">
              <span>{copy.to}</span>
              <input className="h-10 rounded-md border bg-background px-3" type="date" value={to} required onChange={(event) => setTo(event.target.value)} />
            </label>
            <Button disabled={state === "loading" || projects.length === 0} type="submit">{state === "loading" ? copy.loading : copy.load}</Button>
            <Button disabled={state === "loading" || (from === "" && to === "" && summaries.length === 0)} onClick={reset} type="button" variant="outline">{copy.reset}</Button>
          </form>
          {projects.length === 0 ? <p className="text-sm text-muted-foreground" role="status">{copy.empty}</p> : null}
          {state === "idle" && projects.length > 0 ? <p className="text-sm text-muted-foreground" role="status">{copy.choosePeriod}</p> : null}
          {state === "loading" ? <p className="text-sm text-muted-foreground" role="status" aria-busy="true">{copy.loading}</p> : null}
          {state === "invalid" ? <p className="text-sm text-destructive" role="alert">{copy.invalid}</p> : null}
          {state === "denied" ? <p className="text-sm text-muted-foreground" role="status">{copy.denied}</p> : null}
          {state === "unavailable" ? <p className="text-sm text-muted-foreground" role="status">{copy.unavailable}</p> : null}
          {state === "partial" ? <p className="text-sm text-muted-foreground" role="status">{copy.partial}</p> : null}
        </CardContent>
      </Card>
      {summaries.length > 0 ? <ul className="grid gap-3 md:grid-cols-2">
        {summaries.map(({ project, report, period }) => {
          const openNcrs = Object.values(report.openNcrsBySeverity).reduce((total, count) => total + count, 0);
          const href = `/dashboard/projects/${encodeURIComponent(project.id)}/site-quality?from=${encodeURIComponent(period.from)}&to=${encodeURIComponent(period.to)}`;
          const detailHref = (anchor: string) => `${href}#${anchor}`;
          return <li key={project.id}>
            <Card className="h-full">
              <CardHeader className="gap-1">
                <CardTitle className="text-base"><Link className="underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href={href}>{project.label}</Link></CardTitle>
                <CardDescription>{copy.dataAsOf.replace("{date}", formatProjectDateTime(report.dataAsOf, locale, report.period.timeZone))}</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <Count href={detailHref("site-quality-open-records")} label={copy.openInspections} value={number(report.counts.open)} />
                <Count href={detailHref("site-quality-graded-records")} label={copy.gradedInspections} value={number(report.counts.graded)} />
                <Count href={detailHref("site-quality-grade-d-records")} label={copy.gradeD} value={number(report.counts.gradeD)} />
                <Count href={detailHref("site-quality-open-ncr-records")} label={copy.openNcrs} value={number(openNcrs)} />
              </CardContent>
            </Card>
          </li>;
        })}
      </ul> : null}
    </section>
  );
}

function Count({ href, label, value }: { href: string; label: string; value: string }) {
  return <div className="rounded-md border p-3">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className="text-xl font-semibold tabular-nums"><Link className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href={href}>{value}</Link></p>
  </div>;
}
