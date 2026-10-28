import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  contractFieldDocuments,
  contractSiteHandover,
  contractSiteHandoverEligibleSigners,
  currentCustomer,
  projectContracts,
  SESSION_COOKIE,
} from "@/server/auth/bff";

import { SiteHandoverPanel } from "./site-handover-panel";

export const metadata: Metadata = {
  title: "Contract site handover | Blueprint Authority",
  description: "Review exact contract handover details and record an assigned party sign-off.",
};

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  if (!UUID.test(projectId) || !UUID.test(contractId))
    return <HandoverStatus title="Contract unavailable" detail="Return to the project and open a listed contract." />;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  if (contracts.status !== "ready" || !contracts.contracts.some((contract) => contract.id === contractId))
    return (
      <HandoverStatus
        title="Contract unavailable"
        detail="This contract is not listed in your current project access."
      />
    );

  const contract = contracts.contracts.find((candidate) => candidate.id === contractId);
  if (!contract)
    return (
      <HandoverStatus
        title="Contract unavailable"
        detail="This contract is not listed in your current project access."
      />
    );
  const [result, customer, eligibleSigners, fieldDocuments] = await Promise.all([
    contractSiteHandover(handle, contractId),
    currentCustomer(handle),
    contractSiteHandoverEligibleSigners(handle, contractId),
    contractFieldDocuments(handle, contractId),
  ]);
  if (
    result.status === "unauthenticated" ||
    customer.status === "unauthenticated" ||
    eligibleSigners.status === "unauthenticated" ||
    fieldDocuments.status === "unauthenticated"
  )
    redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <HandoverStatus
        title="Handover could not be loaded"
        detail="Refresh the page to check your current contract access."
      />
    );

  const accountId = customer.status === "ready" ? customer.customer.id : null;
  const handover = result.handover;
  let signerRole: string | null = null;
  if (handover && accountId === handover.designatedOwnerProjectManagerId) signerRole = "owner-project-manager";
  else if (handover && accountId === handover.designatedContractorSiteManagerId) signerRole = "contractor-site-manager";
  else if (handover && accountId === handover.designatedResidentEngineerId) signerRole = "execution-resident-engineer";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Contract site handover</h1>
          <p className="text-muted-foreground text-sm">
            Review and sign the exact handover version assigned to your account.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>Project overview</Link>
        </Button>
      </div>
      <SiteHandoverPanel
        result={result}
        signerRole={signerRole}
        contractId={contractId}
        contractBusinessVersion={contract.businessVersion}
        eligibleSigners={eligibleSigners.status === "ready" ? eligibleSigners.signers : null}
      />
      <Card>
        <CardHeader>
          <CardTitle>Field-ready drawings</CardTitle>
          <CardDescription>Only current Site-approved drawing versions are listed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {fieldDocuments.status === "ready" && fieldDocuments.documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">No field-ready drawings are currently available.</p>
          ) : null}
          {fieldDocuments.status === "ready"
            ? fieldDocuments.documents.map((document) => (
                <div key={document.shopDrawingId} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">{document.discipline} · shop drawing v{document.shopDrawingBusinessVersion}</p>
                  <p className="text-muted-foreground text-xs">Design revision v{document.designRevisionBusinessVersion} · File {document.fileVersionId.slice(0, 8)}</p>
                </div>
              ))
            : null}
          {fieldDocuments.status !== "ready" ? (
            <p className="text-muted-foreground text-sm">Field-document references are unavailable for this contract.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function HandoverStatus({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
      <Button asChild variant="outline">
        <Link href="/dashboard/default">Back to projects</Link>
      </Button>
    </div>
  );
}
