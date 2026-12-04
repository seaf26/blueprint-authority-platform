"use client";

import { useCallback, useEffect, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { PaymentIpcQsDecisionHistoryItem } from "@/server/auth/dashboard-data.mjs";

type HistoryResponse = { status: string; items?: PaymentIpcQsDecisionHistoryItem[]; page?: number; pageSize?: number; hasNext?: boolean; hasPrevious?: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HISTORY_PAGE = 1_000_000;

export function QsIpcDecisionHistory({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.qsHistory;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PaymentIpcQsDecisionHistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);

  const refresh = useCallback(
    async (alive?: () => boolean) => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/qs-history?page=${page}`, { cache: "no-store" });
        const body = (await response.json().catch(() => null)) as HistoryResponse | null;
        if (alive && !alive()) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items) || body.items.length > 100 || body.page !== page || body.pageSize !== 100 || typeof body.hasNext !== "boolean") return setState("unavailable");
        setItems(body.items);
        setHasNext(body.hasNext);
        setState("ready");
      } catch {
        if (!alive || alive()) setState("unavailable");
      }
    },
    [contractId, page],
  );

  useEffect(() => {
    let alive = true;
    if (!UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(() => alive);
    // A QS decision recorded in the queue on this page shows up here without a reload.
    const onDecision = () => { void refresh(() => alive); };
    window.addEventListener("payment-ipc-qs-history:refresh", onDecision);
    return () => {
      alive = false;
      window.removeEventListener("payment-ipc-qs-history:refresh", onDecision);
    };
  }, [contractId, refresh]);

  if (state === "hidden") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.inaccessible}</p>;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  if (items.length === 0 && page === 1)
    return (
      <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <CardContent className="pt-6 text-sm">{copy.empty}</CardContent>
      </Card>
    );

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="qs-decision-history-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="qs-decision-history-heading" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      {items.map((item) => (
        <Card id={`ipc-claim-${item.claimRef.recordId}`} key={item.decisionRef.recordId} tabIndex={-1} className="scroll-mt-6 focus:outline-none focus:ring-2 focus:ring-ring">
          <CardHeader>
            <CardTitle className="text-base">
              {copy.decision} <bdi dir="ltr">{item.decisionRef.recordId}</bdi> · {copy.claim} <bdi dir="ltr">{item.claimRef.recordId}</bdi> · {copy.version} <bdi dir="ltr">{item.claimRef.businessVersion}</bdi>
            </CardTitle>
            <CardDescription>
              {copy.recorded} <time dateTime={item.recordedAt} dir="auto">{formatProjectDateTime(item.recordedAt, locale, timeZone)}</time>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{copy.status}: {copy.qsCertified} · {copy.certifiedQuantity}: <bdi dir="ltr">{formatQuantity(item.certifiedQuantity, locale)}</bdi></p>
            {item.reductionReason !== null && <p>{copy.reductionReason}: <bdi dir="auto">{item.reductionReason}</bdi></p>}
            <p>{copy.contractVersion}: <bdi dir="ltr">{item.contractRef.businessVersion}</bdi> · {copy.claimRecordVersion}: <bdi dir="ltr">{item.claimBusinessVersion}</bdi> · {copy.project}: <bdi dir="ltr">{item.projectId}</bdi></p>
            <ul className="space-y-2 border-t pt-2">
              {item.lines.map((line) => (
                <li key={line.claimLineId} className="space-y-1">
                  <p>{copy.claimLine}: <bdi dir="ltr">{line.claimLineId}</bdi> · {copy.workItem}: <bdi dir="ltr">{line.workItemId}</bdi></p>
                  <p>{copy.acceptedSource}: <bdi dir="ltr">{line.acceptedQuantityRef.recordId}</bdi> v<bdi dir="ltr">{line.acceptedQuantityRef.businessVersion}</bdi> · {copy.submitted}: <bdi dir="ltr">{formatQuantity(line.submittedQuantity, locale)} {line.unit}</bdi> · {copy.accepted}: <bdi dir="ltr">{formatQuantity(line.acceptedQuantity, locale)} {line.unit}</bdi></p>
                  {line.measuredQuantity !== null ? <p>{copy.measuredQuantity}: <bdi dir="ltr">{formatQuantity(line.measuredQuantity, locale)} {line.unit}</bdi></p> : null}
                  <p>{copy.lineCertifiedQuantity}: {line.certifiedQuantity === null ? copy.lineDecisionUnavailable : <bdi dir="ltr">{formatQuantity(line.certifiedQuantity, locale)} {line.unit}</bdi>}</p>
                  {line.reductionReason !== null ? <p>{copy.lineReductionReason}: <bdi dir="auto">{line.reductionReason}</bdi></p> : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
      <nav aria-label={copy.pagination} className="flex items-center justify-between gap-3">
        <Button type="button" variant="outline" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>{copy.previous}</Button>
        <span aria-live="polite" className="text-sm text-muted-foreground">{copy.page} <bdi dir="ltr">{page}</bdi></span>
        <Button type="button" variant="outline" onClick={() => setPage((current) => Math.min(MAX_HISTORY_PAGE, current + 1))} disabled={!hasNext || page >= MAX_HISTORY_PAGE}>{copy.next}</Button>
      </nav>
    </section>
  );
}
