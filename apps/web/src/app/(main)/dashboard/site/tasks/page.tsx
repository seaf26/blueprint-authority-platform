import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { isStaffTaskList, staffTasksCopy } from "@/lib/site/staff-tasks";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { siteFormsContext } from "@/server/site-forms";

import { StaffTasksWorkspace } from "./staff-tasks-workspace";

type Props = { searchParams: Promise<{ projectId?: string | string[]; contractId?: string | string[] }> };

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${staffTasksCopy[locale].pageTitle} | Blueprint Authority` };
}

/** Staff tasks of one contract's site (owner decision 11 Dec 2026): managers give tasks, staff mark them done. */
export default async function Page({ searchParams }: Props) {
  const { locale, timeZone, projectId, contractId, handle } = await siteFormsContext(await searchParams);
  const copy = staffTasksCopy[locale];
  const result =
    projectId && contractId
      ? await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/staff-tasks`)
      : null;
  const list = result?.status === "ok" && isStaffTaskList(result.data) ? result.data : null;
  let message = copy.pickContract;
  if (result?.status === "failed" && result.httpStatus === 404) message = copy.notStaff;
  else if (result) message = copy.loadFailed;
  return (
    <PageFrame locale={locale}>
      {projectId && contractId && list ? (
        <StaffTasksWorkspace
          locale={locale}
          timeZone={timeZone}
          projectId={projectId}
          contractId={contractId}
          initial={list}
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
