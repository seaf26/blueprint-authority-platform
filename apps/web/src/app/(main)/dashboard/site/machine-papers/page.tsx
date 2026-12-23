import { cookies } from "next/headers";
import Link from "next/link";

import { FileText } from "lucide-react";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { dayText, equipmentCopy, fillText, isSharedPapers, paperName, paperTimeLeft } from "@/lib/company/equipment";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { siteFormsContext } from "@/server/site-forms";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${equipmentCopy[locale].sharedTitle} | Blueprint Authority` };
}

/** What the contractor shared of its machines' papers, for the contract's Resident Engineer only (spec 367). */
export default async function Page({ searchParams }: Props) {
  const { locale, contractId, handle } = await siteFormsContext(await searchParams);
  const copy = equipmentCopy[locale];
  const result = contractId
    ? await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/shared-equipment-papers`)
    : null;
  const shared = result?.status === "ok" && isSharedPapers(result.data) ? result.data : null;
  let description: string = copy.sharedIntro;
  if (!result) description = copy.sharedPick;
  else if (!shared) description = result.httpStatus === 404 ? copy.sharedNotYours : copy.failed;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={copy.sharedTitle}
        description={description}
        actions={
          shared ? undefined : (
            <Button asChild variant="outline">
              <Link href="/dashboard/site">{copy.openSite}</Link>
            </Button>
          )
        }
      />
      {shared && shared.machines.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.sharedNone}</p>
      ) : null}
      {shared && shared.machines.length > 0 ? (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {shared.machines.map((machine) => (
            <li key={machine.code} className="bg-card rounded-lg border p-4">
              <h2 className="text-base font-semibold" dir="auto">
                {machine.name}
              </h2>
              <p className="text-muted-foreground text-sm">
                <bdi>{machine.code}</bdi>
              </p>
              <ul className="mt-2 divide-y">
                {machine.papers.map((paper) => {
                  const left = paperTimeLeft(paper.daysLeft, locale);
                  const name = paperName(paper, locale);
                  return (
                    <li key={paper.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0 text-sm">
                        <p className="font-medium" dir="auto">
                          {name}
                        </p>
                        <p className="text-muted-foreground">
                          {paper.holderName ? (
                            <>
                              <bdi>{paper.holderName}</bdi>
                              {" · "}
                            </>
                          ) : null}
                          {fillText(copy.validUntil, { date: dayText(paper.validUntil, locale) })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={left.status} locale={locale}>
                          {left.text}
                        </StatusBadge>
                        <Button asChild size="sm" variant="outline">
                          <a
                            href={`/api/contracts/${contractId}/shared-equipment-papers/${paper.id}`}
                            target="_blank"
                            rel="noopener"
                            aria-label={fillText(copy.openPaper, { paper: name })}
                          >
                            <FileText aria-hidden />
                            {copy.open}
                          </a>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
    </PageFrame>
  );
}
