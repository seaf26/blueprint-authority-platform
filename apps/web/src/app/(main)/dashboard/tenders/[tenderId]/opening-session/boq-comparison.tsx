"use client";

import { Fragment, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type BoqComparison,
  type BoqComparisonBid,
  categoryRows,
  comparisonMarks,
  comparisonToXlsx,
  lowBidWarning,
} from "@/lib/boq-sheet.mjs";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Load = { state: "loading" } | { state: "hidden" } | { state: "failed" } | { state: "ready"; data: BoqComparison };

function money(value: string | null | undefined, locale: DashboardLocale): string {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Spec 358 part 3: after opening, each bid's total comes from its sealed priced BOQ. Committee members see the totals;
 * the chair and the procurement manager also see every line, with the lowest rate and rates far from the middle marked,
 * and can download the same table as Excel. Each load is a logged price view, so it loads once per visit.
 */
export function BoqComparisonCard({
  tenderId,
  locale,
  canFill,
  onFill,
}: {
  tenderId: string;
  locale: DashboardLocale;
  canFill: boolean;
  onFill: (totals: Record<string, number>, currency: string) => void;
}) {
  const copy = boqSheetCopy[locale].comparison;
  const xlsxCopy = boqSheetCopy[locale].xlsx;
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [showLines, setShowLines] = useState(false);
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const response = await fetch(`/api/tenders/${tenderId}/opening-session/boq-comparison`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const result = (await response.json().catch(() => ({}))) as { status?: string; data?: BoqComparison };
        if (!live) return;
        if (response.ok && result.status === "ok" && result.data) setLoad({ state: "ready", data: result.data });
        // Not built in the app, not opened yet, or not for this viewer: nothing to show.
        else if (response.status === 404 || response.status === 409) setLoad({ state: "hidden" });
        else setLoad({ state: "failed" });
      } catch {
        if (live) setLoad({ state: "failed" });
      }
    })();
    return () => {
      live = false;
    };
  }, [tenderId]);

  const data = load.state === "ready" ? load.data : null;
  const marks = useMemo(() => (data?.viewer.lineByLine ? comparisonMarks(data) : {}), [data]);
  if (load.state === "hidden") return null;

  const priced = data?.bids.filter((bid) => bid.status === "priced") ?? [];
  const withLines = priced.filter((bid) => bid.lines);
  const rtl = locale === "ar";
  const rows = data?.viewer.lineByLine ? categoryRows(data) : [];
  const warning = data?.viewer.lineByLine ? lowBidWarning(data) : null;

  function download() {
    if (!data) return;
    const bytes = comparisonToXlsx(
      data,
      {
        ...xlsxCopy,
        sheetName: copy.sheetName,
        lowestKey: copy.lowestKey,
        outlierKey: copy.outlierKey,
        categories: copy,
      },
      rtl,
    );
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_TYPE }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(data.sheet?.title ?? "BOQ").replace(/[\\/:*?"<>|]+/g, " ").trim() || "BOQ"} - ${copy.sheetName}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function fill() {
    if (!data) return;
    const totals: Record<string, number> = {};
    for (const bid of priced) if (bid.totalMinor !== undefined) totals[bid.bidId] = bid.totalMinor;
    onFill(totals, data.currency);
    setFilled(true);
  }

  function status(bid: BoqComparisonBid): string {
    if (bid.status === "not-from-sheet") return copy.notFromSheet;
    if (bid.status === "unreadable") return copy.unreadable;
    return bid.flagCount ? String(bid.flagCount) : copy.noFlags;
  }

  const lineOf = new Map<string, { ref: string; description: string }>();
  for (const section of data?.sheet?.sections ?? []) for (const line of section.lines) lineOf.set(line.id, line);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{data?.viewer.lineByLine ? copy.title : copy.totalsTitle}</CardTitle>
        <CardDescription>{copy.help}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {load.state === "loading" ? <p className="text-muted-foreground text-sm">{copy.loading}</p> : null}
        {load.state === "failed" ? <p className="text-destructive text-sm">{copy.failed}</p> : null}
        {data ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 pe-4 text-start font-medium">{copy.company}</th>
                    <th className="py-2 pe-4 text-start font-medium">
                      {copy.total} ({data.currency})
                    </th>
                    <th className="py-2 text-start font-medium">{copy.flags}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bids.map((bid) => (
                    <tr key={bid.bidId} className="border-b align-top">
                      <td className="py-3 pe-4 font-medium">{bid.companyLabel}</td>
                      <td className="py-3 pe-4 tabular-nums">
                        <bdi dir="ltr">{bid.status === "priced" ? money(bid.total, locale) : "—"}</bdi>
                      </td>
                      <td
                        className={`py-3 ${bid.status !== "priced" || bid.flagCount ? "text-amber-700 dark:text-amber-400" : ""}`}
                      >
                        {status(bid)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {warning ? (
              <div role="status" className="grid gap-1 rounded-md bg-warning-bg p-3 text-sm text-warning">
                <p className="font-medium">
                  {interpolate(copy.lowWarning, { company: warning.company, n: String(warning.emptyLines) })}
                </p>
                <p>
                  {warning.cheaper
                    ? interpolate(copy.lowNotLowest, {
                        total: money(warning.adjustedTotal, locale),
                        other: warning.cheaper.company,
                        otherTotal: money(warning.cheaper.adjustedTotal, locale),
                      })
                    : interpolate(copy.lowStillLowest, { total: money(warning.adjustedTotal, locale) })}
                </p>
                {warning.notAddedLines > 0 ? (
                  <p>{interpolate(copy.lowNotAdded, { n: String(warning.notAddedLines) })}</p>
                ) : null}
              </div>
            ) : null}

            {rows.length > 0 && withLines.length > 0 ? (
              <div className="grid gap-2">
                <h3 className="font-medium text-sm">{copy.categories}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="py-2 pe-4 text-start font-medium">{copy.category}</th>
                        {withLines.map((bid) => (
                          <th key={bid.bidId} className="py-2 pe-4 text-end font-medium">
                            {bid.companyLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id} className="border-b align-top">
                          <th scope="row" className="py-2 pe-4 text-start font-normal">
                            <bdi>{row.title}</bdi>
                          </th>
                          {row.cells.map((cell) => (
                            <td key={cell.bidId} className="py-2 pe-4 text-end tabular-nums">
                              <bdi dir="ltr" className={cell.lowest || cell.lowestComplete ? "font-semibold" : ""}>
                                {money(cell.subtotal, locale)}
                              </bdi>
                              <span className="mt-0.5 flex flex-wrap justify-end gap-1 text-xs">
                                {cell.lowest ? (
                                  <span
                                    className={`rounded px-1.5 ${cell.empty > 0 ? "bg-warning-bg text-warning" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"}`}
                                  >
                                    {copy.cheapest}
                                  </span>
                                ) : null}
                                {cell.lowestComplete ? (
                                  <span className="rounded bg-emerald-100 px-1.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                    {copy.cheapestComplete}
                                  </span>
                                ) : null}
                                {cell.empty > 0 ? (
                                  <span className="rounded bg-warning-bg px-1.5 text-warning">
                                    {interpolate(copy.notPriced, { n: String(cell.empty) })}
                                  </span>
                                ) : null}
                              </span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-b font-semibold">
                        <th scope="row" className="py-2 pe-4 text-start">
                          {copy.totalAsPriced}
                        </th>
                        {withLines.map((bid) => (
                          <td key={bid.bidId} className="py-2 pe-4 text-end tabular-nums">
                            <bdi dir="ltr">{money(bid.total, locale)}</bdi>
                          </td>
                        ))}
                      </tr>
                      <tr className="border-b">
                        <th scope="row" className="py-2 pe-4 text-start font-normal">
                          {copy.emptyLinesRow}
                        </th>
                        {withLines.map((bid) => (
                          <td key={bid.bidId} className={`py-2 pe-4 text-end ${bid.emptyLines ? "text-warning" : ""}`}>
                            {(bid.emptyLines ?? 0).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB")}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th scope="row" className="py-2 pe-4 text-start font-normal">
                          {copy.totalFilled}
                        </th>
                        {withLines.map((bid) => (
                          <td key={bid.bidId} className="py-2 pe-4 text-end tabular-nums">
                            <bdi dir="ltr">{money(bid.adjustedTotal, locale)}</bdi>
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <p className="text-muted-foreground text-xs">{copy.totalFilledHelp}</p>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {canFill && priced.length > 0 ? (
                <Button type="button" size="sm" onClick={fill}>
                  {copy.fillTotals}
                </Button>
              ) : null}
              {data.viewer.lineByLine && withLines.length > 0 ? (
                <>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowLines((value) => !value)}>
                    {showLines ? copy.hide : copy.show}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={download}>
                    {copy.download}
                  </Button>
                </>
              ) : null}
            </div>
            {filled ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{copy.filled}</p> : null}
            {data.viewer.lineByLine ? null : <p className="text-muted-foreground text-xs">{copy.membersOnly}</p>}

            {data.viewer.lineByLine
              ? withLines
                  .filter((bid) => bid.flags && bid.flags.length > 0)
                  .map((bid) => (
                    <div
                      key={bid.bidId}
                      className="grid gap-1 rounded-md border border-amber-300 p-3 text-sm dark:border-amber-700"
                    >
                      <p className="font-medium">
                        {bid.companyLabel} — {copy.flags}
                      </p>
                      <ul className="grid gap-0.5">
                        {bid.flags?.map((flag) => (
                          <li key={`${flag.lineId}-${flag.kind}`}>
                            <bdi>{lineOf.get(flag.lineId)?.ref ?? ""}</bdi> {lineOf.get(flag.lineId)?.description ?? ""}
                            : {interpolate(copy.flagKinds[flag.kind], { value: flag.value ?? "" })}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
              : null}

            {showLines && data.sheet ? (
              <div className="max-h-[70vh] overflow-auto rounded-md border">
                <table className="w-full border-collapse text-sm">
                  <thead className="sticky top-0 z-10 bg-muted">
                    <tr>
                      <th rowSpan={2} className="border p-2 text-start font-medium">
                        {xlsxCopy.no}
                      </th>
                      <th rowSpan={2} className="min-w-56 border p-2 text-start font-medium">
                        {xlsxCopy.description}
                      </th>
                      <th rowSpan={2} className="border p-2 text-start font-medium">
                        {xlsxCopy.unit}
                      </th>
                      <th rowSpan={2} className="border p-2 text-end font-medium">
                        {xlsxCopy.quantity}
                      </th>
                      {withLines.map((bid) => (
                        <th key={bid.bidId} colSpan={2} className="border p-2 text-center font-medium">
                          {bid.companyLabel}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {withLines.map((bid) => (
                        <Fragment key={bid.bidId}>
                          <th className="border p-2 text-end font-medium">{xlsxCopy.rate}</th>
                          <th className="border p-2 text-end font-medium">{xlsxCopy.amount}</th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.sheet.sections.map((section) => (
                      <Fragment key={section.id}>
                        <tr className="bg-muted/50">
                          <td colSpan={4 + withLines.length * 2} className="border p-2 font-medium">
                            {section.title}
                          </td>
                        </tr>
                        {section.lines.map((line) => {
                          const mark = marks[line.id];
                          return (
                            <tr key={line.id} className="align-top">
                              <td className="border p-2">
                                <bdi>{line.ref}</bdi>
                              </td>
                              <td className="border p-2">
                                {line.description}
                                {line.kind === "provisional" ? (
                                  <span className="text-muted-foreground"> ({xlsxCopy.provisional})</span>
                                ) : null}
                                {line.kind === "rateOnly" ? (
                                  <span className="text-muted-foreground"> ({xlsxCopy.rateOnly})</span>
                                ) : null}
                              </td>
                              <td className="border p-2">{line.unit}</td>
                              <td className="border p-2 text-end tabular-nums">
                                <bdi dir="ltr">
                                  {line.kind === "rateOnly" || line.quantity === null ? "" : line.quantity}
                                </bdi>
                              </td>
                              {withLines.map((bid) => {
                                const priced = bid.lines?.[line.id];
                                const lowest = mark?.lowest.includes(bid.bidId) ?? false;
                                const outlier = mark?.outliers.includes(bid.bidId) ?? false;
                                let markClass = "";
                                let markTitle: string | undefined;
                                if (lowest) {
                                  markClass = "bg-emerald-100 dark:bg-emerald-950";
                                  markTitle = copy.lowest;
                                } else if (outlier) {
                                  markClass = "bg-amber-100 dark:bg-amber-950";
                                  markTitle = copy.outlier;
                                }
                                return (
                                  <Fragment key={bid.bidId}>
                                    <td className={`border p-2 text-end tabular-nums ${markClass}`} title={markTitle}>
                                      <bdi dir="ltr">
                                        {priced?.rate === null || priced?.rate === undefined
                                          ? ""
                                          : money(priced.rate, locale)}
                                      </bdi>
                                    </td>
                                    <td className="border p-2 text-end tabular-nums">
                                      <bdi dir="ltr">
                                        {priced?.amount === null || priced?.amount === undefined
                                          ? ""
                                          : money(priced.amount, locale)}
                                      </bdi>
                                    </td>
                                  </Fragment>
                                );
                              })}
                            </tr>
                          );
                        })}
                        <tr className="bg-muted/50 font-medium">
                          <td colSpan={4} className="border p-2">
                            {xlsxCopy.subtotal} — {section.title}
                          </td>
                          {withLines.map((bid) => (
                            <Fragment key={bid.bidId}>
                              <td className="border p-2" />
                              <td className="border p-2 text-end tabular-nums">
                                <bdi dir="ltr">{money(bid.sections?.[section.id], locale)}</bdi>
                              </td>
                            </Fragment>
                          ))}
                        </tr>
                      </Fragment>
                    ))}
                    <tr className="bg-muted font-semibold">
                      <td colSpan={4} className="border p-2">
                        {xlsxCopy.grandTotal}
                      </td>
                      {withLines.map((bid) => (
                        <Fragment key={bid.bidId}>
                          <td className="border p-2" />
                          <td className="border p-2 text-end tabular-nums">
                            <bdi dir="ltr">{money(bid.total, locale)}</bdi>
                          </td>
                        </Fragment>
                      ))}
                    </tr>
                  </tbody>
                </table>
                <div className="flex flex-wrap gap-4 p-2 text-xs">
                  <span>
                    <span className="me-1 inline-block size-3 rounded-sm bg-emerald-100 align-middle dark:bg-emerald-950" />
                    {copy.lowest}
                  </span>
                  <span>
                    <span className="me-1 inline-block size-3 rounded-sm bg-amber-100 align-middle dark:bg-amber-950" />
                    {copy.outlier}
                  </span>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
