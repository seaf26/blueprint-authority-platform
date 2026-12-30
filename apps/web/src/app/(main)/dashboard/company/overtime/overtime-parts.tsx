import Link from "next/link";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { clockText } from "@/lib/company/attendance";
import {
  type OvertimeBrief,
  type OvertimeEntry,
  type OvertimeStage,
  type OvertimeStep,
  overtimeRequestPage,
  type PerPeriod,
} from "@/lib/company/overtime";
import { endsNextDay, limitLines, stageOf } from "@/lib/company/overtime-hours.mjs";
import { dayText, momentText, personName } from "@/lib/company/people";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyOvertimeCopy, timeText } from "@/lib/i18n/company-overtime-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { tapClass } from "../people/form-parts";

const BADGE: Record<OvertimeStage, StatusKey> = {
  waiting: "in-review",
  agreed: "approved",
  missing: "at-risk",
  extra: "in-review",
  counted: "approved",
  refused: "rejected",
  withdrawn: "pending",
  "called-off": "rejected",
};

export function StageBadge({
  entry,
  locale,
}: {
  readonly entry: Pick<OvertimeEntry, "state" | "hours">;
  readonly locale: DashboardLocale;
}) {
  const stage = stageOf(entry);
  return <StatusBadge status={BADGE[stage]}>{companyOvertimeCopy[locale].stages[stage]}</StatusBadge>;
}

/** "17:00 to 20:00", and that it ends on the next day when it does. */
export function clockRange(from: string, to: string, locale: DashboardLocale): string {
  const copy = companyOvertimeCopy[locale];
  return fill(endsNextDay(from, to) ? copy.clockNextDay : copy.clock, {
    from: clockText(from, locale),
    to: clockText(to, locale),
  });
}

/** Entries as cards. The name is left out on the person's own list. */
export function OvertimeList({
  requests,
  locale,
  withName,
  action,
}: {
  readonly requests: readonly OvertimeBrief[];
  readonly locale: DashboardLocale;
  readonly withName: boolean;
  readonly action?: string;
}) {
  const copy = companyOvertimeCopy[locale];
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {requests.map((request) => {
        const day = dayText(request.day, locale);
        const heading = withName ? personName(request.person, locale) : day;
        return (
          <li key={request.id} className="grid content-start gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold break-words">
                <bdi>{heading}</bdi>
              </p>
              <StageBadge entry={request} locale={locale} />
            </div>
            <div className="grid gap-1 text-sm">
              {withName ? <p>{day}</p> : null}
              <p>
                {joinFacts(
                  [clockRange(request.from, request.to, locale), timeText(request.hours.agreed, locale)],
                  locale,
                )}
              </p>
              {request.hours.status === "done" ? (
                <p className="font-medium">
                  {copy.countsAs}: {timeText(request.hours.total, locale)}
                </p>
              ) : null}
              <p className="text-muted-foreground text-xs">{copy.kinds[request.kind]}</p>
            </div>
            <Link
              aria-label={`${action ?? copy.open}: ${withName ? `${heading}, ${day}` : heading}`}
              className={buttonVariants({
                variant: action ? "default" : "outline",
                className: `${tapClass} w-fit`,
              })}
              href={overtimeRequestPage(request.id)}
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

/** What the person would have, beside the limits the company entered. */
export function LimitList({
  used,
  minutes,
  most,
  locale,
}: {
  readonly used: PerPeriod<number>;
  readonly minutes: number;
  readonly most: PerPeriod<number | null>;
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  const lines = limitLines(used, minutes, most);
  if (lines.length === 0) return null;
  return (
    <div className="bg-muted/40 grid gap-1 rounded-md p-3 text-sm" role="status">
      <p className="font-medium">{copy.limitsTitle}</p>
      <ul className="grid gap-1">
        {lines.map((line) => (
          <li key={line.period} className={line.passes ? "text-destructive font-medium" : undefined}>
            <bdi>
              {fill(copy.limitLines[line.period], {
                total: timeText(line.total, locale),
                most: timeText(line.most, locale),
              })}
            </bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Everything that happened: who, when, and the words written with it. */
export function OvertimeHistory({
  steps,
  locale,
}: {
  readonly steps: readonly OvertimeStep[];
  readonly locale: DashboardLocale;
}) {
  const copy = companyOvertimeCopy[locale];
  if (steps.length === 0) return null;
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer py-1 text-sm font-medium">{copy.history}</summary>
      <ul className="grid gap-3 pt-3 text-sm">
        {steps.map((step) => {
          const { from, to, minutes, total } = step.details ?? {};
          const length = typeof minutes === "number" ? minutes : total;
          return (
            <li key={step.id} className="grid gap-0.5">
              <p>
                {fill(copy.actions[step.action as keyof typeof copy.actions] ?? step.action, {
                  time: typeof from === "string" && typeof to === "string" ? clockRange(from, to, locale) : "",
                  length: typeof length === "number" ? timeText(length, locale) : "",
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
