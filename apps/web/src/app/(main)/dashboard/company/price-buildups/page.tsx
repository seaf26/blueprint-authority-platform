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
import { priceBuildups } from "@/server/company-rates";

import { BuildupListView } from "./buildup-list";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${ratesCopy[locale].buildupsTitle} | Blueprint Authority` };
}

/** The company's private price build-ups (spec 346). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = ratesCopy[locale];
  const list = await priceBuildups(handle);
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.buildupsTitle}
        description={copy.buildupsIntro}
        actions={
          list ? (
            <Button asChild variant="outline">
              <Link href="/dashboard/company/rates">{copy.libraryLink}</Link>
            </Button>
          ) : undefined
        }
      />
      {list && list !== "closed" ? (
        <BuildupListView locale={locale} initial={list} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.buildupsTitle}</CardTitle>
            <CardDescription>{list === "closed" ? copy.buildupsClosed : copy.closed}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
