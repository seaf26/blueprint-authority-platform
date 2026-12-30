"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { deliveriesCopy } from "@/lib/purchasing/deliveries";

import { useContractAccess } from "../../../_components/sidebar/use-contract-access";

/** Spec 383: from a site store to what is on its way on purchase orders. Shown only to people who may open it. */
export function OrderDeliveriesLink({
  locale,
  projectId,
  contractId,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
}) {
  if (useContractAccess(contractId, "deliveries") !== true) return null;
  return (
    <Button asChild variant="outline" className="max-sm:min-h-11">
      <Link href={`/dashboard/site/deliveries?${new URLSearchParams({ projectId, contractId })}`}>
        {deliveriesCopy[locale].onOrders}
      </Link>
    </Button>
  );
}
