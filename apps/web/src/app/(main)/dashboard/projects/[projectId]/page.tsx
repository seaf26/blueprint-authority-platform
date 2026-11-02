import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permittedProjectDetails, projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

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
  if (!validScope)
    return (
      <ProjectOverviewStatus message="This project access filter is invalid. Return to the project list and choose a Design discipline." />
    );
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
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Project overview</h1>
          <p className="text-muted-foreground text-sm">
            Project information is limited to what your current access allows.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/default${scopeQuery}`}>Back to projects</Link>
        </Button>
      </div>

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
  if (result.status === "inaccessible") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Project unavailable</CardTitle>
          <CardDescription>This project is missing or is not available to your account.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (result.status === "unavailable") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Project could not be loaded</CardTitle>
          <CardDescription>Refresh the page to try again.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (result.status === "unauthenticated") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Sign in required</CardTitle>
          <CardDescription>Your session has expired. Sign in again to continue.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{result.project.label}</CardTitle>
          <CardDescription>Current permitted project reference</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">Project ID</p>
            <p className="text-sm font-medium break-all">{result.project.id}</p>
          </div>
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">Record version</p>
            <Badge variant="secondary">v{result.project.recordVersion}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Design</CardTitle>
          <CardDescription>
            View the registered drawing metadata available to your current Design access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/design${scopeQuery}`}>
              Open drawing register
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tender</CardTitle>
          <CardDescription>
            Prepare a project Tender package with an active platform work field and exact document versions. The API
            blocks publication until all five Design disciplines are frozen.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/tenders/new`}>
              Prepare Tender package
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/documents`}>
              Manage project documents
            </Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contracts and site handover</CardTitle>
          <CardDescription>
            Contract access is checked separately for each record. Site access unlocks only after all three parties sign
            the current handover.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {contractsResult.status === "ready" && contractsResult.contracts.length === 0 ? (
            <p className="text-muted-foreground text-sm">No contracts are visible for this project.</p>
          ) : null}
          {contractsResult.status === "ready"
            ? contractsResult.contracts.map((contract) => (
                <div
                  key={contract.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="space-y-1">
                    <p className="font-medium">
                      Contract {contract.id.slice(0, 8)} · v{contract.businessVersion}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {contract.state} · Programme: {contract.programmeStatus}
                    </p>
                  </div>
                  <Badge variant={contract.siteActivation === "Available" ? "default" : "secondary"}>
                    Site {contract.siteActivation === "Available" ? "available" : "locked"}
                  </Badge>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={`/dashboard/projects/${encodeURIComponent(result.project.id)}/contracts/${encodeURIComponent(contract.id)}/handover`}
                    >
                      View handover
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
                        Quantity claim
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
            <p className="text-muted-foreground text-sm">You do not have project-level access to list contracts.</p>
          ) : null}
          {contractsResult.status === "unavailable" ? (
            <p className="text-muted-foreground text-sm">
              Contract information could not be loaded. Refresh to try again.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-sm">
        Other phase workspaces will appear as their approved workflows are connected.
      </p>
    </>
  );
}

function ProjectOverviewStatus({ message }: { message: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>Project overview</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/dashboard/default">Back to projects</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
