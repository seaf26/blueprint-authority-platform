import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { dayText, equipmentCopy, fillText, isolate } from "@/lib/company/equipment";
import {
  type DayFigures,
  figure,
  type HoursDay,
  type HoursMachine,
  type HoursMonth,
  hoursCopy,
  isHoursMonth,
} from "@/lib/company/equipment-hours";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDateInputValue } from "@/lib/i18n/project-date";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { EquipmentTabs } from "../equipment-tabs";

type Props = { searchParams: Promise<{ month?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${hoursCopy[locale].title} | Blueprint Authority` };
}

const shift = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};

/** A month of every machine's hours, fuel and operators, as recorded in the daily reports (spec 375). */
export default async function Page({ searchParams }: Props) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = hoursCopy[locale];
  const asked = (await searchParams).month;
  const thisMonth = projectDateInputValue("Africa/Cairo").slice(0, 7);
  const month = typeof asked === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : thisMonth;
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/company/equipment-hours?month=${month}`);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const hours = result.status === "ok" && isHoursMonth(result.data) ? result.data : null;
  if (hours) {
    return (
      <PageFrame locale={locale}>
        <PageHeader
          locale={locale}
          title={copy.title}
          description={hours.allSites ? copy.intro : `${copy.intro} ${copy.ownSites}`}
        />
        <EquipmentTabs locale={locale} here="hours" seesHours />
        <Months locale={locale} month={month} last={thisMonth} />
        <Machines locale={locale} hours={hours} />
      </PageFrame>
    );
  }
  let description: string = copy.failed;
  if (result.httpStatus === 404) description = equipmentCopy[locale].notContractor;
  else if (result.httpStatus === 403) description = copy.notYours;
  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={description} />
    </PageFrame>
  );
}

function Months({ locale, month, last }: { locale: DashboardLocale; month: string; last: string }) {
  const copy = hoursCopy[locale];
  const name = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
  return (
    <nav aria-label={copy.month} className="flex items-center gap-2">
      <Button asChild size="sm" variant="outline">
        <Link href={`?month=${shift(month, -1)}`} aria-label={copy.before} prefetch={false}>
          <ChevronLeft aria-hidden className="rtl:rotate-180" />
        </Link>
      </Button>
      <h2 className="min-w-36 text-center text-lg font-semibold">{name}</h2>
      {month < last ? (
        <Button asChild size="sm" variant="outline">
          <Link href={`?month=${shift(month, 1)}`} aria-label={copy.after} prefetch={false}>
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Link>
        </Button>
      ) : null}
    </nav>
  );
}

function Machines({ locale, hours }: { locale: DashboardLocale; hours: HoursMonth }) {
  if (hours.machines.length === 0) {
    return <p className="text-muted-foreground text-sm">{hoursCopy[locale].none}</p>;
  }
  return (
    <ul className="space-y-6">
      {hours.machines.map((machine) => (
        <li key={machine.id}>
          <MachineMonth locale={locale} machine={machine} />
        </li>
      ))}
    </ul>
  );
}

function MachineMonth({ locale, machine }: { locale: DashboardLocale; machine: HoursMachine }) {
  const copy = hoursCopy[locale];
  const hoursText = (value: number) => fillText(copy.hours, { count: figure(value, locale) });
  const litres = (value: number) => fillText(copy.litres, { count: figure(value, locale) });
  const totals = [
    { label: copy.worked, value: hoursText(machine.worked) },
    { label: copy.idle, value: hoursText(machine.idle) },
    { label: copy.fuel, value: litres(machine.fuel) },
    ...(machine.perHour === null ? [] : [{ label: copy.perHour, value: figure(machine.perHour, locale) }]),
  ];
  return (
    <article className="bg-card rounded-lg border">
      <div className="flex flex-wrap items-end justify-between gap-4 p-4">
        <h3 className="text-base font-semibold" dir="auto">
          {machine.name} <span className="text-muted-foreground font-normal">{machine.code}</span>
        </h3>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {totals.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ul className="divide-y border-t text-sm">
        {machine.days.map((day, index) => (
          <Day key={`${day.date}-${day.by}-${index}`} locale={locale} day={day} />
        ))}
      </ul>
    </article>
  );
}

/** "8 h worked, 1 h idle, 120 L" in the reader's language. */
function figuresText(entry: DayFigures, locale: DashboardLocale): string {
  const copy = hoursCopy[locale];
  return [
    `${copy.worked} ${fillText(copy.hours, { count: figure(entry.worked, locale) })}`,
    `${copy.idle} ${fillText(copy.hours, { count: figure(entry.idle, locale) })}`,
    `${copy.fuel} ${fillText(copy.litres, { count: figure(entry.fuel, locale) })}`,
  ].join(" · ");
}

function Day({ locale, day }: { locale: DashboardLocale; day: HoursDay }) {
  const copy = hoursCopy[locale];
  return (
    <li className="space-y-1 px-4 py-3">
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-1">
        <p className="font-medium">
          {dayText(day.date, locale)} <span className="text-muted-foreground font-normal">{day.project}</span>
        </p>
        <p className="tabular-nums">{day.entry ? figuresText(day.entry, locale) : copy.removed}</p>
      </div>
      <p className="text-muted-foreground">
        {day.entry ? `${copy.operator}: ${isolate(day.entry.operator ?? copy.noOperator)} · ` : null}
        {fillText(copy.by, { name: day.by })}
      </p>
      {day.entry?.note ? <p dir="auto">{day.entry.note}</p> : null}
      {day.usualPerHour === null ? null : (
        <p className="text-warning">{fillText(copy.high, { usual: figure(day.usualPerHour, locale) })}</p>
      )}
      {day.overOneDay ? <p className="text-warning">{copy.over}</p> : null}
      {day.old.length > 0 ? (
        <details>
          <summary className="text-muted-foreground w-fit cursor-pointer">{copy.corrected}</summary>
          <ul className="mt-1 space-y-1">
            {day.old.map((old, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed history, never reordered
              <li key={index}>
                {old.entry ? fillText(copy.was, { figures: figuresText(old.entry, locale) }) : copy.wasNothing}
                {old.reason ? ` ${fillText(copy.reason, { reason: old.reason })}` : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}
