import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SESSION_COOKIE, siteInspection } from "@/server/auth/bff";

import { SiteCorrectionResubmissionForm } from "./site-correction-resubmission-form";
import { SiteGradeDNcrResponseForm } from "./site-grade-d-ncr-response-form";
import { SiteGradeDNcrReviewForm } from "./site-grade-d-ncr-review-form";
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
  if (![inspectionId, contractId, projectId].every((value) => UUID.test(value)))
    return <Status title="Inspection unavailable" detail="A valid project and contract scope is required." />;
  const handle = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const result = await siteInspection(handle, { inspectionId, contractId, projectId });
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready")
    return (
      <Status title="Inspection unavailable" detail="This inspection could not be read with your current access." />
    );
  const item = result.inspection;
  const gradeDNcr = item.ncr;
  const gradeDResponseId = gradeDNcr?.responseRef?.recordId;
  const correctionFollowUp = item.correctionFollowUp;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <Button asChild variant="outline">
        <Link href={`/dashboard/site?contractId=${contractId}&projectId=${projectId}`}>Back to Site queue</Link>
      </Button>
      <Card>
        <CardHeader>
          <CardTitle>Inspection {item.state}</CardTitle>
          <CardDescription>
            {item.activity} · {item.locationGrid} · {item.discipline}
          </CardDescription>
          <p>
            Drawing: {item.drawingRef.recordId} v{item.drawingRef.businessVersion}
          </p>
          {item.linkedRfiAnswerRef ? (
            <p>
              Linked RFI answer: {item.linkedRfiAnswerRef.recordId} v{item.linkedRfiAnswerRef.businessVersion}
            </p>
          ) : null}
          <div className="flex flex-col gap-1">
            <p>Inspection evidence</p>
            {item.evidenceFileVersionIds.length > 0 ? (
              item.evidenceFileVersionIds.map((fileVersionId) => (
                <Link
                  key={fileVersionId}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                  prefetch={false}
                >
                  View private evidence file
                </Link>
              ))
            ) : (
              <p>No evidence attached.</p>
            )}
          </div>
          {item.decision ? <p>Decision: {item.decision.reason}</p> : null}
          {item.gradeOutcome ? (
            <div className="mt-3 flex flex-col gap-1">
              <p>
                Accepted Grade {item.gradeOutcome.grade}: {item.gradeOutcome.acceptedQuantity.verifiedQuantity}{" "}
                {item.gradeOutcome.acceptedQuantity.unit}
              </p>
              {item.gradeOutcome.grade === "B" ? (
                <p>Open Contractor condition: {item.gradeOutcome.conditionDescription}</p>
              ) : null}
            </div>
          ) : null}
          {gradeDNcr ? (
            <div className="mt-3 flex flex-col gap-2">
              <p>NCR: {gradeDNcr.reason}</p>
              {gradeDNcr.responseRef ? <p>Contractor response received; awaiting Consultant review.</p> : null}
              {gradeDResponseId && gradeDNcr.responseEvidenceFileVersionIds.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <p>Contractor response evidence</p>
                  {gradeDNcr.responseEvidenceFileVersionIds.map((fileVersionId) => {
                    if (!gradeDResponseId) return null;
                    return (
                      <Link
                        key={fileVersionId}
                        href={`/api/contracts/${encodeURIComponent(contractId)}/site-grade-d-ncrs/${encodeURIComponent(gradeDNcr.ref.recordId)}/responses/${encodeURIComponent(gradeDResponseId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                        prefetch={false}
                      >
                        View private evidence file
                      </Link>
                    );
                  })}
                </div>
              ) : null}
              {gradeDNcr.latestDecision ? (
                <p>Consultant instruction: {gradeDNcr.latestDecision.furtherInstructions}</p>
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
          {correctionFollowUp ? (
            <div className="flex flex-col gap-1">
              <p>Correction follow-up: {correctionFollowUp.state}</p>
              {correctionFollowUp.evidenceFileVersionIds.map((fileVersionId) => (
                <Link
                  key={fileVersionId}
                  href={`/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/correction-follow-ups/${encodeURIComponent(correctionFollowUp.ref.recordId)}/evidence/${encodeURIComponent(fileVersionId)}`}
                  prefetch={false}
                >
                  View correction evidence
                </Link>
              ))}
            </div>
          ) : null}
          {correctionFollowUp?.canResubmit ? (
            <SiteCorrectionResubmissionForm
              businessVersion={correctionFollowUp.ref.businessVersion}
              contractId={contractId}
              inspectionId={correctionFollowUp.ref.recordId}
            />
          ) : null}
          {item.claim && item.state === "claimed" && !item.decision ? (
            <SiteInspectionGradeForm
              businessVersion={item.ref.businessVersion}
              contractId={contractId}
              drawingBusinessVersion={item.drawingRef.businessVersion}
              drawingId={item.drawingRef.recordId}
              inspectionId={inspectionId}
              quantityLimit={item.quantityLimit ?? null}
            />
          ) : null}
        </CardHeader>
      </Card>
    </div>
  );
}
function Status({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
