import type { ReactNode } from "react";

import Link from "next/link";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { type LoanBrief, type LoanState, type LoanStep, loanPage } from "@/lib/company/loans";
import { monthText } from "@/lib/company/overtime";
import { dayText, momentText, personName } from "@/lib/company/people";
import { amountText, fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLoansCopy, moneyText, monthsText } from "@/lib/i18n/company-loans-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { tapClass } from "../people/form-parts";

const BADGE: Record<LoanState, StatusKey> = {
  asked: "in-review",
  checked: "in-review",
  approved: "approved",
  running: "approved",
  closed: "approved",
  refused: "rejected",
  withdrawn: "pending",
};

export function LoanBadge({ state, locale }: { readonly state: LoanState; readonly locale: DashboardLocale }) {
  return <StatusBadge status={BADGE[state]}>{companyLoansCopy[locale].states[state]}</StatusBadge>;
}

/** Loans as cards. The name is left out on the person's own list. */
export function LoanList({
  loans,
  locale,
  withName,
  action,
}: {
  readonly loans: readonly LoanBrief[];
  readonly locale: DashboardLocale;
  readonly withName: boolean;
  readonly action?: string;
}) {
  const copy = companyLoansCopy[locale];
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {loans.map((loan) => {
        const amount = moneyText(loan.amountMinor, locale);
        const heading = withName ? personName(loan.person, locale) : amount;
        const isPaid = loan.state === "running" || loan.state === "closed";
        return (
          <li key={loan.id} className="grid content-start gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold break-words">
                <bdi>{heading}</bdi>
              </p>
              <LoanBadge locale={locale} state={loan.state} />
            </div>
            <div className="grid gap-1 text-sm">
              <p>
                {isPaid
                  ? fill(copy.leftOf, { left: moneyText(loan.leftMinor, locale), amount })
                  : joinFacts([...(withName ? [amount] : []), monthsText(loan.months, locale)], locale)}
              </p>
              {loan.state === "running" && loan.next ? (
                <p>
                  {fill(copy.nextLine, {
                    amount: moneyText(loan.next.amountMinor, locale),
                    month: monthText(loan.next.month, locale),
                  })}
                </p>
              ) : null}
              {withName && loan.toRecord.length > 0 ? (
                <p className="text-warning">{amountText(copy.monthsWaiting, loan.toRecord.length, locale)}</p>
              ) : null}
              {withName && loan.hasLeft ? <p className="text-warning">{copy.hasLeft}</p> : null}
              <p className="text-muted-foreground text-xs">
                {copy.asked} {momentText(loan.askedAt, locale)}
              </p>
            </div>
            <Link
              aria-label={`${action ?? copy.open}: ${withName ? `${heading}, ${amount}` : heading}`}
              className={buttonVariants({
                variant: action ? "default" : "outline",
                className: `${tapClass} w-fit`,
              })}
              href={loanPage(loan.id)}
              prefetch={false}
            >
              {action ?? copy.open}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

/** Everything that happened: who, when, and the words written with it. */
export function LoanHistory({
  steps,
  locale,
}: {
  readonly steps: readonly LoanStep[];
  readonly locale: DashboardLocale;
}) {
  const copy = companyLoansCopy[locale];
  if (steps.length === 0) return null;
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer py-1 text-sm font-medium">{copy.history}</summary>
      <ul className="grid gap-3 pt-3 text-sm">
        {steps.map((step) => {
          const { amountMinor, months, kind, paidOn } = step.details ?? {};
          const month = step.details?.month ?? step.details?.firstMonth;
          const day = step.details?.day ?? paidOn;
          const action = step.action === "repaid" ? `repaid-${String(kind)}` : step.action;
          return (
            <li key={step.id} className="grid gap-0.5">
              <p>
                {fill(copy.actions[action as keyof typeof copy.actions] ?? step.action, {
                  amount: typeof amountMinor === "number" ? moneyText(amountMinor, locale) : "",
                  months: typeof months === "number" ? monthsText(months, locale) : "",
                  month: typeof month === "string" ? monthText(month, locale) : "",
                  day: typeof day === "string" ? dayText(day, locale) : "",
                })}
              </p>
              {step.reason ? (
                <p className="break-words">
                  <bdi>{step.reason}</bdi>
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs">
                {joinFacts([step.by ?? copy.someone, momentText(step.at, locale)], locale)}
              </p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
