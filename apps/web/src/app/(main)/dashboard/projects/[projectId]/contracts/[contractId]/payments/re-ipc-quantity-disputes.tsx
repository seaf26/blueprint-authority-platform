"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { PaymentMutationStatus } from "./payment-mutation-status";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";

import { FileDropInput } from "@/components/file-drop-input";
type Item = { disputeId: string; claimId: string; claimLineId: string; ipcBusinessVersion: number; originalClaimedQuantity: string; qsQuantity: string; qsReductionReason: string; contractorEvidenceFileVersionIds: string[]; qsEvidenceFileVersionIds: string[] };
type Payload = { status: string; items?: Item[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;
function csrf() { return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? ""; }

export function ReIpcQuantityDisputes({ contractId, locale }: { contractId: string; locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].workspace.payments.reDisputes;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [payload, setPayload] = useState<Payload>({ status: "loading" });
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [rationales, setRationales] = useState<Record<string, string>>({});
  const [evidence, setEvidence] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const commands = useRef<Record<string, { fingerprint: string; commandId: string }>>({});
  const refresh = useCallback(async () => { try { const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/re-queue`, { cache: "no-store" }); const body = await response.json().catch(() => null) as Payload | null; if ([401, 403, 404].includes(response.status)) return setPayload({ status: "hidden" }); if (!response.ok || !Array.isArray(body?.items)) return setPayload({ status: "unavailable" }); setPayload(body); } catch { setPayload({ status: "unavailable" }); } }, [contractId]);
  useEffect(() => { void refresh(); }, [refresh]);
  async function upload(item: Item, file: File) {
    const commandId = crypto.randomUUID(); const form = new FormData(); form.append("file", file, file.name); setBusy(item.disputeId); setMessage("");
    try { const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/${encodeURIComponent(item.disputeId)}/re-evidence`, { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrf(), "Idempotency-Key": commandId }, body: form }); const body = await response.json().catch(() => null) as { status?: string; fileVersionId?: string } | null; if (response.status === 403 && body?.status === "subscription-required") { setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired); return; } if (!response.ok || !body?.fileVersionId || !UUID.test(body.fileVersionId)) { setMessage(copy.evidenceUnavailable); return; } setEvidence((current) => ({ ...current, [item.disputeId]: [...(current[item.disputeId] ?? []), body.fileVersionId!] })); setMessage(copy.evidenceUploaded); } catch { setMessage(copy.evidenceUnavailable); } finally { setBusy(null); }
  }
  async function review(item: Item) {
    const supportedQuantity = quantities[item.disputeId] ?? item.qsQuantity; const rationale = rationales[item.disputeId]?.trim() ?? ""; const evidenceFileVersionIds = evidence[item.disputeId] ?? [];
    if (!DECIMAL.test(supportedQuantity) || !rationale || evidenceFileVersionIds.length === 0) { setMessage(copy.fieldsRequired); return; }
    const fingerprint = JSON.stringify({ disputeId: item.disputeId, version: item.ipcBusinessVersion, supportedQuantity, rationale, evidenceFileVersionIds });
    const existing = commands.current[item.disputeId]; const commandId = existing?.fingerprint === fingerprint ? existing.commandId : crypto.randomUUID();
    commands.current[item.disputeId] = { fingerprint, commandId }; setBusy(item.disputeId); setMessage("");
    try { const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/${encodeURIComponent(item.disputeId)}/re-review`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId }, body: JSON.stringify({ expectedBusinessVersion: item.ipcBusinessVersion, supportedQuantity, rationale, evidenceFileVersionIds }) }); const body = await response.json().catch(() => null) as { status?: string } | null; if (response.status === 403 && body?.status === "subscription-required") setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired); else if ([401, 403, 404].includes(response.status)) { setPayload({ status: "hidden" }); setMessage(copy.inaccessible); } else if (response.status === 409) { delete commands.current[item.disputeId]; setMessage(copy.conflict); await refresh(); } else if (!response.ok) setMessage(copy.unconfirmed); else { delete commands.current[item.disputeId]; setMessage(copy.recorded); await refresh(); } } catch { setMessage(copy.unconfirmed); } finally { setBusy(null); }
  }
  if (payload.status === "hidden") return null;
  if (payload.status === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (payload.status === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  const items = payload.items ?? [];
  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="re-ipc-quantity-disputes-heading" className="flex flex-col gap-4"><div><h2 id="re-ipc-quantity-disputes-heading" className="text-xl font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></div>{items.length === 0 ? <Card><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card> : items.map((item) => <Card key={item.disputeId}><CardHeader><CardTitle className="text-base">{copy.dispute} <ShortRef id={item.disputeId} /></CardTitle><CardDescription>{copy.line} <ShortRef id={item.claimLineId} /> · {copy.original}: <bdi dir="ltr">{item.originalClaimedQuantity}</bdi> · {copy.qs}: <bdi dir="ltr">{item.qsQuantity}</bdi></CardDescription></CardHeader><CardContent className="space-y-3"><p className="text-sm">{copy.qsReason}: <bdi dir="auto">{item.qsReductionReason}</bdi></p><div className="space-y-2 text-sm">{([['contractor', copy.contractorEvidence, item.contractorEvidenceFileVersionIds], ['qs', copy.qsEvidence, item.qsEvidenceFileVersionIds]] as const).map(([source, label, ids]) => <div key={source}><p className="text-xs text-muted-foreground">{label}</p>{ids.map((id, index) => <SiteEvidencePreview key={id} closeLabel={previewCopy.closePreview} downloadLabel={previewCopy.openOrDownloadFile} failedLabel={previewCopy.previewFailed} href={`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/re/${encodeURIComponent(item.disputeId)}/evidence/${source}/${encodeURIComponent(id)}`} label={previewCopy.evidenceFor.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1))} loadingLabel={previewCopy.previewLoading} previewLabel={previewCopy.previewFile} unsupportedLabel={previewCopy.previewUnsupported} />)}</div>)}</div><div className="max-w-lg space-y-2"><Label htmlFor={`re-quantity-${item.disputeId}`}>{copy.supportedQuantity}</Label><Input id={`re-quantity-${item.disputeId}`} dir="ltr" value={quantities[item.disputeId] ?? item.qsQuantity} onChange={(event) => setQuantities((current) => ({ ...current, [item.disputeId]: event.target.value }))} /><Label htmlFor={`re-rationale-${item.disputeId}`}>{copy.rationale}</Label><Input id={`re-rationale-${item.disputeId}`} dir="auto" maxLength={4000} value={rationales[item.disputeId] ?? ""} onChange={(event) => setRationales((current) => ({ ...current, [item.disputeId]: event.target.value }))} /><Label htmlFor={`re-evidence-${item.disputeId}`}>{copy.evidence}</Label><FileDropInput id={`re-evidence-${item.disputeId}`} type="file" accept="application/pdf,image/*" disabled={busy === item.disputeId} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(item, file); event.currentTarget.value = ""; }} /><p className="text-xs text-muted-foreground">{copy.evidencePinned}: {(evidence[item.disputeId] ?? []).map((id) => <bdi key={id} dir="ltr" className="me-1">{id}</bdi>)}</p><Button disabled={busy === item.disputeId} onClick={() => void review(item)}>{busy === item.disputeId ? copy.working : copy.decide}</Button></div></CardContent></Card>)}<PaymentMutationStatus message={message} locale={locale} /></section>;
}
