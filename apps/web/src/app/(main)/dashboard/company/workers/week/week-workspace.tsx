"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { cn } from "cn";

import { PageSection } from "@/components/app/page-frame";
import { shiftDay } from "@/lib/company/attendance-marks.mjs";
import { countText, dayText } from "@/lib/company/people";
import {
  moneyText,
  tradeName,
  type WorkersOverview,
  type WorkersWeek,
  workersDayPage,
  workersWeekPage,
} from "@/lib/company/workers";
import { fill, joinFacts } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { PlaceAndDay } from "../place-and-day";

const GLYPH = { none: "–", waiting: "○", approved: "✓" } as const;

export function WeekWorkspace({
  overview,
  week,
  place,
  locale,
}: {
  readonly overview: WorkersOverview;
  readonly week: WorkersWeek;
  /** A site, or "all". */
  readonly place: string;
  readonly locale: DashboardLocale;
}) {
  const copy = companyWorkersCopy[locale];
  const router = useRouter();
  const { today, trades } = overview;
  const first = week.days[0].day;
  const last = week.days[6].day;
  const numbers = (value: number) => countText(value, locale);
  const part = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { ...options, timeZone: "UTC" }).format(
      new Date(`${day}T00:00:00Z`),
    );
  const go = (to: string, day: string) => router.push(workersWeekPage(to, day > today ? today : day));
  const counted = [
    ...week.trades.map((line) => ({ ...line, name: copy.own })),
    ...week.subcontractors.map((line) => ({ ...line })),
  ];
  const perDay = week.days.map((_, index) => counted.reduce((sum, line) => sum + line.days[index], 0));

  return (
    <>
      <PlaceAndDay
        withAll
        back={() => go(place, shiftDay(first, -7))}
        forward={last < today ? () => go(place, shiftDay(first, 7)) : null}
        locale={locale}
        names={{ back: copy.previousWeek, forward: copy.nextWeek, now: copy.thisWeek }}
        now={last < today ? () => go(place, today) : null}
        place={place}
        places={overview.places}
        onPlace={(id) => go(id, first)}
      >
        <p className="flex min-h-11 items-center px-1 text-sm font-medium md:min-h-10">
          {fill(copy.weekOf, { from: dayText(first, locale), to: dayText(last, locale) })}
        </p>
      </PlaceAndDay>

      {week.workers.length === 0 && counted.length === 0 ? <p className="text-sm">{copy.weekEmpty}</p> : null}

      {week.workers.length > 0 ? (
        <PageSection title={copy.ownWorkers}>
          <div className="grid gap-4">
            {week.wages ? (
              <div>
                <p className="text-base font-semibold">
                  {copy.weekAmount}: <span className="tabular-nums">{moneyText(week.wages.total, locale)}</span>
                </p>
                <p className="text-muted-foreground text-sm">{copy.weekAmountHint}</p>
                {week.workers.some(({ missingRate }) => missingRate) ? (
                  <p className="text-warning text-sm font-medium">{copy.missingRate}</p>
                ) : null}
              </div>
            ) : null}
            <p className="text-muted-foreground text-xs">{copy.legend}</p>
            <ul className="grid gap-2">
              {week.workers.map((worker) => (
                <li
                  key={worker.id}
                  className="grid gap-3 rounded-lg border p-3 xl:grid-cols-[minmax(10rem,1fr)_20rem_15rem] xl:items-center"
                >
                  <div className="grid min-w-0 gap-0.5">
                    <p className="text-sm font-semibold break-words">
                      <bdi>{worker.name}</bdi>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      <bdi>{tradeName(trades, worker.tradeId, locale)}</bdi>
                    </p>
                  </div>
                  <ol className="grid grid-cols-7 gap-1">
                    {worker.days.map((cell, index) => {
                      const { day } = week.days[index];
                      const says = [copy.cell[cell.state], ...(cell.twoSites ? [copy.twoSites] : [])];
                      return (
                        <li
                          key={day}
                          className={cn(
                            "grid min-w-0 justify-items-center rounded-md py-1 text-xs",
                            cell.state === "approved" && "bg-success-bg text-success",
                            cell.state === "waiting" && "bg-info-bg text-info",
                            cell.state === "none" && "text-muted-foreground",
                          )}
                          title={`${dayText(day, locale)}: ${says.join(locale === "ar" ? "، " : ", ")}`}
                        >
                          <span aria-hidden="true">{part(day, { weekday: locale === "ar" ? "narrow" : "short" })}</span>
                          <span aria-hidden="true" className="text-sm font-semibold">
                            {GLYPH[cell.state]}
                            {cell.twoSites ? <span className="text-warning"> ▲</span> : null}
                          </span>
                          <span className="sr-only">
                            {dayText(day, locale)}: {says.join(locale === "ar" ? "، " : ", ")}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <p className="text-sm tabular-nums">
                    {joinFacts(
                      [
                        `${copy.approvedDays}: ${numbers(worker.approvedDays)}`,
                        ...(worker.waitingDays > 0 ? [`${copy.waitingDays}: ${numbers(worker.waitingDays)}`] : []),
                        ...(worker.amount === undefined
                          ? []
                          : [
                              ...(worker.missingRate && worker.amount === 0 ? [] : [moneyText(worker.amount, locale)]),
                              ...(worker.missingRate ? [copy.noRate] : []),
                            ]),
                      ],
                      locale,
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </PageSection>
      ) : null}

      {counted.length > 0 ? (
        <PageSection title={copy.daysByTrade}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-xs">
                  <th className="py-2 pe-3 text-start font-medium" scope="col">
                    {copy.trade}
                  </th>
                  {week.days.map(({ day }) => (
                    <th key={day} className="px-2 py-2 text-center font-medium" scope="col">
                      {part(day, { weekday: "short" })}
                      <br />
                      {place === "all" || day > today ? (
                        part(day, { day: "numeric" })
                      ) : (
                        <Link
                          aria-label={dayText(day, locale)}
                          className="underline underline-offset-4"
                          href={workersDayPage(place, day)}
                          prefetch={false}
                        >
                          {part(day, { day: "numeric" })}
                        </Link>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {counted.map((line) => (
                  <tr key={`${line.name}/${line.tradeId}`} className="border-b">
                    <th className="py-2 pe-3 text-start font-normal" scope="row">
                      <bdi className="font-medium">{tradeName(trades, line.tradeId, locale)}</bdi>
                      <br />
                      <bdi className="text-muted-foreground text-xs">{line.name}</bdi>
                    </th>
                    {line.days.map((count, index) => (
                      <td key={week.days[index].day} className="px-2 py-2 text-center tabular-nums">
                        {count === 0 ? "–" : numbers(count)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <th className="py-2 pe-3 text-start" scope="row">
                    {copy.total}
                  </th>
                  {perDay.map((count, index) => (
                    <td key={week.days[index].day} className="px-2 py-2 text-center tabular-nums">
                      {numbers(count)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </PageSection>
      ) : null}
    </>
  );
}
