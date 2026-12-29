"use client";

import { useCallback, useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { shiftDay } from "@/lib/company/attendance-marks.mjs";
import { dayText } from "@/lib/company/people";
import { type WorkersDay, type WorkersOverview, workersDayPage } from "@/lib/company/workers";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { phoneIsOffline } from "@/lib/offline/client";

import { SiteOutboxList } from "../../site/site-outbox";
import { FormField, fieldClass, MessageLine, tapClass } from "../people/form-parts";
import { DaySheet } from "./day-sheet";
import { PlaceAndDay } from "./place-and-day";

export function DayWorkspace({
  overview,
  sheet,
  locale,
}: {
  readonly overview: WorkersOverview;
  readonly sheet: WorkersDay;
  readonly locale: DashboardLocale;
}) {
  const copy = companyWorkersCopy[locale];
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [offline, setOffline] = useState(false);
  const { places, today, firstDay } = overview;
  const placeId = sheet.place.id;

  useEffect(() => {
    const update = () => setOffline(phoneIsOffline());
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // The days that wait, above, follow every save.
  const refresh = useCallback(() => router.refresh(), [router]);

  /** Ticks not yet saved are never thrown away by a tap on another day. */
  function go(place: string, day: string) {
    if (dirty) return setBlocked(true);
    setBlocked(false);
    router.push(workersDayPage(place, day));
  }

  const place = places.find(({ id }) => id === placeId);
  const shortcuts = [
    {
      title: copy.returnedDays,
      days: place?.canTick ? place.returnedDays.filter((day) => day !== sheet.day) : [],
    },
    {
      title: copy.toApprove,
      days: place?.canApprove ? place.waitingDays.filter((day) => day !== sheet.day) : [],
    },
  ].filter(({ days }) => days.length > 0);

  return (
    <>
      <SiteOutboxList locale={locale} timeZone="Africa/Cairo" />
      <div className="grid gap-3">
        <PlaceAndDay
          back={sheet.day > firstDay ? () => go(placeId, shiftDay(sheet.day, -1)) : null}
          forward={sheet.day < today ? () => go(placeId, shiftDay(sheet.day, 1)) : null}
          locale={locale}
          names={{ back: copy.previousDay, forward: copy.nextDay, now: copy.today }}
          now={sheet.day === today ? null : () => go(placeId, today)}
          place={placeId}
          places={places}
          onPlace={(id) => go(id, sheet.day)}
        >
          <FormField label={copy.day}>
            <input
              className={fieldClass}
              max={today}
              type="date"
              value={sheet.day}
              onChange={(event) => {
                const next = event.target.value;
                if (next && next <= today) go(placeId, next);
              }}
            />
          </FormField>
        </PlaceAndDay>
        {shortcuts.map(({ title, days }) => (
          <div key={title} className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{title}:</span>
            {days.map((day) => (
              <Button key={day} type="button" className={tapClass} variant="outline" onClick={() => go(placeId, day)}>
                {dayText(day, locale)}
              </Button>
            ))}
          </div>
        ))}
        {offline ? (
          <p className="bg-warning-bg text-warning rounded-md px-3 py-2 text-sm" role="status">
            {copy.noSignal}
          </p>
        ) : null}
        <MessageLine message={blocked && dirty ? { kind: "error", text: copy.saveBefore } : null} />
      </div>
      <DaySheet
        key={`${placeId}/${sheet.day}`}
        initial={sheet}
        locale={locale}
        offline={offline}
        overview={overview}
        onChanged={refresh}
        onDirty={setDirty}
      />
    </>
  );
}
