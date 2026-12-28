import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { ShortRef } from "@/components/short-ref";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { contractPaymentCopy } from "@/lib/i18n/contract-payment-copy";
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
import { paymentCertificate, type PaymentCertificates, paymentCertificates } from "@/server/payment-certificates";
import { paymentRuleState } from "@/server/payment-rules";
import { variationPayments } from "@/server/payment-variations";
import { changeNumber, voPrefill } from "@/lib/site/change-log";
import { chosenOf } from "@/lib/site/forms/site-forms";
import { siteFormRead } from "@/server/site-forms";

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
import { type VariationPrefill, VariationOrders } from "./variation-orders";
import { VariationWork } from "./variation-work";
import { PaymentCertificatesCard } from "./payment-certificates-card";
import { PaymentRulesNotice } from "./rules/payment-rules-notice";
import { type MoneyPreview, paymentFigures } from "./payment-figures.mjs";
import { PaymentsOverview } from "./payments-overview";
import { ProjectNotificationsPanel } from "../../../project-notifications-panel";
import { projectTimeZone } from "@/server/project-time-zone";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string; contractId: string }> }): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, resolveDashboardLocale(cookieStore.get("ba_locale")?.value));
  const copy = dashboardMessages[locale].workspace.payments;
  return { title: copy.metadataTitle, description: copy.metadataDescription };
}

type Props = {
  params: Promise<{ projectId: string; contractId: string }>;
  searchParams: Promise<{ fromChange?: string | string[] }>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A change request answered "proceed" fills in a new variation order proposal (spec 344); anything else fills nothing. */
async function changePrefill(
  handle: string,
  contractId: string,
  formId: string | null,
  history: Awaited<ReturnType<typeof variationOrderHistory>>,
): Promise<VariationPrefill | null> {
  if (!formId || !UUID.test(formId) || history.status !== "ready") return null;
  const form = await siteFormRead(handle, contractId, formId);
  if (!form || form.formType !== "scope-change-request" || form.contractId !== contractId) return null;
  if (chosenOf((form.reply as Record<string, unknown> | null)?.decision)[0] !== "proceed") return null;
  return { from: changeNumber(form.formNumber), draft: voPrefill(form, history.workItems) };
}

export default async function Page({ params, searchParams }: Props) {
  const { projectId, contractId } = await params;
  const { fromChange } = await searchParams;
  const cookieStore = await cookies();
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].workspace.payments;
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const project = await permittedProjectDetails(handle, projectId);
  if (project.status === "ready") locale = project.project.settings.uiLocale ?? locale;
  const timeZone = await projectTimeZone(handle, projectId, project.status === "ready" ? project.project.settings.timezone : null);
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
  const prefill = await changePrefill(handle, contractId, typeof fromChange === "string" ? fromChange : null, variationHistory);
  if (notifications.status === "unauthenticated") redirect("/auth/v2/login");
  if (completionHistory.status === "unauthenticated") redirect("/auth/v2/login");
  const [certificatesRead, variations, rules] = await Promise.all([
    paymentCertificates(handle, contractId),
    variationPayments(handle, contractId),
    paymentRuleState(handle, contractId),
  ]);
  const certificates = certificatesRead.status === "ready" ? certificatesRead.data : null;
  // Spec 363: people whose role sees only the stage of a certificate get the list below instead of the money overview.
  const overview = certificates && !certificates.sees_amounts ? null : await ownerPaymentsOverview(handle, contractId, timeZone, certificates);
  const withRules = certificates?.has_payment_rules === true;
  const contractPath = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;

  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={[
          { label: project.status === "ready" ? <bdi dir="auto">{project.project.label}</bdi> : dashboardMessages[locale].workspace.projectOverview.title, href: `/dashboard/projects/${encodeURIComponent(projectId)}` },
          { label: copy.contract + " " + contract.id.slice(0, 8), href: `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}` },
          { label: overview ? dashboardMessages[locale].workspace.paymentsOverview.title : dashboardMessages[locale].workspace.payments.title },
        ]}
        title={overview ? dashboardMessages[locale].workspace.paymentsOverview.title : dashboardMessages[locale].workspace.payments.title}
        meta={
          <span className="text-xs">
            {copy.contract} <ShortRef id={contract.id} /> · {copy.contractVersion} <bdi dir="ltr">{contract.businessVersion}</bdi>
          </span>
        }
        description={
          overview ? dashboardMessages[locale].workspace.paymentsOverview.description : dashboardMessages[locale].workspace.payments.description
        }
      />
      <PaymentRulesNotice locale={locale} contractPath={contractPath} state={rules.status === "ready" ? rules.data : null} />
      {overview ? (
        <PaymentsOverview locale={locale} timeZone={timeZone} projectId={projectId} contractId={contractId} figures={overview.figures} terms={overview.terms} withRules={withRules} />
      ) : null}
      {withRules || !overview ? (
        <PaymentCertificatesCard locale={locale} timeZone={timeZone} contractPath={contractPath} data={certificates} />
      ) : null}
      <ProjectNotificationsPanel
        projectId={projectId}
        locale={locale}
        timeZone={timeZone}
        status={notifications.status === "ready" ? "ready" : notifications.status === "inaccessible" ? "inaccessible" : "unavailable"}
        initialItems={notifications.status === "ready" ? notifications.items : []}
        copy={dashboardMessages[locale].workspace.design.transmittalReviewPage}
      />
      <PaymentWorkspaceTabs
        labels={copy.tabs}
        todo={
          <>
            <div className="flex flex-col gap-6">
              <ContractorIpcClaims contractId={contractId} locale={locale} projectId={projectId} />
              <VariationWork locale={locale} contractId={contractId} contractPath={contractPath} data={variations} view="todo" />
              <QsIpcCertificationQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <ReIpcCertificationQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <ReIpcOwnerDisputeQueue contractId={contractId} locale={locale} timeZone={timeZone} />
              <OwnerIpcInstructionQueue contractId={contractId} locale={locale} timeZone={timeZone} certificatesPath={withRules ? `${contractPath}/payments/certificates` : null} />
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
            <PaymentIpcStatusHistory
              contractId={contractId}
              locale={locale}
              timeZone={timeZone}
              certificatesPath={withRules ? `${contractPath}/payments/certificates` : null}
              nothingToPay={(certificates?.items ?? []).filter((item) => item.stage === "nothing-to-pay").map((item) => item.claim_id)}
              seesAmounts={certificates?.sees_amounts !== false}
            />
            <EmptyState className="hidden only:flex" title={copy.tabs.historyEmpty} />
          </div>
        }
        variations={
          <>
            <VariationWork locale={locale} contractId={contractId} contractPath={contractPath} data={variations} view="all" />
            <VariationOrders
              contractId={contractId}
              contractBusinessVersion={contract.businessVersion}
              locale={locale}
              initial={variationHistory}
              prefill={prefill}
              withRules={variations?.has_payment_rules === true}
              currency={certificates?.currency ?? null}
              payableIds={(variations?.items ?? []).filter((item) => item.payable).map((item) => item.variation_order_id)}
            />
          </>
        }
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
            {variations?.has_payment_rules ? (
              <Card>
                <CardHeader>
                  <CardTitle>{contractPaymentCopy[locale].returnTitle}</CardTitle>
                  <CardDescription>
                    {contractPaymentCopy[locale].returnHint}{" "}
                    <Link
                      className="text-primary underline underline-offset-4"
                      href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}/payments/advance#retention`}
                    >
                      {contractPaymentCopy[locale].link}
                    </Link>
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>{copy.closeoutGateTitle}</CardTitle>
                  <CardDescription>{copy.closeoutGateDescription}</CardDescription>
                </CardHeader>
              </Card>
            )}
          </>
        }
      />
    </PageFrame>
  );
}

