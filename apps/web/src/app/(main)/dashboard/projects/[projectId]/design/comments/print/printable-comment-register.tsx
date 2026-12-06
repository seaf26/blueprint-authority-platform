"use client";

import { useEffect, useState } from "react";

import { Printer } from "lucide-react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { postJson } from "@/lib/onboarding-client";

export type PrintableComment = {
  id: string;
  drawingNumber: string;
  discipline: string;
  classification: string;
  state: string;
  text: string;
  recorded: string;
};

/**
 * The comment register laid out for paper. The print is recorded in the activity log first (owner decision
 * 2026-12-06); only then does the browser's print dialog open, where "Save as PDF" makes the file.
 */
export function PrintableCommentRegister({
  locale,
  projectId,
  projectLabel,
  printedOn,
  comments,
  truncatedAt,
}: {
  locale: DashboardLocale;
  projectId: string;
  projectLabel: string;
  printedOn: string;
  comments: PrintableComment[];
  truncatedAt: number | null;
}) {
  const exportsCopy = dashboardMessages[locale].designExports;
  const copy = exportsCopy.print;
  const columns = exportsCopy.commentColumns;
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");

  async function print() {
    setState("busy");
    const result = await postJson(`/api/projects/${encodeURIComponent(projectId)}/design/exports`, {
      list: "comments",
      format: "print",
      rowCount: comments.length,
    });
    if (result === "csrf-missing" || !result.ok) {
      setState("failed");
      return;
    }
    setState("idle");
    window.print();
  }

  const paper = (
    <article data-print-paper lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-3 text-sm">
      <header className="space-y-1 border-b pb-3">
        <h2 className="text-lg font-semibold">{copy.title}</h2>
        <p>
          {copy.project}: <span dir="auto">{projectLabel}</span>
        </p>
        <p className="text-muted-foreground text-xs">
          {interpolate(copy.printedOn, { date: printedOn, count: number.format(comments.length) })}
        </p>
        {truncatedAt !== null ? (
          <p className="text-xs font-medium">{interpolate(copy.truncated, { count: number.format(truncatedAt) })}</p>
        ) : null}
      </header>
      {comments.length === 0 ? (
        <p>{copy.empty}</p>
      ) : (
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b">
              <th className="py-1.5 pe-3 text-start font-semibold">{columns.drawing}</th>
              <th className="py-1.5 pe-3 text-start font-semibold">{columns.discipline}</th>
              <th className="py-1.5 pe-3 text-start font-semibold">{columns.classification}</th>
              <th className="py-1.5 pe-3 text-start font-semibold">{columns.state}</th>
              <th className="py-1.5 pe-3 text-start font-semibold">{columns.text}</th>
              <th className="py-1.5 text-start font-semibold">{columns.recorded}</th>
            </tr>
          </thead>
          <tbody>
            {comments.map((comment) => (
              <tr key={comment.id} className="border-b align-top" style={{ breakInside: "avoid" }}>
                <td className="py-1.5 pe-3 whitespace-nowrap">
                  <bdi dir="ltr">{comment.drawingNumber}</bdi>
                </td>
                <td className="py-1.5 pe-3">{comment.discipline}</td>
                <td className="py-1.5 pe-3">{comment.classification}</td>
                <td className="py-1.5 pe-3">{comment.state}</td>
                <td className="py-1.5 pe-3 whitespace-pre-wrap" dir="auto">
                  {comment.text}
                </td>
                <td className="py-1.5 whitespace-nowrap">
                  <bdi dir="ltr">{comment.recorded}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </article>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-start gap-1">
        <Button type="button" onClick={print} disabled={state === "busy"}>
          <Printer aria-hidden="true" />
          {copy.button}
        </Button>
        <p className="text-muted-foreground min-h-4 text-xs" role="status" aria-live="polite">
          {state === "busy" ? copy.recording : null}
          {state === "failed" ? copy.failed : null}
        </p>
      </div>
      <div className="bg-card overflow-x-auto rounded-xl border p-4 shadow-sm md:p-6">{paper}</div>
      {mounted ? createPortal(<div data-site-print-root>{paper}</div>, document.body) : null}
    </div>
  );
}
