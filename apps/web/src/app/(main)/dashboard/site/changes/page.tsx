import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { RecordPaper } from "@/components/site-forms/record-paper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { changeLogCopy, changeLogPaper } from "@/lib/site/change-log";
import { changeRequests, contractLetterhead, siteFormList, siteFormsContext } from "@/server/site-forms";
import { variationRegister } from "@/server/site-records";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${changeLogCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Change requests from site and the variation orders of one contract, in one list (spec 344). */
export default async function Page({ searchParams }: Props) {
  const context = await siteFormsContext(await searchParams);
  const { locale, projectId, contractId, handle, timeZone } = context;
  const copy = changeLogCopy[locale];
  const [requests, variations, letterhead, formList] =
    projectId && contractId
      ? await Promise.all([
          changeRequests(handle, contractId),
          variationRegister(handle, contractId),
          contractLetterhead(handle, contractId),
          siteFormList(handle, contractId),
        ])
      : [[], null, null, null];
  // A change request is the contractor's form; the button shows only to those who can start one (UX plan step 4).
  const canRequest = formList?.canOpen.contractor === true;
  const query = projectId && contractId ? new URLSearchParams({ projectId, contractId }) : null;
  return (
    <PageFrame locale={locale}>
      <div className="flex flex-col gap-4">
        <PageHeader locale={locale} title={copy.pageTitle} description={query ? copy.intro : copy.pickContract} />
        <Card>
          <CardContent className="flex flex-wrap gap-2">
            {query ? (
              <>
                <Button asChild>
                  <Link href={`/dashboard/site/records/print?${query.toString()}&kind=change-log&id=all`}>
                    {copy.print}
                  </Link>
                </Button>
                {canRequest ? (
                  <Button asChild variant="outline">
                    <Link href={`/dashboard/site/forms?${query.toString()}&start=scope-change-request`}>
                      {copy.newRequest}
                    </Link>
                  </Button>
                ) : null}
              </>
            ) : (
              <Button asChild variant="outline">
                <Link href="/dashboard/site">{copy.openInspections}</Link>
              </Button>
            )}
          </CardContent>
        </Card>
        {query && variations ? (
          <div className="form-paper-preview">
            <RecordPaper
              doc={changeLogPaper(requests, variations, timeZone, locale)}
              letterhead={letterhead}
              locale={locale}
            />
          </div>
        ) : null}
        {query && !variations ? (
          <Card>
            <CardHeader>
              <CardDescription>{copy.loadFailed}</CardDescription>
            </CardHeader>
          </Card>
        ) : null}
      </div>
    </PageFrame>
  );
}
