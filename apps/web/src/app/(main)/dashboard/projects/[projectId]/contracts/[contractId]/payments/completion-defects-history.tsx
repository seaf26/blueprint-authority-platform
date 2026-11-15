import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ContractCompletionWorkspaceResult } from "@/server/auth/dashboard-data.mjs";

import { SiteEvidencePreview } from "../../../../../site/site-evidence-preview";

type Props = {
  projectId: string;
  contractId: string;
  locale: "en" | "ar";
  timeZone: string;
  result: ContractCompletionWorkspaceResult;
  copy: {
    title: string;
    unavailable: string;
    unavailableDescription: string;
    empty: string;
    emptyBoundary: string;
    populatedBoundary: string;
    periodTitle: string;
    duration: string;
    days: string;
    periodEnds: string;
    periodUnavailable: string;
    approvalState: string;
    approvalRecorded: string;
    approvalPending: string;
    effectivenessState: string;
    effective: string;
    notEffective: string;
    requiresApprovalAndDuration: string;
    requiresApproval: string;
    requiresDuration: string;
    noCertificate: string;
    defectTitle: string;
    responsibleParty: string;
    reportedAt: string;
    open: string;
    closed: string;
    evidence: string;
    previewFile: string;
    closePreview: string;
    openOrDownloadFile: string;
    previewLoading: string;
    previewUnsupported: string;
    previewFailed: string;
    correction: string;
    correctedAt: string;
    closureDecision: string;
    accept: string;
    reject: string;
    reason: string;
    decidedAt: string;
  };
};

export function CompletionDefectsHistory({ projectId, contractId, locale, timeZone, result, copy }: Props) {
  if (result.status !== "ready" || result.workspace.project_id !== projectId || result.workspace.contract_id !== contractId) {
    return <Unavailable locale={locale} copy={copy} />;
  }

  const workspace = result.workspace;
  const configuredDuration = workspace.configuration?.defects_liability_duration_days ?? null;
  const hasConfiguredDuration = configuredDuration !== null;
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const date = (value: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription><bdi dir="ltr">{contractId}</bdi></CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <section className="space-y-2" aria-labelledby="completion-defects-period">
          <h3 id="completion-defects-period" className="font-medium">{copy.periodTitle}</h3>
          {configuredDuration !== null ? (
            <p>{copy.duration}: {number.format(configuredDuration)} {copy.days}</p>
          ) : <p>{copy.periodUnavailable}</p>}
          {workspace.certificate ? (
            <>
              <p>{copy.approvalState}: {workspace.certificate.owner_ceo_approval ? copy.approvalRecorded : copy.approvalPending} <bdi dir="ltr">· v{workspace.certificate.certificate_version}</bdi></p>
              <p>{copy.effectivenessState}: {workspace.certificate.effective ? copy.effective : copy.notEffective}</p>
              {!workspace.certificate.effective ? (
                <p className="text-sm text-muted-foreground">
                  {!workspace.certificate.owner_ceo_approval && !hasConfiguredDuration ? copy.requiresApprovalAndDuration : !workspace.certificate.owner_ceo_approval ? copy.requiresApproval : copy.requiresDuration}
                </p>
              ) : null}
              {workspace.certificate.defects_liability_end_date ? <p>{copy.periodEnds}: <time dateTime={workspace.certificate.defects_liability_end_date} dir="auto">{date(workspace.certificate.defects_liability_end_date)}</time></p> : null}
            </>
          ) : <p>{copy.noCertificate}</p>}
        </section>

        <h3 className="font-medium">{copy.defectTitle}</h3>
        {workspace.defects.length === 0 ? (
          <div className="space-y-2 rounded-md border p-4">
            <p>{copy.empty}</p>
            <p className="text-sm text-muted-foreground">{copy.emptyBoundary}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {workspace.defects.map((defect) => (
              <article className="space-y-3 border-b pb-4 last:border-0 last:pb-0" key={defect.defect_id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-medium"><bdi dir="auto">{defect.description}</bdi></h3>
                  <span>{defect.status === "open" ? copy.open : copy.closed}</span>
                </div>
                <p>{copy.responsibleParty}: <bdi dir="ltr">{defect.responsible_party_reference}</bdi></p>
                <p>{copy.reportedAt}: <time dateTime={defect.reported_at} dir="auto">{dateTime(defect.reported_at)}</time></p>
                <EvidenceList ids={defect.evidence_file_version_ids} contractId={contractId} copy={copy} />
                {defect.corrections.map((entry) => (
                  <div className="space-y-2 rounded-md border p-3" key={entry.correction_id}>
                    <p>{copy.correction}: <bdi dir="auto">{entry.correction}</bdi></p>
                    <p>{copy.correctedAt}: <time dateTime={entry.recorded_at} dir="auto">{dateTime(entry.recorded_at)}</time></p>
                    <EvidenceList ids={entry.evidence_file_version_ids} contractId={contractId} copy={copy} />
                  </div>
                ))}
                {defect.closure_decisions.map((entry) => (
                  <div className="space-y-1 rounded-md border p-3" key={entry.decision_id}>
                    <p>{copy.closureDecision}: {entry.decision === "accept" ? copy.accept : copy.reject}</p>
                    <p>{copy.reason}: <bdi dir="auto">{entry.reason}</bdi></p>
                    <p>{copy.decidedAt}: <time dateTime={entry.decided_at} dir="auto">{dateTime(entry.decided_at)}</time></p>
                  </div>
                ))}
              </article>
            ))}
            <p className="text-sm text-muted-foreground">{copy.populatedBoundary}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type PreviewCopy = Pick<Props["copy"], "evidence" | "previewFile" | "closePreview" | "openOrDownloadFile" | "previewLoading" | "previewUnsupported" | "previewFailed">;

function EvidenceList({ ids, contractId, copy }: { ids: string[]; contractId: string; copy: PreviewCopy }) {
  if (!ids.length) return null;
  return (
    <ul className="grid gap-3">
      {ids.map((id) => (
        <li className="rounded-md border p-3" key={id}>
          <p className="mb-2">{copy.evidence}: <bdi dir="ltr" className="text-xs text-muted-foreground">{id}</bdi></p>
          <SiteEvidencePreview
            href={`/api/contracts/${encodeURIComponent(contractId)}/completion/evidence/${encodeURIComponent(id)}/content`}
            label={id}
            previewLabel={copy.previewFile}
            closeLabel={copy.closePreview}
            downloadLabel={copy.openOrDownloadFile}
            loadingLabel={copy.previewLoading}
            unsupportedLabel={copy.previewUnsupported}
            failedLabel={copy.previewFailed}
          />
        </li>
      ))}
    </ul>
  );
}

function Unavailable({ locale, copy }: { locale: "en" | "ar"; copy: Props["copy"] }) {
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader><CardTitle>{copy.unavailable}</CardTitle><CardDescription>{copy.unavailableDescription}</CardDescription></CardHeader>
    </Card>
  );
}
