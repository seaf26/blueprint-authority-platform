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
import { SESSION_COOKIE } from "@/server/auth/bff";
import { rateLibrary } from "@/server/company-rates";

import { RatesWorkspace } from "./rates-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${ratesCopy[locale].libraryTitle} | Blueprint Authority` };
}

/** The company's private unit-rate library (spec 346). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = ratesCopy[locale];
  const library = await rateLibrary(handle);
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.libraryTitle}
        description={copy.libraryIntro}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/dashboard/company/price-buildups">{copy.buildupsLink}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard/company/rates/output">{copy.outputLink}</Link>
            </Button>
          </div>
        }
      />
      {library ? (
        <RatesWorkspace locale={locale} initial={library} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.libraryTitle}</CardTitle>
            <CardDescription>{copy.failed}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
