import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { daysText, dayText, equipmentCopy, fillText, isEquipmentList } from "@/lib/company/equipment";
import { isBookingList } from "@/lib/company/equipment-bookings";
import {
  type BreakdownList,
  breakdownCopy,
  durationText,
  isBreakdownList,
  type RentedStops,
} from "@/lib/company/equipment-care";
import { figure } from "@/lib/company/equipment-hours";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { MonthNav } from "../month-nav";
import { BreakdownsWorkspace } from "./breakdowns-workspace";

type Props = { searchParams: Promise<{ month?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${breakdownCopy[locale].title} | Blueprint Authority` };
}

/** Machines that have stopped, what is done about each, and the stopped days of rented ones (spec 376). */
export default async function Page({ searchParams }: Props) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const asked = (await searchParams).month;
  const month = typeof asked === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(asked) ? `?month=${asked}` : "";
  const [stops, machines, bookings] = await Promise.all([
    onboardingSessionRequest(handle, "GET", `/api/v1/company/equipment-breakdowns${month}`),
    onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment"),
    onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment-bookings"),
  ]);
  if (stops.status === "unauthenticated") redirect("/auth/v2/login");
  const list = stops.status === "ok" && isBreakdownList(stops.data) ? stops.data : null;
  if (!list) {
    return (
      <PageFrame locale={locale}>
        <PageHeader
          locale={locale}
          title={breakdownCopy[locale].title}
          description={stops.httpStatus === 404 ? equipmentCopy[locale].notContractor : breakdownCopy[locale].failed}
        />
      </PageFrame>
    );
  }
  const equipment = machines.status === "ok" && isEquipmentList(machines.data) ? machines.data : null;
  return (
    <PageFrame locale={locale}>
      <BreakdownsWorkspace
        locale={locale}
        list={list}
        machines={equipment?.machines ?? []}
        bookings={bookings.status === "ok" && isBookingList(bookings.data) ? bookings.data : null}
      />
      {/* Left out for a company that rents nothing. */}
      {list.rented.length > 0 || month || equipment?.machines.some(({ ownership }) => ownership === "rented") ? (
        <Rented locale={locale} list={list} />
      ) : null}
    </PageFrame>
  );
}

function Rented({ locale, list }: { locale: DashboardLocale; list: BreakdownList }) {
  const copy = breakdownCopy[locale];
  return (
    <section id="rented" className="scroll-mt-16 space-y-3" aria-labelledby="rented-title">
      <div>
        <h2 id="rented-title" className="text-lg font-semibold">
          {copy.rentedTitle}
        </h2>
        <p className="text-muted-foreground text-sm">{copy.rentedIntro}</p>
      </div>
      <MonthNav locale={locale} month={list.month} last={list.today.slice(0, 7)} anchor="#rented" />
      {list.rented.length === 0 ? <p className="text-sm">{copy.rentedNone}</p> : null}
      <ul className="grid items-start gap-4 lg:grid-cols-2">
        {list.rented.map((machine) => (
          <li key={`${machine.machineId}-${machine.rentedFrom}`}>
            <RentedMachine locale={locale} machine={machine} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RentedMachine({ locale, machine }: { locale: DashboardLocale; machine: RentedStops }) {
  const copy = breakdownCopy[locale];
  const hours = machine.days.reduce((sum, day) => sum + day.hours, 0);
  return (
    <article className="bg-card rounded-lg border text-sm">
      <div className="space-y-1 p-4">
        <h3 className="text-base font-semibold" dir="auto">
          {machine.name} <span className="text-muted-foreground font-normal">{machine.code}</span>
        </h3>
        <p className="text-muted-foreground">
          {machine.rentedFrom ? fillText(copy.rentedFrom, { company: machine.rentedFrom }) : copy.rented}
        </p>
        <p className="font-medium">
          {fillText(copy.rentedDays, {
            days: daysText(machine.days.length, locale),
            time: durationText(Math.round(hours * 60), locale),
          })}
        </p>
      </div>
      <ul className="divide-y border-t">
        {machine.days.map((day) => (
          <li key={day.on} className="flex justify-between gap-4 px-4 py-2 tabular-nums">
            <span>{dayText(day.on, locale)}</span>
            <span>{fillText(copy.rentedDay, { hours: figure(day.hours, locale) })}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
