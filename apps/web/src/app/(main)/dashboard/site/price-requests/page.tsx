import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { isPriceRequestBoard, priceRequestsCopy } from "@/lib/purchasing/price-requests";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { siteFormsContext } from "@/server/site-forms";

import { PriceRequestsWorkspace } from "./price-requests-workspace";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${priceRequestsCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Prices from suppliers on one contract, and the choice of one offer (spec 364, parts 4 and 5). */
export default async function Page({ searchParams }: Props) {
  const { locale, projectId, contractId, handle } = await siteFormsContext(await searchParams);
  const copy = priceRequestsCopy[locale];
  const result =
    projectId && contractId
      ? await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/price-requests`)
      : null;
  const board = result?.status === "ok" && isPriceRequestBoard(result.data) ? result.data : null;
  let message = copy.pickContract;
  if (result?.status === "failed" && result.httpStatus === 404) message = copy.notAllowed;
  else if (result) message = copy.loadFailed;
  return (
    <PageFrame locale={locale}>
      {projectId && contractId && board ? (
        <PriceRequestsWorkspace
          key={contractId}
          locale={locale}
          projectId={projectId}
          contractId={contractId}
          initial={board}
        />
      ) : (
        <PageHeader
          locale={locale}
          title={copy.pageTitle}
          description={message}
          actions={
            <Button asChild variant="outline">
              <Link href="/dashboard/site">{copy.openSite}</Link>
            </Button>
          }
        />
      )}
    </PageFrame>
  );
}
