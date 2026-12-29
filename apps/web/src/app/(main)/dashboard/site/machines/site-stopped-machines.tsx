"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { breakdownCopy, type SiteBreakdowns } from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { BreakdownCard } from "../../company/equipment/breakdowns/breakdown-card";
import { BreakdownReportForm } from "../../company/equipment/breakdowns/breakdown-report-form";

/** What has stopped on this site, first on the page, with the button to report another (spec 376). */
export function SiteStoppedMachines({
  locale,
  contractId,
  site,
}: {
  locale: DashboardLocale;
  contractId: string;
  site: SiteBreakdowns;
}) {
  const copy = breakdownCopy[locale];
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (site.machines.length === 0 && site.breakdowns.length === 0) return null;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {site.breakdowns.length > 0 ? (
          <h2 className="text-lg font-semibold">{copy.siteTitle}</h2>
        ) : (
          <p className="text-sm">{copy.none}</p>
        )}
        <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
          <TriangleAlert aria-hidden />
          {copy.report}
        </Button>
      </div>
      {site.breakdowns.length > 0 ? (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {site.breakdowns.map((breakdown) => (
            <li key={breakdown.id}>
              <BreakdownCard locale={locale} breakdown={breakdown} showProject={false} />
            </li>
          ))}
        </ul>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) router.refresh();
        }}
      >
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
          dir={locale === "ar" ? "rtl" : "ltr"}
          lang={locale}
        >
          <DialogHeader>
            <DialogTitle>{copy.report}</DialogTitle>
            <DialogDescription>{copy.siteOnly}</DialogDescription>
          </DialogHeader>
          <BreakdownReportForm locale={locale} contractId={contractId} machines={site.machines} />
        </DialogContent>
      </Dialog>
    </section>
  );
}
