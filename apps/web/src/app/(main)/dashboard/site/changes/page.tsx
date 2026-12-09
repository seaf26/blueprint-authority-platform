import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { RecordPaper } from "@/components/site-forms/record-paper";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { changeLogCopy, changeLogPaper } from "@/lib/site/change-log";
import { changeRequests, contractLetterhead, siteFormsContext } from "@/server/site-forms";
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
  const [requests, variations, letterhead] =
    projectId && contractId
      ? await Promise.all([
          changeRequests(handle, contractId),
          variationRegister(handle, contractId),
          contractLetterhead(handle, contractId),
        ])
      : [[], null, null];
  const query = projectId && contractId ? new URLSearchParams({ projectId, contractId }) : null;
  return (
    <PageFrame locale={locale}>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{copy.pageTitle}</CardTitle>
            <CardDescription>{query ? copy.intro : copy.pickContract}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {query ? (
              <>
                <Button asChild>
                  <Link href={`/dashboard/site/records/print?${query.toString()}&kind=change-log&id=all`}>
                    {copy.print}
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`/dashboard/site/forms?${query.toString()}`}>{copy.newRequest}</Link>
                </Button>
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
