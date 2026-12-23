"use client";

import { useCallback, useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { type AttendanceDay, type AttendanceOverview, dayPage } from "@/lib/company/attendance";
import { shiftDay } from "@/lib/company/attendance-marks.mjs";
import { dayText } from "@/lib/company/people";
import { companyAttendanceCopy } from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { phoneIsOffline } from "@/lib/offline/client";

import { SiteOutboxList } from "../../site/site-outbox";
import { FormField, fieldClass, MessageLine, tapClass } from "../people/form-parts";
import { MachineImport } from "./machine-import";
import { MyDay } from "./my-day";
import { RollCall } from "./roll-call";

export function AttendanceWorkspace({
  overview: initial,
  day,
  locale,
}: {
  readonly overview: AttendanceOverview;
  readonly day: AttendanceDay | null;
  readonly locale: DashboardLocale;
}) {
  const copy = companyAttendanceCopy[locale];
  const router = useRouter();
  const [me, setMe] = useState(initial.me);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [offline, setOffline] = useState(false);
  const { places, today, firstDay, canManage } = initial;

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
  useEffect(() => setMe(initial.me), [initial.me]);

  // The person's own day above and the days still open follow every save.
  const refresh = useCallback(() => router.refresh(), [router]);

  /** Marks not yet saved are never thrown away by a tap on another day. */
  function go(placeId: string, to: string) {
    if (dirty) return setBlocked(true);
    setBlocked(false);
    router.push(dayPage(placeId, to));
  }

  const place = day ? places.find(({ id }) => id === day.place.id) : undefined;
  const waiting = place?.canClose ? place.waitingDays.filter((waitingDay) => waitingDay !== day?.day) : [];
  const Before = locale === "ar" ? ChevronRight : ChevronLeft;
  const After = locale === "ar" ? ChevronLeft : ChevronRight;

  return (
    <>
      <SiteOutboxList locale={locale} timeZone="Africa/Cairo" />
      {me ? (
        <MyDay
          locale={locale}
          me={me}
          onPressed={(next) => {
            setMe(next.me);
            // The office list below shows the same press.
            if (canManage) router.refresh();
          }}
        />
      ) : null}
      {day ? (
        <>
          <div className="grid gap-3">
            <div className="flex flex-wrap items-end gap-3">
              {places.length > 1 ? (
                <div className="w-full sm:w-72">
                  <FormField label={copy.place}>
                    <select
                      className={fieldClass}
                      value={day.place.id}
                      onChange={(event) => go(event.target.value, day.day)}
                    >
                      {places.map(({ id, label }) => (
                        <option key={id} value={id}>
                          {label === null ? copy.office : oneLanguage(label, locale)}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>
              ) : (
                <p className="self-center text-base font-semibold">
                  <bdi>{day.place.label === null ? copy.office : oneLanguage(day.place.label, locale)}</bdi>
                </p>
              )}
              <div className="flex items-end gap-2">
                <Button
                  type="button"
                  aria-label={copy.previousDay}
                  className="size-11 md:size-10"
                  disabled={!canManage && day.day <= firstDay}
                  size="icon"
                  variant="outline"
                  onClick={() => go(day.place.id, shiftDay(day.day, -1))}
                >
                  <Before aria-hidden="true" />
                </Button>
                <FormField label={copy.day}>
                  <input
                    className={fieldClass}
                    max={today}
                    min={canManage ? undefined : firstDay}
                    type="date"
                    value={day.day}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (next && next <= today && (canManage || next >= firstDay)) go(day.place.id, next);
                    }}
                  />
                </FormField>
                <Button
                  type="button"
                  aria-label={copy.nextDay}
                  className="size-11 md:size-10"
                  disabled={day.day >= today}
                  size="icon"
                  variant="outline"
                  onClick={() => go(day.place.id, shiftDay(day.day, 1))}
                >
                  <After aria-hidden="true" />
                </Button>
                {day.day === today ? null : (
                  <Button type="button" className={tapClass} variant="outline" onClick={() => go(day.place.id, today)}>
                    {copy.today}
                  </Button>
                )}
              </div>
            </div>
            {waiting.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{copy.notClosed}:</span>
                {waiting.map((waitingDay) => (
                  <Button
                    key={waitingDay}
                    type="button"
                    className={tapClass}
                    variant="outline"
                    onClick={() => go(day.place.id, waitingDay)}
                  >
                    {dayText(waitingDay, locale)}
                  </Button>
                ))}
              </div>
            ) : null}
            {offline ? (
              <p className="bg-warning-bg text-warning rounded-md px-3 py-2 text-sm" role="status">
                {copy.noSignal}
              </p>
            ) : null}
            <MessageLine message={blocked && dirty ? { kind: "error", text: copy.saveBefore } : null} />
          </div>
          <RollCall
            key={`${day.place.id}/${day.day}`}
            canManage={canManage}
            initial={day}
            locale={locale}
            onChanged={refresh}
            onDirty={setDirty}
          />
        </>
      ) : null}
      {canManage ? <MachineImport locale={locale} onAdded={refresh} /> : null}
    </>
  );
}
