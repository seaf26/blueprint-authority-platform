"use client";

import { useState } from "react";

import { Plus } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import type { Machine } from "@/lib/company/equipment";
import { type Booking, type BookingList, type BookingStep, bookingCopy } from "@/lib/company/equipment-bookings";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { EquipmentTabs } from "../equipment-tabs";
import { BookingCalendar } from "./booking-calendar";
import { BookingCard } from "./booking-card";
import { BookingDialog, type BookingForm } from "./booking-dialog";

export function BookingsWorkspace({
  locale,
  initial,
  machines,
}: {
  locale: DashboardLocale;
  initial: BookingList;
  machines: Machine[];
}) {
  const copy = bookingCopy[locale];
  const { bookings, form, setForm, keep } = useBookings(initial.bookings);
  const waiting = bookings.filter(({ state }) => state === "asked");
  const now = bookings
    .filter(({ state }) => ["approved", "sent", "arrived"].includes(state))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.fromOn.localeCompare(b.fromOn));
  const finished = bookings.filter(({ state }) => ["refused", "cancelled", "returned"].includes(state));
  const add =
    initial.sites.length > 0 ? (
      <Button onClick={() => setForm({ kind: "new" })}>
        <Plus aria-hidden />
        {initial.canEdit ? copy.book : copy.ask}
      </Button>
    ) : null;
  let emptyHelp: string = copy.noneReader;
  if (initial.canEdit) emptyHelp = copy.noneKeeper;
  else if (add) emptyHelp = copy.noneSite;

  return (
    <>
      <PageHeader locale={locale} title={copy.title} description={copy.intro} actions={add ?? undefined} />
      <EquipmentTabs locale={locale} here="bookings" seesHours={initial.seesHours} />
      {bookings.length === 0 ? (
        <section className="space-y-2 rounded-lg border border-dashed p-6">
          <h2 className="text-base font-semibold">{copy.none}</h2>
          <p className="text-muted-foreground text-sm">{emptyHelp}</p>
        </section>
      ) : null}
      <BookingCards locale={locale} title={copy.waiting} bookings={waiting} onForm={setForm} onSaved={keep} />
      <BookingCalendar
        locale={locale}
        today={initial.today}
        machines={machines}
        bookings={bookings}
        services={initial.services}
      />
      <BookingCards locale={locale} title={copy.now} bookings={now} onForm={setForm} onSaved={keep} />
      <BookingCards locale={locale} title={copy.finished} bookings={finished} folded onForm={setForm} onSaved={keep} />
      <BookingDialog
        locale={locale}
        form={form}
        today={initial.today}
        sites={initial.sites}
        machines={initial.canEdit ? machines : null}
        bookings={bookings}
        services={initial.services}
        onSaved={keep}
        onClose={() => setForm(null)}
      />
    </>
  );
}

/** The bookings on the page, and the step whose window is open. */
export function useBookings(initial: Booking[]) {
  const [bookings, setBookings] = useState(initial);
  const [form, setForm] = useState<BookingForm | null>(null);
  const keep = (saved: Booking) => {
    setBookings((current) =>
      current.some(({ id }) => id === saved.id)
        ? current.map((booking) => (booking.id === saved.id ? saved : booking))
        : [...current, saved],
    );
    setForm(null);
  };
  return { bookings, form, setForm, keep };
}

type CardsProps = {
  locale: DashboardLocale;
  title: string;
  bookings: readonly Booking[];
  folded?: boolean;
  showProject?: boolean;
  onForm: (form: BookingForm) => void;
  onSaved: (booking: Booking) => void;
};

/** One heading with its bookings; nothing at all when there are none. */
export function BookingCards({ locale, title, bookings, folded = false, showProject, onForm, onSaved }: CardsProps) {
  if (bookings.length === 0) return null;
  const list = (
    <ul className="grid items-start gap-4 lg:grid-cols-2">
      {bookings.map((booking) => (
        <li key={booking.id}>
          <BookingCard
            locale={locale}
            booking={booking}
            showProject={showProject}
            onStep={(step: BookingStep) => {
              if (step !== "send" && step !== "cancel") onForm({ kind: step, booking });
            }}
            onSaved={onSaved}
          />
        </li>
      ))}
    </ul>
  );
  return folded ? (
    <details>
      <summary className="w-fit cursor-pointer text-lg font-semibold">{title}</summary>
      <div className="pt-3">{list}</div>
    </details>
  ) : (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {list}
    </section>
  );
}
