"use client";

import { useState } from "react";

import { MOST_AMOUNT, monthAfter } from "@/lib/company/loan-plan.mjs";
import type { Loan, LoanEntry } from "@/lib/company/loans";
import { monthText } from "@/lib/company/overtime";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy, moneyText } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { moneyInputValue, parseMoneyInput } from "../../../../projects/[projectId]/project-profile.mjs";
import { FormDialog, FormField, fieldClass } from "../../../people/form-parts";

type Send<T> = (value: T) => Promise<string | null>;

/** The day the money was handed over. The app moves none. */
export function PaidDialog({
  loan,
  locale,
  onClose,
  onSend,
}: {
  readonly loan: Loan;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSend: Send<string>;
}) {
  const copy = companyLoansCopy[locale];
  const [day, setDay] = useState(loan.today);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    if (!day) return setError(copy.needDay);
    setPending(true);
    setError(null);
    const problem = await onSend(day);
    setPending(false);
    setError(problem);
  }

  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={copy.paidHint}
      locale={locale}
      pending={pending}
      title={copy.paidTitle}
      onClose={onClose}
      onSubmit={send}
    >
      <FormField wide label={copy.paidDay}>
        <input
          className={fieldClass}
          max={loan.today}
          min={loan.approvedOn ?? undefined}
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}

export type RepayEntry = Omit<LoanEntry, "id" | "enteredBy" | "takenOut"> & {
  reason: string | null;
  limitSeen: boolean;
};

/** What came back: from a month's salary, nothing in a month, or by hand. */
export function RepayDialog({
  loan,
  locale,
  mustSee,
  onClose,
  onSend,
}: {
  readonly loan: Loan;
  readonly locale: DashboardLocale;
  /** The server said this month passes the company's limit. */
  readonly mustSee: boolean;
  readonly onClose: () => void;
  readonly onSend: Send<RepayEntry>;
}) {
  const copy = companyLoansCopy[locale];
  // Months of the plan that began and have no entry yet.
  const months: string[] = [];
  for (let month = loan.firstMonth ?? loan.thisMonth; month <= loan.thisMonth; month = monthAfter(month))
    if (!loan.entries.some((entry) => !entry.takenOut && entry.month === month)) months.push(month);
  const planned = Math.min(loan.leftMinor, loan.instalmentMinor);
  const [kind, setKind] = useState<LoanEntry["kind"] | "">("");
  const [month, setMonth] = useState(months[0] ?? "");
  const [day, setDay] = useState(loan.today);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [seen, setSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function choose(next: LoanEntry["kind"] | "") {
    setKind(next);
    setSeen(false);
    setAmount(next === "salary" ? moneyInputValue(planned) : "");
  }

  async function send() {
    if (!kind) return setError(copy.needKind);
    if (kind !== "hand" && !month) return setError(copy.needMonth);
    if (kind === "hand" && !day) return setError(copy.needDay);
    const amountMinor = kind === "skipped" ? 0 : (parseMoneyInput(amount) ?? 0);
    if (kind !== "skipped" && (amountMinor < 1 || amountMinor > MOST_AMOUNT)) return setError(copy.needAmount);
    if (amountMinor > loan.leftMinor) return setError(copy.errors.tooMuch);
    if (kind === "skipped" && !reason.trim()) return setError(copy.needReason);
    setPending(true);
    setError(null);
    const problem = await onSend({
      kind,
      month: kind === "hand" ? null : month,
      day: kind === "hand" ? day : null,
      amountMinor,
      reason: kind === "skipped" ? reason.trim() : null,
      limitSeen: mustSee && seen,
    });
    setPending(false);
    setError(problem);
  }

  const kinds = (["salary", "skipped", "hand"] as const).filter((entry) => entry === "hand" || months.length > 0);
  return (
    <FormDialog
      open
      copy={copy}
      error={error}
      hint={copy.recordHint}
      locale={locale}
      pending={pending}
      title={copy.record}
      onClose={onClose}
      onSubmit={send}
    >
      <FormField wide label={copy.kind}>
        <select
          className={fieldClass}
          value={kind}
          onChange={(event) => choose(event.target.value as LoanEntry["kind"] | "")}
        >
          <option value="">{copy.choose}</option>
          {kinds.map((entry) => (
            <option key={entry} value={entry}>
              {copy.kindChoices[entry]}
            </option>
          ))}
        </select>
      </FormField>
      {kind === "salary" || kind === "skipped" ? (
        <FormField label={copy.month}>
          <select className={fieldClass} value={month} onChange={(event) => setMonth(event.target.value)}>
            {months.map((entry) => (
              <option key={entry} value={entry}>
                {monthText(entry, locale)}
              </option>
            ))}
          </select>
        </FormField>
      ) : null}
      {kind === "hand" ? (
        <FormField label={copy.day}>
          <input
            className={fieldClass}
            max={loan.today}
            min={loan.paidOn ?? undefined}
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </FormField>
      ) : null}
      {kind === "salary" || kind === "hand" ? (
        <FormField
          hint={fill(copy.leftOf, {
            left: moneyText(loan.leftMinor, locale),
            amount: moneyText(loan.amountMinor, locale),
          })}
          label={`${copy.amount} (${copy.amountHint})`}
        >
          <input
            autoComplete="off"
            className={fieldClass}
            dir="ltr"
            inputMode="decimal"
            maxLength={14}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </FormField>
      ) : null}
      {kind === "skipped" ? (
        <FormField wide label={copy.whySkipped}>
          <textarea
            className={fieldClass}
            maxLength={500}
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </FormField>
      ) : null}
      {mustSee && kind === "salary" ? (
        <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
          <input
            checked={seen}
            className="size-5 shrink-0"
            type="checkbox"
            onChange={(event) => setSeen(event.target.checked)}
          />
          <span>{copy.seen}</span>
        </label>
      ) : null}
    </FormDialog>
  );
}
