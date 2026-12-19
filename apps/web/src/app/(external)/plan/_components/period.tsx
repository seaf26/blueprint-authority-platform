"use client";

import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { formatCount, interpolate } from "../../_components/format";
import styles from "../../landing.module.css";
import plan from "../plan.module.css";
import { type Period, pricePerPerson, YEAR_PAYS_MONTHS } from "../prices";

const PeriodContext = createContext<{ period: Period; setPeriod: (period: Period) => void }>({
  period: "month",
  setPeriod: () => undefined,
});

/** Holds the monthly / yearly choice for the plan prices and the bill calculator. Monthly until changed. */
export function PeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<Period>("month");
  const value = useMemo(() => ({ period, setPeriod }), [period]);
  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function usePeriod() {
  return useContext(PeriodContext).period;
}

export function PeriodToggle({ labels }: { labels: { label: string; month: string; year: string } }) {
  const { period, setPeriod } = useContext(PeriodContext);
  return (
    <fieldset className={plan.toggle}>
      <legend className="sr-only">{labels.label}</legend>
      {(["month", "year"] as const).map((option) => (
        <button
          aria-pressed={period === option}
          className={`${styles.label} ${plan.toggleButton}`}
          key={option}
          onClick={() => setPeriod(option)}
          type="button"
        >
          {labels[option]}
        </button>
      ))}
    </fieldset>
  );
}

/** A plan's price per person for the chosen period, with the other period's price underneath. */
export function PlanPrice({
  month,
  locale,
  unit,
  note,
}: {
  month: number;
  locale: DashboardLocale;
  unit: Record<Period, string>;
  note: Record<Period, string>;
}) {
  const period = usePeriod();
  return (
    <div className={plan.priceBlock}>
      <p className={plan.price}>
        <span className={plan.priceValue}>{formatCount(pricePerPerson(month, period), locale)}</span>
        <span className={`${styles.label} ${plan.priceUnit}`}>{unit[period]}</span>
      </p>
      <p className={plan.priceNote}>
        {interpolate(note[period], { price: formatCount(month * YEAR_PAYS_MONTHS, locale) })}
      </p>
    </div>
  );
}

/** The bill section's quiet second label, which names the chosen period. */
export function PeriodText({ text }: { text: Record<Period, string> }) {
  return <>{text[usePeriod()]}</>;
}
