import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { itpCopy } from "@/lib/site/itp";
import { contractWorkItems, siteFormsContext } from "@/server/site-forms";
import { itpCompliance, itpOverview } from "@/server/site-itp";

import { ItpWorkspace } from "./itp-workspace";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${itpCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Inspection and Test Plan of one contract (spec 341): what was done against the plan, and the consultant's draft. */
export default async function Page({ searchParams }: Props) {
  const context = await siteFormsContext(await searchParams);
  const copy = itpCopy[context.locale];
  const { projectId, contractId, handle } = context;
  const [overview, compliance] =
    projectId && contractId
      ? await Promise.all([itpOverview(handle, contractId), itpCompliance(handle, contractId)])
      : [null, null];
  const workItems = overview?.canEdit && contractId ? await contractWorkItems(handle, contractId) : [];
  const forms = context.definitions
    .slice()
    .sort((a, b) => a.paperNumber - b.paperNumber)
    .map((definition) => ({ type: definition.type, code: definition.code, title: definition.title }));
  return (
    <PageFrame locale={context.locale}>
      {projectId && contractId && overview && compliance ? (
        <ItpWorkspace
          locale={context.locale}
          projectId={projectId}
          contractId={contractId}
          overview={overview}
          compliance={compliance}
          workItems={workItems}
          forms={forms}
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
