import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import { contractCompletionWorkspace, permittedProjectDetails, projectContracts, projectNotifications, SESSION_COOKIE, variationOrderHistory } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { ContractorIpcClaims } from "./contractor-ipc-claims";
import { ContractorIpcClaimHistory } from "./contractor-ipc-claim-history";
import { PaymentIpcStatusHistory } from "./payment-ipc-status-history";
import { QsIpcDecisionHistory } from "./qs-ipc-decision-history";
import { QsIpcCertificationQueue } from "./qs-ipc-certification-queue";
import { ReIpcCertificationQueue } from "./re-ipc-certification-queue";
import { ReIpcCertificationHistory } from "./re-ipc-certification-history";
import { ReIpcOwnerDisputeQueue } from "./re-ipc-owner-dispute-queue";
import { OwnerIpcInstructionQueue } from "./owner-ipc-instruction-queue";
import { OwnerIpcDisputeHistory } from "./owner-ipc-dispute-history";
import { OwnerIpcQuantityDisputes } from "./owner-ipc-quantity-disputes";
import { PaymentHistoryHashResolver } from "./payment-history-hash-resolver";
import { ContractorIpcQuantityDisputes } from "./contractor-ipc-quantity-disputes";
import { ReIpcQuantityDisputes } from "./re-ipc-quantity-disputes";
import { CompletionDefectsHistory } from "./completion-defects-history";
import { VariationOrders } from "./variation-orders";
import { ProjectNotificationsPanel } from "../../../project-notifications-panel";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string; contractId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].workspace.payments;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.payments;
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = project.status === "ready" ? project.project.settings.timezone ?? "UTC" : "UTC";
  copy = dashboardMessages[locale].workspace.payments;
  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  const contract = contracts.status === "ready" ? contracts.contracts.find((item) => item.id === contractId) : null;
  if (!contract) return <Unavailable locale={locale} />;
  const [variationHistory, notifications, completionHistory] = await Promise.all([
    variationOrderHistory(handle, contractId),
    projectNotifications(handle, projectId),
    contractCompletionWorkspace(handle, contractId),
  ]);
  if (variationHistory.status === "unauthenticated") redirect("/auth/v2/login");
  if (notifications.status === "unauthenticated") redirect("/auth/v2/login");
  if (completionHistory.status === "unauthenticated") redirect("/auth/v2/login");

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PaymentHistoryHashResolver />
      <WorkspaceHeader
        locale={locale}
        title={dashboardMessages[locale].workspace.payments.title}
        description={dashboardMessages[locale].workspace.payments.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />
      <ProjectNotificationsPanel
        projectId={projectId}
        locale={locale}
        timeZone={timeZone}
        status={notifications.status === "ready" ? "ready" : notifications.status === "inaccessible" ? "inaccessible" : "unavailable"}
        initialItems={notifications.status === "ready" ? notifications.items : []}
        copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
      />
      <Card>
        <CardHeader>
          <CardTitle>{copy.contract} <bdi dir="ltr">{contract.id.slice(0, 8)}</bdi></CardTitle>
          <CardDescription>{copy.contractVersion} <bdi dir="ltr">{contract.businessVersion}</bdi></CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.quantityDisputeGateTitle}</CardTitle>
          <CardDescription className="space-y-1">
            <span className="block">{copy.quantityDisputeContractorGate}</span>
            <span className="block">{copy.quantityDisputeReGate}</span>
            <span className="block">{copy.quantityDisputeOwnerGate}</span>
          </CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.closeoutGateTitle}</CardTitle>
          <CardDescription>{copy.closeoutGateDescription}</CardDescription>
        </CardHeader>
      </Card>
      <CompletionDefectsHistory
        projectId={projectId}
        contractId={contractId}
        locale={locale}
        timeZone={timeZone}
        result={completionHistory}
        copy={copy.completionHistory}
      />
      <VariationOrders contractId={contractId} contractBusinessVersion={contract.businessVersion} locale={locale} initial={variationHistory} />
      <ContractorIpcClaims contractId={contractId} locale={locale} projectId={projectId} />
      <ContractorIpcClaimHistory contractId={contractId} locale={locale} timeZone={timeZone} />
      <QsIpcCertificationQueue contractId={contractId} locale={locale} timeZone={timeZone} />
      <QsIpcDecisionHistory contractId={contractId} locale={locale} timeZone={timeZone} />
      <ReIpcCertificationQueue contractId={contractId} locale={locale} timeZone={timeZone} />
      <ReIpcCertificationHistory contractId={contractId} locale={locale} timeZone={timeZone} />
      <ReIpcOwnerDisputeQueue contractId={contractId} locale={locale} timeZone={timeZone} />
      <OwnerIpcInstructionQueue contractId={contractId} locale={locale} timeZone={timeZone} />
      <OwnerIpcDisputeHistory contractId={contractId} locale={locale} timeZone={timeZone} />
      <OwnerIpcQuantityDisputes contractId={contractId} locale={locale} timeZone={timeZone} />
      <ContractorIpcQuantityDisputes contractId={contractId} locale={locale} />
      <ReIpcQuantityDisputes contractId={contractId} locale={locale} />
      <PaymentIpcStatusHistory contractId={contractId} locale={locale} timeZone={timeZone} />
    </div>
  );
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].workspace.payments;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailable}</CardTitle>
        <CardDescription>{copy.unavailableDescription}</CardDescription>
      </CardHeader>
    </Card>
  );
}
