"use client";

import { useState } from "react";

import { MOST_AMOUNT, readShare, writeShare } from "@/lib/company/loan-plan.mjs";
import { LOANS_API, type LoanRules, type LoanRulesInput } from "@/lib/company/loans";
import { sendPeople } from "@/lib/company/people";
import { companyLoansCopy, loanError } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { moneyInputValue, parseMoneyInput } from "../../../projects/[projectId]/project-profile.mjs";
import { FormDialog, FormField, fieldClass } from "../../people/form-parts";

/** The company's own limit. Both fields start empty the first time: the app suggests no figure. */
export function RulesDialog({
  before,
  locale,
  onClose,
  onSaved,
}: {
  readonly before: LoanRulesInput | null;
  readonly locale: DashboardLocale;
  readonly onClose: () => void;
  readonly onSaved: (next: LoanRules) => void;
}) {
  const copy = companyLoansCopy[locale];
  const [share, setShare] = useState(writeShare(before?.mostShare ?? null));
  const [amount, setAmount] = useState(moneyInputValue(before?.mostMinor ?? null));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    const mostShare = share.trim() ? readShare(share) : null;
    const mostMinor = parseMoneyInput(amount);
    if (
      (share.trim() && mostShare === null) ||
      mostMinor === undefined ||
      mostMinor === 0 ||
      (mostMinor ?? 0) > MOST_AMOUNT ||
      (mostShare === null && mostMinor === null)
    )
      return setError(copy.needLimit);
    setPending(true);
    setError(null);
    const rules: LoanRulesInput = { mostShare, mostMinor };
    const result = await sendPeople<LoanRules>(`${LOANS_API}/rules`, "POST", { rules });
    setPending(false);
    if (result.ok) return onSaved(result.data);
    setError(loanError(copy, result.status, result.code));
  }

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
      <FormField hint={copy.shareHint} label={copy.share}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="ltr"
          inputMode="decimal"
          maxLength={7}
          value={share}
          onChange={(event) => setShare(event.target.value)}
        />
      </FormField>
      <FormField label={copy.amountLimit}>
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
    </FormDialog>
  );
}
