"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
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
type ResponseBody = { status: string; items?: Item[]; nextCursor?: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function csrf() { return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? ""; }

async function readDisputePage(contractId: string, cursor: string | null) {
  try {
    const query = cursor ? `?${new URLSearchParams({ cursor })}` : "";
    const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-owner-disputes/re-queue${query}`, { cache: "no-store" });
    const body = await response.json().catch(() => null) as ResponseBody | null;
    if ([401, 403, 404].includes(response.status)) return { status: "denied" as const };
    if (!response.ok || !body || !Array.isArray(body.items) || (body.nextCursor !== null && typeof body.nextCursor !== "string")) {
      return { status: "unavailable" as const };
    }
    return { status: "ready" as const, items: body.items, nextCursor: body.nextCursor ?? null };
  } catch {
    return { status: "unavailable" as const };
  }
}

export function ReIpcOwnerDisputeQueue({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.reOwnerDisputeQueue;
  const [state, setState] = useState<"loading" | "ready" | "denied" | "unavailable">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadedPageCount, setLoadedPageCount] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [expandedDisputes, setExpandedDisputes] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const commands = useRef<Record<string, { fingerprint: string; id: string }>>({});
  const queueActionLock = useRef<"load-more" | "response" | null>(null);
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const refresh = useCallback(async () => {
    const page = await readDisputePage(contractId, null);
    if (page.status !== "ready") return setState(page.status);
    const nextItems = page.items;
    setItems(nextItems);
    setNextCursor(page.nextCursor);
    setLoadedPageCount(1);
    setLoadMoreError(false);
    setExpandedDisputes((current) => current === null
      ? Object.fromEntries(nextItems.map((item, index) => [item.disputeId, index === 0]))
      : Object.fromEntries(nextItems.map((item) => [item.disputeId, current[item.disputeId] ?? false])));
    setState("ready");
  }, [contractId]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function refreshLoadedPages() {
    let cursor: string | null = null;
    let loadedPages = 0;
    const refreshedItems: Item[] = [];
    const seen = new Set<string>();
    while (loadedPages < loadedPageCount) {
      const page = await readDisputePage(contractId, cursor);
      if (page.status !== "ready") {
        if (page.status === "denied") setState("denied");
        else setMessage(copy.unavailable);
        return;
      }
      for (const item of page.items) {
        if (!seen.has(item.disputeId)) {
          seen.add(item.disputeId);
          refreshedItems.push(item);
        }
      }
      loadedPages += 1;
      cursor = page.nextCursor;
      if (cursor === null) break;
    }
    setItems(refreshedItems);
    setNextCursor(cursor);
    setLoadedPageCount(Math.max(1, loadedPages));
    setExpandedDisputes((current) => current === null
      ? Object.fromEntries(refreshedItems.map((item, index) => [item.disputeId, index === 0]))
      : Object.fromEntries(refreshedItems.map((item) => [item.disputeId, current[item.disputeId] ?? false])));
    setState("ready");
  }

  async function loadMore() {
    if (!nextCursor || loadingMore || queueActionLock.current !== null) return;
    queueActionLock.current = "load-more";
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const page = await readDisputePage(contractId, nextCursor);
      if (page.status === "denied") { setState("denied"); return; }
      if (page.status !== "ready") { setLoadMoreError(true); return; }
      setItems((current) => {
        const seen = new Set(current.map((item) => item.disputeId));
        return [...current, ...page.items.filter((item) => !seen.has(item.disputeId))];
      });
      setNextCursor(page.nextCursor);
      setLoadedPageCount((count) => count + 1);
    } catch {
      setLoadMoreError(true);
    } finally {
      setLoadingMore(false);
      queueActionLock.current = null;
    }
  }

  async function respond(item: Item) {
    if (queueActionLock.current !== null) return;
    const responseReason = responses[item.disputeId]?.trim() ?? "";
    if (responseReason.length < 5) { setMessage(copy.responseRequired); return; }
    queueActionLock.current = "response";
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
      else if ([401, 403, 404].includes(response.status)) {
        setState("denied");
        setMessage(copy.denied);
      }
      else if (response.status === 409) { delete commands.current[item.disputeId]; setMessage(copy.conflict); await refreshLoadedPages(); }
      else if (!response.ok || !["reviewed", "replayed"].includes(body?.status ?? "")) setMessage(copy.unavailable);
      else {
        delete commands.current[item.disputeId];
        clearDirty(item.disputeId);
        setItems((current) => current.filter((row) => row.disputeId !== item.disputeId));
        setResponses((current) => { const next = { ...current }; delete next[item.disputeId]; return next; });
        setExpandedDisputes((current) => { if (current === null) return null; const next = { ...current }; delete next[item.disputeId]; return next; });
        setMessage(copy.recorded);
      }
    } catch { setMessage(copy.unavailable); }
    finally { setBusy(null); queueActionLock.current = null; }
  }

  // Hidden for accounts that cannot use this queue; an access change during a response is still explained.
  if (state === "denied") return message ? <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{message}</p> : null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0 && nextCursor === null) return <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}><CardContent className="pt-6 text-sm">{copy.empty}</CardContent></Card>;
  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="re-ipc-owner-dispute-queue-heading" className="flex flex-col gap-4">
    <div><h2 id="re-ipc-owner-dispute-queue-heading" className="text-xl font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></div>
    {items.length === 0 ? <p className="text-sm text-muted-foreground">{copy.empty}</p> : null}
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
          <span className="block font-medium">{copy.claim} <ShortRef id={item.claimRef.recordId} /> · {copy.version} <bdi dir="ltr">{item.claimRef.businessVersion}</bdi></span>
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
        <p>{copy.certifiedQuantity}: <bdi dir="ltr">{formatQuantity(item.certifiedQuantity, locale)}</bdi> · {copy.reCertifiedAt} <time dateTime={item.reCertifiedAt}>{formatProjectDateTime(item.reCertifiedAt, locale, timeZone)}</time></p>
        <div className="max-w-2xl space-y-2">
          <Label htmlFor={`re-owner-dispute-response-${item.disputeId}`}>{copy.response}</Label>
          <Textarea id={`re-owner-dispute-response-${item.disputeId}`} dir="auto" maxLength={4000} disabled={busy !== null || loadingMore} value={responses[item.disputeId] ?? ""} onChange={(event) => { markDirty(item.disputeId); setResponses((current) => ({ ...current, [item.disputeId]: event.target.value })); }} />
          <Button disabled={busy !== null || loadingMore} onClick={() => void respond(item)}>{busy === item.disputeId ? copy.submitting : copy.submit}</Button>
        </div>
      </CardContent>
      </Card>
    </details>)}
    {nextCursor ? (
      <div className="flex flex-col items-start gap-2">
        <Button disabled={loadingMore || busy !== null} onClick={() => void loadMore()} variant="outline">
          {loadingMore ? copy.loadingMore : copy.loadMore}
        </Button>
        {loadMoreError ? <p className="text-destructive text-sm" role="alert">{copy.loadMoreFailed}</p> : null}
      </div>
    ) : null}
    {hasUnsavedChanges ? <p role="status" aria-live="polite" className="text-sm font-medium text-amber-700 dark:text-amber-300">{copy.unsavedChanges}</p> : null}
    <PaymentMutationStatus message={message} locale={locale} />
  </section>;
}
