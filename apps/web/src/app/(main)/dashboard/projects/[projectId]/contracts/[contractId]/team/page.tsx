import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

import { SiteTeamWorkspace } from "./site-team-workspace";

export const metadata: Metadata = {
  title: "Contract team | Blueprint Authority",
  description: "Propose and review named contract team members.",
};
type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable />;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  const contract = contracts.status === "ready" ? contracts.contracts.find((item) => item.id === contractId) : null;
  if (!contract) return <Unavailable />;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Contract team</h1>
          <p className="text-muted-foreground text-sm">
            Propose named execution staff and review each submitted person and CV version.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>Project overview</Link>
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Contract {contract.id.slice(0, 8)}</CardTitle>
          <CardDescription>
            Contract version {contract.businessVersion} · Site team changes are contract scoped.
          </CardDescription>
        </CardHeader>
      </Card>
      <SiteTeamWorkspace contractId={contractId} />
    </div>
  );
}

function Unavailable() {
  return (
    <Card className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>Contract unavailable</CardTitle>
        <CardDescription>This Contract is not listed in your current project access.</CardDescription>
      </CardHeader>
    </Card>
  );
}
