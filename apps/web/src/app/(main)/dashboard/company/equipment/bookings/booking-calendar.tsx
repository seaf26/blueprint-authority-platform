"use client";

import { useState } from "react";

import { cn } from "cn";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fillText, type Machine } from "@/lib/company/equipment";
import { type Booking, bookingCopy, type ServiceDays } from "@/lib/company/equipment-bookings";
import { addDays, calendarSpan, HOLDING, lastDay } from "@/lib/company/equipment-use.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { daysOf } from "./booking-card";
import { machineAndPlace } from "./booking-dialog";

const DAYS = 28;
/** Told apart by how the bar is filled, and by its words, not by colour alone. */
const BAR: Record<string, string> = {
  approved: "bg-background border-foreground border border-dashed",
  sent: "bg-muted border-foreground border",
  arrived: "bg-primary text-primary-foreground",
  service:
    "border-muted-foreground border bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_4px,transparent_4px,transparent_8px)]",
};

/** Four weeks of machines, one line a machine: where each is booked, and the days it is serviced. */
export function BookingCalendar({
  locale,
  today,
  machines,
  bookings,
  services,
}: {
  locale: DashboardLocale;
  today: string;
  machines: readonly Machine[];
  bookings: readonly Booking[];
  services: readonly ServiceDays[];
}) {
  const copy = bookingCopy[locale];
  const [start, setStart] = useState(today);
  const place = <T extends { machineId: string | null }>(
    one: T,
    from: string,
    until: string,
    bar: string,
    name: string,
    label: string,
  ) => {
    const span = calendarSpan(from, until, start, DAYS);
    return span ? [{ id: `${bar}-${from}-${one.machineId}`, machineId: one.machineId, span, bar, name, label }] : [];
  };
  const shown = [
    ...bookings
      .filter(({ state, machineId }) => machineId !== null && HOLDING.includes(state))
      .flatMap((booking) =>
        place(
          booking,
          booking.fromOn,
          lastDay(booking, today),
          booking.state,
          booking.project,
          `${booking.project}, ${copy.state[booking.state]}, ${daysOf(booking, locale)}`,
        ),
      ),
    ...services.flatMap((service) =>
      place(
        service,
        service.fromOn,
        service.untilOn,
        "service",
        copy.service,
        fillText(copy.serviceDays, { days: daysOf(service, locale) }),
      ),
    ),
  ];
  const listed = machines.filter(({ onList }) => onList);
  const rows = listed.filter(({ id }) => shown.some(({ machineId }) => machineId === id));
  const free = listed.filter((machine) => !rows.includes(machine) && !machine.blocked && machine.status !== "stopped");
  const dayName = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const day = (offset: number) => dayName.format(new Date(`${addDays(start, offset)}T00:00:00Z`));
  const todaySpan = calendarSpan(today, today, start, DAYS);
  const key = [
    ...(["approved", "sent", "arrived"] as const).map((state) => ({ bar: state, name: copy.state[state] as string })),
    ...(shown.some(({ bar }) => bar === "service") ? [{ bar: "service", name: copy.service }] : []),
  ];

  return (
    <section className="space-y-3" aria-labelledby="equipment-calendar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="equipment-calendar" className="text-lg font-semibold">
          {copy.calendar}{" "}
          <span className="text-muted-foreground text-sm font-normal">
            {fillText(copy.days, { from: day(0), until: day(DAYS - 1) })}
          </span>
        </h2>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" aria-label={copy.earlier} onClick={() => setStart(addDays(start, -DAYS))}>
            <ChevronLeft aria-hidden className="rtl:rotate-180" />
          </Button>
          {start === today ? null : (
            <Button size="sm" variant="outline" onClick={() => setStart(today)}>
              {copy.todayButton}
            </Button>
          )}
          <Button size="sm" variant="outline" aria-label={copy.later} onClick={() => setStart(addDays(start, DAYS))}>
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.calendarEmpty}</p>
      ) : (
        <>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a wide calendar must scroll with the keyboard too */}
          <section className="overflow-x-auto rounded-lg border" tabIndex={0} aria-label={copy.calendar}>
            <div className="min-w-[44rem] text-sm">
              <div className="grid grid-cols-[10rem_1fr] border-b" aria-hidden>
                <span />
                <div className="text-muted-foreground grid grid-cols-4 text-xs">
                  {[0, 7, 14, 21].map((offset) => (
                    <span key={offset} className="border-s px-2 py-1.5">
                      {day(offset)}
                    </span>
                  ))}
                </div>
              </div>
              <ul className="divide-y">
                {rows.map((machine) => (
                  <li key={machine.id} className="grid grid-cols-[10rem_1fr] items-center">
                    <p className="truncate px-3 py-2" dir="auto" title={`${machine.name} ${machine.code}`}>
                      {machine.name} <span className="text-muted-foreground">{machine.code}</span>
                    </p>
                    <ul
                      className="relative grid h-full items-center border-s py-1.5"
                      style={{ gridTemplateColumns: `repeat(${DAYS}, minmax(0, 1fr))` }}
                    >
                      {todaySpan ? (
                        <li
                          aria-hidden
                          className="bg-muted absolute inset-y-0 h-full w-full"
                          style={{ gridColumn: `${todaySpan.first} / span 1`, gridRow: 1 }}
                        />
                      ) : null}
                      {shown
                        .filter(({ machineId }) => machineId === machine.id)
                        .map(({ id, span, bar, name, label }) => (
                          <li
                            key={id}
                            title={label}
                            className={cn("z-10 h-7 truncate rounded-sm px-2 text-xs leading-7", BAR[bar])}
                            style={{ gridColumn: `${span.first} / ${span.last + 1}`, gridRow: 1 }}
                          >
                            <span aria-hidden>{name}</span>
                            <span className="sr-only">{label}</span>
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <ul className="flex flex-wrap gap-4 text-xs">
            {key.map(({ bar, name }) => (
              <li key={bar} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("h-3 w-6 rounded-sm", BAR[bar])} />
                {name}
              </li>
            ))}
          </ul>
        </>
      )}
      {free.length > 0 ? (
        <p className="text-sm">
          {fillText(copy.freeAll, {
            machines: free.map((machine) => machineAndPlace(machine, locale)).join(locale === "ar" ? "، " : ", "),
          })}
        </p>
      ) : null}
    </section>
  );
}
