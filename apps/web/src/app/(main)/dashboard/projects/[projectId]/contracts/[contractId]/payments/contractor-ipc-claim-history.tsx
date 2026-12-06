"use client";

import { useCallback, useEffect, useState } from "react";

import { ReceiptText } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatQuantity } from "@/lib/i18n/quantity.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { ContractorIpcClaimHistoryItem } from "@/server/auth/dashboard-data.mjs";

type Response = { status: string; items?: ContractorIpcClaimHistoryItem[]; page?: number; pageSize?: number; hasNext?: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_HISTORY_PAGE = 1_000_000;
const MAX_AUTOMATIC_TARGET_SEARCH_PAGE = 20;

const STAGE_STATUS: Record<ContractorIpcClaimHistoryItem["stage"], StatusKey> = {
  submitted: "pending",
  "qs-certified": "in-review",
  "returned-to-qs": "at-risk",
  "re-certified": "in-review",
  "owner-instructed": "approved",
};

export function ContractorIpcClaimHistory({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.claimHistory;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<ContractorIpcClaimHistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [targetClaimId, setTargetClaimId] = useState<string | null>(null);

  const refresh = useCallback(async (requestedPage: number, alive?: () => boolean) => {
    setState("loading");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/contractor-history?page=${requestedPage}`,
        { cache: "no-store" },
      );
      const body = (await response.json().catch(() => null)) as Response | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items) || body.items.length > 50 || body.page !== requestedPage || body.pageSize !== 50 || typeof body.hasNext !== "boolean" || (body.hasNext && body.items.length !== 50) || (requestedPage === MAX_HISTORY_PAGE && body.hasNext)) return setState("unavailable");
      setItems(body.items);
      setHasNext(body.hasNext);
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, [contractId]);

  useEffect(() => {
    let alive = true;
    if (!UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(page, () => alive);
    const onClaimChange = () => {
      if (page === 1) void refresh(1, () => alive);
      else setPage(1);
    };
    window.addEventListener("payment-ipc-claim-history:refresh", onClaimChange);
    return () => {
      alive = false;
      window.removeEventListener("payment-ipc-claim-history:refresh", onClaimChange);
    };
  }, [contractId, page, refresh]);

  useEffect(() => {
    setTargetClaimId(window.location.hash.match(/^#ipc-claim-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1].toLowerCase() ?? null);
  }, []);

  useEffect(() => {
    if (!targetClaimId || state !== "ready" || document.getElementById(`ipc-claim-${targetClaimId}`)) return;
    if (!hasNext || page >= MAX_AUTOMATIC_TARGET_SEARCH_PAGE) return;

    setPage((current) => Math.min(MAX_AUTOMATIC_TARGET_SEARCH_PAGE, current + 1));
  }, [hasNext, page, state, targetClaimId]);

  const direction = locale === "ar" ? "rtl" : "ltr";
  const targetMissing = targetClaimId !== null && !items.some((item) => item.claimRef.recordId.toLowerCase() === targetClaimId)
    && (page >= MAX_AUTOMATIC_TARGET_SEARCH_PAGE || !hasNext);
  const targetNotice = !targetMissing ? null : hasNext ? copy.targetSearchLimitReached : copy.targetNotFound;
  // Sections this account cannot use stay out of the way.
  if (state === "hidden") return null;
  if (state === "loading") return <p lang={locale} dir={direction} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={direction} role="status">{copy.unavailable}</p>;
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3" lang={locale} dir={direction}>
        <EmptyState icon={ReceiptText} title={copy.empty} />
        {targetNotice ? <p className="text-muted-foreground text-sm" role="status">{targetNotice}</p> : null}
        <nav aria-label={copy.title} className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
            {copy.previous}
          </Button>
        </nav>
      </div>
    );
  }

  const formatDate = (value: string) => formatProjectDateTime(value, locale, timeZone);
  const stageCopy = (stage: ContractorIpcClaimHistoryItem["stage"]) => ({
    submitted: copy.submitted,
    "qs-certified": copy.qsCertified,
    "returned-to-qs": copy.returnedToQs,
    "re-certified": copy.reCertified,
    "owner-instructed": copy.ownerInstructed,
  })[stage];

  return (
    <section lang={locale} dir={direction} aria-labelledby="contractor-ipc-claim-history-title" className="flex flex-col gap-4">
      <div>
        <h2 id="contractor-ipc-claim-history-title" className="text-xl font-semibold tracking-tight">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      <p className="text-muted-foreground text-xs">{copy.latest} · {copy.page.replace("{page}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(page))}</p>
      {targetNotice ? <p className="text-muted-foreground text-sm" role="status">{targetNotice}</p> : null}
      {items.map((item) => (
        <Card id={`ipc-claim-${item.claimRef.recordId}`} key={item.claimRef.recordId} tabIndex={-1} className="scroll-mt-6 focus:outline-none focus:ring-2 focus:ring-ring">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-3 text-base">
              <span>{copy.claim} <ShortRef id={item.claimRef.recordId} /></span>
              <StatusBadge locale={locale} status={STAGE_STATUS[item.stage]}>{stageCopy(item.stage)}</StatusBadge>
            </CardTitle>
            <CardDescription>
              {copy.contractVersion} <bdi dir="ltr">{item.contractBusinessVersion}</bdi> · {copy.submittedQuantity} <bdi dir="auto">{formatQuantity(item.submittedQuantity, locale)}</bdi>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{copy.submitted}: <time dateTime={item.submittedAt}>{formatDate(item.submittedAt)}</time></p>
            {item.qsDecision ? (
              <div className="space-y-2">
                <p>{copy.qsCertified}: <time dateTime={item.qsDecision.decidedAt}>{formatDate(item.qsDecision.decidedAt)}</time> · {copy.certifiedQuantity} <bdi dir="ltr">{formatQuantity(item.qsDecision.certifiedQuantity, locale)}</bdi></p>
                {item.qsDecision.lines.length > 0 ? (
                  <div className="rounded-md border p-3">
                    <h3 className="mb-2 font-medium">{copy.lineDecisions}</h3>
                    <ul className="space-y-3">
                      {item.qsDecision.lines.map((line) => (
                        <li key={line.claimLineId} className="border-t pt-2 first:border-0 first:pt-0">
                          <p>{copy.claimedLineQuantity}: <bdi dir="ltr">{formatQuantity(line.claimedQuantity, locale)} {line.unit}</bdi> · {copy.certifiedLineQuantity}: <bdi dir="ltr">{formatQuantity(line.certifiedQuantity, locale)} {line.unit}</bdi></p>
                          {line.measuredQuantity !== null ? <p>{copy.measuredLineQuantity}: <bdi dir="ltr">{formatQuantity(line.measuredQuantity, locale)} {line.unit}</bdi></p> : null}
                          {line.reductionReason ? <p className="text-muted-foreground whitespace-pre-wrap" dir="auto">{copy.reductionReason}: {line.reductionReason}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
            {item.reCertification ? <p>{copy.reCertified}: <time dateTime={item.reCertification.certifiedAt}>{formatDate(item.reCertification.certifiedAt)}</time></p> : null}
            {item.reReturn ? <div className="rounded-md border border-warning/30 bg-warning-bg p-3">
              <p>{copy.returnedToQs}: <time dateTime={item.reReturn.returnedAt}>{formatDate(item.reReturn.returnedAt)}</time></p>
              <p dir="auto" className="mt-1 whitespace-pre-wrap">{item.reReturn.comments}</p>
            </div> : null}
            {item.revisionOf ? <p>{copy.revisionOf}: <ShortRef id={item.revisionOf.recordId} /> · {copy.version} <bdi dir="ltr">{item.revisionOf.businessVersion}</bdi></p> : null}
            {item.supersededBy ? <p>{copy.correctedBy}: <ShortRef id={item.supersededBy.recordId} /> · {copy.version} <bdi dir="ltr">{item.supersededBy.businessVersion}</bdi></p> : null}
            {item.stage === "returned-to-qs" && !item.supersededBy ? <Button type="button" variant="outline" onClick={() => window.dispatchEvent(new CustomEvent("payment-ipc-claim-revision:select", { detail: { claimId: item.claimRef.recordId, businessVersion: item.claimRef.businessVersion } }))}>{copy.prepareCorrection}</Button> : null}
            {item.ownerInstruction ? <p>{copy.ownerInstructed}: <time dateTime={item.ownerInstruction.issuedAt}>{formatDate(item.ownerInstruction.issuedAt)}</time></p> : null}
          </CardContent>
        </Card>
      ))}
      <nav aria-label={copy.title} className="flex items-center gap-2">
        <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
          {copy.previous}
        </Button>
        <Button type="button" variant="outline" disabled={!hasNext || page >= MAX_HISTORY_PAGE} onClick={() => setPage((current) => Math.min(MAX_HISTORY_PAGE, current + 1))}>
          {copy.next}
        </Button>
      </nav>
    </section>
  );
}
