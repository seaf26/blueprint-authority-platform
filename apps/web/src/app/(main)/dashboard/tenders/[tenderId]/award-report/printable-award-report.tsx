"use client";

import { useEffect, useState } from "react";

import { Printer } from "lucide-react";
import { createPortal } from "react-dom";

import { type Letterhead, LetterheadBand, ownBand } from "@/components/print/letterhead";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { postJson } from "@/lib/onboarding-client";

export type AwardFact = { label: string; value: string };
export type AwardBidRow = {
  id: string;
  rank: string;
  company: string;
  received: string;
  score: string;
  passMark: string;
  price: string;
  difference: string;
  remarks: string;
};
export type AwardMinutesBlock = {
  heading: string;
  state: string;
  notes: string | null;
  attendees: Array<{ key: string; label: string; status: string }>;
};

/**
 * The award report on screen and laid out for paper. A print is recorded in the activity log first (owner decision
 * 2026-12-06); only then does the browser's print dialog open, where "Save as PDF" makes the file.
 */
export function PrintableAwardReport({
  locale,
  projectId,
  tenderId,
  facts,
  printedOn,
  timeZoneNote,
  tiles,
  bids,
  minutes,
  award,
  company = null,
}: {
  locale: DashboardLocale;
  projectId: string;
  tenderId: string;
  facts: AwardFact[];
  printedOn: string;
  timeZoneNote: string;
  tiles: AwardFact[];
  bids: AwardBidRow[];
  minutes: AwardMinutesBlock | null;
  award: AwardFact[] | null;
  /** The reader's own company letterhead, laid out as that company chose (owner request 2026-12-13). */
  company?: Letterhead | null;
}) {
  const copy = dashboardMessages[locale].awardReport;
  const columns = copy.columns;
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  async function print() {
    setState("busy");
    const result = await postJson(`/api/projects/${encodeURIComponent(projectId)}/award-report`, {
      list: "award-report",
      tenderId,
      rowCount: bids.length,
    });
    if (result === "csrf-missing" || !result.ok) {
      setState("failed");
      return;
    }
    setState("idle");
    window.print();
  }

  const cell = "py-1.5 pe-3 align-top";
  const head = "py-1.5 pe-3 text-start font-semibold";
  const paper = (
    <article data-print-paper lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-5 text-sm">
      {company ? <LetterheadBand band={ownBand(company, locale === "ar" ? "right" : "left")} locale={locale} /> : null}
      <header className="space-y-2 border-b pb-3">
        <h2 className="text-lg font-semibold">{copy.title}</h2>
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-2">
              <dt className="text-muted-foreground">{fact.label}:</dt>
              <dd>
                <bdi>{fact.value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-xs">
          {interpolate(copy.printedOn, { date: printedOn })} · {timeZoneNote}
        </p>
      </header>

      <section className="space-y-2">
        <h3 className="font-semibold">{copy.summaryTitle}</h3>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-md border p-2" style={{ breakInside: "avoid" }}>
              <dt className="text-muted-foreground text-xs">{tile.label}</dt>
              <dd className="text-base font-semibold tabular-nums">{tile.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">{copy.bidsTitle}</h3>
        <p className="text-muted-foreground text-xs">{copy.bidsNote}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-xs">
            <thead>
              <tr className="border-b">
                <th className={head}>{columns.rank}</th>
                <th className={head}>{columns.bidder}</th>
                <th className={head}>{columns.received}</th>
                <th className={head}>{columns.score}</th>
                <th className={head}>{columns.passMark}</th>
                <th className={head}>{columns.price}</th>
                <th className={head}>{columns.difference}</th>
                <th className={`${head} pe-0`}>{columns.remarks}</th>
              </tr>
            </thead>
            <tbody>
              {bids.map((row) => (
                <tr key={row.id} className="border-b" style={{ breakInside: "avoid" }}>
                  <td className={`${cell} tabular-nums`}>{row.rank}</td>
                  <td className={`${cell} font-medium`}>
                    <bdi>{row.company}</bdi>
                  </td>
                  <td className={`${cell} whitespace-nowrap`}>
                    <bdi dir="ltr">{row.received}</bdi>
                  </td>
                  <td className={`${cell} tabular-nums`}>{row.score}</td>
                  <td className={cell}>{row.passMark}</td>
                  <td className={`${cell} whitespace-nowrap tabular-nums`}>{row.price}</td>
                  <td className={`${cell} tabular-nums`}>{row.difference}</td>
                  <td className="py-1.5 align-top">
                    <bdi>{row.remarks}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2" style={{ breakInside: "avoid" }}>
        <h3 className="font-semibold">{copy.minutesTitle}</h3>
        {minutes ? (
          <>
            <p>{minutes.heading}</p>
            <p className="font-medium">{minutes.state}</p>
            {minutes.notes ? (
              <p>
                <span className="text-muted-foreground">{copy.notes}: </span>
                <bdi>{minutes.notes}</bdi>
              </p>
            ) : null}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b">
                  <th className={head}>{copy.attendee}</th>
                  <th className={`${head} pe-0`}>{copy.confirmation}</th>
                </tr>
              </thead>
              <tbody>
                {minutes.attendees.map((item) => (
                  <tr key={item.key} className="border-b">
                    <td className={`${cell} w-1/2`}>
                      <bdi>{item.label}</bdi>
                    </td>
                    <td className="py-1.5">{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p>{copy.noMinutes}</p>
        )}
      </section>

      <section className="space-y-2" style={{ breakInside: "avoid" }}>
        <h3 className="font-semibold">{copy.awardTitle}</h3>
        {award ? (
          <dl className="grid gap-1">
            {award.map((fact) => (
              <div key={fact.label} className="grid gap-1 sm:grid-cols-[12rem_1fr]">
                <dt className="text-muted-foreground">{fact.label}</dt>
                <dd>
                  <bdi>{fact.value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>{copy.noAward}</p>
        )}
      </section>
    </article>
  );

  return (
    <div className="space-y-4">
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
      <div className="bg-card overflow-x-auto rounded-xl border p-4 shadow-sm md:p-6">{paper}</div>
      {mounted ? createPortal(<div data-site-print-root>{paper}</div>, document.body) : null}
    </div>
  );
}
