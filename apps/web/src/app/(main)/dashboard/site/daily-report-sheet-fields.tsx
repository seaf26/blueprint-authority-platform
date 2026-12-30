"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import {
  type DailyReportSheet,
  dailyReportSheetCopy,
  emptyRow,
  MAX_SHEET_ROWS,
  SHEET_COLUMNS,
  SHEET_TABLES,
  type SheetTable,
  WEATHER_CONDITIONS,
  type WeatherCondition,
} from "@/lib/site/daily-report-sheet";

/** Empty box → no number; anything else → a whole number of 0 or more. */
const countFromInput = (raw: string) => (raw === "" ? null : Math.max(0, Math.trunc(Number(raw)) || 0));

/** Whole numbers get a number pad; quantities with decimals get a decimal pad. */
const INPUT_MODE: Partial<Record<string, "numeric" | "decimal">> = { count: "numeric", number: "decimal" };

const selectClass = "min-h-9 w-full rounded-md border bg-background px-3 py-1 text-sm disabled:opacity-70";

/** Paper-form details of the daily report (owner request 2026-12-08): weather choice, readings and five tables. */
export function DailyReportSheetFields({
  locale,
  contractId,
  sheet,
  disabled,
  onChange,
}: {
  locale: DashboardLocale;
  contractId: string;
  sheet: DailyReportSheet;
  disabled: boolean;
  /** Receives an update built on the latest sheet, so quick edits never overwrite each other. */
  onChange: (update: (current: DailyReportSheet) => DailyReportSheet) => void;
}) {
  const copy = dailyReportSheetCopy[locale];
  /** The author's own company rate library, for the optional "library item" column (spec 346); hidden when empty. */
  const [rateItems, setRateItems] = useState<{ id: string; code: string; description: string; unit: string }[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/company/rate-items", { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (payload: { data?: { items?: { id: string; code: string; description: string; unit: string }[] } } | null) => {
          if (live && Array.isArray(payload?.data?.items)) setRateItems(payload.data.items);
        },
      )
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  /** The contract's BOQ items for the optional "BOQ item" column (spec 381); hidden when they cannot be read. */
  const [boqItems, setBoqItems] = useState<{ code: string; description: string; unit: string | null }[]>([]);
  useEffect(() => {
    let live = true;
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/work-items`, { credentials: "same-origin" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { data?: { items?: { code: string; description: string; unit: string | null }[] } } | null) => {
        if (live && Array.isArray(payload?.data?.items)) setBoqItems(payload.data.items);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [contractId]);

  type Row = Record<string, string | number | null>;
  function setRows(table: SheetTable, update: (rows: Row[]) => Row[]) {
    onChange((current) => ({ ...current, [table]: update(current[table] as Row[]) }));
  }

  return (
    <fieldset className="flex flex-col gap-4 rounded-md border p-4" disabled={disabled}>
      <legend className="px-1 font-medium">{copy.sectionTitle}</legend>
      <p className="text-muted-foreground text-sm">{copy.sectionHint}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Label>
          {copy.weatherCondition}
          <select
            className={selectClass}
            value={sheet.weatherCondition ?? ""}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                weatherCondition: (event.target.value || null) as WeatherCondition | null,
              }))
            }
          >
            <option value="">{copy.notSet}</option>
            {WEATHER_CONDITIONS.map((condition) => (
              <option key={condition} value={condition}>
                {copy.weather[condition]}
              </option>
            ))}
          </select>
        </Label>
        <Label>
          {copy.temperature}
          <Input
            value={sheet.temperature ?? ""}
            maxLength={20}
            dir="ltr"
            placeholder="32 °C"
            onChange={(event) => onChange((current) => ({ ...current, temperature: event.target.value }))}
          />
        </Label>
        <Label>
          {copy.humidity}
          <Input
            value={sheet.humidity ?? ""}
            maxLength={20}
            dir="ltr"
            placeholder="45 %"
            onChange={(event) => onChange((current) => ({ ...current, humidity: event.target.value }))}
          />
        </Label>
      </div>
      {SHEET_TABLES.map((table) => {
        const rows = sheet[table] as Record<string, string | number | null>[];
        const labels = copy.tables[table] as Record<string, string>;
        return (
          <section key={table} className="flex flex-col gap-2" aria-label={labels.title}>
            <h4 className="text-sm font-medium">{labels.title}</h4>
            {rows.map((row, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity of their own; order is the identity.
              <div key={index} className="grid items-end gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))_auto]">
                {SHEET_COLUMNS[table].map((column) => {
                  if (column.kind === "boqItem") {
                    const code = typeof row[column.key] === "string" ? (row[column.key] as string) : "";
                    if (boqItems.length === 0 && !code) return null;
                    return (
                      <Label key={column.key} className="text-xs">
                        {labels[column.key]}
                        <select
                          className={selectClass}
                          value={code}
                          onChange={(event) => {
                            const value = event.target.value || null;
                            const item = boqItems.find((one) => one.code === value);
                            setRows(table, (latest) =>
                              latest.map((current, at) =>
                                at === index
                                  ? { ...current, [column.key]: value, unit: current.unit || (item?.unit ?? null) }
                                  : current,
                              ),
                            );
                          }}
                        >
                          <option value="">{copy.notSet}</option>
                          {/* A saved choice stays while the list is still loading or there is no signal. */}
                          {code && !boqItems.some((item) => item.code === code) ? (
                            <option value={code}>{code}</option>
                          ) : null}
                          {boqItems.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.code} · {oneLanguage(item.description, locale).slice(0, 40)}
                            </option>
                          ))}
                        </select>
                      </Label>
                    );
                  }
                  if (column.kind === "rateItem") {
                    if (rateItems.length === 0) return null;
                    return (
                      <Label key={column.key} className="text-xs">
                        {labels[column.key]}
                        <select
                          className={selectClass}
                          value={typeof row[column.key] === "string" ? (row[column.key] as string) : ""}
                          onChange={(event) => {
                            const value = event.target.value || null;
                            const item = rateItems.find((one) => one.id === value);
                            setRows(table, (latest) =>
                              latest.map((current, at) =>
                                at === index
                                  ? { ...current, [column.key]: value, unit: current.unit || (item?.unit ?? null) }
                                  : current,
                              ),
                            );
                          }}
                        >
                          <option value="">{copy.notSet}</option>
                          {rateItems.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.code} · {item.description.slice(0, 40)}
                            </option>
                          ))}
                        </select>
                      </Label>
                    );
                  }
                  return (
                    <Label key={column.key} className="text-xs">
                      {labels[column.key]}
                      <Input
                        type={column.kind === "count" ? "number" : "text"}
                        min={column.kind === "count" ? 0 : undefined}
                        max={column.kind === "count" ? column.max : undefined}
                        maxLength={column.kind === "text" ? column.max : undefined}
                        inputMode={INPUT_MODE[column.kind]}
                        value={row[column.key] ?? ""}
                        onChange={(event) => {
                          const raw = event.target.value;
                          const value = column.kind === "count" ? countFromInput(raw) : raw;
                          setRows(table, (latest) =>
                            latest.map((current, at) => (at === index ? { ...current, [column.key]: value } : current)),
                          );
                        }}
                      />
                    </Label>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`${copy.removeRow} ${index + 1}`}
                  onClick={() => setRows(table, (latest) => latest.filter((_, at) => at !== index))}
                >
                  ×
                </Button>
              </div>
            ))}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rows.length >= MAX_SHEET_ROWS}
                onClick={() =>
                  setRows(table, (latest) => (latest.length >= MAX_SHEET_ROWS ? latest : [...latest, emptyRow(table)]))
                }
              >
                {copy.addRow}
              </Button>
            </div>
          </section>
        );
      })}
      <Label>
        {copy.notes}
        <textarea
          className="bg-background min-h-20 w-full rounded-md border px-3 py-2 text-sm"
          maxLength={2000}
          value={sheet.notes ?? ""}
          onChange={(event) => onChange((current) => ({ ...current, notes: event.target.value }))}
        />
      </Label>
    </fieldset>
  );
}
