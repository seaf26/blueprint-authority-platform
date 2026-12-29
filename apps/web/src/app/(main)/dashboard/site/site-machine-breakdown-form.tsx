"use client";

import { useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { breakdownCopy, isSiteBreakdowns, type SiteBreakdowns } from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { keepSiteList, readSiteList } from "@/lib/offline/client";

import { BreakdownReportForm } from "../company/equipment/breakdowns/breakdown-report-form";

/**
 * "A machine has stopped" on the Site page (spec 376), for anyone from the contractor on this contract. Nobody else gets
 * a button: the server answers them 404. With no signal the machines this phone last saw on the site are offered.
 */
export function SiteMachineBreakdownForm({ locale }: { locale: DashboardLocale }) {
  const contractId = useSearchParams().get("contractId");
  const copy = breakdownCopy[locale];
  const [site, setSite] = useState<{ contractId: string; list: SiteBreakdowns; fromPhone: boolean } | null>(null);
  useEffect(() => {
    if (!contractId) return;
    let active = true;
    const key = `site-machine-breakdowns:${contractId}`;
    const fromPhone = async () => {
      const kept = await readSiteList<SiteBreakdowns>(key);
      if (active && kept && isSiteBreakdowns(kept.value)) setSite({ contractId, list: kept.value, fromPhone: true });
    };
    fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-machine-breakdowns`, { cache: "no-store" })
      .then(async (response) => {
        const list = response.ok ? (await response.json().catch(() => null))?.data : null;
        if (isSiteBreakdowns(list)) {
          if (active) setSite({ contractId, list, fromPhone: false });
          // Only the names are needed with no signal; what is wrong with each machine is not kept on the phone.
          void keepSiteList(key, { ...list, breakdowns: [] });
        } else if (response.status >= 500) await fromPhone();
        else if (active) setSite(null);
      })
      .catch(fromPhone);
    return () => {
      active = false;
    };
  }, [contractId]);

  if (!contractId || site?.contractId !== contractId) return null;
  return (
    <div className="max-w-xl space-y-4 rounded-lg border p-4">
      <div className="space-y-1 text-sm">
        <h3 className="text-base font-semibold">{copy.report}</h3>
        <p className="text-muted-foreground">{copy.siteOnly}</p>
        {site.fromPhone ? <p className="text-warning">{copy.fromPhone}</p> : null}
      </div>
      {site.list.machines.length === 0 ? (
        <p className="text-sm">
          {copy.noMachines} <span className="text-muted-foreground">{copy.noMachinesHelp}</span>
        </p>
      ) : (
        <BreakdownReportForm key={contractId} locale={locale} contractId={contractId} machines={site.list.machines} />
      )}
    </div>
  );
}
