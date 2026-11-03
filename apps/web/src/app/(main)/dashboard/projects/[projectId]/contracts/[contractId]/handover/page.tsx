import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  contractFieldDocuments,
  contractSiteHandover,
  contractSiteHandoverEligibleSigners,
  currentCustomer,
  projectContracts,
  SESSION_COOKIE,
} from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { SiteHandoverPanel } from "./site-handover-panel";

export const metadata: Metadata = {
  title: "Contract site handover | Blueprint Authority",
  description: "Review exact contract handover details and record an assigned party sign-off.",
};

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.handover;
  if (!UUID.test(projectId) || !UUID.test(contractId))
    return <HandoverStatus locale={locale} title={copy.contractUnavailable} detail={copy.invalidContract} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  if (contracts.status !== "ready" || !contracts.contracts.some((contract) => contract.id === contractId))
    return (
      <HandoverStatus
        locale={locale}
        title={copy.contractUnavailable}
        detail={copy.unavailableContract}
      />
    );

  const contract = contracts.contracts.find((candidate) => candidate.id === contractId);
  if (!contract)
    return (
      <HandoverStatus
        locale={locale}
        title={copy.contractUnavailable}
        detail={copy.unavailableContract}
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
        locale={locale}
        title={copy.loadFailed}
        detail={copy.loadFailedDescription}
      />
    );

  const accountId = customer.status === "ready" ? customer.customer.id : null;
  const handover = result.handover;
  let signerRole: string | null = null;
  if (handover && accountId === handover.designatedOwnerProjectManagerId) signerRole = "owner-project-manager";
  else if (handover && accountId === handover.designatedContractorSiteManagerId) signerRole = "contractor-site-manager";
  else if (handover && accountId === handover.designatedResidentEngineerId) signerRole = "execution-resident-engineer";

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={dashboardMessages[locale].workspace.handover.title}
        description={dashboardMessages[locale].workspace.handover.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />
      <SiteHandoverPanel
        result={result}
        signerRole={signerRole}
        contractId={contractId}
        contractBusinessVersion={contract.businessVersion}
        eligibleSigners={eligibleSigners.status === "ready" ? eligibleSigners.signers : null}
      />
      <Card>
        <CardHeader>
          <CardTitle>{copy.fieldDrawings}</CardTitle>
          <CardDescription>{copy.fieldDrawingsDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {fieldDocuments.status === "ready" && fieldDocuments.documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noFieldDrawings}</p>
          ) : null}
          {fieldDocuments.status === "ready"
            ? fieldDocuments.documents.map((document) => (
                <div key={document.shopDrawingId} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">
                    {interpolate(copy.fieldDrawing, {
                      discipline: document.discipline,
                      version: document.shopDrawingBusinessVersion,
                    })}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {interpolate(copy.fieldRevision, {
                      version: document.designRevisionBusinessVersion,
                      file: document.fileVersionId.slice(0, 8),
                    })}
                  </p>
                </div>
              ))
            : null}
          {fieldDocuments.status !== "ready" ? (
            <p className="text-muted-foreground text-sm">
              {copy.fieldDocumentsUnavailable}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function HandoverStatus({ locale, title, detail }: { locale: "en" | "ar"; title: string; detail: string }) {
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
      <Button asChild variant="outline">
        <Link href="/dashboard/default">{dashboardMessages[locale].workspace.projectOverview.action}</Link>
      </Button>
    </div>
  );
}
