import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE, siteGradeDisputeContext, siteGradeDisputeReceipts, siteInspection } from "@/server/auth/bff";
import type { SiteGradeDisputeReceiptHistoryResult } from "@/server/auth/dashboard-data.mjs";

import { SiteEvidencePreview } from "../../site-evidence-preview";
import { SiteCorrectionResubmissionForm } from "./site-correction-resubmission-form";
import { SiteGradeDNcrResponseForm } from "./site-grade-d-ncr-response-form";
import { SiteGradeDNcrReviewForm } from "./site-grade-d-ncr-review-form";
import { SiteGradeDisputeForm } from "./site-grade-dispute-form";
import { SiteInspectionGradeForm } from "./site-inspection-grade-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ inspectionId: string }>;
  searchParams: Promise<{ contractId?: string; projectId?: string }>;
}) {
  const { inspectionId } = await params;
  const { contractId = "", projectId = "" } = await searchParams;
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].siteInspection;
  if (![inspectionId, contractId, projectId].every((value) => UUID.test(value)))
    return <Status detail={copy.invalidScopeDetail} locale={locale} title={copy.invalidScopeTitle} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const [result, disputeContext, disputeHistory] = await Promise.all([
    siteInspection(handle, { inspectionId, contractId, projectId }),
    siteGradeDisputeContext(handle, { inspectionId, contractId, projectId }),
    siteGradeDisputeReceipts(handle, { inspectionId, contractId, projectId }),
  ]);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "inaccessible" && (disputeContext.status === "ready" || disputeHistory.status === "ready"))
    return (
      <RestrictedDisputeView
        context={disputeContext.status === "ready" ? disputeContext.context : null}
        contractId={contractId}
        copy={copy}
        history={disputeHistory}
        inspectionId={inspectionId}
        locale={locale}
        projectId={projectId}
      />
    );
  if (result.status === "inaccessible")
    return <Status detail={copy.accessDeniedDetail} locale={locale} title={copy.accessDeniedTitle} />;
  if (result.status !== "ready")
    return <Status detail={copy.unavailableDetail} locale={locale} title={copy.unavailableTitle} />;
  const item = result.inspection;
  const gradeDNcr = item.ncr;
  const gradeDResponseId = gradeDNcr?.responseRef?.recordId;
  const correctionFollowUp = item.correctionFollowUp;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <Button asChild variant="outline">
        <Link href={`/dashboard/site?contractId=${contractId}&projectId=${projectId}`}>{copy.backToQueue}</Link>
      </Button>
      <Card>
        <CardHeader>
          <CardTitle>
            {copy.summaryTitle} {item.state}
          </CardTitle>
          <CardDescription>
            {item.activity} · {item.locationGrid} · {item.discipline}
          </CardDescription>
          <p>
            {copy.drawing}: {item.drawingRef.recordId} v{item.drawingRef.businessVersion}
          </p>
          {item.linkedRfiAnswerRef ? (
            <p>
              {copy.linkedRfiAnswer}: {item.linkedRfiAnswerRef.recordId} v{item.linkedRfiAnswerRef.businessVersion}
            </p>
          ) : null}
          <div className="flex flex-col gap-1">
            <p>{copy.inspectionEvidence}</p>
            {item.evidenceFileVersionIds.length > 0 ? (
              item.evidenceFileVersionIds.map((fileVersionId, index) => (
                <SiteEvidencePreview
                  key={`${contractId}:${inspectionId}:${fileVersionId}`}
                  closeLabel={copy.closePreview}
                  downloadLabel={copy.openOrDownloadFile}
                  failedLabel={copy.previewFailed}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                  label={`${copy.evidence} ${index + 1}`}
                  loadingLabel={copy.previewLoading}
                  previewLabel={copy.previewFile}
                  unsupportedLabel={copy.previewUnsupported}
                />
              ))
            ) : (
              <p>{copy.noEvidenceAttached}</p>
            )}
          </div>
          {item.decision ? (
            <p>
              {copy.decision}: {item.decision.reason}
            </p>
          ) : null}
          <DisputeReceiptHistory copy={copy} history={disputeHistory} locale={locale} />
          {disputeContext.status === "ready" ? (
            <section aria-labelledby="site-grade-dispute-title" className="mt-4 flex flex-col gap-2">
              <h2 className="font-semibold" id="site-grade-dispute-title">
                {copy.dispute.title}
              </h2>
              <p>
                {copy.dispute.decision}: {disputeContext.context.decision.grade} ·{" "}
                {disputeContext.context.decision.reason}
              </p>
              <SiteGradeDisputeForm
                contractId={contractId}
                copy={copy}
                decision={disputeContext.context.decision}
                evidenceFileVersionIds={disputeContext.context.evidenceFileVersionIds}
                inspectionId={inspectionId}
                locale={locale}
                target={disputeContext.context.ref}
              />
            </section>
          ) : null}
          {item.gradeOutcome ? (
            <div className="mt-3 flex flex-col gap-1">
              <p>
                {interpolate(copy.acceptedGrade, { grade: item.gradeOutcome.grade })}:{" "}
                {item.gradeOutcome.acceptedQuantity.verifiedQuantity} {item.gradeOutcome.acceptedQuantity.unit}
              </p>
              {item.gradeOutcome.grade === "B" ? (
                <p>
                  {copy.openContractorCondition}: {item.gradeOutcome.conditionDescription}
                </p>
              ) : null}
            </div>
          ) : null}
          {gradeDNcr ? (
            <div className="mt-3 flex flex-col gap-2">
              <p>
                {copy.ncr}: {gradeDNcr.reason}
              </p>
              {gradeDNcr.responseRef ? <p>{copy.contractorResponseAwaitingReview}</p> : null}
              {gradeDResponseId && gradeDNcr.responseEvidenceFileVersionIds.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <p>{copy.contractorResponseEvidence}</p>
                  {gradeDNcr.responseEvidenceFileVersionIds.map((fileVersionId, index) => {
                    if (!gradeDResponseId) return null;
                    return (
                      <SiteEvidencePreview
                        key={`${contractId}:${gradeDNcr.ref.recordId}:${gradeDResponseId}:${fileVersionId}`}
                        closeLabel={copy.closePreview}
                        downloadLabel={copy.openOrDownloadFile}
                        failedLabel={copy.previewFailed}
                        href={`/api/contracts/${encodeURIComponent(contractId)}/site-grade-d-ncrs/${encodeURIComponent(gradeDNcr.ref.recordId)}/responses/${encodeURIComponent(gradeDResponseId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                        label={`${copy.evidence} ${index + 1}`}
                        loadingLabel={copy.previewLoading}
                        previewLabel={copy.previewFile}
                        unsupportedLabel={copy.previewUnsupported}
                      />
                    );
                  })}
                </div>
              ) : null}
              {gradeDNcr.latestDecision ? (
                <p>
                  {copy.consultantInstruction}: {gradeDNcr.latestDecision.furtherInstructions}
                </p>
              ) : null}
              {gradeDNcr.canRespond ? (
                <SiteGradeDNcrResponseForm
                  businessVersion={gradeDNcr.ref.businessVersion}
                  contractId={contractId}
                  ncrId={gradeDNcr.ref.recordId}
                  responseBusinessVersion={gradeDNcr.nextResponseBusinessVersion ?? 1}
                />
              ) : null}
              {(gradeDNcr.canReview || gradeDNcr.canClose) && gradeDNcr.responseRef ? (
                <SiteGradeDNcrReviewForm
                  acceptedQuantityRef={gradeDNcr.acceptedQuantityRef}
                  businessVersion={gradeDNcr.ref.businessVersion}
                  canClose={gradeDNcr.canClose}
                  canReview={gradeDNcr.canReview}
                  contractId={contractId}
                  decisionBusinessVersion={(gradeDNcr.latestDecision?.ref.businessVersion ?? 0) + 1}
                  ncrId={gradeDNcr.ref.recordId}
                  redoInspectionRef={gradeDNcr.redoInspectionRef}
                  responseBusinessVersion={gradeDNcr.responseRef.businessVersion}
                  responseId={gradeDNcr.responseRef.recordId}
                />
              ) : null}
            </div>
          ) : null}
          <section
            aria-labelledby="site-inspection-correction-history-title"
            className="mt-4 flex flex-col gap-3"
            dir={locale === "ar" ? "rtl" : "ltr"}
            lang={locale}
          >
            <h2 className="font-semibold" id="site-inspection-correction-history-title">
              {copy.historyTitle}
            </h2>
            <ol className="flex flex-col gap-3">
              {item.correctionHistory.map((entry, index) => {
                const isCurrent = entry.ref.recordId === inspectionId;
                return (
                  <li className="rounded-md border p-3" key={entry.ref.recordId}>
                    <p className="font-medium">
                      {index === 0 ? copy.original : copy.followUp} · {copy.states[entry.state]} · v
                      {entry.ref.businessVersion}
                      {isCurrent ? ` · ${copy.current}` : null}
                    </p>
                    {!isCurrent ? (
                      <Link
                        className="text-primary text-sm underline underline-offset-4"
                        href={`/dashboard/site/inspections/${encodeURIComponent(entry.ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}`}
                      >
                        {copy.openInspection}: <bdi dir="ltr">{entry.ref.recordId}</bdi>
                      </Link>
                    ) : null}
                    {entry.predecessorRef ? (
                      <p className="text-muted-foreground text-sm">
                        {copy.predecessor}:{" "}
                        <bdi dir="ltr">
                          {entry.predecessorRef.recordId} v{entry.predecessorRef.businessVersion}
                        </bdi>
                      </p>
                    ) : null}
                    {entry.gradeCDecision ? (
                      <div className="mt-2 flex flex-col gap-1">
                        <p>
                          {copy.grade} C ·{" "}
                          <bdi dir="ltr">
                            {entry.gradeCDecision.ref.recordId} v{entry.gradeCDecision.ref.businessVersion}
                          </bdi>
                        </p>
                        <p>{entry.gradeCDecision.reason}</p>
                        {entry.gradeCDecision.evidenceFileVersionIds.length > 0 ? <p>{copy.evidenceIds}</p> : null}
                        {entry.gradeCDecision.evidenceFileVersionIds.length > 0 ? (
                          <ul className="list-inside list-disc">
                            {entry.gradeCDecision.evidenceFileVersionIds.map((fileVersionId) => (
                              <li key={fileVersionId}>
                                <bdi dir="ltr">{fileVersionId}</bdi>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}
                    {entry.gradeABOutcome ? (
                      <div className="mt-2 flex flex-col gap-1">
                        <p>
                          {copy.grade} {entry.gradeABOutcome.grade} ·{" "}
                          {copy.outcomeStates[entry.gradeABOutcome.outcomeState]} ·{" "}
                          <bdi dir="ltr">
                            {entry.gradeABOutcome.ref.recordId} v{entry.gradeABOutcome.ref.businessVersion}
                          </bdi>
                        </p>
                        <p>
                          {copy.acceptedQuantity}: {entry.gradeABOutcome.acceptedQuantity.verifiedQuantity}{" "}
                          {entry.gradeABOutcome.acceptedQuantity.unit} ·{" "}
                          <bdi dir="ltr">
                            {entry.gradeABOutcome.acceptedQuantity.ref.recordId} v
                            {entry.gradeABOutcome.acceptedQuantity.ref.businessVersion}
                          </bdi>
                        </p>
                        {entry.gradeABOutcome.conditionDescription ? (
                          <p>
                            {copy.condition}: {entry.gradeABOutcome.conditionDescription}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {entry.gradeDDecision ? (
                      <div className="mt-2 flex flex-col gap-1">
                        <p>
                          {copy.grade} D ·{" "}
                          <bdi dir="ltr">
                            {entry.gradeDDecision.ref.recordId} v{entry.gradeDDecision.ref.businessVersion}
                          </bdi>
                        </p>
                        <p>{entry.gradeDDecision.reason}</p>
                        <p>
                          {copy.ncr}:{" "}
                          <bdi dir="ltr">
                            {entry.gradeDDecision.linkedNcrRef.recordId} v
                            {entry.gradeDDecision.linkedNcrRef.businessVersion}
                          </bdi>
                        </p>
                        {entry.gradeDDecision.evidenceFileVersionIds.length > 0 ? <p>{copy.evidenceIds}</p> : null}
                        {entry.gradeDDecision.evidenceFileVersionIds.length > 0 ? (
                          <ul className="list-inside list-disc">
                            {entry.gradeDDecision.evidenceFileVersionIds.map((fileVersionId) => (
                              <li key={fileVersionId}>
                                <bdi dir="ltr">{fileVersionId}</bdi>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
          {correctionFollowUp ? (
            <div className="flex flex-col gap-1">
              <p>
                {copy.followUp}: {correctionFollowUp.state}
              </p>
              {correctionFollowUp.evidenceFileVersionIds.map((fileVersionId, index) => (
                <SiteEvidencePreview
                  key={`${contractId}:${correctionFollowUp.ref.recordId}:${fileVersionId}`}
                  closeLabel={copy.closePreview}
                  downloadLabel={copy.openOrDownloadFile}
                  failedLabel={copy.previewFailed}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/correction-follow-ups/${encodeURIComponent(correctionFollowUp.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                  label={`${copy.evidence} ${index + 1}`}
                  loadingLabel={copy.previewLoading}
                  previewLabel={copy.previewFile}
                  unsupportedLabel={copy.previewUnsupported}
                />
              ))}
            </div>
          ) : null}
          {correctionFollowUp?.canResubmit ? (
            <SiteCorrectionResubmissionForm
              businessVersion={correctionFollowUp.ref.businessVersion}
              copy={copy}
              contractId={contractId}
              inspectionId={correctionFollowUp.ref.recordId}
              locale={locale}
            />
          ) : null}
          {item.claim && item.state === "claimed" && !item.decision ? (
            <SiteInspectionGradeForm
              businessVersion={item.ref.businessVersion}
              contractId={contractId}
              copy={copy}
              drawingBusinessVersion={item.drawingRef.businessVersion}
              drawingId={item.drawingRef.recordId}
              inspectionId={inspectionId}
              locale={locale}
              quantityLimit={item.quantityLimit ?? null}
            />
          ) : null}
        </CardHeader>
      </Card>
    </div>
  );
}

function RestrictedDisputeView({
  context,
  contractId,
  copy,
  history,
  inspectionId,
  locale,
  projectId,
}: {
  context: {
    ref: { recordId: string; businessVersion: number };
    discipline: string;
    state: string;
    decision: { ref: { recordId: string; businessVersion: number }; grade: "C" | "D"; reason: string };
    evidenceFileVersionIds: string[];
  } | null;
  contractId: string;
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  history: SiteGradeDisputeReceiptHistoryResult;
  inspectionId: string;
  locale: DashboardLocale;
  projectId: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <Button asChild variant="outline">
        <Link href={`/dashboard/site?contractId=${contractId}&projectId=${projectId}`}>{copy.backToQueue}</Link>
      </Button>
      <Card>
        <CardHeader>
          <CardTitle>{copy.dispute.restrictedDispute}</CardTitle>
          <CardDescription>{copy.dispute.restrictedDescription}</CardDescription>
          {context ? (
            <>
              <p>
                {context.discipline} · {context.state}
              </p>
              <p>
                {copy.dispute.decision}: {context.decision.grade} · {context.decision.reason}
              </p>
              <SiteGradeDisputeForm
                contractId={contractId}
                copy={copy}
                decision={context.decision}
                evidenceFileVersionIds={context.evidenceFileVersionIds}
                inspectionId={inspectionId}
                locale={locale}
                target={context.ref}
              />
            </>
          ) : null}
          <DisputeReceiptHistory copy={copy} history={history} locale={locale} />
        </CardHeader>
      </Card>
    </div>
  );
}

function DisputeReceiptHistory({
  copy,
  history,
  locale,
}: {
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  history: SiteGradeDisputeReceiptHistoryResult;
  locale: DashboardLocale;
}) {
  if (history.status === "unavailable")
    return (
      <p className="text-muted-foreground text-sm" role="status">
        {copy.dispute.historyUnavailable}
      </p>
    );
  if (history.status !== "ready") return null;
  return (
    <section aria-labelledby="site-grade-dispute-history-title" className="mt-4 flex flex-col gap-2">
      <h2 className="font-semibold" id="site-grade-dispute-history-title">
        {copy.dispute.historyTitle}
      </h2>
      <p className="text-muted-foreground text-sm">{copy.dispute.receiptOnly}</p>
      {history.history.items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.dispute.noHistory}</p>
      ) : (
        <ul className="grid gap-2">
          {history.history.items.map((item) => {
            const date = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "UTC",
            }).format(new Date(item.submittedAt));
            return (
              <li className="rounded-md border p-3" key={item.ref.recordId}>
                <p className="font-medium">{copy.dispute.submittedStatus}</p>
                <p>{interpolate(copy.dispute.submittedAt, { date })}</p>
                <p>{interpolate(copy.dispute.originalGrade, { grade: item.originalGrade })}</p>
                <p>
                  {copy.dispute.originalDecisionReference}:{" "}
                  <bdi dir="ltr">
                    {item.originalDecisionRef.recordId} · v{item.originalDecisionRef.businessVersion}
                  </bdi>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Status({ detail, locale, title }: { detail: string; locale: DashboardLocale; title: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
