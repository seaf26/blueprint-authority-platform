"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { BoqRates, BoqSheetContent } from "@/lib/boq-sheet.mjs";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";

/**
 * "Fill from my library": the bidder's own rate items are offered for the empty BOQ lines. The estimator sets overhead
 * and profit, reviews the list and applies it; only then do the rates enter the private draft.
 */

type Match = {
  lineId: string;
  code: string;
  description: string;
  unit: string;
  cost: number;
  confidence: "exact" | "close" | "assistant";
};
type Result = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; code: string };
type Found = { matches: Match[]; libraryItems: number; assistantAvailable: boolean };

export function BoqLibraryFill({
  path,
  locale,
  sheet,
  rates,
  request,
  onApply,
}: {
  path: string;
  locale: DashboardLocale;
  sheet: BoqSheetContent;
  rates: BoqRates;
  request: (method: "GET" | "POST", path: string, body?: Record<string, unknown>) => Promise<Result>;
  onApply: (rates: BoqRates) => void;
}) {
  const copy = boqSheetCopy[locale].pricing.libraryFill;
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState<"loading" | "asking" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [overhead, setOverhead] = useState("");
  const [profit, setProfit] = useState("");

  const empty = sheet.sections.flatMap((section) =>
    section.lines.filter((line) => line.kind !== "provisional" && rates[line.id] === undefined),
  );
  const byLine = new Map(found?.matches.map((match) => [match.lineId, match]));
  const offered = empty.flatMap((line) => {
    const match = byLine.get(line.id);
    return match ? [{ line, match }] : [];
  });
  const percent = (value: string) => Math.min(100, Math.max(0, Number(value) || 0));
  const rateOf = (cost: number) =>
    (
      Math.round((cost * (1 + percent(overhead) / 100) * (1 + percent(profit) / 100) + Number.EPSILON) * 100) / 100
    ).toFixed(2);
  const isTicked = (match: Match) => ticked[match.lineId] ?? match.confidence === "exact";
  const chosen = offered.filter(({ match }) => isTicked(match));
  const money = (value: number | string) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(value));

  async function open() {
    setProblem(null);
    setBusy("loading");
    const result = await request("GET", path);
    setBusy(null);
    if (!result.ok) {
      setProblem(copy.failed);
      return;
    }
    setTicked({});
    setFound(result.data as unknown as Found);
  }

  async function askAi() {
    setProblem(null);
    setBusy("asking");
    const lineIds = empty.filter((line) => !byLine.has(line.id)).map((line) => line.id);
    const result = await request("POST", path, { lineIds, locale });
    setBusy(null);
    if (!result.ok) {
      setProblem(result.code === "ASSISTANT_LIMIT_REACHED" ? copy.aiLimit : copy.failed);
      return;
    }
    const more = (result.data.matches ?? []) as Match[];
    if (more.length === 0) setProblem(copy.aiNone);
    setFound((current) =>
      current ? { ...current, matches: [...current.matches, ...more], assistantAvailable: false } : current,
    );
  }

  function apply() {
    onApply(Object.fromEntries(chosen.map(({ match }) => [match.lineId, rateOf(match.cost)])));
    setFound(null);
  }

  if (!found)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void open()}>
          {busy ? copy.loading : copy.open}
        </Button>
        <p className="text-muted-foreground text-xs">{copy.help}</p>
        {problem ? (
          <p className="text-destructive text-xs" role="alert">
            {problem}
          </p>
        ) : null}
      </div>
    );

  return (
    <div className="space-y-2 rounded-md border p-3" role="group" aria-label={copy.open}>
      <p className="text-sm font-medium">{copy.open}</p>
      {found.libraryItems === 0 ? (
        <p className="text-sm">
          {copy.noLibrary}{" "}
          <Link className="underline" href="/dashboard/company/rates">
            {copy.openLibrary}
          </Link>
        </p>
      ) : (
        <>
          <p className="text-sm" role="status">
            {empty.length === 0
              ? copy.nothingEmpty
              : offered.length === 0
                ? copy.none
                : interpolate(copy.found, { n: String(offered.length), total: String(empty.length) })}
          </p>
          {offered.length ? (
            <>
              <div className="flex flex-wrap gap-3 text-xs">
                {(
                  [
                    [copy.overhead, overhead, setOverhead],
                    [copy.profit, profit, setProfit],
                  ] as const
                ).map(([label, value, set]) => (
                  <label key={label} className="flex items-center gap-1">
                    {label}
                    <input
                      className="bg-background w-20 rounded-md border px-2 py-1 text-end tabular-nums"
                      dir="ltr"
                      inputMode="decimal"
                      placeholder="0"
                      value={value}
                      onChange={(event) => set(event.target.value.replace(/[^0-9.]/g, ""))}
                    />
                  </label>
                ))}
              </div>
              {sheet.currency === "EGP" ? null : (
                <p className="text-xs">{interpolate(copy.currency, { currency: sheet.currency })}</p>
              )}
              <ul className="max-h-72 divide-y overflow-auto rounded-md border text-xs">
                {offered.map(({ line, match }) => (
                  <li key={line.id}>
                    <label className="flex cursor-pointer items-start gap-2 p-2">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={isTicked(match)}
                        onChange={(event) =>
                          setTicked((current) => ({ ...current, [line.id]: event.target.checked }))
                        }
                      />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="block">
                          <span className="text-muted-foreground">
                            {interpolate(copy.line, { ref: line.ref })}:{" "}
                          </span>
                          <bdi>{line.description}</bdi>
                        </span>
                        <span className="text-muted-foreground block">
                          <bdi>
                            {match.code} · {match.description} ({match.unit})
                          </bdi>
                        </span>
                        {match.confidence === "exact" ? null : (
                          <span className="block text-amber-700 dark:text-amber-400">
                            {match.confidence === "assistant" ? copy.ai : copy.similar}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {interpolate(copy.cost, { cost: money(match.cost), rate: money(rateOf(match.cost)) })}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
      {problem ? (
        <p className="text-xs" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {offered.length ? (
          <Button type="button" size="sm" disabled={chosen.length === 0} onClick={apply}>
            {interpolate(copy.apply, { n: String(chosen.length) })}
          </Button>
        ) : null}
        {found.assistantAvailable && empty.length > offered.length ? (
          <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void askAi()}>
            {busy === "asking" ? copy.asking : interpolate(copy.askAi, { n: String(empty.length - offered.length) })}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={() => setFound(null)}>
          {copy.cancel}
        </Button>
      </div>
    </div>
  );
}
