"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { PaymentMutationStatus } from "./payment-mutation-status";

type Item = {
  disputeId: string;
  claimRef: { recordType: "ipc-version"; recordId: string; businessVersion: number };
  qsDecisionId: string;
  reCertificationId: string;
  ownerReason: string;
  ownerActorId: string;
  disputedAt: string;
  certifiedQuantity: string;
  reCertifiedAt: string;
};
type ResponseBody = { status: string; items?: Item[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function csrf() { return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? ""; }
export function ReIpcOwnerDisputeQueue({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.reOwnerDisputeQueue;
  const [state, setState] = useState<"loading" | "ready" | "denied" | "unavailable">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [expandedDisputes, setExpandedDisputes] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const commands = useRef<Record<string, { fingerprint: string; id: string }>>({});
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-owner-disputes/re-queue`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as ResponseBody | null;
      if ([401, 403, 404].includes(response.status)) return setState("denied");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      const nextItems = body.items;
      setItems(nextItems);
      setExpandedDisputes((current) => current === null
        ? Object.fromEntries(nextItems.map((item, index) => [item.disputeId, index === 0]))
        : Object.fromEntries(nextItems.map((item) => [item.disputeId, current[item.disputeId] ?? false])));
      setState("ready");
    } catch { setState("unavailable"); }
  }, [contractId]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function respond(item: Item) {
    const responseReason = responses[item.disputeId]?.trim() ?? "";
    if (responseReason.length < 5) { setMessage(copy.responseRequired); return; }
    const fingerprint = JSON.stringify({ disputeId: item.disputeId, version: item.claimRef.businessVersion, responseReason });
    const prior = commands.current[item.disputeId];
    const commandId = prior?.fingerprint === fingerprint ? prior.id : crypto.randomUUID();
    commands.current[item.disputeId] = { fingerprint, id: commandId };
    setBusy(item.disputeId); setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-owner-disputes/${encodeURIComponent(item.disputeId)}/re-review`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body: JSON.stringify({ commandId, expectedBusinessVersion: item.claimRef.businessVersion, expectedConcurrencyVersion: item.claimRef.businessVersion, responseReason }),
      });
      const body = await response.json().catch(() => null) as { status?: string } | null;
      if (response.status === 403 && body?.status === "subscription-required") setMessage(dashboardMessages[locale].workspace.payments.subscriptionRequired);
      else if ([401, 403, 404].includes(response.status)) setState("denied");
      else if (response.status === 409) { delete commands.current[item.disputeId]; setMessage(copy.conflict); await refresh(); }
      else if (!response.ok || !["reviewed", "replayed"].includes(body?.status ?? "")) setMessage(copy.unavailable);
      else { delete commands.current[item.disputeId]; clearDirty(item.disputeId); setItems((current) => current.filter((row) => row.disputeId !== item.disputeId)); setMessage(copy.recorded); await refresh(); }
    } catch { setMessage(copy.unavailable); }
    finally { setBusy(null); }
  }

  if (state === "denied") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.denied}</p>;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0) return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card>;
  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="re-ipc-owner-dispute-queue-heading" className="flex flex-col gap-4">
    <div><h2 id="re-ipc-owner-dispute-queue-heading" className="text-xl font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></div>
    {items.map((item, index) => <details
      key={item.disputeId}
      open={expandedDisputes?.[item.disputeId] ?? (expandedDisputes === null && index === 0)}
      onToggle={(event) => {
        const isOpen = event.currentTarget.open;
        setExpandedDisputes((current) => ({ ...(current ?? {}), [item.disputeId]: isOpen }));
      }}
      className="group overflow-hidden rounded-lg border bg-card shadow-sm"
    >
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-medium">{copy.claim} <bdi dir="ltr">{item.claimRef.recordId.slice(0, 8)}</bdi> · {copy.version} <bdi dir="ltr">{item.claimRef.businessVersion}</bdi></span>
          <span className="block text-sm text-muted-foreground">{copy.disputedAt} <time dateTime={item.disputedAt}>{formatProjectDateTime(item.disputedAt, locale, timeZone)}</time></span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
          {copy.reviewDispute}
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </span>
      </summary>
      <Card className="rounded-none border-0 border-t shadow-none">
      <CardContent className="space-y-3 text-sm">
        <p>{copy.ownerReason}: <bdi dir="auto">{item.ownerReason}</bdi></p>
        <p>{copy.certifiedQuantity}: <bdi dir="ltr">{item.certifiedQuantity}</bdi> · {copy.reCertifiedAt} <time dateTime={item.reCertifiedAt}>{formatProjectDateTime(item.reCertifiedAt, locale, timeZone)}</time></p>
        <div className="max-w-2xl space-y-2">
          <Label htmlFor={`re-owner-dispute-response-${item.disputeId}`}>{copy.response}</Label>
          <Textarea id={`re-owner-dispute-response-${item.disputeId}`} dir="auto" maxLength={4000} disabled={busy !== null} value={responses[item.disputeId] ?? ""} onChange={(event) => { markDirty(item.disputeId); setResponses((current) => ({ ...current, [item.disputeId]: event.target.value })); }} />
          <Button disabled={busy !== null} onClick={() => void respond(item)}>{busy === item.disputeId ? copy.submitting : copy.submit}</Button>
        </div>
      </CardContent>
      </Card>
    </details>)}
    {hasUnsavedChanges ? <p role="status" aria-live="polite" className="text-sm font-medium text-amber-700 dark:text-amber-300">{copy.unsavedChanges}</p> : null}
    <PaymentMutationStatus message={message} locale={locale} />
  </section>;
}
