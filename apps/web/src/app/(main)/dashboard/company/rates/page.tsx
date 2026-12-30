import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ratesCopy } from "@/lib/company/rates";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { stockPlanCopy } from "@/lib/i18n/stock-plan-copy";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { rateLibrary, workCategories } from "@/server/company-rates";
import { plannedContracts } from "@/server/company-stock";

import { RatesWorkspace } from "./rates-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${ratesCopy[locale].libraryTitle} | Blueprint Authority` };
}

/** The company's private work-items and unit-rate library (spec 346, grouped by spec 359). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = ratesCopy[locale];
  const [library, tree, customer, planned] = await Promise.all([
    rateLibrary(handle),
    workCategories(handle),
    currentCustomer(handle),
    // Spec 381: the Estimator and the Contracts Manager link BOQ items to the library from here.
    plannedContracts(handle),
  ]);
  // Owner request 18 Dec 2026 (cleaner page): price build-ups and the output check are contractor pages, so only
  // contractors see their buttons.
  const contractor = customer.status === "ready" && customer.customer.companyTypes.includes("Contractor");
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.libraryTitle}
        description={copy.libraryIntro}
        actions={
          contractor && library ? (
            <div className="flex flex-wrap gap-2">
              {library?.canSeeCosts ? (
                <Button asChild variant="outline">
                  <Link href="/dashboard/company/price-buildups">{copy.buildupsLink}</Link>
                </Button>
              ) : null}
              <Button asChild variant="outline">
                <Link href="/dashboard/company/rates/output">{copy.outputLink}</Link>
              </Button>
              {planned.status === "ready" ? (
                <Button asChild variant="outline">
                  <Link href="/dashboard/company/stock/planned-use">{stockPlanCopy[locale].title}</Link>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />
      {library && tree ? (
        <RatesWorkspace locale={locale} initial={library} initialTree={tree} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.libraryTitle}</CardTitle>
            <CardDescription>{copy.closed}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
