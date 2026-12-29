"use client";

import { Plus } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { equipmentCopy } from "@/lib/company/equipment";
import { type BookingList, bookingCopy } from "@/lib/company/equipment-bookings";
import type { SiteBreakdowns } from "@/lib/company/equipment-care";
import type { SiteMachines } from "@/lib/company/equipment-hours";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { BookingDialog } from "../../company/equipment/bookings/booking-dialog";
import { BookingCards, useBookings } from "../../company/equipment/bookings/bookings-workspace";
import { SiteStoppedMachines } from "./site-stopped-machines";

export function SiteMachinesWorkspace({
  locale,
  contractId,
  site,
  list,
  stopped,
}: {
  locale: DashboardLocale;
  contractId: string;
  site: SiteMachines;
  list: BookingList;
  stopped: SiteBreakdowns | null;
}) {
  const copy = bookingCopy[locale];
  const { bookings, form, setForm, keep } = useBookings(
    list.bookings.filter((booking) => booking.contractId === contractId),
  );
  const inState = (...states: string[]) => bookings.filter(({ state }) => states.includes(state));
  const here = inState("arrived");
  const booked = new Set(bookings.map(({ machineId }) => machineId));
  // Machines placed here by hand, before bookings were used.
  const placed = site.machines.filter(({ id }) => !booked.has(id));
  const cards = { locale, showProject: false, onForm: setForm, onSaved: keep };
  return (
    <>
      <PageHeader
        locale={locale}
        title={copy.siteTitle}
        description={copy.siteIntro}
        actions={
          site.canAsk ? (
            <Button onClick={() => setForm({ kind: "new" })}>
              <Plus aria-hidden />
              {copy.ask}
            </Button>
          ) : undefined
        }
      />
      {stopped ? <SiteStoppedMachines locale={locale} contractId={contractId} site={stopped} /> : null}
      {bookings.length === 0 && placed.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.siteNone}</p>
      ) : null}
      <BookingCards {...cards} title={copy.coming} bookings={inState("sent")} />
      <BookingCards {...cards} title={copy.here} bookings={here} />
      {placed.length > 0 ? (
        <section className="space-y-3">
          {here.length > 0 ? null : <h2 className="text-lg font-semibold">{copy.here}</h2>}
          <ul className="divide-y rounded-lg border text-sm">
            {placed.map((machine) => (
              <li key={machine.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span dir="auto">
                  {machine.name} <span className="text-muted-foreground">{machine.code}</span>
                </span>
                <span className="text-muted-foreground">{equipmentCopy[locale].status[machine.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <BookingCards {...cards} title={copy.asked} bookings={inState("asked", "approved")} />
      <BookingCards {...cards} title={copy.finished} bookings={inState("returned", "refused", "cancelled")} folded />
      <BookingDialog
        locale={locale}
        form={form}
        today={list.today}
        sites={list.sites.filter((one) => one.contractId === contractId)}
        machines={null}
        bookings={bookings}
        services={[]}
        onSaved={keep}
        onClose={() => setForm(null)}
      />
    </>
  );
}
