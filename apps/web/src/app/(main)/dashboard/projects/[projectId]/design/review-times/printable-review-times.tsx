"use client";

import { useEffect, useState } from "react";

import { Printer } from "lucide-react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { postJson } from "@/lib/onboarding-client";

import { ExportCsvButton } from "../export-csv-button";

export type ReviewSummaryRow = { key: string; discipline: string; decided: string; average: string; longest: string };
export type ReviewRow = {
  id: string;
  drawingNumber: string;
  drawingTitle: string;
  discipline: string;
  revisionCode: string;
  received: string;
  decided: string;
  decision: string;
  days: string;
};

/**
 * The review-time report, on screen and laid out for paper. A print is recorded in the activity log first (owner
 * decision 2026-12-06); only then does the browser's print dialog open, where "Save as PDF" makes the file.
 */
export function PrintableReviewTimes({
  locale,
  projectId,
  projectLabel,
  printedOn,
  summary,
  reviews,
  notes,
}: {
  locale: DashboardLocale;
  projectId: string;
  projectLabel: string;
  printedOn: string;
  summary: ReviewSummaryRow[];
  reviews: ReviewRow[];
  notes: string[];
}) {
  const exportsCopy = dashboardMessages[locale].designExports;
  const copy = exportsCopy.reviewTimes;
  const columns = exportsCopy.reviewColumns;
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");

  async function print() {
    setState("busy");
    const result = await postJson(`/api/projects/${encodeURIComponent(projectId)}/design/exports`, {
      list: "review-times",
      format: "print",
      rowCount: reviews.length,
    });
    if (result === "csrf-missing" || !result.ok) {
      setState("failed");
      return;
    }
    setState("idle");
    window.print();
  }

  const cell = "py-1.5 pe-3";
  const head = `${cell} text-start font-semibold`;
  const paper = (
    <article data-print-paper lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-4 text-sm">
      <header className="space-y-1 border-b pb-3">
        <h2 className="text-lg font-semibold">{copy.title}</h2>
        <p>
          {copy.project}: <span dir="auto">{projectLabel}</span>
        </p>
        <p className="text-muted-foreground text-xs">
          {interpolate(copy.printedOn, { date: printedOn, count: number.format(reviews.length) })}
        </p>
        {notes.map((note) => (
          <p key={note} className="text-xs font-medium">
            {note}
          </p>
        ))}
      </header>
      {reviews.length === 0 ? (
        <p>{copy.empty}</p>
      ) : (
        <>
          <section className="space-y-2">
            <h3 className="font-semibold">{copy.summaryTitle}</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b">
                  <th className={head}>{copy.discipline}</th>
                  <th className={head}>{copy.decided}</th>
                  <th className={head}>{copy.average}</th>
                  <th className={`${head} pe-0`}>{copy.longest}</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((row) => (
                  <tr key={row.key} className={row.key === "overall" ? "font-semibold" : "border-b"}>
                    <td className={cell}>{row.discipline}</td>
                    <td className={`${cell} tabular-nums`}>{row.decided}</td>
                    <td className={`${cell} tabular-nums`}>{row.average}</td>
                    <td className="py-1.5 tabular-nums">{row.longest}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">{copy.reviewsTitle}</h3>
            <table className="w-full min-w-[40rem] border-collapse text-xs">
              <thead>
                <tr className="border-b">
                  <th className={head}>{columns.drawing}</th>
                  <th className={head}>{columns.discipline}</th>
                  <th className={head}>{columns.revision}</th>
                  <th className={head}>{columns.received}</th>
                  <th className={head}>{columns.decided}</th>
                  <th className={head}>{columns.decision}</th>
                  <th className={`${head} pe-0`}>{columns.days}</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((row) => (
                  <tr key={row.id} className="border-b align-top" style={{ breakInside: "avoid" }}>
                    <td className={cell}>
                      <bdi dir="ltr">{row.drawingNumber}</bdi>
                      <span className="text-muted-foreground block" dir="auto">
                        {row.drawingTitle}
                      </span>
                    </td>
                    <td className={cell}>{row.discipline}</td>
                    <td className={cell}>
                      <bdi dir="ltr">{row.revisionCode}</bdi>
                    </td>
                    <td className={`${cell} whitespace-nowrap`}>
                      <bdi dir="ltr">{row.received}</bdi>
                    </td>
                    <td className={`${cell} whitespace-nowrap`}>
                      <bdi dir="ltr">{row.decided}</bdi>
                    </td>
                    <td className={cell}>{row.decision}</td>
                    <td className="py-1.5 tabular-nums">{row.days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </article>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-col items-start gap-1">
          <Button type="button" onClick={print} disabled={state === "busy"}>
            <Printer aria-hidden="true" />
            {copy.printButton}
          </Button>
          <p className="text-muted-foreground min-h-4 text-xs" role="status" aria-live="polite">
            {state === "busy" ? copy.recording : null}
            {state === "failed" ? copy.failed : null}
          </p>
        </div>
        <ExportCsvButton locale={locale} projectId={projectId} list="review-times" />
      </div>
      <div className="bg-card overflow-x-auto rounded-xl border p-4 shadow-sm md:p-6">{paper}</div>
      {mounted ? createPortal(<div data-site-print-root>{paper}</div>, document.body) : null}
    </div>
  );
}
