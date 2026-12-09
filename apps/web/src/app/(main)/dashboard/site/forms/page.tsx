import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { siteFormsCopy } from "@/lib/site/forms/site-forms";
import { siteFormList, siteFormsContext } from "@/server/site-forms";

import { SiteFormsWorkspace } from "./site-forms-workspace";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${siteFormsCopy[locale].pageTitle} | Blueprint Authority` };
}

/** The AMC paper site forms on one contract (owner request 2026-12-08): start, fill, answer and print them. */
export default async function Page({ searchParams }: Props) {
  const context = await siteFormsContext(await searchParams);
  const copy = siteFormsCopy[context.locale];
  const list = context.projectId && context.contractId ? await siteFormList(context.handle, context.contractId) : null;
  return (
    <PageFrame locale={context.locale}>
      {context.projectId && context.contractId && list ? (
        <SiteFormsWorkspace
          locale={context.locale}
          projectId={context.projectId}
          contractId={context.contractId}
          definitions={context.definitions}
          forms={list.forms}
          canOpen={list.canOpen}
          timeZone={context.timeZone}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{copy.pageTitle}</CardTitle>
            <CardDescription>{copy.pickContract}</CardDescription>
          </CardHeader>
          <div className="px-6 pb-6">
            <Button asChild variant="outline">
              <Link href="/dashboard/site">{copy.openInspections}</Link>
            </Button>
          </div>
        </Card>
      )}
    </PageFrame>
  );
}