/** Shown only to accounts that can read the Owner's approved certificates; others keep the page as before. */
async function ownerPaymentsOverview(handle: string, contractId: string, timeZone: string, certificates: PaymentCertificates | null) {
  const history = await paymentIpcStatusHistory(handle, contractId);
  if (history.status !== "ready" || !history.items) return null;
  const contractPath = `/api/v1/contracts/${encodeURIComponent(contractId)}`;
  // A certificate that came to zero has no payment to follow.
  const nothingToPay = new Set((certificates?.items ?? []).filter((item) => item.stage === "nothing-to-pay").map((item) => item.claim_id));
  const [queue, draft, approved] = await Promise.all([
    pendingOwnerIpcClaims(handle, contractId),
    onboardingSessionRequest(handle, "GET", `${contractPath}/draft`),
    Promise.all(
      history.items.filter((item) => !nothingToPay.has(item.ipcVersionRef.recordId)).map(async (item) => {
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
  const claims = [
    ...(queue.status === "ready" ? (queue.items ?? []) : []),
    // Variation claims have no bill item, so the older queue does not list them.
    ...(certificates?.items ?? [])
      .filter((item) => item.variation && item.stage === "with-owner")
      .map((item) => ({ claimId: item.claim_id, reCertifiedAt: item.certified_at ?? "" })),
  ];
  const pending = await Promise.all(
    claims.map(async (claim) => {
      if (certificates?.has_payment_rules) {
        const read = await paymentCertificate(handle, contractId, claim.claimId);
        const { calculation, payment_due_date } = read.status === "ready" ? read.data.certificate : { calculation: null, payment_due_date: null };
        // The full certificate amount; its parts are shown on the certificate itself.
        const preview: MoneyPreview | null = calculation
          ? { currency: calculation.currency, gross_minor: calculation.this_certificate.work, retention_minor: calculation.this_certificate.retention, net_minor: Math.max(0, calculation.this_certificate.to_pay), complete: calculation.blocked_reason !== "prices-missing", payment_due_date }
          : null;
        return { claimId: claim.claimId, reCertifiedAt: claim.reCertifiedAt, preview };
      }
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
