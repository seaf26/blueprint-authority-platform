import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { contractCompletionWorkspace, SESSION_COOKIE } from "@/server/auth/bff";
import { projectDashboardLocale } from "@/server/auth/project-locale";

import { completionCopy } from "./completion-copy";
import { CompletionActions } from "./completion-actions";
import { SiteEvidencePreview } from "../../../../../site/site-evidence-preview";

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ projectId }, jar] = await Promise.all([params, cookies()]);
  const locale = await projectDashboardLocale(
    jar.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(jar.get("ba_locale")?.value),
  );
  return { title: completionCopy[locale].metadataTitle, description: completionCopy[locale].metadataDescription };
}

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const jar = await cookies();
  const locale = await projectDashboardLocale(
    jar.get(SESSION_COOKIE)?.value,
    projectId,
    resolveDashboardLocale(jar.get("ba_locale")?.value),
  );
  const handle = jar.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const result = await contractCompletionWorkspace(handle, contractId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status !== "ready" || result.workspace.project_id !== projectId) return <Unavailable locale={locale} />;

  const copy = completionCopy[locale];
  const workspace = result.workspace;
  const defectStatusLabels: Record<string, string> = { open: copy.defectStatusOpen, closed: copy.defectStatusClosed };
  const closureDecisionLabels: Record<string, string> = { accept: copy.closureDecisionAccept, reject: copy.closureDecisionReject };
  const date = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
  const formatDateTime = (value: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
  return (
    <main lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="font-semibold text-2xl tracking-tight">{copy.title}</h1><p className="text-muted-foreground">{copy.description}</p></div>
        <Button asChild variant="outline"><Link href={`/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`}>{copy.contractLabel}</Link></Button>
      </header>
      <Card><CardHeader><CardTitle>{copy.certificateTitle}</CardTitle><CardDescription><bdi dir="ltr">{contractId}</bdi></CardDescription></CardHeader><CardContent>
        {workspace.certificate ? <div className="space-y-3">
          <p>{workspace.certificate.effective ? copy.certificateEffective : copy.certificatePending} <bdi dir="ltr">· v{workspace.certificate.certificate_version}</bdi></p>
          <p>{copy.effectiveDate}: {date(workspace.certificate.effective_date)}</p>
          <h3 className="font-medium">{copy.outstandingItems}</h3>
          {workspace.certificate.outstanding_items.length ? <ul className="list-disc space-y-1 ps-6">{workspace.certificate.outstanding_items.map((item, index) => <li key={`${index}-${item}`}><bdi dir="auto">{item}</bdi></li>)}</ul> : <p>{copy.notConfigured}</p>}
          <div className="space-y-2">
            <h3 className="font-medium">{copy.evidence}</h3>
            {workspace.certificate.evidence_file_version_ids.length ? <ul className="grid gap-3">{workspace.certificate.evidence_file_version_ids.map((id) => <li className="rounded-md border p-3" key={id}>
              <bdi className="mb-2 block text-xs text-muted-foreground" dir="ltr">{id}</bdi>
              <SiteEvidencePreview href={`/api/contracts/${encodeURIComponent(contractId)}/completion/evidence/${encodeURIComponent(id)}/content`} label={id} previewLabel={copy.previewFile} closeLabel={copy.closePreview} downloadLabel={copy.openOrDownloadFile} loadingLabel={copy.previewLoading} unsupportedLabel={copy.previewUnsupported} failedLabel={copy.previewFailed} />
            </li>)}</ul> : <p>{copy.notConfigured}</p>}
          </div>
        </div> : <p>{copy.noCertificate}</p>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>{copy.defectsPeriodTitle}</CardTitle></CardHeader><CardContent>
        <p>{workspace.configuration?.defects_liability_duration_days ? `${workspace.configuration.defects_liability_duration_days} ${copy.days}` : copy.durationUnavailable}</p>
        {workspace.certificate?.defects_liability_end_date ? <p>{copy.periodEnds}: {date(workspace.certificate.defects_liability_end_date)}</p> : null}
        {!workspace.configuration?.defect_closure_authority_role_id ? <p>{copy.closureAuthorityUnavailable}</p> : null}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>{copy.defectsTitle}</CardTitle></CardHeader><CardContent className="space-y-4">
        {workspace.defects.length === 0 ? <p>{copy.noDefects}</p> : workspace.defects.map((defect) => <article className="border-b pb-4 last:border-0" key={defect.defect_id}>
          <div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium"><bdi dir="auto">{defect.description}</bdi></h3><span><EnumLabel value={defect.status} labels={defectStatusLabels} unknownLabel={copy.unknownEnumValue} /></span></div>
          <p>{copy.responsibleParty}: <bdi dir="ltr">{defect.responsible_party_reference}</bdi></p>
          <p>{copy.reportedAt}: <time dateTime={defect.reported_at} dir="auto">{formatDateTime(defect.reported_at)}</time></p>
          {defect.evidence_file_version_ids.length ? <div className="grid gap-3">{defect.evidence_file_version_ids.map((id) => <div className="rounded-md border p-3" key={id}>
            <p className="mb-2">{copy.evidence}: <bdi dir="ltr" className="text-xs text-muted-foreground">{id}</bdi></p>
            <SiteEvidencePreview href={`/api/contracts/${encodeURIComponent(contractId)}/completion/evidence/${encodeURIComponent(id)}/content`} label={id} previewLabel={copy.previewFile} closeLabel={copy.closePreview} downloadLabel={copy.openOrDownloadFile} loadingLabel={copy.previewLoading} unsupportedLabel={copy.previewUnsupported} failedLabel={copy.previewFailed} />
          </div>)}</div> : null}
          {defect.corrections.map((entry) => <div className="space-y-2" key={entry.correction_id}>
            <p>{copy.correctionEvidence}: <bdi dir="auto">{entry.correction}</bdi></p>
            <p>{copy.correctedAt}: <time dateTime={entry.recorded_at} dir="auto">{formatDateTime(entry.recorded_at)}</time></p>
            {entry.evidence_file_version_ids.length ? <div className="grid gap-3">{entry.evidence_file_version_ids.map((id) => <div className="rounded-md border p-3" key={id}>
              <p className="mb-2">{copy.evidence}: <bdi dir="ltr" className="text-xs text-muted-foreground">{id}</bdi></p>
              <SiteEvidencePreview href={`/api/contracts/${encodeURIComponent(contractId)}/completion/evidence/${encodeURIComponent(id)}/content`} label={id} previewLabel={copy.previewFile} closeLabel={copy.closePreview} downloadLabel={copy.openOrDownloadFile} loadingLabel={copy.previewLoading} unsupportedLabel={copy.previewUnsupported} failedLabel={copy.previewFailed} />
            </div>)}</div> : null}
          </div>)}
          {defect.closure_decisions.map((entry) => <p key={entry.decision_id}>{copy.closureDecision}: <EnumLabel value={entry.decision} labels={closureDecisionLabels} unknownLabel={copy.unknownEnumValue} /> · <bdi dir="auto">{entry.reason}</bdi> · {copy.decidedAt}: <time dateTime={entry.decided_at} dir="auto">{formatDateTime(entry.decided_at)}</time></p>)}
        </article>)}
      </CardContent></Card>
      <CompletionActions contractId={contractId} locale={locale} workspace={workspace} />
      <p className="text-sm text-muted-foreground">{copy.readOnlyBoundary}</p>
    </main>
  );
}

function EnumLabel({ value, labels, unknownLabel }: { value: string; labels: Record<string, string>; unknownLabel: string }) {
  const label = Object.hasOwn(labels, value) ? labels[value] : undefined;
  return label ?? <>{unknownLabel}: <bdi dir="ltr">{value}</bdi></>;
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = completionCopy[locale];
  return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl"><CardHeader><CardTitle>{copy.loadFailed}</CardTitle><CardDescription>{copy.unavailableDescription}</CardDescription></CardHeader></Card>;
}
