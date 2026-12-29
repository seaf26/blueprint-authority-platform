import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { bookingCopy, isBookingList } from "@/lib/company/equipment-bookings";
import { breakdownCopy, isSiteBreakdowns } from "@/lib/company/equipment-care";
import { isSiteMachines } from "@/lib/company/equipment-hours";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDateInputValue } from "@/lib/i18n/project-date";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { siteFormsContext } from "@/server/site-forms";

import { SiteMachinesWorkspace } from "./site-machines-workspace";
import { SiteStoppedMachines } from "./site-stopped-machines";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${bookingCopy[locale].siteTitle} | Blueprint Authority` };
}

/**
 * The contractor's site team: what has stopped (spec 376), and machines on the way, here now, and asked for (spec 375).
 * Others from the contractor on this contract get the stopped machines and the button to report one.
 */
export default async function Page({ searchParams }: Props) {
  const { locale, contractId, handle } = await siteFormsContext(await searchParams);
  const copy = bookingCopy[locale];
  const [machines, bookings, breakdowns] = contractId
    ? await Promise.all([
        onboardingSessionRequest(
          handle,
          "GET",
          `/api/v1/contracts/${contractId}/site/machines?date=${projectDateInputValue("Africa/Cairo")}`,
        ),
        onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment-bookings"),
        onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/machine-breakdowns`),
      ])
    : [null, null, null];
  const site = machines?.status === "ok" && isSiteMachines(machines.data) ? machines.data : null;
  const list = bookings?.status === "ok" && isBookingList(bookings.data) ? bookings.data : null;
  const stopped = breakdowns?.status === "ok" && isSiteBreakdowns(breakdowns.data) ? breakdowns.data : null;
  if (contractId && site && list) {
    return (
      <PageFrame locale={locale}>
        <SiteMachinesWorkspace locale={locale} contractId={contractId} site={site} list={list} stopped={stopped} />
      </PageFrame>
    );
  }
  if (contractId && stopped && machines?.httpStatus === 404) {
    return (
      <PageFrame locale={locale}>
        <PageHeader locale={locale} title={copy.siteTitle} description={breakdownCopy[locale].siteOnly} />
        {stopped.machines.length === 0 ? <p className="text-sm">{breakdownCopy[locale].noMachines}</p> : null}
        <SiteStoppedMachines locale={locale} contractId={contractId} site={stopped} />
      </PageFrame>
    );
  }
  let description: string = copy.sitePick;
  if (machines) description = machines.httpStatus === 404 ? copy.siteNotYours : copy.failed;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.siteTitle}
        description={description}
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/site">{copy.openSite}</Link>
          </Button>
        }
      />
    </PageFrame>
  );
}
