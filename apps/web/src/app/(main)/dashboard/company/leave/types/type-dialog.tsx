"use client";

import { useState } from "react";

import { LEAVE_API, type LeaveTypeInput, type LeaveTypes, weekdayNames, yearText } from "@/lib/company/leave";
import { readDays } from "@/lib/company/leave-days.mjs";
import { sendPeople } from "@/lib/company/people";
import { companyLeaveCopy, leaveError } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../../people/form-parts";

/** The company's own type. Every field starts empty for a new one: the app suggests no name and no number. */
export function TypeDialog({
  typeId,
  before,
  thisYear,
  locale,
  onClose,
  onSaved,
}: {
  readonly typeId: string | null;
  readonly before: LeaveTypeInput | null;
  readonly thisYear: number;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSaved: (next: LeaveTypes) => void;
}) {
  const copy = companyLeaveCopy[locale];
  const [nameEn, setNameEn] = useState(before?.nameEn ?? "");
  const [nameAr, setNameAr] = useState(before?.nameAr ?? "");
  const [yearly, setYearly] = useState(before ? (before.daysPerYear === null ? "no" : "yes") : "");
  const [days, setDays] = useState(before?.daysPerYear == null ? "" : String(before.daysPerYear));
  const [fromYear, setFromYear] = useState(thisYear);
  const [weekdays, setWeekdays] = useState<number[]>(before?.uncountedWeekdays ?? []);
  const [asksPaper, setAsksPaper] = useState(before?.asksPaper ?? false);
  const [isOffered, setIsOffered] = useState(before?.isOffered ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    const number = readDays(days);
    if (!nameEn.trim() && !nameAr.trim()) return setError(copy.needName);
    if (yearly === "" || (yearly === "yes" && (number === null || number < 1 || !Number.isInteger(number))))
      return setError(copy.needDays);
    setPending(true);
    setError(null);
    const result = await sendPeople<LeaveTypes>(`${LEAVE_API}/types`, "POST", {
      typeId,
      type: {
        nameEn: nameEn.trim() || null,
        nameAr: nameAr.trim() || null,
        daysPerYear: yearly === "yes" ? number : null,
        uncountedWeekdays: weekdays,
        asksPaper,
        isOffered,
        fromYear,
      },
    });
    setPending(false);
    if (result.ok) return onSaved(result.data);
    setError(leaveError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={copy.typeHint}
      locale={locale}
      pending={pending}
      title={copy.typeTitle}
      onClose={onClose}
      onSubmit={save}
    >
      <FormField hint={copy.oneName} label={copy.nameEn}>
        <input
          className={fieldClass}
          dir="ltr"
          maxLength={80}
          value={nameEn}
          onChange={(event) => setNameEn(event.target.value)}
        />
      </FormField>
      <FormField label={copy.nameAr}>
        <input
          className={fieldClass}
          dir="rtl"
          maxLength={80}
          value={nameAr}
          onChange={(event) => setNameAr(event.target.value)}
        />
      </FormField>
      <FormField wide label={copy.yearly}>
        <select className={fieldClass} value={yearly} onChange={(event) => setYearly(event.target.value)}>
          <option value="" />
          <option value="yes">{copy.yearlyYes}</option>
          <option value="no">{copy.yearlyNo}</option>
        </select>
      </FormField>
      {yearly === "yes" ? (
        <FormField label={copy.daysPerYear}>
          <input
            autoComplete="off"
            className={fieldClass}
            dir="ltr"
            inputMode="numeric"
            maxLength={3}
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        </FormField>
      ) : null}
      <FormField label={copy.startsIn}>
        <select className={fieldClass} value={fromYear} onChange={(event) => setFromYear(Number(event.target.value))}>
          {[thisYear - 1, thisYear, thisYear + 1].map((year) => (
            <option key={year} value={year}>
              {yearText(year, locale)}
            </option>
          ))}
        </select>
      </FormField>
      <fieldset className="grid gap-1 text-sm sm:col-span-2">
        <legend className="font-medium">{copy.weekdays}</legend>
        <div className="flex flex-wrap gap-x-4">
          {weekdayNames(locale).map((name, day) => (
            <Tick
              key={name}
              checked={weekdays.includes(day)}
              label={name}
              onChange={(on) =>
                setWeekdays((current) =>
                  on ? [...current, day].sort((a, b) => a - b) : current.filter((entry) => entry !== day),
                )
              }
            />
          ))}
        </div>
        <span className="text-muted-foreground text-xs">{copy.weekdaysHint}</span>
      </fieldset>
      <div className="grid text-sm sm:col-span-2">
        <Tick checked={asksPaper} label={copy.asksPaper} onChange={setAsksPaper} />
        <Tick checked={isOffered} label={copy.offered} onChange={setIsOffered} />
      </div>
    </FormDialog>
  );
}

function Tick({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2 md:min-h-9">
      <input
        checked={checked}
        className="size-5 shrink-0"
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
