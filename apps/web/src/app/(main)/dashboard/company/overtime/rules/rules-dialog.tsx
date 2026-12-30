"use client";

import { type ReactNode, useState } from "react";

import { shiftMonth } from "@/lib/company/attendance-marks.mjs";
import { monthText, OVERTIME_API, type OvertimeRules, type OvertimeRulesInput } from "@/lib/company/overtime";
import { overtimeMinutes, readHours, readWhole, writeHours } from "@/lib/company/overtime-hours.mjs";
import { sendPeople } from "@/lib/company/people";
import { companyOvertimeCopy, overtimeError } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../../people/form-parts";

const LIMITS = ["mostDay", "mostMonth", "mostYear"] as const;
const RATES = ["dayRate", "nightRate", "restRate", "holidayRate"] as const;

/** The company's own rules. Every field starts empty the first time: the app suggests no rate, limit or night time. */
export function RulesDialog({
  before,
  thisMonth,
  locale,
  onClose,
  onSaved,
}: {
  readonly before: OvertimeRulesInput | null;
  readonly thisMonth: string;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSaved: (next: OvertimeRules) => void;
}) {
  const copy = companyOvertimeCopy[locale];
  const [fromMonth, setFromMonth] = useState("");
  const [night, setNight] = useState(before ? (before.nightFrom ? "yes" : "no") : "");
  const [nightFrom, setNightFrom] = useState(before?.nightFrom ?? "");
  const [nightTo, setNightTo] = useState(before?.nightTo ?? "");
  const [limits, setLimits] = useState({
    mostDay: writeHours(before?.mostDay ?? null),
    mostMonth: writeHours(before?.mostMonth ?? null),
    mostYear: writeHours(before?.mostYear ?? null),
  });
  const [extraFrom, setExtraFrom] = useState(before ? String(before.extraFrom) : "");
  const [rates, setRates] = useState({
    dayRate: before?.dayRate == null ? "" : String(before.dayRate),
    nightRate: before?.nightRate == null ? "" : String(before.nightRate),
    restRate: before?.restRate == null ? "" : String(before.restRate),
    holidayRate: before?.holidayRate == null ? "" : String(before.holidayRate),
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const months = Array.from({ length: 25 }, (_, index) => shiftMonth(thisMonth, index - 12));
  const hasNight = night === "yes";

  async function save() {
    if (!fromMonth) return setError(copy.needMonth);
    if (!night || (hasNight && overtimeMinutes(nightFrom, nightTo) === 0)) return setError(copy.needNight);
    const most = LIMITS.map((key) => (limits[key].trim() ? readHours(limits[key]) : null));
    if (
      LIMITS.some((key, index) => limits[key].trim() && most[index] === null) ||
      most.every((entry) => entry === null)
    )
      return setError(copy.needMost);
    const minutes = readWhole(extraFrom);
    if (minutes === null || minutes < 1 || minutes > 240) return setError(copy.needExtra);
    const percents = RATES.map((key) =>
      rates[key].trim() && (key !== "nightRate" || hasNight) ? (readWhole(rates[key]) ?? 0) : null,
    );
    if (percents.some((rate) => rate !== null && (rate < 100 || rate > 1000))) return setError(copy.needRates);
    const rules: OvertimeRulesInput = {
      fromMonth,
      nightFrom: hasNight ? nightFrom : null,
      nightTo: hasNight ? nightTo : null,
      mostDay: most[0],
      mostMonth: most[1],
      mostYear: most[2],
      extraFrom: minutes,
      dayRate: percents[0],
      nightRate: percents[1],
      restRate: percents[2],
      holidayRate: percents[3],
    };
    setPending(true);
    setError(null);
    const result = await sendPeople<OvertimeRules>(`${OVERTIME_API}/rules`, "POST", { rules });
    setPending(false);
    if (result.ok) return onSaved(result.data);
    setError(overtimeError(copy, result.status, result.code));
  }

  const number = (value: string, onChange: (value: string) => void) => (
    <input
      autoComplete="off"
      className={fieldClass}
      dir="ltr"
      inputMode="decimal"
      maxLength={7}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={copy.rulesHint}
      locale={locale}
      pending={pending}
      title={copy.rulesTitle}
      onClose={onClose}
      onSubmit={save}
    >
      <FormField wide label={copy.fromMonth}>
        <select className={fieldClass} value={fromMonth} onChange={(event) => setFromMonth(event.target.value)}>
          <option value="">{copy.choose}</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {monthText(month, locale)}
            </option>
          ))}
        </select>
      </FormField>
      <Group title={copy.mostTitle} hint={copy.mostHint}>
        {LIMITS.map((key) => (
          <FormField key={key} label={copy[key]}>
            {number(limits[key], (value) => setLimits((current) => ({ ...current, [key]: value })))}
          </FormField>
        ))}
      </Group>
      <FormField wide hint={copy.extraFromHint} label={copy.extraFrom}>
        {number(extraFrom, setExtraFrom)}
      </FormField>
      <FormField wide label={copy.nightQuestion}>
        <select className={fieldClass} value={night} onChange={(event) => setNight(event.target.value)}>
          <option value="">{copy.choose}</option>
          <option value="yes">{copy.nightYes}</option>
          <option value="no">{copy.nightNo}</option>
        </select>
      </FormField>
      {hasNight ? (
        <>
          <FormField label={copy.nightFrom}>
            <input
              className={fieldClass}
              type="time"
              value={nightFrom}
              onChange={(event) => setNightFrom(event.target.value)}
            />
          </FormField>
          <FormField label={copy.nightTo}>
            <input
              className={fieldClass}
              type="time"
              value={nightTo}
              onChange={(event) => setNightTo(event.target.value)}
            />
          </FormField>
        </>
      ) : null}
      <Group title={copy.ratesTitle} hint={copy.ratesHint}>
        {RATES.filter((key) => key !== "nightRate" || hasNight).map((key) => (
          <FormField key={key} label={copy.rates[key]}>
            {number(rates[key], (value) => setRates((current) => ({ ...current, [key]: value })))}
          </FormField>
        ))}
      </Group>
    </FormDialog>
  );
}

function Group({
  title,
  hint,
  children,
}: {
  readonly title: string;
  readonly hint: string;
  readonly children: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 gap-2 text-sm sm:col-span-2">
      <legend className="mb-1 font-medium">{title}</legend>
      <p className="text-muted-foreground text-xs">{hint}</p>
      <div className="grid gap-3 sm:grid-cols-3">{children}</div>
    </fieldset>
  );
}
