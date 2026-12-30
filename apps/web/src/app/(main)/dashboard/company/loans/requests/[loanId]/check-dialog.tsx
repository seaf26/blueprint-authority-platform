"use client";

import { useState } from "react";

import {
  instalmentOf,
  MOST_AMOUNT,
  monthAfter,
  monthsOver,
  mostOf,
  planFits,
  planLines,
} from "@/lib/company/loan-plan.mjs";
import type { Loan } from "@/lib/company/loans";
import { monthText } from "@/lib/company/overtime";
import { readWhole } from "@/lib/company/overtime-hours.mjs";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy, moneyText, monthsText, shareText } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { moneyInputValue, parseMoneyInput } from "../../../../projects/[projectId]/project-profile.mjs";
import { FormDialog, FormField, fieldClass } from "../../../people/form-parts";

/** HR sets the months and sees the plan beside the company's limit. The server checks it again. */
export function CheckDialog({
  loan,
  locale,
  onClose,
  onSend,
}: {
  readonly loan: Loan;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSend: (plan: { months: number; firstMonth: string; payMinor: number | null }) => Promise<string | null>;
}) {
  const copy = companyLoansCopy[locale];
  const [months, setMonths] = useState(String(loan.months));
  const [firstMonth, setFirstMonth] = useState(
    loan.firstMonth && loan.firstMonth >= loan.thisMonth ? loan.firstMonth : "",
  );
  const [pay, setPay] = useState(moneyInputValue(loan.payMinor));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const count = readWhole(months) ?? 0;
  const payMinor = loan.needsPay ? (parseMoneyInput(pay) ?? 0) : null;
  const isPlan = planFits(loan.amountMinor, count);
  const most = mostOf(loan, payMinor);
  const over =
    isPlan && firstMonth && most !== null
      ? monthsOver(planLines(loan.amountMinor, count, firstMonth), loan.others, most)
      : [];
  const alsoTaken = Math.max(0, ...loan.others.map(({ amountMinor }) => amountMinor));

  async function send() {
    if (!isPlan) return setError(copy.needMonths);
    if (!firstMonth) return setError(copy.needFirst);
    if (payMinor !== null && (payMinor < 1 || payMinor > MOST_AMOUNT)) return setError(copy.needPay);
    if (over.length > 0) return setError(copy.errors.overLimit);
    setPending(true);
    setError(null);
    const problem = await onSend({ months: count, firstMonth, payMinor });
    setPending(false);
    setError(problem);
  }

  return (
    <FormDialog
      open
      copy={{ save: copy.toDirector, saving: copy.saving, cancel: copy.cancel }}
      error={error}
      hint={copy.checkHint}
      locale={locale}
      pending={pending}
      title={copy.check}
      onClose={onClose}
      onSubmit={send}
    >
      <FormField label={copy.months}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="ltr"
          inputMode="numeric"
          maxLength={3}
          value={months}
          onChange={(event) => setMonths(event.target.value)}
        />
      </FormField>
      <FormField label={copy.firstMonth}>
        <select className={fieldClass} value={firstMonth} onChange={(event) => setFirstMonth(event.target.value)}>
          <option value="">{copy.choose}</option>
          {Array.from({ length: 13 }, (_, index) => monthAfter(loan.thisMonth, index)).map((month) => (
            <option key={month} value={month}>
              {monthText(month, locale)}
            </option>
          ))}
        </select>
      </FormField>
      {loan.needsPay ? (
        <FormField
          wide
          hint={fill(copy.payHint, { share: shareText(loan.mostShare ?? 0, locale) })}
          label={`${copy.pay} (${copy.amountHint})`}
        >
          <input
            autoComplete="off"
            className={fieldClass}
            dir="ltr"
            inputMode="decimal"
            maxLength={14}
            value={pay}
            onChange={(event) => setPay(event.target.value)}
          />
        </FormField>
      ) : null}
      <div className="bg-muted/40 grid gap-1 rounded-md p-3 text-sm sm:col-span-2" role="status">
        <p>
          {copy.amount}: {moneyText(loan.amountMinor, locale)}
        </p>
        {isPlan ? (
          <p>
            {count === 1
              ? fill(copy.once, { amount: moneyText(loan.amountMinor, locale) })
              : fill(copy.thisIs, {
                  amount: moneyText(instalmentOf(loan.amountMinor, count), locale),
                  months: monthsText(count, locale),
                })}
          </p>
        ) : null}
        {alsoTaken > 0 ? <p>{fill(copy.otherLoans, { amount: moneyText(alsoTaken, locale) })}</p> : null}
        {most === null ? null : <p>{fill(copy.mostIs, { amount: moneyText(most, locale) })}</p>}
        {over.length > 0 ? (
          <p className="text-destructive font-medium">
            {fill(copy.isOver, { month: monthText(over[0].month, locale), total: moneyText(over[0].total, locale) })}
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}
