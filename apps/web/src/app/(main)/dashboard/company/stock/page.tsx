import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { stockCopy } from "@/lib/i18n/stock-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { plannedContracts, stockOverview } from "@/server/company-stock";

import { StockOverviewBoard } from "./stock-overview";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${stockCopy[locale].title} | Blueprint Authority` };
}

/** Spec 366: a contractor company's own stores and what each one holds. */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = stockCopy[locale];
  const [overview, planned] = await Promise.all([stockOverview(handle), plannedContracts(handle)]);
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.title}
        description={copy.intro}
        actions={
          planned.status === "ready" ? (
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/dashboard/company/stock/planned-use">{copy.plannedUse}</Link>
            </Button>
          ) : undefined
        }
      />
      {overview.status === "ready" ? (
        <StockOverviewBoard locale={locale} overview={overview.data} />
      ) : overview.status === "inaccessible" ? (
        <EmptyState title={copy.noAccess} description={copy.noAccessHelp} />
      ) : (
        <EmptyState title={copy.failed} />
      )}
    </PageFrame>
  );
}
