import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { risksCopy } from "@/lib/site/risks";
import { siteFormsContext } from "@/server/site-forms";
import { riskRegister } from "@/server/site-risks";

import { RisksWorkspace } from "./risks-workspace";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${risksCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Risk register of one contract (spec 344): heat map, the list, raise and change. */
export default async function Page({ searchParams }: Props) {
  const context = await siteFormsContext(await searchParams);
  const { locale, projectId, contractId, handle } = context;
  const copy = risksCopy[locale];
  const register = projectId && contractId ? await riskRegister(handle, contractId) : null;
  return (
    <PageFrame locale={locale}>
      {projectId && contractId && register ? (
        <RisksWorkspace
          locale={locale}
          contractId={contractId}
          initial={register}
          printHref={`/dashboard/site/records/print?${new URLSearchParams({ projectId, contractId, kind: "risks", id: "all" }).toString()}`}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.pageTitle}</CardTitle>
            <CardDescription>{projectId && contractId ? copy.loadFailed : copy.pickContract}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/dashboard/site">{copy.openInspections}</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </PageFrame>
  );
}
