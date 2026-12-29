"use client";

import { useState } from "react";

import { PageHeader } from "@/components/app/page-header";
import { byServiceUrgency, type ServiceList, type ServiceMachine, serviceCopy } from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { EquipmentTabs } from "../equipment-tabs";
import { ServiceCard } from "./service-card";
import { ServiceDialog, type ServiceForm } from "./service-dialog";

export function ServicesWorkspace({ locale, list }: { locale: DashboardLocale; list: ServiceList }) {
  const copy = serviceCopy[locale];
  const [machines, setMachines] = useState(list.machines);
  const [form, setForm] = useState<ServiceForm | null>(null);
  const keep = (saved: ServiceMachine) => {
    setMachines((current) => current.map((machine) => (machine.id === saved.id ? saved : machine)));
    setForm(null);
  };
  return (
    <>
      <PageHeader locale={locale} title={copy.title} description={copy.intro} />
      <EquipmentTabs locale={locale} here="services" seesHours={list.seesHours} />
      {machines.length === 0 ? (
        <p className="text-sm">
          {copy.none} <span className="text-muted-foreground">{copy.noneHelp}</span>
        </p>
      ) : (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {[...machines].sort(byServiceUrgency).map((machine) => (
            <li key={machine.id} id={machine.id} className="scroll-mt-16">
              <ServiceCard
                locale={locale}
                today={list.today}
                machine={machine}
                onForm={list.canEdit ? setForm : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      <ServiceDialog locale={locale} today={list.today} form={form} onSaved={keep} onClose={() => setForm(null)} />
    </>
  );
}
