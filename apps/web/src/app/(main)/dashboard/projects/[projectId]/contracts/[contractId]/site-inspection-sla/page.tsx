import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { draftContractSiteInspectionSlaConfiguration, projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { SiteInspectionSlaForm } from "./site-inspection-sla-form";

type Props = { params: Promise<{ projectId: string; contractId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const fallback = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, fallback);
  const copy = dashboardMessages[locale].workspace.siteInspectionSla;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.siteInspectionSla;
  locale = await projectDashboardLocale(handle, projectId, locale);
  copy = dashboardMessages[locale].workspace.siteInspectionSla;
  if (!handle) redirect("/auth/v2/login");
  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  if (contracts.status !== "ready" || !contracts.contracts.some((contract) => contract.id === contractId))
    return <Status locale={locale} />;
  const result = await draftContractSiteInspectionSlaConfiguration(handle, contractId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready") return <Status locale={locale} />;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />
      <SiteInspectionSlaForm locale={locale} configuration={result.configuration} />
    </div>
  );
}

function Status({ locale }: { locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].workspace.siteInspectionSla;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.unavailable}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/projects">{dashboardMessages[locale].workspace.projectOverview.action}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
