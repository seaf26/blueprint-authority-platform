import { ShortRef } from "@/components/short-ref";
import { cookies } from "next/headers";
import { PageHeader } from "@/components/app/page-header";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DashboardLocale,
  dashboardMessages,
  interpolate,
  resolveDashboardLocale,
} from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import {
  permittedProjectDetails,
  SESSION_COOKIE,
  siteGradeDisputeActionHistory,
  siteGradeDisputeContext,
  siteGradeDisputeReceipts,
  siteInspection,
} from "@/server/auth/bff";
import type {
  SiteGradeDisputeActionHistory,
  SiteGradeDisputeActionHistoryResult,
  SiteGradeDisputeContext,
  SiteGradeDisputeReceiptHistoryResult,
} from "@/server/auth/dashboard-data.mjs";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { SiteEvidencePreview } from "../../site-evidence-preview";
import { SiteVoiceNotesPlayer } from "../../site-voice-notes";
import { SiteCorrectionResubmissionForm } from "./site-correction-resubmission-form";
import { SiteGradeDNcrResponseForm } from "./site-grade-d-ncr-response-form";
import { SiteGradeDNcrReviewForm } from "./site-grade-d-ncr-review-form";
import { SiteGradeDisputeActions } from "./site-grade-dispute-actions";
import { SiteGradeDisputeForm } from "./site-grade-dispute-form";
import { listSavedOnSite } from "@/server/auth/site-saved-on-site";

import { savedOnSiteText } from "../../site-outbox-copy";
import { SiteInspectionGradeForm } from "./site-inspection-grade-form";
import { projectTimeZone } from "@/server/project-time-zone";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  searchParams,
}: {
  params: Promise<{ inspectionId: string }>;
  searchParams: Promise<{ projectId?: string }>;
}): Promise<Metadata> {
  const [{ projectId }, cookieStore] = await Promise.all([searchParams, cookies()]);
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  if (projectId && UUID.test(projectId)) {
    locale = await projectDashboardLocale(cookieStore.get(SESSION_COOKIE)?.value, projectId, locale);
  }
  const copy = dashboardMessages[locale].siteInspection;
  return { title: `${copy.request.title} | Blueprint Authority`, description: copy.metadataDescription };
}

function localizedInspectionState(state: string, locale: DashboardLocale) {
  const labels = dashboardMessages[locale].siteInspection.states as Record<string, string>;
  return Object.hasOwn(labels, state) ? labels[state] : state;
}

function localizedDiscipline(discipline: string, locale: DashboardLocale) {
  const labels = dashboardMessages[locale].siteContractorDrawings.disciplines;
  return labels[discipline as keyof typeof labels] ?? discipline;
}

