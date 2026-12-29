"use client";

import { useState } from "react";

import { Camera, TriangleAlert } from "lucide-react";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { dayText, fillText, paperName, sendChange } from "@/lib/company/equipment";
import {
  type Booking,
  type BookingMove,
  type BookingState,
  type BookingStep,
  bookingCopy,
} from "@/lib/company/equipment-bookings";
import { figure } from "@/lib/company/equipment-hours";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const BADGE: Record<BookingState, StatusKey> = {
  asked: "in-review",
  approved: "approved",
  refused: "rejected",
  cancelled: "pending",
  sent: "in-review",
  arrived: "approved",
  returned: "pending",
};
const ORDER: BookingStep[] = ["approve", "arrive", "send", "return", "changeDates", "refuse", "cancel"];

export const machineTitle = (booking: Booking) =>
  booking.machineName ? `${booking.machineName} ${booking.machineCode}` : booking.wanted;

export function daysOf(booking: Pick<Booking, "fromOn" | "untilOn">, locale: DashboardLocale): string {
  const copy = bookingCopy[locale];
  return fillText(booking.fromOn === booking.untilOn ? copy.oneDay : copy.days, {
    from: dayText(booking.fromOn, locale),
    until: dayText(booking.untilOn, locale),
  });
}

type CardProps = {
  locale: DashboardLocale;
  booking: Booking;
  /** Left out where the page is about one site already. */
  showProject?: boolean;
  onStep: (step: BookingStep) => void;
  onSaved: (booking: Booking) => void;
};

/** One booking, with only the steps the server says this person may take. */
export function BookingCard({ locale, booking, showProject = true, onStep, onSaved }: CardProps) {
  const copy = bookingCopy[locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  // Whoever may refuse a request says why; cancelling it without a word is for the person who asked.
  const steps = ORDER.filter((step) => booking.can[step] && !(step === "cancel" && booking.can.refuse));

  // Sending and cancelling carry nothing more, so they need no form.
  const run = async (step: "send" | "cancel") => {
    setBusy(true);
    setError("");
    const result = await sendChange<Booking>(
      `/api/company/equipment-bookings/${booking.id}/${step}`,
      "POST",
      { recordVersion: booking.recordVersion },
      copy.errors,
    );
    setBusy(false);
    setCancelling(false);
    if (result.ok) onSaved(result.data);
    else setError(result.error);
  };
  const label = (step: BookingStep) =>
    step === "cancel" && booking.state === "asked" ? copy.cancelRequest : copy.steps[step];
  const press = (step: BookingStep) => {
    if (step === "send") void run("send");
    else if (step === "cancel") setCancelling(true);
    else onStep(step);
  };

  return (
    <article className="bg-card space-y-3 rounded-lg border p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold" dir="auto">
            {machineTitle(booking)}
          </h3>
          {showProject ? <p dir="auto">{booking.project}</p> : null}
          <p>{daysOf(booking, locale)}</p>
        </div>
        <StatusBadge status={booking.overdue ? "overdue" : BADGE[booking.state]} locale={locale}>
          {booking.overdue ? copy.overdue : copy.state[booking.state]}
        </StatusBadge>
      </div>
      <div className="text-muted-foreground space-y-1">
        {booking.machineName && booking.wanted !== booking.machineName ? <p dir="auto">{booking.wanted}</p> : null}
        {booking.purpose ? <p>{fillText(copy.purpose, { work: booking.purpose })}</p> : null}
        <p>{fillText(copy.askedBy, { name: booking.askedBy })}</p>
        {booking.reason ? (
          <p className="text-foreground">
            {fillText(copy.refusedBy, { name: booking.decidedBy ?? "", reason: booking.reason })}
          </p>
        ) : null}
        <Move locale={locale} booking={booking} move={booking.arrival} line={copy.arrival} />
        <Move locale={locale} booking={booking} move={booking.return} line={copy.return} />
      </div>
      <Warnings locale={locale} booking={booking} />
      {cancelling ? (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <p className="font-medium">{booking.state === "asked" ? copy.cancelRequestSure : copy.cancelSure}</p>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => run("cancel")}>
            {copy.cancelYes}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setCancelling(false)}>
            {copy.keep}
          </Button>
        </div>
      ) : null}
      {steps.length > 0 && !cancelling ? (
        <div className="flex flex-wrap gap-2">
          {steps.map((step, index) => (
            <Button
              key={step}
              size="sm"
              variant={index === 0 && step !== "cancel" && step !== "changeDates" ? "default" : "outline"}
              disabled={busy}
              onClick={() => press(step)}
            >
              {busy && step === "send" ? copy.saving : label(step)}
            </Button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </article>
  );
}

function Move({
  locale,
  booking,
  move,
  line,
}: {
  locale: DashboardLocale;
  booking: Booking;
  move: BookingMove | null;
  line: string;
}) {
  if (!move) return null;
  const copy = bookingCopy[locale];
  const date = dayText(move.on, locale);
  return (
    <div>
      <p>
        {fillText(line, { date, name: move.by })}
        {" · "}
        {move.hourMeter === null ? copy.noMeter : fillText(copy.meter, { hours: figure(move.hourMeter, locale) })}
        {" · "}
        <a
          className="text-foreground inline-flex items-center gap-1 underline underline-offset-4"
          href={`/api/company/equipment-moves/${move.id}/photo`}
          target="_blank"
          rel="noopener"
          aria-label={fillText(copy.photoOf, { machine: machineTitle(booking), date })}
        >
          <Camera aria-hidden className="size-3.5" />
          {copy.photo}
        </a>
      </p>
      {move.note ? <p dir="auto">{move.note}</p> : null}
    </div>
  );
}

function Warnings({ locale, booking }: { locale: DashboardLocale; booking: Booking }) {
  const copy = bookingCopy[locale];
  const lines = [
    booking.machineStopped ? copy.machineStopped : null,
    booking.overdue ? fillText(copy.late, { date: dayText(booking.untilOn, locale) }) : null,
    booking.paperEnds
      ? fillText(booking.state === "approved" ? copy.paperEnds : copy.paperEndsThere, {
          paper: paperName(booking.paperEnds, locale),
          date: dayText(booking.paperEnds.validUntil, locale),
        })
      : null,
    booking.rentEndsOn ? fillText(copy.rentEnds, { date: dayText(booking.rentEndsOn, locale) }) : null,
  ].filter((line) => line !== null);
  return lines.length === 0 ? null : (
    <ul className="bg-warning-bg text-warning space-y-1 rounded-md p-3">
      {lines.map((line) => (
        <li key={line} className="flex gap-2">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {line}
        </li>
      ))}
    </ul>
  );
}
