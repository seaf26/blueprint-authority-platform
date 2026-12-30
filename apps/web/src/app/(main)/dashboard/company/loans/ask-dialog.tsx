"use client";

import { useState } from "react";

import { instalmentOf, MOST_AMOUNT, planFits } from "@/lib/company/loan-plan.mjs";
import { LOANS_API, type Loan } from "@/lib/company/loans";
import { readWhole } from "@/lib/company/overtime-hours.mjs";
import { type PersonName, personJob, personName, sendPeople } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy, loanError, moneyText, monthsText } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { parseMoneyInput } from "../../projects/[projectId]/project-profile.mjs";
import { FormDialog, FormField, fieldClass } from "../people/form-parts";

/** Asking for oneself (`personId`), or HR for somebody without a sign-in. The server checks and decides. */
export function AskDialog({
  personId,
  people,
  locale,
  onClose,
  onSent,
}: {
  readonly personId: string | null;
  readonly people: readonly PersonName[];
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSent: () => void;
}) {
  const copy = companyLoansCopy[locale];
  const [chosen, setChosen] = useState("");
  const [amount, setAmount] = useState("");
  const [months, setMonths] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const amountMinor = parseMoneyInput(amount) ?? 0;
  const count = readWhole(months) ?? 0;
  const isAmount = amountMinor > 0 && amountMinor <= MOST_AMOUNT;
  const isPlan = isAmount && planFits(amountMinor, count);

  async function send() {
    const who = personId ?? chosen;
    if (!who) return setError(copy.needPerson);
    if (!isAmount) return setError(copy.needAmount);
    if (!isPlan) return setError(copy.needMonths);
    setPending(true);
    setError(null);
    const result = await sendPeople<Loan>(`${LOANS_API}/requests`, "POST", {
      request: { personId: who, amountMinor, months: count, reason: reason.trim() || null },
    });
    setPending(false);
    if (result.ok) return onSent();
    setError(loanError(copy, result.status, result.code));
  }

  return (
    <FormDialog
      open
      copy={{ save: copy.send, saving: copy.saving, cancel: copy.cancel }}
      error={error}
      hint={personId ? copy.askHint : `${copy.askForHint} ${copy.askHint}`}
      locale={locale}
      pending={pending}
      title={personId ? copy.askTitle : copy.askForTitle}
      onClose={onClose}
      onSubmit={send}
    >
      {personId ? null : (
        <FormField wide label={copy.who}>
          <select className={fieldClass} value={chosen} onChange={(event) => setChosen(event.target.value)}>
            <option value="">{copy.choose}</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {joinFacts([personName(person, locale), personJob(person, locale)].filter(Boolean), locale)}
              </option>
            ))}
          </select>
        </FormField>
      )}
      <FormField hint={copy.amountHint} label={copy.amount}>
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
      <FormField hint={copy.monthsHint} label={copy.months}>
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
      {isPlan ? (
        <p className="bg-muted/40 rounded-md p-3 text-sm sm:col-span-2" role="status">
          {count === 1
            ? fill(copy.once, { amount: moneyText(amountMinor, locale) })
            : fill(copy.thisIs, {
                amount: moneyText(instalmentOf(amountMinor, count), locale),
                months: monthsText(count, locale),
              })}
        </p>
      ) : null}
      <FormField wide hint={copy.whyWho} label={copy.whyOptional}>
        <textarea
          className={fieldClass}
          maxLength={500}
          rows={2}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}
