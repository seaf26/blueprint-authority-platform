import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { ShortRef } from "@/components/short-ref";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDateInputValue } from "@/lib/i18n/project-date";
import { projectDashboardLocale } from "@/server/auth/project-locale";
import {
  contractCompletionWorkspace,
  ipcPaymentPosition,
  paymentIpcStatusHistory,
  pendingOwnerIpcClaims,
  permittedProjectDetails,
  projectContracts,
  projectNotifications,
  SESSION_COOKIE,
  variationOrderHistory,
} from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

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
import { PaymentWorkspaceTabs } from "./payment-workspace-tabs";
import { ContractorIpcQuantityDisputes } from "./contractor-ipc-quantity-disputes";
import { ReIpcQuantityDisputes } from "./re-ipc-quantity-disputes";
import { CompletionDefectsHistory } from "./completion-defects-history";
import { VariationOrders } from "./variation-orders";
import { type MoneyPreview, paymentFigures } from "./payment-figures.mjs";
import { PaymentsOverview } from "./payments-overview";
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
  const overview = await ownerPaymentsOverview(handle, contractId, timeZone);

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        eyebrow={dashboardMessages[locale].workspace.paymentsOverview.eyebrow}
        title={overview ? dashboardMessages[locale].workspace.paymentsOverview.title : dashboardMessages[locale].workspace.payments.title}
        description={
          overview ? dashboardMessages[locale].workspace.paymentsOverview.description : dashboardMessages[locale].workspace.payments.description
        }
        action={
          <>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
                {dashboardMessages[locale].workspace.projectOverview.action}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`}>
                {dashboardMessages[locale].workspace.paymentsOverview.openContract}
              </Link>
            </Button>
          </>
        }
      />
      {overview ? (
        <PaymentsOverview locale={locale} timeZone={timeZone} contractId={contractId} figures={overview.figures} terms={overview.terms} />
      ) : null}
      <ProjectNotificationsPanel
        projectId={projectId}
        locale={locale}
        timeZone={timeZone}
        status={notifications.status === "ready" ? "ready" : notifications.status === "inaccessible" ? "inaccessible" : "unavailable"}
        initialItems={notifications.status === "ready" ? notifications.items : []}
        copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
      />
      <p className="text-muted-foreground text-sm">
        {copy.contract} <ShortRef id={contract.id} /> · {copy.contractVersion} <bdi dir="ltr">{contract.businessVersion}</bdi>
      </p>
      <PaymentWorkspaceTabs
        labels={copy.tabs}
        todo={
          <>
            <div className="flex flex-col gap-6">
              <ContractorIpcClaims contractId={contractId} locale={locale} projectId={projectId} />
              <QsIpcCertificationQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <ReIpcCertificationQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <ReIpcOwnerDisputeQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <OwnerIpcInstructionQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <OwnerIpcQuantityDisputes contractId={contractId} locale={locale} timeZone={timeZone} />
              <ContractorIpcQuantityDisputes contractId={contractId} locale={locale} />
              <ReIpcQuantityDisputes contractId={contractId} locale={locale} />
              {/* Shown only when every section above stays hidden for this account. */}
              <EmptyState className="hidden only:flex" title={copy.tabs.todoEmpty} />
            </div>
            <section aria-labelledby="quantity-dispute-gate-title" className="rounded-lg border border-dashed p-4 text-sm">
              <h2 id="quantity-dispute-gate-title" className="font-medium">{copy.quantityDisputeGateTitle}</h2>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                <li>{copy.quantityDisputeContractorGate}</li>
                <li>{copy.quantityDisputeReGate}</li>
                <li>{copy.quantityDisputeOwnerGate}</li>
              </ul>
            </section>
          </>
        }
        history={
          <div className="flex flex-col gap-6">
            <ContractorIpcClaimHistory contractId={contractId} locale={locale} timeZone={timeZone} />
            <QsIpcDecisionHistory contractId={contractId} locale={locale} timeZone={timeZone} />
            <ReIpcCertificationHistory contractId={contractId} locale={locale} timeZone={timeZone} />
            <OwnerIpcDisputeHistory contractId={contractId} locale={locale} timeZone={timeZone} />
            <PaymentIpcStatusHistory contractId={contractId} locale={locale} timeZone={timeZone} />
            <EmptyState className="hidden only:flex" title={copy.tabs.historyEmpty} />
          </div>
        }
        variations={<VariationOrders contractId={contractId} contractBusinessVersion={contract.businessVersion} locale={locale} initial={variationHistory} />}
        completion={
          <>
            <CompletionDefectsHistory
              projectId={projectId}
              contractId={contractId}
              locale={locale}
              timeZone={timeZone}
              result={completionHistory}
              copy={copy.completionHistory}
            />
            <Card>
              <CardHeader>
                <CardTitle>{copy.closeoutGateTitle}</CardTitle>
                <CardDescription>{copy.closeoutGateDescription}</CardDescription>
              </CardHeader>
            </Card>
          </>
        }
      />
    </div>
  );
}

/** Shown only to accounts that can read the Owner's approved certificates; others keep the page as before. */
async function ownerPaymentsOverview(handle: string, contractId: string, timeZone: string) {
  const history = await paymentIpcStatusHistory(handle, contractId);
  if (history.status !== "ready" || !history.items) return null;
  const contractPath = `/api/v1/contracts/${encodeURIComponent(contractId)}`;
  const [queue, draft, approved] = await Promise.all([
    pendingOwnerIpcClaims(handle, contractId),
    onboardingSessionRequest(handle, "GET", `${contractPath}/draft`),
    Promise.all(
      history.items.map(async (item) => {
        const ipcId = item.ipcVersionRef.recordId;
        const [position, due] = await Promise.all([
          ipcPaymentPosition(handle, contractId, ipcId),
          onboardingSessionRequest(handle, "GET", `${contractPath}/ipc-versions/${encodeURIComponent(ipcId)}/payment-due-date`),
        ]);
        const dueDate = due.status === "ok" ? (due.data as { payment_due_date?: unknown } | null)?.payment_due_date : null;
        return {
          ipcId,
          issuedAt: item.issuedAt,
          paymentStatus: item.paymentStatus,
          position: position.status === "ready" && position.position ? position.position : null,
          dueDate: typeof dueDate === "string" ? dueDate : null,
        };
      }),
    ),
  ]);
  const claims = queue.status === "ready" ? (queue.items ?? []) : [];
  const pending = await Promise.all(
    claims.map(async (claim) => {
      const preview = await onboardingSessionRequest(
        handle,
        "GET",
        `${contractPath}/payment-ipc-claims/${encodeURIComponent(claim.claimId)}/money-preview`,
      );
      return { claimId: claim.claimId, reCertifiedAt: claim.reCertifiedAt, preview: preview.status === "ok" ? (preview.data as MoneyPreview) : null };
    }),
  );
  const terms =
    draft.status === "ok"
      ? (draft.data as { currency: string | null; retention_basis_points: number; payment_period_days: number | null })
      : null;
  return {
    figures: paymentFigures({ approved, pending, today: projectDateInputValue(timeZone) }),
    terms: terms
      ? { currency: terms.currency, retentionBasisPoints: terms.retention_basis_points, paymentPeriodDays: terms.payment_period_days }
      : null,
  };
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
