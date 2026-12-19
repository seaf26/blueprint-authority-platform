"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  type BoqPriceReport,
  type BoqRates,
  type BoqSheetContent,
  pricedTotals,
  readDecimal,
  readPricedRows,
  sheetToXlsx,
} from "@/lib/boq-sheet.mjs";
import { readSpreadsheetPreview } from "@/lib/files/spreadsheet-preview.mjs";
import { boqSheetCopy } from "@/lib/i18n/boq-sheet-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import { BoqLibraryFill } from "./boq-library-fill";

/**
 * Spec 358 part 2: a bidder prices the tender's BOQ sheet right on the bid page. Rates save themselves privately for
 * the bidder's company. A priced Excel can be uploaded instead; the bidder sees what was read and confirms it first.
 * "Seal" puts the priced sheet into the financial envelope; the bid is then submitted as before.
 */

export type BoqPricingMode = "loading" | "sheet" | "file";

type ApiResult = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; code: string };
type SaveState = "idle" | "pending" | "saving" | "saved" | "failed" | "conflict";
type CheckState = {
  fileName: string;
  rates: BoqRates;
  report: BoqPriceReport[];
  unknownRows: number;
  read: number;
};

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function api(method: "GET" | "POST" | "PUT", path: string, body?: Record<string, unknown>): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (method !== "GET") {
    const csrf = csrfToken();
    if (!csrf) return { ok: false, status: 0, code: "SESSION" };
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = csrf;
  }
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = (await response.json().catch(() => ({}))) as {
      status?: string;
      data?: Record<string, unknown>;
      code?: string;
    };
    if (response.ok && result.status === "ok") return { ok: true, data: result.data ?? {} };
    return { ok: false, status: response.status, code: result.code ?? result.status ?? "FAILED" };
  } catch {
    return { ok: false, status: 0, code: "NETWORK" };
  }
}

