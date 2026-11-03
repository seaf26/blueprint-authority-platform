import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../_components/workspace-header";

export const metadata: Metadata = {
  title: "Project overview | Blueprint Authority",
  description: "Project details currently permitted to your account.",
};

type ProjectDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
type PageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ phase?: string | string[]; design_discipline?: string | string[] }>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.projectOverview;
  const { projectId } = await params;
  const query = await searchParams;
  const phase = query.phase;
  const discipline = query.design_discipline;
  const supportedDisciplines: ProjectDiscipline[] = ["architectural", "structural", "mep", "low-current", "civil"];
  const validScope =
    (phase === undefined && discipline === undefined) ||
    (phase === "Design" &&
      typeof discipline === "string" &&
      supportedDisciplines.includes(discipline as ProjectDiscipline));
  if (!validScope) return <ProjectOverviewStatus locale={locale} message={copy.invalidFilter} />;
  const selectors =
    phase === "Design" && typeof discipline === "string"
      ? { phase: "Design" as const, designDiscipline: discipline as ProjectDiscipline }
      : {};
  const scopeQuery =
    phase === "Design" && typeof discipline === "string"
      ? `?phase=Design&design_discipline=${encodeURIComponent(discipline)}`
      : "";
  if (!handle) redirect("/auth/v2/login");

  const result = await permittedProjectDetails(handle, projectId, selectors);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const contractsResult = await projectContracts(handle, projectId);
  if (contractsResult.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={copy.title}
        description={copy.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/default${scopeQuery}`}>{copy.action}</Link>
          </Button>
        }
      />

      <ProjectOverviewContent
        result={result}
        contractsResult={contractsResult}
        scopeQuery={scopeQuery}
        locale={locale}
      />
    </div>
  );
}

function ProjectOverviewContent({
  result,
  contractsResult,
  scopeQuery,
  locale,
}: {
  result: Awaited<ReturnType<typeof permittedProjectDetails>>;
  contractsResult: Awaited<ReturnType<typeof projectContracts>>;
  scopeQuery: string;
  locale: DashboardLocale;
}) {
  const copy = dashboardMessages[locale].workspace.projectOverview;
  if (result.status === "inaccessible") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.unavailable}</CardTitle>
          <CardDescription>{copy.unavailableDescription}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (result.status === "unavailable") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.loadFailed}</CardTitle>
          <CardDescription>{copy.refresh}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (result.status === "unauthenticated") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{copy.signIn}</CardTitle>
          <CardDescription>{copy.sessionExpired}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{result.project.label}</CardTitle>
          <CardDescription>{copy.currentReference}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">{copy.projectId}</p>
            <p className="text-sm font-medium break-all" dir="ltr">
              {result.project.id}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">{copy.recordVersion}</p>
            <Badge variant="secondary">v{result.project.recordVersion}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.design}</CardTitle>
          <CardDescription>{copy.designDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/design${scopeQuery}`}>
              {copy.openDrawings}
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.tender}</CardTitle>
          <CardDescription>{copy.tenderDescription}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/tenders/new`}>
              {copy.prepareTender}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/documents`}>
              {copy.manageDocuments}
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.contracts}</CardTitle>
          <CardDescription>{copy.contractsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {contractsResult.status === "ready" && contractsResult.contracts.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noContracts}</p>
          ) : null}
          {contractsResult.status === "ready"
            ? contractsResult.contracts.map((contract) => (
                <div
                  key={contract.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="space-y-1">
                    <p className="font-medium">
                      {interpolate(copy.contract, { id: contract.id.slice(0, 8), version: contract.businessVersion })}
                    </p>
                    <p className="text-muted-foreground text-xs" dir="auto">
                      {interpolate(copy.programme, { state: contract.state, status: contract.programmeStatus })}
                    </p>
                  </div>
                  <Badge variant={contract.siteActivation === "Available" ? "default" : "secondary"}>
                    {`${copy.site} ${contract.siteActivation === "Available" ? copy.siteAvailable : copy.siteLocked}`}
                  </Badge>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/handover`}
                    >
                      {copy.handover}
                    </Link>
                  </Button>
                  {contract.state === "Active" && contract.siteActivation === "Available" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/team`}
                      >
                        {dashboardMessages[locale].nav.contractTeam}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" && contract.siteActivation === "Available" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/payments`}
                      >
                        {copy.quantityClaim}
                      </Link>
                    </Button>
                  ) : null}
                  {contract.state === "Active" && contract.siteActivation === "Available" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/dashboard/site?contractId=${encodeURIComponent(contract.id)}&projectId=${encodeURIComponent(result.project.id)}`}
                      >
                        {dashboardMessages[locale].nav.siteCommandCenter}
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ))
            : null}
          {contractsResult.status === "denied" || contractsResult.status === "inaccessible" ? (
            <p className="text-muted-foreground text-sm">{copy.contractAccessDenied}</p>
          ) : null}
          {contractsResult.status === "unavailable" ? (
            <p className="text-muted-foreground text-sm">{copy.contractLoadFailed}</p>
          ) : null}
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-sm">{copy.otherPhases}</p>
    </>
  );
}

function ProjectOverviewStatus({ message, locale }: { message: string; locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].workspace.projectOverview;
  return (
    <div className="mx-auto w-full max-w-5xl" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/default">{copy.action}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
