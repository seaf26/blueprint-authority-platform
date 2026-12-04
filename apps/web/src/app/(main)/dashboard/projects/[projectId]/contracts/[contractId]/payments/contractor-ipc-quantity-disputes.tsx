"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShortRef } from "@/components/short-ref";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { PaymentMutationStatus } from "./payment-mutation-status";

type Option = { claimId: string; claimLineId: string; ipcBusinessVersion: number; originalClaimedQuantity: string; qsQuantity: string; qsReductionReason: string; contractorEvidenceFileVersionIds: string[]; qsEvidenceFileVersionIds: string[] };
type Item = { disputeId: string; claimId: string; claimLineId: string; ipcBusinessVersion: number; originalClaimedQuantity: string; qsQuantity: string; qsReductionReason: string; reDecision: { supportedQuantity: string; rationale: string } | null; escalated: boolean };
type Payload = { status: string; options?: Option[]; items?: Item[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function csrf() { return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? ""; }

export function ContractorIpcQuantityDisputes({ contractId, locale }: { contractId: string; locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].workspace.payments.contractorDisputes;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [payload, setPayload] = useState<Payload>({ status: "loading" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const commands = useRef<Record<string, string>>({});
  const refresh = useCallback(async () => {
    try { const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/contractor-queue`, { cache: "no-store" }); const data = await response.json().catch(() => null) as Payload | null; if (response.status === 401 || response.status === 403 || response.status === 404) return setPayload({ status: "hidden" }); if (!response.ok || !Array.isArray(data?.options) || !Array.isArray(data?.items)) return setPayload({ status: "unavailable" }); setPayload(data); }
    catch { setPayload({ status: "unavailable" }); }
  }, [contractId]);
  useEffect(() => { void refresh(); }, [refresh]);
  async function mutate(key: string, path: string, body: object) {
    const commandId = commands.current[key] ?? crypto.randomUUID(); commands.current[key] = commandId; setBusy(key); setMessage("");
    try { const response = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId }, body: JSON.stringify(body) }); const result = await response.json().catch(() => null) as { status?: string } | null;
      if (response.status === 403 && result?.status === "subscription-required") setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      else if (response.status === 401 || response.status === 403 || response.status === 404) { setPayload({ status: "hidden" }); setMessage(copy.inaccessible); }
      else if (response.status === 409) { delete commands.current[key]; setMessage(copy.conflict); await refresh(); }
      else if (!response.ok) setMessage(copy.unconfirmed);
      else { delete commands.current[key]; setMessage(copy.recorded); await refresh(); }
    } catch { setMessage(copy.unconfirmed); } finally { setBusy(null); }
  }
  if (payload.status === "hidden") return null;
  if (payload.status === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (payload.status === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  const options = payload.options ?? []; const items = payload.items ?? [];
  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="contractor-ipc-quantity-disputes-heading" className="flex flex-col gap-4">
    <div><h2 id="contractor-ipc-quantity-disputes-heading" className="text-xl font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></div>
    {options.length === 0 && items.length === 0 ? <EmptyState title={copy.empty} /> : null}
    {options.map((item) => <Card key={`${item.claimId}-${item.claimLineId}`}><CardHeader><CardTitle className="text-base">{copy.submitTitle} · <ShortRef id={item.claimId} /></CardTitle><CardDescription>{copy.line} <ShortRef id={item.claimLineId} /></CardDescription></CardHeader><CardContent className="space-y-3 text-sm"><p>{copy.original}: <bdi dir="ltr">{formatQuantity(item.originalClaimedQuantity, locale)}</bdi> · {copy.qs}: <bdi dir="ltr">{formatQuantity(item.qsQuantity, locale)}</bdi></p><p>{copy.qsReason}: <bdi dir="auto">{item.qsReductionReason}</bdi></p>{([['contractor', copy.contractorEvidence, item.contractorEvidenceFileVersionIds], ['qs', copy.qsEvidence, item.qsEvidenceFileVersionIds]] as const).map(([source, label, ids]) => <div key={source} className="space-y-1"><p className="text-xs text-muted-foreground">{label}</p>{ids.map((id, index) => <SiteEvidencePreview key={id} closeLabel={previewCopy.closePreview} downloadLabel={previewCopy.openOrDownloadFile} failedLabel={previewCopy.previewFailed} href={`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/contractor-options/${encodeURIComponent(item.claimId)}/lines/${encodeURIComponent(item.claimLineId)}/evidence/${source}/${encodeURIComponent(id)}`} label={interpolate(previewCopy.evidenceFor, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1) })} loadingLabel={previewCopy.previewLoading} previewLabel={previewCopy.previewFile} unsupportedLabel={previewCopy.previewUnsupported} />)}</div>)}{item.qsEvidenceFileVersionIds.length === 0 ? <p className="text-muted-foreground">{copy.qsEvidenceRequired}</p> : null}<Button disabled={busy === item.claimLineId || item.contractorEvidenceFileVersionIds.length === 0 || item.qsEvidenceFileVersionIds.length === 0} onClick={() => void mutate(item.claimLineId, `/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes`, { claimId: item.claimId, claimLineId: item.claimLineId, expectedBusinessVersion: item.ipcBusinessVersion, evidenceFileVersionIds: item.contractorEvidenceFileVersionIds })}>{busy === item.claimLineId ? copy.working : copy.submit}</Button></CardContent></Card>)}
    {items.map((item) => <Card key={item.disputeId}><CardHeader><CardTitle className="text-base">{copy.dispute} <ShortRef id={item.disputeId} /></CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><p>{copy.original}: <bdi dir="ltr">{formatQuantity(item.originalClaimedQuantity, locale)}</bdi> · {copy.qs}: <bdi dir="ltr">{formatQuantity(item.qsQuantity, locale)}</bdi></p>{item.reDecision ? <><p>{copy.reSupported}: <bdi dir="ltr">{formatQuantity(item.reDecision.supportedQuantity, locale)}</bdi></p><p>{copy.reRationale}: <bdi dir="auto">{item.reDecision.rationale}</bdi></p>{!item.escalated && item.reDecision.supportedQuantity === item.qsQuantity ? <Button disabled={busy === item.disputeId} onClick={() => void mutate(item.disputeId, `/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/${encodeURIComponent(item.disputeId)}/escalate`, { expectedBusinessVersion: item.ipcBusinessVersion })}>{copy.escalate}</Button> : <p>{item.escalated ? copy.escalated : copy.reDecisionPending}</p>}</> : <p>{copy.reDecisionPending}</p>}</CardContent></Card>)}
    <PaymentMutationStatus message={message} locale={locale} />
  </section>;
}
