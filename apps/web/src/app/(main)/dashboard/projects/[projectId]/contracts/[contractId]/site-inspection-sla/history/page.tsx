import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { consultantSiteSlaBreaches, projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../../../../_components/workspace-header";
import { ConsultantSlaBreachHistory } from "../breach-history";

type Props = {
  params: Promise<{ projectId: string; contractId: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params }: { params: Promise<{ projectId: string; contractId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback);
  const copy = dashboardMessages[locale].workspace.siteInspectionSlaHistory;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

export default async function Page({ params, searchParams }: Props) {
  const [{ projectId, contractId }, query, cookieStore] = await Promise.all([params, searchParams, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  locale = await projectDashboardLocale(handle, projectId, locale);

  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  if (contracts.status !== "ready" || !contracts.contracts.some((contract) => contract.id === contractId)) {
    return <HistoryStatus locale={locale} projectId={projectId} contractId={contractId} />;
  }

  const parsedPage = query.page === undefined ? 1 : Number(query.page);
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 && parsedPage <= 100000 ? parsedPage : 1;
  const result = await consultantSiteSlaBreaches(handle, contractId, page);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const copy = dashboardMessages[locale].workspace.siteInspectionSlaHistory;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={copy.description}
        action={<Button asChild variant="outline"><Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{dashboardMessages[locale].workspace.projectOverview.action}</Link></Button>}
      />
      <ConsultantSlaBreachHistory locale={locale} projectId={projectId} contractId={contractId} page={page} result={result} />
    </div>
  );
}

function HistoryStatus({ locale, projectId, contractId }: { locale: "en" | "ar"; projectId: string; contractId: string }) {
  const copy = dashboardMessages[locale].workspace.siteInspectionSlaHistory;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.inaccessible}</CardDescription>
        </CardHeader>
        <div className="p-6 pt-0">
          <Button asChild variant="outline"><Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{dashboardMessages[locale].workspace.projectOverview.action}</Link></Button>
        </div>
      </Card>
    </div>
  );
}
