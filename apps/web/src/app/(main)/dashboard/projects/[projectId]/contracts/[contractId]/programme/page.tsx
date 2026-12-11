import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { contractProgrammeWorkspace, permittedProjectDetails, projectContracts, projectNotifications, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { ProgrammeWorkspace, type ProgrammeWorkspaceData } from "./programme-workspace";
import { ProgrammeNotifications } from "./programme-notifications";
import { programmeCopy } from "./programme-copy";
import { ContractTermsPreview } from "./contract-terms-preview";
import { projectTimeZone } from "@/server/project-time-zone";

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, jar] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(jar.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(jar.get("ba_locale")?.value));
  return { title: programmeCopy[locale].metadata };
}

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const jar = await cookies();
  let locale = resolveDashboardLocale(jar.get("ba_locale")?.value);
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const handle = jar.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const [project, contracts, result, notifications] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    projectContracts(handle, projectId),
    contractProgrammeWorkspace(handle, contractId),
    projectNotifications(handle, projectId),
  ]);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = await projectTimeZone(handle, projectId, project.status === "ready" ? project.project.settings.timezone : null);
  if (contracts.status === "unauthenticated" || result.status === "unauthenticated" || notifications.status === "unauthenticated") redirect("/auth/v2/login");
  if (contracts.status !== "ready" || !contracts.contracts.some((contract) => contract.id === contractId)) return <Unavailable locale={locale} />;
  if (result.status !== "ready") return <Unavailable locale={locale} />;
  const contract = contracts.contracts.find((item) => item.id === contractId);
  if (!contract) return <Unavailable locale={locale} />;
  const contractStates = dashboardMessages[locale].workspace.projectOverview.contractStates as Record<string, string>;
  const contractState = contractStates[contract.state] ?? contract.state;
  return (
    <PageFrame locale={locale}>
      <WorkspaceHeader locale={locale} title={programmeCopy[locale].title} description={programmeCopy[locale].description} action={<Button asChild variant="outline"><Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>{programmeCopy[locale].project}</Link></Button>} />
      <Card><CardHeader><CardTitle>{programmeCopy[locale].contract} <bdi dir="ltr">{contract.id.slice(0, 8)}</bdi></CardTitle><CardDescription><bdi dir="auto">{contractState}</bdi></CardDescription></CardHeader></Card>
      <ContractTermsPreview contractId={contractId} locale={locale} />
      <ProgrammeNotifications
        projectId={projectId}
        contractId={contractId}
        locale={locale}
        timeZone={timeZone}
        available={notifications.status === "ready"}
        items={notifications.status === "ready" ? notifications.items.filter((item): item is typeof item & { code: "contract-programme-approved" | "contract-programme-returned" } => (item.code === "contract-programme-approved" || item.code === "contract-programme-returned") && item.targetPath.startsWith(`/dashboard/projects/${projectId}/contracts/${contractId}/programme#programme-revision-`)) : []}
        copy={programmeCopy[locale].notifications}
      />
      <ProgrammeWorkspace contractId={contractId} projectId={projectId} locale={locale} timeZone={timeZone} initial={result.workspace as unknown as ProgrammeWorkspaceData} />
    </PageFrame>
  );
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl"><CardHeader><CardTitle>{programmeCopy[locale].unavailable}</CardTitle><CardDescription>{programmeCopy[locale].unavailableDescription}</CardDescription></CardHeader></Card>;
}
