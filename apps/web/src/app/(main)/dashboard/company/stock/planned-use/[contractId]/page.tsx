import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { stockCopy } from "@/lib/i18n/stock-copy";
import { stockPlanCopy } from "@/lib/i18n/stock-plan-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { plannedUse } from "@/server/company-stock";
import { UUID } from "@/server/onboarding/route-helpers";

import { PlannedUseBoard } from "./planned-use-board";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${stockPlanCopy[locale].title} | Blueprint Authority` };
}

/** Spec 381: planned against used for each BOQ item of one contract. */
export default async function Page({ params }: { params: Promise<{ contractId: string }> }) {
  const { contractId } = await params;
  if (!UUID.test(contractId)) notFound();
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = stockPlanCopy[locale];
  const result = await plannedUse(handle, contractId);
  if (result.status !== "ready") {
    return (
      <PageFrame locale={locale}>
        <PageHeader locale={locale} title={copy.title} />
        {result.status === "inaccessible" ? (
          <EmptyState title={copy.noAccess} description={copy.noAccessHelp} />
        ) : (
          <EmptyState title={stockCopy[locale].failed} />
        )}
      </PageFrame>
    );
  }
  const { can, contract, storeId } = result.data;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={can.read ? copy.intro : copy.introLink}
        breadcrumb={
          storeId
            ? [
                { label: stockCopy[locale].back, href: "/dashboard/company/stock" },
                { label: stockCopy[locale].siteStore, href: `/dashboard/company/stock/${storeId}` },
                { label: copy.title },
              ]
            : undefined
        }
        meta={<bdi>{oneLanguage(contract.projectLabel, locale)}</bdi>}
      />
      <PlannedUseBoard locale={locale} page={result.data} />
    </PageFrame>
  );
}
