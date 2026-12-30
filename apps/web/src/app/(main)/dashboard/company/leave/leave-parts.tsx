import Link from "next/link";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  type LeaveBalance,
  type LeaveBrief,
  type LeaveState,
  type LeaveTask,
  nameOf,
  requestPage,
} from "@/lib/company/leave";
import { dayText, personName } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays, numberText } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import { tapClass } from "../people/form-parts";

const BADGE: Record<LeaveState, StatusKey> = {
  waiting: "pending",
  agreed: "in-review",
  approved: "approved",
  refused: "rejected",
  withdrawn: "pending",
  cancelled: "rejected",
};

export function StateBadge({ state, locale }: { readonly state: LeaveState; readonly locale: DashboardLocale }) {
  return <StatusBadge status={BADGE[state]}>{companyLeaveCopy[locale].states[state]}</StatusBadge>;
}

/** "17 Dec 2026 to 20 Dec 2026", or the one day. */
export function rangeText(first: string, last: string, locale: DashboardLocale): string {
  return first === last
    ? dayText(first, locale)
    : fill(companyLeaveCopy[locale].range, { from: dayText(first, locale), to: dayText(last, locale) });
}

/** What is left of one type, in words: a number, "not entered yet", or "no yearly amount". */
export function leftText(balance: LeaveBalance, locale: DashboardLocale): string {
  const copy = companyLeaveCopy[locale];
  if (!balance.hasAmount) return copy.noLimit;
  if (balance.left === null) return copy.notEntered;
  return fill(copy.leftOf, {
    left: leaveDays(balance.left, locale),
    total: numberText((balance.yearDays ?? 0) + balance.added, locale),
  });
}

/** Requests as cards. The name is left out on the person's own list, and the type wherever the reader may not know it. */
export function RequestList({
  requests,
  locale,
  withName,
  action,
}: {
  readonly requests: readonly LeaveBrief[];
  readonly locale: DashboardLocale;
  readonly withName: boolean;
  readonly action?: string;
}) {
  const copy = companyLeaveCopy[locale];
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {requests.map((request) => {
        const type = request.type ? nameOf(request.type, locale) : null;
        const dates = rangeText(request.firstDay, request.lastDay, locale);
        const heading = withName ? personName(request.person, locale) : (type ?? dates);
        const facts = [
          ...(withName && type ? [type] : []),
          ...(heading === dates ? [] : [dates]),
          leaveDays(request.days, locale),
        ];
        return (
          <li key={request.id} className="grid content-start gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold break-words">
                <bdi>{heading}</bdi>
              </p>
              <StateBadge locale={locale} state={request.state} />
            </div>
            <p className="text-sm">
              <bdi>{joinFacts(facts, locale)}</bdi>
            </p>
            <Link
              aria-label={`${action ?? copy.open}: ${heading}`}
              className={buttonVariants({
                variant: action ? "default" : "outline",
                className: `${tapClass} w-fit`,
              })}
              href={requestPage(request.id)}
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

export function TaskList({
  tasks,
  locale,
}: {
  readonly tasks: readonly LeaveTask[];
  readonly locale: DashboardLocale;
}) {
  const copy = companyLeaveCopy[locale];
  return (
    <ul className="grid gap-2">
      {tasks.map((task) => (
        <li key={task.id} className="rounded-md border px-3 py-2 text-sm">
          <p className="font-medium break-words">
            <bdi>{task.title}</bdi>
          </p>
          <p className="text-muted-foreground text-xs">
            <bdi>
              {joinFacts(
                [
                  ...(task.project ? [oneLanguage(task.project, locale) ?? task.project] : []),
                  fill(copy.due, { day: dayText(task.dueDate, locale) }),
                ],
                locale,
              )}
            </bdi>
          </p>
        </li>
      ))}
    </ul>
  );
}
