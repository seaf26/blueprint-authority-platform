import Link from "next/link";

import { StatusBadge } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { shiftMonth } from "@/lib/company/attendance-marks.mjs";
import { type OvertimeMonthLine, type OvertimeTotals, TOTAL_KINDS } from "@/lib/company/overtime";
import { momentText } from "@/lib/company/people";
import { amountText, fill } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { tapClass } from "../../people/form-parts";

/** The month before and after; no month after this one. */
export function MonthLinks({
  month,
  thisMonth,
  locale,
  href,
}: {
  readonly month: string;
  readonly thisMonth: string;
  readonly locale: DashboardLocale;
  readonly href: (month: string) => string;
}) {
  const copy = companyOvertimeCopy[locale];
  const className = buttonVariants({ variant: "outline", className: tapClass });
  return (
    <nav aria-label={copy.monthsTab} className="flex flex-wrap gap-2">
      <Link className={className} href={href(shiftMonth(month, -1))} prefetch={false}>
        {copy.previousMonth}
      </Link>
      {month < thisMonth ? (
        <Link className={className} href={href(shiftMonth(month, 1))} prefetch={false}>
          {copy.nextMonth}
        </Link>
      ) : null}
    </nav>
  );
}

/** Hours by kind: only the kinds there are, then the total. */
export function TotalsList({ totals, locale }: { readonly totals: OvertimeTotals; readonly locale: DashboardLocale }) {
  const copy = companyOvertimeCopy[locale];
  const line = "flex flex-wrap justify-between gap-x-4";
  return (
    <dl className="grid gap-1 text-sm">
      {TOTAL_KINDS.filter((kind) => totals[kind] > 0).map((kind) => (
        <div key={kind} className={line}>
          <dt className="text-muted-foreground">{copy.totalKinds[kind]}</dt>
          <dd>{timeText(totals[kind], locale)}</dd>
        </div>
      ))}
      <div className={`${line} border-t pt-1 font-semibold`}>
        <dt>{copy.total}</dt>
        <dd>{timeText(totals.total, locale)}</dd>
      </div>
    </dl>
  );
}

/** Whether HR checked it, what still waits, and what changed afterwards. */
export function CheckState({
  line,
  most,
  locale,
}: {
  readonly line: OvertimeMonthLine;
  readonly most: number | null;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const { check, totals, waiting } = line;
  return (
    <div className="grid gap-1 text-sm">
      {check ? (
        <>
          <div>
            <StatusBadge status={check.hasChanged ? "at-risk" : "approved"}>
              {check.hasChanged ? copy.changedSince : copy.checked}
            </StatusBadge>
          </div>
          <p className="text-muted-foreground text-xs">
            <bdi>{fill(copy.checkedBy, { who: check.by ?? copy.someone, when: momentText(check.at, locale) })}</bdi>
          </p>
          {check.hasChanged ? (
            <p>
              {check.total === totals.total
                ? copy.changedWaits
                : fill(copy.changedText, { was: timeText(check.total, locale), now: timeText(totals.total, locale) })}
            </p>
          ) : null}
        </>
      ) : (
        <div>
          <StatusBadge status="pending">{copy.notChecked}</StatusBadge>
        </div>
      )}
      {waiting > 0 ? <p>{amountText(copy.stillWaiting, waiting, locale)}</p> : null}
      {line.passesMost && most !== null ? (
        <p className="text-warning">{fill(copy.passesMonth, { most: timeText(most, locale) })}</p>
      ) : null}
    </div>
  );
}
