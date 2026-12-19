"use client";

import { type ReactNode, useState } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { PricingCopy } from "@/lib/i18n/pricing-copy";

import { formatCount, formatPlural } from "../../_components/format";
import styles from "../../landing.module.css";
import plan from "../plan.module.css";
import { PEOPLE, pricePerPerson } from "../prices";
import { usePeriod } from "./period";

type BillPlan = { id: string; name: string; month: number; maxPeople: number | null };

const keepInRange = (value: number) => Math.min(PEOPLE.max, Math.max(PEOPLE.min, value));

/** Reads a typed number in Western or Arabic digits; null when there is no number. */
function readNumber(text: string) {
  const western = text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");
  return western ? Number.parseInt(western, 10) : null;
}

/** Type how many people your company has and see the bill on each plan, for the chosen period. */
export function BillCalculator({
  intro,
  copy,
  plans,
  locale,
}: {
  intro: ReactNode;
  copy: PricingCopy["bill"];
  plans: BillPlan[];
  locale: DashboardLocale;
}) {
  const period = usePeriod();
  const [people, setPeople] = useState<number>(PEOPLE.start);
  const [draft, setDraft] = useState(() => formatCount(PEOPLE.start, locale));

  const choose = (value: number) => {
    const next = keepInRange(value);
    setPeople(next);
    setDraft(formatCount(next, locale));
  };

  return (
    <div className={plan.bill}>
      <div className={plan.billMain}>
        {intro}
        <div className={plan.peopleField}>
          <label className={`${styles.label} ${styles.muted}`} htmlFor="people-count">
            {copy.input}
          </label>
          <div className={plan.stepper}>
            <button
              aria-label={copy.fewer}
              className={plan.stepButton}
              disabled={people <= PEOPLE.min}
              onClick={() => choose(people - 1)}
              type="button"
            >
              −
            </button>
            <input
              autoComplete="off"
              className={plan.peopleInput}
              id="people-count"
              inputMode="numeric"
              onBlur={() => setDraft(formatCount(people, locale))}
              onChange={(event) => {
                setDraft(event.target.value);
                const typed = readNumber(event.target.value);
                if (typed !== null) setPeople(keepInRange(typed));
              }}
              type="text"
              value={draft}
            />
            <button
              aria-label={copy.more}
              className={plan.stepButton}
              disabled={people >= PEOPLE.max}
              onClick={() => choose(people + 1)}
              type="button"
            >
              +
            </button>
          </div>
        </div>
      </div>
      <section aria-label={copy.results} aria-live="polite" className={plan.billRows}>
        {plans.map((item) => {
          const each = pricePerPerson(item.month, period);
          const tooMany = item.maxPeople !== null && people > item.maxPeople;
          return (
            <div className={plan.billRow} key={item.id}>
              <div className={plan.billWho}>
                <span className={plan.billName}>{item.name}</span>
                <span className={`${styles.label} ${styles.muted}`}>
                  {formatPlural(people, copy.people, locale)} × {formatCount(each, locale)}
                </span>
              </div>
              {tooMany ? (
                <p className={plan.billTooMany}>{copy.starterTooSmall}</p>
              ) : (
                <p className={plan.billTotal}>
                  <span className={plan.billValue}>{formatCount(each * people, locale)}</span>
                  <span className={`${styles.label} ${plan.priceUnit}`}>{copy.total[period]}</span>
                </p>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
