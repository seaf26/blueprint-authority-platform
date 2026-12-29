"use client";

import { CalendarClock, Camera, TriangleAlert } from "lucide-react";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { daysText, dayText, fillText } from "@/lib/company/equipment";
import {
  type DoneService,
  type PlannedService,
  type ServiceCount,
  type ServiceMachine,
  serviceCopy,
  unitText,
} from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import type { ServiceForm } from "./service-dialog";

const BADGE: Record<ServiceCount["state"] | "none", StatusKey> = {
  ok: "approved",
  soon: "at-risk",
  due: "overdue",
  none: "pending",
};

type Props = {
  locale: DashboardLocale;
  today: string;
  machine: ServiceMachine;
  /** Left out for people who may only read. */
  onForm?: (form: ServiceForm) => void;
};

/** One machine: when its next service is due, the day planned for it, and the work already done on it. */
export function ServiceCard({ locale, today, machine, onForm }: Props) {
  const copy = serviceCopy[locale];
  const { plan, count } = machine;
  const state = count?.state ?? "none";
  const coming = machine.planned.some(({ missed }) => !missed);
  const canPlan = onForm && !machine.rented && !coming;
  const urgent = state === "due" || state === "soon";
  const suggested = machine.suggestedOn;
  let suggestText: string = copy.suggestFree;
  if (suggested && count?.expectedOn) suggestText = suggested <= count.expectedOn ? copy.suggest : copy.suggestFirst;
  return (
    <article className="bg-card rounded-lg border text-sm">
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold" dir="auto">
              {machine.name} <span className="text-muted-foreground font-normal">{machine.code}</span>
            </h2>
            {machine.project ? <p dir="auto">{machine.project}</p> : null}
          </div>
          <StatusBadge status={BADGE[state]} locale={locale}>
            {copy.state[state]}
          </StatusBadge>
        </div>
        {count ? <Left locale={locale} count={count} /> : null}
        {plan ? (
          <p>{everyText(plan, locale)}</p>
        ) : (
          <p className="text-muted-foreground">{onForm ? copy.noPlan : copy.noPlanReader}</p>
        )}
        {machine.last ? (
          <p className="text-muted-foreground">
            {fillText(copy.lastDone, { date: dayText(machine.last.on, locale) })}{" "}
            {count && plan?.everyHours
              ? fillText(count.source === "meter" ? copy.countMeter : copy.countReports, {
                  hours: unitText(count.hours, "hour", locale),
                })
              : null}{" "}
            {count && count.otherHours !== null && count.otherHours !== count.hours
              ? fillText(copy.otherHours, { hours: unitText(count.otherHours, "hour", locale) })
              : null}
          </p>
        ) : null}
        {count?.meterLower ? <p className="text-warning">{copy.meterLower}</p> : null}
        {state !== "due" && count?.expectedOn && count.expectedOn !== count.dueOn ? (
          <p className="text-muted-foreground">
            {fillText(copy.expected, { date: dayText(count.expectedOn, locale) })}
          </p>
        ) : null}
        <p className="text-muted-foreground">
          {machine.meterNow !== null && machine.meterOn
            ? fillText(copy.meterNow, {
                hours: unitText(machine.meterNow, "hour", locale),
                date: dayText(machine.meterOn, locale),
              })
            : copy.noMeter}
        </p>
        {machine.rented ? (
          <p>{fillText(copy.rentalDoes, { company: machine.rentedFrom ?? copy.rentalCompany })}</p>
        ) : null}
        {machine.planned.map((service) => (
          <Planned key={service.id} locale={locale} today={today} machine={machine} service={service} onForm={onForm} />
        ))}
        {canPlan && suggested ? <p>{fillText(suggestText, { date: dayText(suggested, locale) })}</p> : null}
        {onForm ? (
          <div className="flex flex-wrap gap-2">
            {canPlan && suggested ? (
              <Button
                size="sm"
                variant={urgent ? "default" : "outline"}
                onClick={() => onForm({ kind: "day", machine, on: suggested })}
              >
                {fillText(copy.planThisDay, { date: dayText(suggested, locale) })}
              </Button>
            ) : null}
            {canPlan ? (
              <Button
                size="sm"
                variant={urgent && !suggested ? "default" : "outline"}
                onClick={() => onForm({ kind: "day", machine })}
              >
                {copy.planDay}
              </Button>
            ) : null}
            <Button size="sm" variant={plan ? "outline" : "default"} onClick={() => onForm({ kind: "plan", machine })}>
              {plan ? copy.changePlan : copy.setPlan}
            </Button>
            <Button size="sm" variant="outline" onClick={() => onForm({ kind: "meter", machine })}>
              {copy.enterMeter}
            </Button>
            {/* With a planned day, the work is recorded on that day. */}
            {machine.planned.length === 0 ? (
              <Button size="sm" variant="outline" onClick={() => onForm({ kind: "record", machine })}>
                {copy.recordWork}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {machine.done.length > 0 ? (
        <section className="space-y-3 border-t p-4">
          <h3 className="font-semibold">{copy.done}</h3>
          <Done locale={locale} machine={machine} service={machine.done[0]} onForm={onForm} />
          {machine.done.length > 1 ? (
            <details>
              <summary className="text-muted-foreground w-fit cursor-pointer">{copy.older}</summary>
              <ul className="divide-y pt-2">
                {machine.done.slice(1).map((service) => (
                  <li key={service.id} className="py-3">
                    <Done locale={locale} machine={machine} service={service} onForm={onForm} />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}
    </article>
  );
}

function everyText(plan: NonNullable<ServiceMachine["plan"]>, locale: DashboardLocale): string {
  const copy = serviceCopy[locale];
  const hours = plan.everyHours === null ? null : unitText(plan.everyHours, "hour", locale);
  const months = plan.everyMonths === null ? null : unitText(plan.everyMonths, "month", locale);
  if (hours && months) return fillText(copy.everyBoth, { hours, months });
  return hours ? fillText(copy.everyHours, { hours }) : fillText(copy.everyMonths, { months: months ?? "" });
}

/** What is left by hours and by date, one line each. */
function Left({ locale, count }: { locale: DashboardLocale; count: ServiceCount }) {
  const copy = serviceCopy[locale];
  let days: string | null = null;
  if (count.daysLeft === 0) days = copy.dueToday;
  else if (count.daysLeft !== null && count.dueOn) {
    days = fillText(count.daysLeft < 0 ? copy.daysOver : copy.daysLeft, {
      days: daysText(Math.abs(count.daysLeft), locale),
      date: dayText(count.dueOn, locale),
    });
  }
  return (
    <div className="text-lg font-semibold">
      {count.hoursLeft === null ? null : (
        <p>
          {fillText(count.hoursLeft < 0 ? copy.hoursOver : copy.hoursLeft, {
            hours: unitText(Math.abs(count.hoursLeft), "hour", locale),
          })}
        </p>
      )}
      {days ? <p>{days}</p> : null}
    </div>
  );
}

function Planned({ locale, today, machine, service, onForm }: Props & { service: PlannedService }) {
  const copy = serviceCopy[locale];
  const Icon = service.missed ? TriangleAlert : CalendarClock;
  return (
    <section className={`space-y-2 rounded-md p-3 ${service.missed ? "bg-warning-bg text-warning" : "bg-muted"}`}>
      <p className="flex gap-2 font-medium">
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
        {service.fromOn === service.untilOn
          ? fillText(copy.plannedFor, { date: dayText(service.fromOn, locale) })
          : fillText(copy.plannedDays, {
              from: dayText(service.fromOn, locale),
              until: dayText(service.untilOn, locale),
            })}
      </p>
      {service.note ? <p dir="auto">{service.note}</p> : null}
      {service.missed ? <p>{copy.missed}</p> : null}
      {onForm ? (
        <div className="text-foreground flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={service.fromOn <= today ? "default" : "outline"}
            onClick={() => onForm({ kind: "record", machine, planned: service })}
          >
            {copy.recordWork}
          </Button>
          {/* A machine that became rented keeps its old day until someone cancels it. */}
          {machine.rented ? null : (
            <Button size="sm" variant="outline" onClick={() => onForm({ kind: "day", machine, planned: service })}>
              {copy.changeDay}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => onForm({ kind: "cancel", machine, planned: service })}>
            {copy.cancelDay}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function Done({ locale, machine, service, onForm }: Omit<Props, "today"> & { service: DoneService }) {
  const copy = serviceCopy[locale];
  const date = dayText(service.on, locale);
  const by = service.doneBy ?? (service.byRentalCompany ? (machine.rentedFrom ?? copy.rentalCompany) : null);
  const more = [
    by ? fillText(copy.doneBy, { name: by }) : null,
    service.hourMeter === null ? null : fillText(copy.meterAt, { hours: unitText(service.hourMeter, "hour", locale) }),
  ].filter((line) => line !== null);
  return (
    <div className="space-y-1">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">{date}</p>
        {onForm ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`${copy.correct}, ${date}`}
            onClick={() => onForm({ kind: "record", machine, done: service })}
          >
            {copy.correct}
          </Button>
        ) : null}
      </div>
      <p className="whitespace-pre-line" dir="auto">
        {service.work}
      </p>
      {service.partsNote ? <p dir="auto">{fillText(copy.parts, { parts: service.partsNote })}</p> : null}
      {more.length > 0 ? <p>{more.join(" · ")}</p> : null}
      <p className="text-muted-foreground">
        {service.recordedBy ? fillText(copy.recordedBy, { name: service.recordedBy }) : null}
        {service.correctedBy && service.correctedOn
          ? ` · ${fillText(copy.correctedBy, { name: service.correctedBy, date: dayText(service.correctedOn, locale) })}`
          : null}
      </p>
      {service.files.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {service.files.map((file, index) => (
            <li key={file.id}>
              <a
                className="inline-flex min-h-9 items-center gap-1 rounded-md border px-3 underline-offset-4 hover:underline"
                href={`/api/company/equipment-files/${file.id}/content`}
                target="_blank"
                rel="noopener"
                aria-label={fillText(copy.photoOf, {
                  number: String(index + 1),
                  machine: `${machine.name} ${machine.code}`,
                  date,
                })}
              >
                <Camera aria-hidden className="size-3.5" />
                {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
