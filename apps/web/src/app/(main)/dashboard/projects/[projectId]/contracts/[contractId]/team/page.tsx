import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { SESSION_COOKIE, siteTeamContractSummary } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { SiteTeamWorkspace } from "./site-team-workspace";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    cookieStore.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(cookieStore.get("ba_locale")?.value),
  );
  const copy = dashboardMessages[locale].siteTeam;
  return { title: `${copy.title} | Blueprint Authority`, description: copy.description };
}
type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].siteTeam;
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  locale = await projectDashboardLocale(handle, projectId, locale);
  copy = dashboardMessages[locale].siteTeam;
  if (!handle) redirect("/auth/v2/login");
  const contractResult = await siteTeamContractSummary(handle, contractId);
  if (contractResult.status === "unauthenticated") redirect("/auth/v2/login");
  if (contractResult.status !== "ready") return <Unavailable locale={locale} />;
  const contract = contractResult.contract;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{copy.projectOverview}</Link>
          </Button>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>{interpolate(copy.contract, { id: contract.id.slice(0, 8) })}</CardTitle>
          <CardDescription>{interpolate(copy.contractVersion, { version: contract.businessVersion })}</CardDescription>
        </CardHeader>
      </Card>
      <SiteTeamWorkspace contractId={contractId} locale={locale} />
    </div>
  );
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].siteTeam;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailableContract}</CardTitle>
        <CardDescription>{copy.notAvailable}</CardDescription>
      </CardHeader>
    </Card>
  );
}
