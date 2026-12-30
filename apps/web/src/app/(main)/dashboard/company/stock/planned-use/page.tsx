import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame, PageSection } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { stockCopy } from "@/lib/i18n/stock-copy";
import { stockPlanCopy } from "@/lib/i18n/stock-plan-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { plannedContracts } from "@/server/company-stock";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${stockPlanCopy[locale].title} | Blueprint Authority` };
}

/** Spec 381: the projects whose BOQ items this person links or reads. With one project it opens at once. */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = stockPlanCopy[locale];
  const result = await plannedContracts(handle);
  const contracts = result.status === "ready" ? result.data.contracts : [];
  if (contracts.length === 1) redirect(`/dashboard/company/stock/planned-use/${contracts[0].id}`);
  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={copy.intro} />
      {contracts.length > 0 ? (
        <PageSection title={copy.noContracts}>
          <ul className="-my-2">
            {contracts.map((contract) => (
              <li key={contract.id} className="not-last:border-b">
                <Link
                  className="flex min-h-11 items-center py-2 font-medium underline-offset-4 hover:underline"
                  href={`/dashboard/company/stock/planned-use/${contract.id}`}
                >
                  <bdi>{oneLanguage(contract.projectLabel, locale)}</bdi>
                </Link>
              </li>
            ))}
          </ul>
        </PageSection>
      ) : result.status === "unavailable" ? (
        <EmptyState title={stockCopy[locale].failed} />
      ) : (
        <EmptyState title={copy.noAccess} description={copy.noAccessHelp} />
      )}
    </PageFrame>
  );
}