function formatDateTime(value: string, locale: DashboardLocale, timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date);
  }
}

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
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let copy = dashboardMessages[locale].siteInspection;
  if (![inspectionId, contractId, projectId].every((value) => UUID.test(value)))
    return <Status detail={copy.invalidScopeDetail} locale={locale} title={copy.invalidScopeTitle} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const [projectResult, result, disputeContext, disputeHistory, savedOnSite] = await Promise.all([
    permittedProjectDetails(handle, projectId),
    siteInspection(handle, { inspectionId, contractId, projectId }),
    siteGradeDisputeContext(handle, { inspectionId, contractId, projectId }),
    siteGradeDisputeReceipts(handle, { inspectionId, contractId, projectId }),
    // Spec 347 phase 5: when a request sent from a phone's outbox was saved on site.
    listSavedOnSite(handle, contractId, "inspection-request", [inspectionId]).catch(() => null),
  ]);
  if (projectResult.status === "ready") locale = projectResult.project.settings.uiLocale ?? locale;
  const timeZone = await projectTimeZone(handle, projectId, projectResult.status === "ready" ? projectResult.project.settings.timezone : null);
  copy = dashboardMessages[locale].siteInspection;
  const actionHistory =
    disputeContext.status === "ready" && disputeContext.context.disputeRef
      ? await siteGradeDisputeActionHistory(handle, {
          projectId,
          contractId,
          disputeId: disputeContext.context.disputeRef.recordId,
        })
      : ({ status: "inaccessible" } as const);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "inaccessible" && (disputeContext.status === "ready" || disputeHistory.status === "ready"))
    return (
      <RestrictedDisputeView
        context={disputeContext.status === "ready" ? disputeContext.context : null}
        contractId={contractId}
        copy={copy}
        actionHistory={actionHistory}
        history={disputeHistory}
        inspectionId={inspectionId}
        locale={locale}
        timeZone={timeZone}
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
  const gradeDResponseAwaitingReview = Boolean(
    gradeDNcr?.responseRef &&
      (gradeDNcr.latestDecision === null ||
        gradeDNcr.latestDecision.responseRef.recordId !== gradeDNcr.responseRef.recordId ||
        gradeDNcr.latestDecision.responseRef.businessVersion !== gradeDNcr.responseRef.businessVersion),
  );
  const correctionFollowUp = item.correctionFollowUp;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={[
          { label: copy.backToQueue, href: `/dashboard/site?contractId=${contractId}&projectId=${projectId}` },
          { label: copy.request.title },
        ]}
        title={copy.request.title}
      />
      <Card>
        <CardHeader>
          <CardTitle>
            {copy.summaryTitle} <bdi dir="auto">{localizedInspectionState(item.state, locale)}</bdi>
          </CardTitle>
          <CardDescription>
            <bdi dir="auto">{item.activity}</bdi> · <bdi dir="auto">{item.locationGrid}</bdi> ·{" "}
            <bdi dir="auto">{localizedDiscipline(item.discipline, locale)}</bdi>
          </CardDescription>
          {item.inspectionNumber !== null ? (
            <p>
              {copy.inspectionNumber}:{" "}
              <bdi dir="ltr">
                {new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.inspectionNumber)}
              </bdi>
            </p>
          ) : null}
          {savedOnSite?.status === "ready" && savedOnSite.items[0] ? (
            <p>{savedOnSiteText(savedOnSite.items[0], locale, timeZone)}</p>
          ) : null}
          <p>
            {copy.originalDue}:{" "}
            {item.originalDueAt ? formatDateTime(item.originalDueAt, locale, timeZone) : copy.noDeadline}
          </p>
          <p>
            {copy.adjustedDue}:{" "}
            {item.adjustedDueAt ? formatDateTime(item.adjustedDueAt, locale, timeZone) : copy.noDeadline}
          </p>
          <p>
            {copy.drawing}: <ShortRef id={item.drawingRef.recordId} /> v{item.drawingRef.businessVersion}
          </p>
          {item.linkedRfiAnswerRef ? (
            <p>
              {copy.linkedRfiAnswer}: <ShortRef id={item.linkedRfiAnswerRef.recordId} /> v{item.linkedRfiAnswerRef.businessVersion}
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
          <SiteVoiceNotesPlayer
            contractId={contractId}
            recordType="inspection-request"
            recordId={inspectionId}
            locale={locale}
          />
          {item.decision ? (
            <p>
              {copy.decision}: <bdi dir="auto">{item.decision.reason}</bdi>
            </p>
          ) : null}
          {disputeContext.status === "ready" && disputeContext.context.disputeRef ? null : (
            <DisputeReceiptHistory copy={copy} history={disputeHistory} locale={locale} timeZone={timeZone} />
          )}
          {disputeContext.status === "ready" ? (
            <section aria-labelledby="site-grade-dispute-title" className="mt-4 flex flex-col gap-2">
              <h2 className="font-semibold" id="site-grade-dispute-title">
                {copy.dispute.title}
              </h2>
              <p>
                {copy.dispute.decision}: <bdi dir="auto">{disputeContext.context.decision.grade}</bdi> ·{" "}
                <bdi dir="auto">{disputeContext.context.decision.reason}</bdi>
              </p>
              {disputeContext.context.allowedActions.submit && !disputeContext.context.disputeRef ? (
                <SiteGradeDisputeForm
                  contractId={contractId}
                  copy={copy}
                  decision={disputeContext.context.decision}
                  evidenceFileVersionIds={disputeContext.context.evidenceFileVersionIds}
                  inspectionId={inspectionId}
                  locale={locale}
                  target={disputeContext.context.ref}
                />
              ) : null}
              {disputeContext.context.disputeRef && actionHistory.status === "ready" ? (
                <SiteGradeDisputeWorkspace
                  actions={actionHistory.history.items}
                  context={disputeContext.context}
                  contractId={contractId}
                  copy={copy}
                  history={actionHistory}
                  locale={locale}
                  timeZone={timeZone}
                />
              ) : null}
              {disputeContext.context.disputeRef && actionHistory.status === "unavailable" ? (
                <p className="text-muted-foreground text-sm" role="status">{copy.dispute.historyUnavailable}</p>
              ) : null}
            </section>
          ) : null}
          {item.gradeOutcome ? (
            <div className="mt-3 flex flex-col gap-1">
              <p>
                {interpolate(copy.acceptedGrade, { grade: item.gradeOutcome.grade })}:{" "}
                <bdi dir="ltr">{formatQuantity(item.gradeOutcome.acceptedQuantity.verifiedQuantity, locale)} {item.gradeOutcome.acceptedQuantity.unit}</bdi>
              </p>
              {item.gradeOutcome.grade === "B" ? (
                <p>
                  {copy.openContractorCondition}: <bdi dir="auto">{item.gradeOutcome.conditionDescription}</bdi>
                </p>
              ) : null}
            </div>
          ) : null}
          {gradeDNcr ? (
            <div className="mt-3 flex flex-col gap-2">
              <p>
                {copy.ncr}: <bdi dir="auto">{gradeDNcr.reason}</bdi>
              </p>
              {gradeDResponseAwaitingReview ? <p>{copy.contractorResponseAwaitingReview}</p> : null}
              <section aria-labelledby="site-grade-d-ncr-response-history-title" className="flex flex-col gap-2">
                <h3 className="font-medium" id="site-grade-d-ncr-response-history-title">
                  {copy.responseHistoryTitle}
                </h3>
                {gradeDNcr.responseHistory.length === 0 ? (
                  <p>{copy.noNcrResponses}</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {gradeDNcr.responseHistory.map((response) => (
                      <li
                        className="rounded-lg border p-3"
                        id={`site-grade-d-ncr-response-${response.ref.recordId}`}
                        key={`${response.ref.recordId}:${response.ref.businessVersion}`}
                      >
                        <p className="font-medium">
                          {interpolate(copy.responseVersion, { version: String(response.ref.businessVersion) })}
                        </p>
                        <p dir="auto">{response.actionTaken}</p>
                        <p>
                          {copy.gradeDNcrResponse.completedAt}: {formatDateTime(response.completedAt, locale, timeZone)}
                        </p>
                        <p>
                          {copy.submittedAt}: {formatDateTime(response.submittedAt, locale, timeZone)}
                        </p>
                        {response.evidenceFileVersionIds.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            <p>{copy.contractorResponseEvidence}</p>
                            {response.evidenceFileVersionIds.map((fileVersionId, index) => (
                              <SiteEvidencePreview
                                key={`${contractId}:${gradeDNcr.ref.recordId}:${response.ref.recordId}:${fileVersionId}`}
                                closeLabel={copy.closePreview}
                                downloadLabel={copy.openOrDownloadFile}
                                failedLabel={copy.previewFailed}
                                href={`/api/contracts/${encodeURIComponent(contractId)}/site-grade-d-ncrs/${encodeURIComponent(gradeDNcr.ref.recordId)}/responses/${encodeURIComponent(response.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                                label={`${copy.evidence} ${index + 1}`}
                                loadingLabel={copy.previewLoading}
                                previewLabel={copy.previewFile}
                                unsupportedLabel={copy.previewUnsupported}
                              />
                            ))}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
              <section aria-labelledby="site-grade-d-ncr-decision-history-title" className="flex flex-col gap-2">
                <h3 className="font-medium" id="site-grade-d-ncr-decision-history-title">
                  {copy.decisionHistoryTitle}
                </h3>
                {gradeDNcr.decisionHistory.length === 0 ? (
                  <p>{copy.noNcrDecisions}</p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {gradeDNcr.decisionHistory.map((decision) => (
                      <li
                        className="rounded-lg border p-3"
                        key={`${decision.ref.recordId}:${decision.ref.businessVersion}`}
                      >
                        <p className="font-medium">
                          {interpolate(copy.decisionVersion, { version: String(decision.ref.businessVersion) })}
                        </p>
                        <p>{decision.decision === "closed" ? copy.decisionClosed : copy.decisionFurtherInstructions}</p>
                        <p>
                          {copy.gradeDNcrReview.reason}: <bdi dir="auto">{decision.reason}</bdi>
                        </p>
                        {decision.furtherInstructions ? (
                          <p>
                            {copy.gradeDNcrReview.furtherInstructions}: <bdi dir="auto">{decision.furtherInstructions}</bdi>
                          </p>
                        ) : null}
                        <p>
                          {copy.decidedAt}: {formatDateTime(decision.decidedAt, locale, timeZone)}
                        </p>
                        <p>
                          {copy.responseReference}:{" "}
                          <a
                            className="underline underline-offset-4"
                            href={`#site-grade-d-ncr-response-${decision.responseRef.recordId}`}
                          >
                            <ShortRef id={decision.responseRef.recordId} /> v{decision.responseRef.businessVersion}
                          </a>
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
              {gradeDNcr.canRespond ? (
                <SiteGradeDNcrResponseForm
                  businessVersion={gradeDNcr.ref.businessVersion}
                  contractId={contractId}
                  copy={copy.gradeDNcrResponse}
                  locale={locale}
                  ncrId={gradeDNcr.ref.recordId}
                  responseBusinessVersion={gradeDNcr.nextResponseBusinessVersion ?? 1}
                  serverTime={result.serverTime}
                  timeZone={timeZone}
                />
              ) : null}
              {(gradeDNcr.canReview || gradeDNcr.canClose) && gradeDNcr.responseRef ? (
                <SiteGradeDNcrReviewForm
                  acceptedQuantityRef={gradeDNcr.acceptedQuantityRef}
                  businessVersion={gradeDNcr.ref.businessVersion}
                  canClose={gradeDNcr.canClose}
                  canReview={gradeDNcr.canReview}
                  contractId={contractId}
                  copy={copy.gradeDNcrReview}
                  decisionBusinessVersion={(gradeDNcr.latestDecision?.ref.businessVersion ?? 0) + 1}
                  locale={locale}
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
                        <p><bdi dir="auto">{entry.gradeCDecision.reason}</bdi></p>
                        {entry.gradeCDecision.evidenceFileVersionIds.length > 0 ? (
                          <div className="grid gap-3">
                            {entry.gradeCDecision.evidenceFileVersionIds.map((fileVersionId, index) => (
                              <div className="grid gap-1" key={fileVersionId}>
                                <bdi className="text-muted-foreground text-xs" dir="ltr">
                                  {fileVersionId}
                                </bdi>
                                <SiteEvidencePreview
                                  closeLabel={copy.closePreview}
                                  downloadLabel={copy.openOrDownloadFile}
                                  failedLabel={copy.previewFailed}
                                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(entry.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                                  label={`${copy.grade} C · ${copy.evidenceFor.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1))}`}
                                  loadingLabel={copy.previewLoading}
                                  previewLabel={copy.previewFile}
                                  unsupportedLabel={copy.previewUnsupported}
                                />
                              </div>
                            ))}
                          </div>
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
                          {copy.acceptedQuantity}: {formatQuantity(entry.gradeABOutcome.acceptedQuantity.verifiedQuantity, locale)}{" "}
                          {entry.gradeABOutcome.acceptedQuantity.unit} ·{" "}
                          <bdi dir="ltr">
                            {entry.gradeABOutcome.acceptedQuantity.ref.recordId} v
                            {entry.gradeABOutcome.acceptedQuantity.ref.businessVersion}
                          </bdi>
                        </p>
                        {entry.gradeABOutcome.conditionDescription ? (
                          <p>
                            {copy.condition}: <bdi dir="auto">{entry.gradeABOutcome.conditionDescription}</bdi>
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
                        <p><bdi dir="auto">{entry.gradeDDecision.reason}</bdi></p>
                        <p>
                          {copy.ncr}:{" "}
                          <bdi dir="ltr">
                            {entry.gradeDDecision.linkedNcrRef.recordId} v
                            {entry.gradeDDecision.linkedNcrRef.businessVersion}
                          </bdi>
                        </p>
                        {entry.gradeDDecision.evidenceFileVersionIds.length > 0 ? (
                          <div className="grid gap-3">
                            {entry.gradeDDecision.evidenceFileVersionIds.map((fileVersionId, index) => (
                              <div className="grid gap-1" key={fileVersionId}>
                                <bdi className="text-muted-foreground text-xs" dir="ltr">
                                  {fileVersionId}
                                </bdi>
                                <SiteEvidencePreview
                                  closeLabel={copy.closePreview}
                                  downloadLabel={copy.openOrDownloadFile}
                                  failedLabel={copy.previewFailed}
                                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(entry.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                                  label={`${copy.grade} D · ${copy.evidenceFor.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1))}`}
                                  loadingLabel={copy.previewLoading}
                                  previewLabel={copy.previewFile}
                                  unsupportedLabel={copy.previewUnsupported}
                                />
                              </div>
                            ))}
                          </div>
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
                {copy.followUp}: <bdi dir="auto">{localizedInspectionState(correctionFollowUp.state, locale)}</bdi>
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
            // UX plan step 4: claiming from the Site queue lands here, at the grade form.
            <div id="grade" className="scroll-mt-24">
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
            </div>
          ) : null}
        </CardHeader>
      </Card>
    </div>
  );
}

function RestrictedDisputeView({
  actionHistory,
  context,
  contractId,
  copy,
  history,
  inspectionId,
  locale,
  projectId,
  timeZone,
}: {
  context: SiteGradeDisputeContext | null;
  actionHistory: SiteGradeDisputeActionHistoryResult;
  contractId: string;
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  history: SiteGradeDisputeReceiptHistoryResult;
  inspectionId: string;
  locale: DashboardLocale;
  projectId: string;
  timeZone: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <PageHeader
        locale={locale}
        breadcrumb={[
          { label: copy.backToQueue, href: `/dashboard/site?contractId=${contractId}&projectId=${projectId}` },
          { label: copy.request.title },
        ]}
        title={copy.request.title}
      />
      <Card>
        <CardHeader>
          <CardTitle>{copy.dispute.restrictedDispute}</CardTitle>
          <CardDescription>{copy.dispute.restrictedDescription}</CardDescription>
          {context ? (
            <>
              <p>
                <bdi dir="auto">{localizedDiscipline(context.discipline, locale)}</bdi> ·{" "}
                <bdi dir="auto">{localizedInspectionState(context.state, locale)}</bdi>
              </p>
              <p>
                {copy.dispute.decision}: <bdi dir="auto">{context.decision.grade}</bdi> ·{" "}
                <bdi dir="auto">{context.decision.reason}</bdi>
              </p>
              {context.allowedActions.submit && !context.disputeRef ? (
                <SiteGradeDisputeForm
                  contractId={contractId}
                  copy={copy}
                  decision={context.decision}
                  evidenceFileVersionIds={context.evidenceFileVersionIds}
                  inspectionId={inspectionId}
                  locale={locale}
                  target={context.ref}
                />
              ) : null}
              {context.disputeRef && actionHistory.status === "ready" ? (
                <SiteGradeDisputeWorkspace
                  actions={actionHistory.history.items}
                  context={context}
                  contractId={contractId}
                  copy={copy}
                  history={actionHistory}
                  locale={locale}
                  timeZone={timeZone}
                />
              ) : null}
              {context.disputeRef && actionHistory.status === "unavailable" ? (
                <p className="text-muted-foreground text-sm" role="status">{copy.dispute.historyUnavailable}</p>
              ) : null}
            </>
          ) : null}
          {context?.disputeRef ? null : <DisputeReceiptHistory copy={copy} history={history} locale={locale} timeZone={timeZone} />}
        </CardHeader>
      </Card>
    </div>
  );
}

function SiteGradeDisputeWorkspace({
  actions,
  context,
  contractId,
  copy,
  history,
  locale,
  timeZone,
}: {
  actions: SiteGradeDisputeActionHistory["items"];
  context: SiteGradeDisputeContext;
  contractId: string;
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  history: SiteGradeDisputeActionHistoryResult;
  locale: DashboardLocale;
  timeZone: string;
}) {
  if (history.status !== "ready" || !context.disputeRef) return null;
  return (
    <>
      <section aria-labelledby="site-grade-dispute-action-history" className="grid gap-2">
        <h3 className="font-medium" id="site-grade-dispute-action-history">
          {copy.dispute.timelineTitle}
        </h3>
        <p>
          {copy.dispute.operativeDecisionReference}: {" "}
          <bdi dir="ltr">
            {history.history.operativeDecisionRef.recordId} · v{history.history.operativeDecisionRef.businessVersion}
          </bdi>
        </p>
        {history.history.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{copy.dispute.noTimeline}</p>
        ) : (
          <ol className="grid gap-2">
            {history.history.items.map((item) => (
              <li className="rounded-md border p-3" key={item.ref.recordId}>
                <p className="font-medium">
                  {
                    copy.dispute[
                      item.action === "decision"
                        ? item.decisionLevel === "owner"
                          ? "finalDecision"
                          : "review"
                        : item.action === "escalate"
                          ? "escalation"
                          : "release"
                    ]
                  }{" "}
                  · {copy.dispute.sequence.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.sequence))}
                </p>
                {item.outcome ? (
                  <p>{item.outcome === "upheld" ? copy.dispute.upheld : copy.dispute.overturned}</p>
                ) : null}
                <p>
                  {copy.dispute.reason}: <bdi dir="auto">{item.reason}</bdi>
                </p>
                <p>
                  {copy.dispute.sourceReference}:{" "}
                  <bdi dir="ltr">
                    {item.sourceRef.recordId} · v{item.sourceRef.businessVersion}
                  </bdi>
                </p>
                {item.priorActionRef ? (
                  <p>
                    {copy.dispute.priorAction}:{" "}
                    <bdi dir="ltr">
                      {item.priorActionRef.recordId} · v{item.priorActionRef.businessVersion}
                    </bdi>
                  </p>
                ) : null}
                {item.dependentInspectionRef ? (
                  <p>
                    {copy.dispute.dependentInspection}:{" "}
                    <bdi dir="ltr">
                      {item.dependentInspectionRef.recordId} · v{item.dependentInspectionRef.businessVersion}
                    </bdi>
                  </p>
                ) : null}
                {item.evidenceRefs.length > 0 ? (
                  <div className="grid gap-1">
                    <p>{copy.dispute.actionEvidence}</p>
                    {item.evidenceRefs.map((ref, index) => (
                      <SiteEvidencePreview
                        key={`${context.ref.recordId}:${item.ref.recordId}:${ref.fileVersionId}`}
                        closeLabel={copy.closePreview}
                        downloadLabel={copy.openOrDownloadFile}
                        failedLabel={copy.previewFailed}
                        href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(context.ref.recordId)}/evidence/${encodeURIComponent(ref.fileVersionId)}`}
                        label={`${copy.evidence} ${index + 1}`}
                        loadingLabel={copy.previewLoading}
                        previewLabel={copy.previewFile}
                        unsupportedLabel={copy.previewUnsupported}
                      />
                    ))}
                  </div>
                ) : null}
                <time dateTime={item.recordedAt}>{formatDateTime(item.recordedAt, locale, timeZone)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
      <SiteGradeDisputeActions
        actions={actions}
        allowed={context.allowedActions}
        dependentInspections={context.dependentInspections}
        contractId={contractId}
        copy={copy.dispute}
        decisionRef={{ recordType: "inspection-grade", ...context.decision.ref }}
        disputeRef={{ recordType: "grade-dispute", ...context.disputeRef }}
        evidenceIds={context.evidenceFileVersionIds}
        locale={locale}
      />
    </>
  );
}

function DisputeReceiptHistory({
  copy,
  history,
  locale,
  timeZone,
}: {
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  history: SiteGradeDisputeReceiptHistoryResult;
  locale: DashboardLocale;
  timeZone: string;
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
            const date = formatDateTime(item.submittedAt, locale, timeZone);
            return (
              <li className="rounded-md border p-3" key={item.ref.recordId}>
                <p className="font-medium">
                  {copy.dispute.submittedStatus} · {copy.dispute.pendingReview}
                </p>
                <p>
                  {copy.dispute.receiptReference}:{" "}
                  <bdi dir="ltr">
                    {item.ref.recordId} · v{item.ref.businessVersion}
                  </bdi>
                </p>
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
