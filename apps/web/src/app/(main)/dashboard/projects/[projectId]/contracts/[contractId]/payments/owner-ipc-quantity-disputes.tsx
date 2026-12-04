"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { canonicalQuantity, formatQuantity, trimQuantity } from "@/lib/i18n/quantity.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { PaymentMutationStatus } from "./payment-mutation-status";
import { SiteEvidencePreview } from "@/app/(main)/dashboard/site/site-evidence-preview";

type Decision = { supportedQuantity: string; rationale: string; actorId: string; recordedAt: string };
type Item = { disputeId: string; claimRef: { recordId: string; businessVersion: number }; claimLineId: string; originalClaimedQuantity: string; qsQuantity: string; qsReductionReason: string; contractorEvidenceFileVersionIds: string[]; qsEvidenceFileVersionIds: string[]; contractorActorId: string; submittedAt: string; qsActorId: string; qsDecidedAt: string; reDecision: Decision; reEvidenceFileVersionIds: string[]; escalatedBy: string; escalatedAt: string; status: string; canResolve: boolean; ownerDecision: Decision | null };
type ResponseBody = { status: string; items?: Item[] };
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;
function csrf() { return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? ""; }
export function OwnerIpcQuantityDisputes({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.ownerDisputes;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [rationales, setRationales] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const commands = useRef<Record<string, { fingerprint: string; id: string }>>({});
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as ResponseBody | null;
      if ([401, 403, 404].includes(response.status)) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
      setState("ready");
    } catch { setState("unavailable"); }
  }, [contractId]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function resolve(item: Item) {
    const supportedQuantity = canonicalQuantity(quantities[item.disputeId] ?? item.reDecision.supportedQuantity);
    const rationale = rationales[item.disputeId]?.trim() ?? "";
    if (!DECIMAL.test(supportedQuantity) || !rationale) { setMessage(copy.fieldsRequired); return; }
    const fingerprint = JSON.stringify({ disputeId: item.disputeId, version: item.claimRef.businessVersion, supportedQuantity, rationale });
    const prior = commands.current[item.disputeId];
    const commandId = prior?.fingerprint === fingerprint ? prior.id : crypto.randomUUID();
    commands.current[item.disputeId] = { fingerprint, id: commandId };
    setBusy(item.disputeId); setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/${encodeURIComponent(item.disputeId)}/resolve`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body: JSON.stringify({ expectedBusinessVersion: item.claimRef.businessVersion, supportedQuantity, rationale }),
      });
      const body = await response.json().catch(() => null) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      else if (response.status === 401 || response.status === 403 || response.status === 404) { setItems((current) => current.map((candidate) => candidate.disputeId === item.disputeId ? { ...candidate, canResolve: false } : candidate)); setMessage(copy.denied); }
      else if (response.status === 409) { delete commands.current[item.disputeId]; setMessage(copy.conflict); await refresh(); }
      else if (!response.ok) setMessage(copy.unavailable);
      else { delete commands.current[item.disputeId]; setMessage(copy.recorded); await refresh(); }
    } catch { setMessage(copy.pending); }
    finally { setBusy(null); }
  }

  if (state === "hidden") return null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="owner-ipc-quantity-disputes-heading" className="flex flex-col gap-4">
      <div><h2 id="owner-ipc-quantity-disputes-heading" className="text-xl font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></div>
      {items.length === 0 ? <Card><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card> : items.map((item) => (
        <Card key={item.disputeId}>
          <CardHeader>
            <CardTitle className="text-base">{copy.claim} <bdi dir="ltr">{item.claimRef.recordId.slice(0, 8)}</bdi> · {copy.version} <bdi dir="ltr">{item.claimRef.businessVersion}</bdi></CardTitle>
            <CardDescription>{copy.line} <bdi dir="ltr">{item.claimLineId.slice(0, 8)}</bdi> · {copy.disputeId} <bdi dir="ltr">{item.disputeId.slice(0, 8)}</bdi></CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{copy.contractorQuantity}: <bdi dir="ltr">{formatQuantity(item.originalClaimedQuantity, locale)}</bdi> · {copy.qsQuantity}: <bdi dir="ltr">{formatQuantity(item.qsQuantity, locale)}</bdi></p>
            <p>{copy.qsReason}: <bdi dir="auto">{item.qsReductionReason}</bdi></p>
            {([['contractor', copy.contractorEvidence, item.contractorEvidenceFileVersionIds], ['qs', copy.qsEvidence, item.qsEvidenceFileVersionIds], ['re', copy.reEvidence, item.reEvidenceFileVersionIds]] as const).map(([source, label, ids]) => <div key={source} className="space-y-1"><p className="text-xs text-muted-foreground">{label}</p>{ids.map((id, index) => <SiteEvidencePreview key={id} closeLabel={previewCopy.closePreview} downloadLabel={previewCopy.openOrDownloadFile} failedLabel={previewCopy.previewFailed} href={`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-quantity-disputes/owner/${encodeURIComponent(item.disputeId)}/evidence/${source}/${encodeURIComponent(id)}`} label={previewCopy.evidenceFor.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(index + 1))} loadingLabel={previewCopy.previewLoading} previewLabel={previewCopy.previewFile} unsupportedLabel={previewCopy.previewUnsupported} />)}</div>)}
            <p>{copy.contractorActor}: <bdi dir="ltr">{item.contractorActorId}</bdi> · {copy.submittedAt}: <time dateTime={item.submittedAt}>{formatProjectDateTime(item.submittedAt, locale, timeZone)}</time></p>
            <p>{copy.qsActor}: <bdi dir="ltr">{item.qsActorId}</bdi> · {copy.qsDecidedAt}: <time dateTime={item.qsDecidedAt}>{formatProjectDateTime(item.qsDecidedAt, locale, timeZone)}</time></p>
            <p>{copy.reDecision}: <bdi dir="ltr">{formatQuantity(item.reDecision.supportedQuantity, locale)}</bdi> · {copy.reActor}: <bdi dir="ltr">{item.reDecision.actorId}</bdi> · <time dateTime={item.reDecision.recordedAt}>{formatProjectDateTime(item.reDecision.recordedAt, locale, timeZone)}</time></p>
            <p>{copy.reRationale}: <bdi dir="auto">{item.reDecision.rationale}</bdi></p>
            <p>{copy.escalatedBy}: <bdi dir="ltr">{item.escalatedBy}</bdi> · <time dateTime={item.escalatedAt}>{formatProjectDateTime(item.escalatedAt, locale, timeZone)}</time></p>
            {item.ownerDecision ? <><p className="font-medium">{copy.ownerResolvedUnaccepted}</p><p>{copy.ownerQuantity}: <bdi dir="ltr">{formatQuantity(item.ownerDecision.supportedQuantity, locale)}</bdi> · {copy.ownerActor}: <bdi dir="ltr">{item.ownerDecision.actorId}</bdi> · <time dateTime={item.ownerDecision.recordedAt}>{formatProjectDateTime(item.ownerDecision.recordedAt, locale, timeZone)}</time></p><p>{copy.ownerRationale}: <bdi dir="auto">{item.ownerDecision.rationale}</bdi></p></> : <p className="font-medium">{copy.unresolved}</p>}
            {!item.ownerDecision && item.canResolve ? <div className="max-w-lg space-y-2 pt-2">
              <Label htmlFor={`owner-quantity-${item.disputeId}`}>{copy.ownerQuantity}</Label>
              <Input id={`owner-quantity-${item.disputeId}`} dir="ltr" inputMode="decimal" value={quantities[item.disputeId] ?? trimQuantity(item.reDecision.supportedQuantity)} onChange={(event) => setQuantities((current) => ({ ...current, [item.disputeId]: event.target.value }))} />
              <Label htmlFor={`owner-rationale-${item.disputeId}`}>{copy.ownerRationale}</Label>
              <Input id={`owner-rationale-${item.disputeId}`} dir="auto" maxLength={4000} value={rationales[item.disputeId] ?? ""} onChange={(event) => setRationales((current) => ({ ...current, [item.disputeId]: event.target.value }))} />
              <Button disabled={busy === item.disputeId} onClick={() => void resolve(item)}>{busy === item.disputeId ? copy.working : copy.resolve}</Button>
            </div> : null}
            {!item.ownerDecision && !item.canResolve ? <p className="text-muted-foreground">{copy.resolutionGate}</p> : null}
          </CardContent>
        </Card>
      ))}
      <PaymentMutationStatus message={message} locale={locale} />
    </section>
  );
}