function ratesOf(value: unknown): BoqRates {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

export function BoqPricing({
  tenderId,
  locale,
  disabled,
  existingFinancialId,
  onMode,
  onSealed,
  onDirty,
}: {
  tenderId: string;
  locale: DashboardLocale;
  disabled: boolean;
  /** A financial envelope the bidder uploaded as a file before; then the file stays the way to price. */
  existingFinancialId: string | null;
  onMode: (mode: BoqPricingMode) => void;
  onSealed: (financialEnvelopeId: string) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const copy = boqSheetCopy[locale].pricing;
  const xlsxLabels = boqSheetCopy[locale].xlsx;
  const path = `/api/tenders/${encodeURIComponent(tenderId)}/bids/boq-prices`;
  const [load, setLoad] = useState<"loading" | "ready" | "failed" | "none">("loading");
  const [sheet, setSheet] = useState<BoqSheetContent | null>(null);
  const [rates, setRates] = useState<BoqRates>({});
  const [sealedId, setSealedId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [check, setCheck] = useState<CheckState | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [sealProblem, setSealProblem] = useState<string | null>(null);
  const version = useRef(0);
  const ratesRef = useRef<BoqRates>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  const dirty = useRef(false);
  const sealCommand = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const existingRef = useRef(existingFinancialId);
  // The parent passes new callbacks on every render; keep the latest without reloading.
  const handlers = useRef({ onMode, onSealed, onDirty });
  handlers.current = { onMode, onSealed, onDirty };

  const markDirty = useCallback((value: boolean) => {
    dirty.current = value;
    handlers.current.onDirty(value);
  }, []);

  const reload = useCallback(async () => {
    setLoad("loading");
    const result = await api("GET", path);
    if (!result.ok) {
      if (result.status === 404 || result.status === 403) {
        setLoad("none");
        handlers.current.onMode("file");
      } else setLoad("failed");
      return;
    }
    const data = result.data;
    const rawSheet = data.sheet as BoqSheetContent;
    const loaded = ratesOf(data.rates);
    version.current = Number(data.recordVersion ?? 0);
    ratesRef.current = loaded;
    setSheet(rawSheet);
    setRates(loaded);
    setSaveState("idle");
    markDirty(false);
    const sealed = typeof data.sealedFinancialEnvelopeId === "string" ? data.sealedFinancialEnvelopeId : null;
    if (existingRef.current && existingRef.current !== sealed) {
      setLoad("none");
      handlers.current.onMode("file");
      return;
    }
    setSealedId(sealed);
    if (sealed) handlers.current.onSealed(sealed);
    setLoad("ready");
    handlers.current.onMode("sheet");
  }, [path, markDirty]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /** Saves the latest rates; repeats while rates changed during a save. Resolves true when everything is saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (saving.current !== null) await saving.current;
    if (!dirty.current) return true;
    const run = (async () => {
      while (dirty.current) {
        const sent = ratesRef.current;
        dirty.current = false;
        setSaveState("saving");
        const result = await api("PUT", path, { rates: sent, recordVersion: version.current });
        if (!result.ok) {
          dirty.current = true;
          setSaveState(result.status === 409 ? "conflict" : "failed");
          return false;
        }
        version.current = Number(result.data.recordVersion ?? version.current + 1);
      }
      setSaveState("saved");
      handlers.current.onDirty(false);
      return true;
    })();
    saving.current = run;
    try {
      return await run;
    } finally {
      saving.current = null;
    }
  }, [path]);

  function changeRates(next: BoqRates) {
    ratesRef.current = next;
    setRates(next);
    markDirty(true);
    setSaveState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }

  function setRate(lineId: string, value: string | null) {
    const next = { ...ratesRef.current };
    if (value === null) delete next[lineId];
    else next[lineId] = value;
    changeRates(next);
  }

  const totals = useMemo(() => (sheet ? pricedTotals(sheet, rates) : null), [sheet, rates]);
  const linesById = useMemo(() => {
    const map = new Map<string, { ref: string; description: string }>();
    for (const section of sheet?.sections ?? []) for (const line of section.lines) map.set(line.id, line);
    return map;
  }, [sheet]);

  const number = (value: string, digits: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      minimumFractionDigits: digits,
      maximumFractionDigits: 3,
    }).format(Number(value));
  const money = (value: string) => {
    try {
      return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
        style: "currency",
        currency: sheet?.currency ?? "EGP",
      }).format(Number(value));
    } catch {
      return `${number(value, 2)} ${sheet?.currency ?? ""}`;
    }
  };

  function download() {
    if (!sheet) return;
    const bytes = sheetToXlsx(sheet, xlsxLabels, locale === "ar", ratesRef.current);
    const name = `${sheet.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "BOQ"} - priced.xlsx`;
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_TYPE }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function readFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !sheet) return;
    setFileProblem(null);
    setReading(true);
    const read = await readSpreadsheetPreview(await file.arrayBuffer());
    setReading(false);
    if (read.status !== "ready") {
      setFileProblem(copy.notWorkbook);
      return;
    }
    let best: CheckState | null = null;
    for (const candidate of read.sheets) {
      const result = readPricedRows(candidate.rows as unknown[][], sheet);
      if (result.ok && (!best || result.report.length < best.report.length || result.read > best.read))
        best = {
          fileName: file.name,
          rates: result.rates,
          report: result.report,
          unknownRows: result.unknownRows,
          read: result.read,
        };
    }
    if (!best) {
      setFileProblem(copy.notOurs);
      return;
    }
    setCheck(best);
  }

  function applyChecked() {
    if (!check || !sheet) return;
    const missingFromFile = new Set(
      check.report.filter((entry) => entry.kind === "line-missing").map((entry) => entry.lineId),
    );
    const next = { ...ratesRef.current };
    for (const section of sheet.sections)
      for (const line of section.lines) {
        if (line.kind === "provisional" || missingFromFile.has(line.id)) continue;
        if (check.rates[line.id] !== undefined) next[line.id] = check.rates[line.id];
        else delete next[line.id];
      }
    setCheck(null);
    changeRates(next);
    void flush();
  }

  async function seal() {
    setSealProblem(null);
    setSealing(true);
    if (!(await flush())) {
      setSealing(false);
      setSealProblem(copy.saveFailed);
      return;
    }
    sealCommand.current ??= `boq-seal-${crypto.randomUUID()}`;
    const result = await api("POST", `${path}/seal`, {
      commandId: sealCommand.current,
      recordVersion: version.current,
    });
    setSealing(false);
    setConfirming(false);
    if (!result.ok) {
      if (result.code === "TENDER_WINDOW_CLOSED") setSealProblem(copy.sealClosed);
      else if (result.code === "BOQ_RATES_MISSING" || result.code === "VERSION_CONFLICT") {
        sealCommand.current = null;
        setSealProblem(copy.sealNeedsRates);
        void reload();
      } else setSealProblem(copy.sealFailed);
      return;
    }
    const id = typeof result.data.sealedFinancialEnvelopeId === "string" ? result.data.sealedFinancialEnvelopeId : null;
    if (id) {
      setSealedId(id);
      handlers.current.onSealed(id);
    }
  }

  if (load === "none") return null;
  if (load === "loading") return <p className="text-muted-foreground rounded-md border p-3 text-sm">{copy.loading}</p>;
  if (load === "failed" || !sheet || !totals)
    return (
      <div className="space-y-2 rounded-md border p-3 text-sm" role="alert">
        <p>{copy.loadFailed}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void reload()}>
          {copy.retry}
        </Button>
      </div>
    );

  const locked = sealedId !== null || disabled;
  const savedText = {
    idle: "",
    pending: copy.saving,
    saving: copy.saving,
    saved: copy.saved,
    failed: copy.saveFailed,
    conflict: copy.saveConflict,
  }[saveState];

  return (
    <section className="space-y-3 rounded-md border p-3" aria-label={copy.title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{copy.title}</p>
          <p className="text-muted-foreground text-xs">{sheet.title}</p>
          {sealedId ? null : <p className="text-muted-foreground mt-1 max-w-prose text-xs">{copy.intro}</p>}
        </div>
        <p className="text-muted-foreground text-xs" aria-live="polite">
          {savedText}
          {saveState === "conflict" ? (
            <Button type="button" size="sm" variant="link" className="h-auto px-1" onClick={() => void reload()}>
              {copy.reload}
            </Button>
          ) : null}
        </p>
      </div>

      {locked ? null : (
        <BoqLibraryFill
          path={`${path}/library`}
          locale={locale}
          sheet={sheet}
          rates={rates}
          request={api}
          onApply={(filled) => {
            // Never replace a rate typed while the list was open.
            changeRates({ ...filled, ...ratesRef.current });
            void flush();
          }}
        />
      )}

      <div className="max-h-[32rem] overflow-auto rounded-md border">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <thead className="bg-muted/60 sticky top-0 z-10 text-xs">
            <tr>
              <th className="w-14 p-2 text-start font-medium">{copy.no}</th>
              <th className="p-2 text-start font-medium">{copy.description}</th>
              <th className="w-16 p-2 text-start font-medium">{copy.unit}</th>
              <th className="w-20 p-2 text-end font-medium">{copy.quantity}</th>
              <th className="w-32 p-2 text-end font-medium">{copy.rate}</th>
              <th className="w-32 p-2 text-end font-medium">{copy.amount}</th>
            </tr>
          </thead>
          {sheet.sections.map((section) => (
            <tbody key={section.id}>
              <tr className="bg-muted/30">
                <th colSpan={6} className="p-2 text-start text-xs font-semibold">
                  {section.title}
                </th>
              </tr>
              {section.lines.map((line) => {
                const missing = line.kind === "item" && line.quantity !== null && rates[line.id] === undefined;
                return (
                  <tr key={line.id} className="border-t align-top">
                    <td className="p-2 text-xs tabular-nums">
                      <bdi>{line.ref}</bdi>
                    </td>
                    <td className="p-2">
                      <p className="line-clamp-3 whitespace-pre-line" title={line.description}>
                        {line.description}
                      </p>
                      {line.kind === "provisional" ? (
                        <p className="text-muted-foreground text-xs">{copy.provisional}</p>
                      ) : null}
                      {line.kind === "rateOnly" ? (
                        <p className="text-muted-foreground text-xs">{copy.rateOnly}</p>
                      ) : null}
                    </td>
                    <td className="p-2 text-xs">{line.unit}</td>
                    <td className="p-2 text-end tabular-nums" dir="ltr">
                      {line.quantity !== null && line.kind !== "rateOnly" ? number(line.quantity, 0) : "—"}
                    </td>
                    <td className="p-1 text-end">
                      {line.kind === "provisional" ? (
                        <span className="text-muted-foreground px-1">—</span>
                      ) : (
                        <RateCell
                          label={interpolate(copy.rateFor, { ref: line.ref || line.description.slice(0, 30) })}
                          value={rates[line.id] ?? null}
                          missing={missing}
                          disabled={locked}
                          onCommit={(value) => setRate(line.id, value)}
                        />
                      )}
                    </td>
                    <td className="p-2 text-end tabular-nums" dir="ltr">
                      {totals.amounts[line.id] !== undefined ? number(totals.amounts[line.id], 2) : "—"}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t">
                <td colSpan={5} className="p-2 text-end text-xs font-medium">
                  {copy.sectionTotal} — {section.title}
                </td>
                <td className="p-2 text-end text-xs font-semibold tabular-nums" dir="ltr">
                  {number(totals.sections[section.id] ?? "0", 2)}
                </td>
              </tr>
            </tbody>
          ))}
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 p-2">
        <p className="text-sm">
          {copy.grandTotal}: <strong className="tabular-nums">{money(totals.total)}</strong>
        </p>
        {sealedId ? null : (
          <p
            className={`text-xs ${totals.missing.length ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
          >
            {totals.missing.length ? interpolate(copy.missing, { n: String(totals.missing.length) }) : copy.allPriced}
          </p>
        )}
      </div>

      {sealedId ? (
        <div className="space-y-1 rounded-md border border-emerald-600/40 p-3 text-sm" role="status">
          <p className="font-medium">✓ {copy.sealed}</p>
          <p className="text-muted-foreground text-xs">
            {interpolate(copy.sealedTotal, { total: money(totals.total) })}
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2 rounded-md border p-3">
            <p className="text-sm font-medium">{copy.excelTitle}</p>
            <p className="text-muted-foreground max-w-prose text-xs">{copy.excelHelp}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={download}>
                {copy.download}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={locked || reading}
                onClick={() => fileInput.current?.click()}
              >
                {reading ? copy.reading : copy.upload}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(event) => void readFile(event)}
              />
            </div>
            {fileProblem ? (
              <p className="text-destructive text-xs" role="alert">
                {fileProblem}
              </p>
            ) : null}
          </div>

          {check ? (
            <CheckPanel
              check={check}
              copy={copy}
              linesById={linesById}
              onUse={applyChecked}
              onCancel={() => setCheck(null)}
            />
          ) : null}

          <div className="space-y-2 rounded-md border p-3">
            <p className="text-sm font-medium">{copy.sealTitle}</p>
            <p className="text-muted-foreground max-w-prose text-xs">{copy.sealHelp}</p>
            {totals.missing.length ? <p className="text-xs">{copy.sealNeedsRates}</p> : null}
            {confirming ? (
              <div className="space-y-2" role="alertdialog" aria-label={copy.sealTitle}>
                <p className="text-sm font-medium">{interpolate(copy.sealConfirm, { total: money(totals.total) })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={sealing} onClick={() => void seal()}>
                    {sealing ? copy.sealing : copy.seal}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={sealing}
                    onClick={() => setConfirming(false)}
                  >
                    {copy.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={locked || totals.missing.length > 0 || check !== null}
                onClick={() => setConfirming(true)}
              >
                {copy.seal}
              </Button>
            )}
            {sealProblem ? (
              <p className="text-destructive text-xs" role="alert">
                {sealProblem}
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

function CheckPanel({
  check,
  copy,
  linesById,
  onUse,
  onCancel,
}: {
  check: CheckState;
  copy: (typeof boqSheetCopy)["en"]["pricing"] | (typeof boqSheetCopy)["ar"]["pricing"];
  linesById: Map<string, { ref: string; description: string }>;
  onUse: () => void;
  onCancel: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.focus();
  }, []);
  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="space-y-3 rounded-md border-2 border-amber-500/60 p-3 outline-none"
      aria-label={copy.checkTitle}
    >
      <div>
        <p className="text-sm font-semibold">{copy.checkTitle}</p>
        <p className="text-muted-foreground text-xs break-all">{check.fileName}</p>
        <p className="text-muted-foreground mt-1 text-xs">{copy.checkIntro}</p>
      </div>
      <ul className="flex flex-wrap gap-2 text-xs">
        <li className="rounded-full border px-2 py-0.5">{interpolate(copy.readCount, { n: String(check.read) })}</li>
        {check.report.length ? (
          <li className="rounded-full border border-amber-500/60 px-2 py-0.5">
            {copy.flagged}: {check.report.length}
          </li>
        ) : null}
        {check.unknownRows ? (
          <li className="rounded-full border px-2 py-0.5">
            {interpolate(copy.unknownRows, { n: String(check.unknownRows) })}
          </li>
        ) : null}
      </ul>
      {check.report.length ? (
        <ul className="max-h-64 space-y-1 overflow-auto text-xs">
          {check.report.map((entry) => {
            const line = linesById.get(entry.lineId);
            return (
              <li key={`${entry.lineId}-${entry.kind}`} className="rounded bg-amber-500/10 p-2">
                <span className="font-medium">
                  <bdi>{line?.ref}</bdi> {line?.description.slice(0, 80)}
                </span>
                <br />
                {interpolate(copy.kinds[entry.kind], { row: String(entry.row ?? ""), value: entry.value ?? "" })}
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={onUse}>
          {copy.useThem}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </section>
  );
}

function RateCell({
  label,
  value,
  missing,
  disabled,
  onCommit,
}: {
  label: string;
  value: string | null;
  missing: boolean;
  disabled: boolean;
  onCommit: (value: string | null) => void;
}) {
  const [text, setText] = useState(value ?? "");
  const [bad, setBad] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) {
      setText(value ?? "");
      setBad(false);
    }
  }, [value]);
  return (
    <input
      aria-label={label}
      aria-invalid={bad || undefined}
      inputMode="decimal"
      dir="ltr"
      disabled={disabled}
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(event) => {
        setText(event.target.value);
        const read = readDecimal(event.target.value, 2);
        setBad(read === false);
        if (read !== false) onCommit(read);
      }}
      onBlur={() => {
        focused.current = false;
        const read = readDecimal(text, 2);
        if (read !== false) setText(read ?? "");
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          const inputs = [...document.querySelectorAll<HTMLInputElement>("input[data-boq-rate]:not(:disabled)")];
          inputs[inputs.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)]?.focus();
        }
      }}
      data-boq-rate=""
      className={`bg-background h-8 w-full rounded border px-2 text-end tabular-nums disabled:opacity-70 ${
        bad ? "ring-destructive ring-2" : ""
      } ${missing && !bad ? "border-amber-500/70" : ""}`}
    />
  );
}
