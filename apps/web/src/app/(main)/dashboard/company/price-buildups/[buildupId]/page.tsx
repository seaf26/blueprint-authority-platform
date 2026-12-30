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
import { priceBuildup } from "@/server/company-rates";

import { BuildupEditor } from "./buildup-editor";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${ratesCopy[locale].buildupsTitle} | Blueprint Authority` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One private price build-up (spec 346). */
export default async function Page({ params }: { params: Promise<{ buildupId: string }> }) {
  const { buildupId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = ratesCopy[locale];
  const read = UUID.test(buildupId) ? await priceBuildup(handle, buildupId) : null;
  const buildup = read === "closed" ? null : read;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={buildup?.title ?? copy.buildupsTitle}
        description={copy.buildupsIntro}
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/company/price-buildups">{copy.back}</Link>
          </Button>
        }
      />
      {buildup ? (
        <BuildupEditor locale={locale} initial={buildup} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.buildupsTitle}</CardTitle>
            <CardDescription>{read === "closed" ? copy.buildupsClosed : copy.buildupsUnavailable}</CardDescription>
          </CardHeader>
        </Card>
      )}
    </PageFrame>
  );
}
