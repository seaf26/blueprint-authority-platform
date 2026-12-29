"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { TriangleAlert } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import type { Machine } from "@/lib/company/equipment";
import type { BookingList } from "@/lib/company/equipment-bookings";
import { type Breakdown, type BreakdownList, breakdownCopy } from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { EquipmentTabs } from "../equipment-tabs";
import { BreakdownCard } from "./breakdown-card";
import { BreakdownDialog, type BreakdownForm } from "./breakdown-dialog";

export function BreakdownsWorkspace({
  locale,
  list,
  machines,
  bookings,
}: {
  locale: DashboardLocale;
  list: BreakdownList;
  /** The list and its bookings, to choose another machine; empty for people who may not decide. */
  machines: Machine[];
  bookings: BookingList | null;
}) {
  const copy = breakdownCopy[locale];
  const router = useRouter();
  const [form, setForm] = useState<BreakdownForm | null>(null);
  const [saved, setSaved] = useState<ReadonlyMap<string, Breakdown>>(new Map());
  // What was just saved shows at once, until the page brings the same or a newer copy.
  const known = list.breakdowns.map((one) => {
    const mine = saved.get(one.id);
    return mine && mine.recordVersion > one.recordVersion ? mine : one;
  });
  const breakdowns = [...[...saved.values()].filter(({ id }) => !known.some((one) => one.id === id)), ...known];
  const open = breakdowns.filter(({ state }) => state === "open");
  const closed = breakdowns.filter(({ state }) => state !== "open");
  const keep = (breakdown: Breakdown) => {
    setSaved((current) => new Map(current).set(breakdown.id, breakdown));
    setForm(null);
    // Another machine's bookings may have changed too.
    router.refresh();
  };
  return (
    <>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={copy.intro}
        actions={
          list.canEdit && machines.some(({ onList }) => onList) ? (
            <Button onClick={() => setForm({ kind: "report" })}>
              <TriangleAlert aria-hidden />
              {copy.report}
            </Button>
          ) : undefined
        }
      />
      <EquipmentTabs locale={locale} here="breakdowns" seesHours={list.seesHours} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{copy.now}</h2>
        {open.length === 0 ? (
          <p className="text-sm">
            {copy.none} <span className="text-muted-foreground">{copy.noneHelp}</span>
          </p>
        ) : (
          <>
            <Cards locale={locale} breakdowns={open} onForm={setForm} />
            <p className="text-muted-foreground text-sm">{copy.lostHelp}</p>
          </>
        )}
      </section>
      {closed.length > 0 ? (
        <details>
          <summary className="w-fit cursor-pointer text-lg font-semibold">{copy.finished}</summary>
          <div className="pt-3">
            <Cards locale={locale} breakdowns={closed} />
          </div>
        </details>
      ) : null}
      <BreakdownDialog
        locale={locale}
        form={form}
        today={list.today}
        machines={machines}
        bookings={bookings?.bookings ?? []}
        services={bookings?.services ?? []}
        onSaved={keep}
        onClose={() => setForm(null)}
      />
    </>
  );
}

function Cards({
  locale,
  breakdowns,
  onForm,
}: {
  locale: DashboardLocale;
  breakdowns: readonly Breakdown[];
  onForm?: (form: BreakdownForm) => void;
}) {
  return (
    <ul className="grid items-start gap-4 lg:grid-cols-2">
      {breakdowns.map((breakdown) => (
        <li key={breakdown.id}>
          <BreakdownCard locale={locale} breakdown={breakdown} onForm={onForm} />
        </li>
      ))}
    </ul>
  );
}
