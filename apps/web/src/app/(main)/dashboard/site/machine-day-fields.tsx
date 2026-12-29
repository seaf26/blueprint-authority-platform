"use client";

import { useEffect, useId, useState } from "react";

import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fillText } from "@/lib/company/equipment";
import {
  figure,
  hoursCopy,
  isSiteMachines,
  type Operator,
  type SiteMachine,
  type SiteMachines,
} from "@/lib/company/equipment-hours";
import { emptyDayRow, highFuel } from "@/lib/company/equipment-use.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { keepSiteList, readSiteList } from "@/lib/offline/client";

export type DayRow = ReturnType<typeof emptyDayRow>;
export type DayRows = Record<string, DayRow>;
export type DayMachines = { machines: SiteMachine[]; operators: Operator[]; fromPhone: boolean };

const NOTHING: DayMachines = { machines: [], operators: [], fromPhone: false };

/** The machines on the site that day; with no signal, the last ones this phone saw there. */
export function useDayMachines(contractId: string, date: string): DayMachines {
  const [day, setDay] = useState<DayMachines>(NOTHING);
  useEffect(() => {
    if (!contractId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let active = true;
    const key = `site-machines:${contractId}`;
    const show = (site: SiteMachines, fromPhone: boolean) => {
      if (active) setDay({ machines: site.canRecord ? site.machines : [], operators: site.operators, fromPhone });
    };
    const fromPhone = async () => {
      const kept = await readSiteList<SiteMachines>(key);
      if (!kept || !isSiteMachines(kept.value)) return;
      // What was recorded and usual belongs to the day it was read for; only the names still hold.
      show({ ...kept.value, machines: kept.value.machines.map((machine) => ({ ...machine, already: [] })) }, true);
    };
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-machines?date=${date}`, { cache: "no-store" })
      .then(async (response) => {
        const site = response.ok ? (await response.json().catch(() => null))?.data : null;
        if (isSiteMachines(site)) {
          show(site, false);
          void keepSiteList(key, site);
        } else if (response.status >= 500) await fromPhone();
        else if (active) setDay(NOTHING);
      })
      .catch(fromPhone);
    return () => {
      active = false;
    };
  }, [contractId, date]);
  return day;
}

type Props = {
  locale: DashboardLocale;
  day: DayMachines;
  rows: DayRows;
  disabled: boolean;
  /** After the report was sent, the same figures are changed here for its correction. */
  correcting: boolean;
  onChange: (rows: DayRows) => void;
  onAddToReport: (names: string[]) => void;
};

/**
 * Hours, fuel and operator of each machine on the site, inside the daily report form (spec 375). They are saved beside
 * the report for the contractor's own company and are never written into the report the owner and consultant read.
 */
export function MachineDayFields({ locale, day, rows, disabled, correcting, onChange, onAddToReport }: Props) {
  const copy = hoursCopy[locale];
  const headingId = useId();
  const listId = useId();
  if (day.machines.length === 0) return null;
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby={headingId}>
      <div className="space-y-1">
        <h3 id={headingId} className="font-medium">
          {copy.today}
        </h3>
        <p className="text-muted-foreground text-sm">{correcting ? copy.correct : copy.todayHelp}</p>
        {day.fromPhone ? <p className="text-warning text-sm">{copy.offline}</p> : null}
      </div>
      <datalist id={listId}>
        {day.operators.map((operator) => (
          <option
            key={`${operator.personId}-${operator.name}`}
            value={(locale === "ar" ? operator.nameAr : null) ?? operator.name}
          />
        ))}
      </datalist>
      <ul className="divide-y">
        {day.machines.map((machine) => (
          <MachineRow
            key={machine.id}
            locale={locale}
            machine={machine}
            row={rows[machine.id] ?? emptyDayRow()}
            operatorsId={listId}
            disabled={disabled}
            onChange={(row) => onChange({ ...rows, [machine.id]: row })}
          />
        ))}
      </ul>
      {correcting ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => onAddToReport(day.machines.map(({ name, code }) => `${name} ${code}`))}
          >
            {copy.addToReport}
          </Button>
          <p className="text-muted-foreground text-xs">{copy.addHelp}</p>
        </div>
      )}
    </section>
  );
}

function MachineRow({
  locale,
  machine,
  row,
  operatorsId,
  disabled,
  onChange,
}: {
  locale: DashboardLocale;
  machine: SiteMachine;
  row: DayRow;
  operatorsId: string;
  disabled: boolean;
  onChange: (row: DayRow) => void;
}) {
  const copy = hoursCopy[locale];
  const name = `${machine.name} ${machine.code}`;
  const rate = highFuel(row, machine.usualPerHour);
  const numbers = [
    { key: "worked", label: copy.workedField, max: 24 },
    { key: "idle", label: copy.idleField, max: 24 },
    { key: "fuel", label: copy.fuelField, max: 20_000 },
  ] as const;
  return (
    <li className="space-y-2 py-3">
      <p className="text-sm font-medium" dir="auto">
        {machine.name} <span className="text-muted-foreground font-normal">{machine.code}</span>
      </p>
      {machine.already.map((other) => (
        <p key={`${other.by}-${other.worked}-${other.idle}`} className="text-muted-foreground text-sm">
          {fillText(copy.already, {
            name: other.by,
            worked: figure(other.worked, locale),
            idle: figure(other.idle, locale),
          })}
        </p>
      ))}
      <div className="grid grid-cols-3 items-end gap-3 lg:grid-cols-[6rem_6rem_7rem_1fr_1fr]">
        {numbers.map(({ key, label, max }) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: the control is the input inside the label.
          <label key={key} className="space-y-1 text-xs">
            <span>{label}</span>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              max={max}
              step="any"
              aria-label={`${label}, ${name}`}
              disabled={disabled}
              value={row[key]}
              onChange={(event) => onChange({ ...row, [key]: event.target.value })}
            />
          </label>
        ))}
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the input inside the label. */}
        <label className="col-span-3 space-y-1 text-xs sm:col-span-1 sm:col-start-auto">
          <span>{copy.operator}</span>
          <Input
            dir="auto"
            maxLength={160}
            list={operatorsId}
            aria-label={`${copy.operator}, ${name}`}
            disabled={disabled}
            value={row.operator}
            onChange={(event) => onChange({ ...row, operator: event.target.value })}
          />
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the input inside the label. */}
        <label className="col-span-3 space-y-1 text-xs sm:col-span-2 lg:col-span-1">
          <span>{copy.noteField}</span>
          <Input
            dir="auto"
            maxLength={300}
            aria-label={`${copy.noteField}, ${name}`}
            disabled={disabled}
            value={row.note}
            onChange={(event) => onChange({ ...row, note: event.target.value })}
          />
        </label>
      </div>
      {rate === null ? null : (
        <p className="text-warning flex gap-2 text-sm" role="status">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {fillText(copy.highNow, {
            machine: name,
            rate: figure(Math.round(rate * 10) / 10, locale),
            usual: figure(machine.usualPerHour ?? 0, locale),
          })}
        </p>
      )}
    </li>
  );
}
