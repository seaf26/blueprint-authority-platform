"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShortRef } from "@/components/short-ref";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

type Item = {
  disputeId: string;
  claimRef: { recordType: "ipc-version"; recordId: string; businessVersion: number };
  qsDecisionId: string;
  reCertificationId: string;
  ownerReason: string;
  ownerActorId: string;
  disputedAt: string;
  reResponse: { reason: string; actorId: string; respondedAt: string } | null;
};
type Response = { status: string; items?: Item[] };

export function OwnerIpcDisputeHistory({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].workspace.payments.ownerDisputeHistory;
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-owner-disputes`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as Response | null;
      if ([401, 403, 404].includes(response.status)) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items); setState("ready");
    } catch { setState("unavailable"); }
  }, [contractId]);
  useEffect(() => {
    void refresh();
    window.addEventListener("payment-ipc-owner-dispute:refresh", refresh);
    return () => window.removeEventListener("payment-ipc-owner-dispute:refresh", refresh);
  }, [refresh]);
  // Sections this account cannot use stay out of the way.
  if (state === "hidden") return null;
  if (state === "loading") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.loading}</p>;
  if (state === "unavailable") return <p lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} role="status">{copy.unavailable}</p>;
  return <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby="owner-ipc-dispute-history-heading" className="flex flex-col gap-4">
    <div><h2 id="owner-ipc-dispute-history-heading" className="text-xl font-semibold">{copy.title}</h2><p className="text-sm text-muted-foreground">{copy.description}</p></div>
    {items.length === 0 ? <EmptyState title={copy.empty} /> : items.map((item) => <Card id={`ipc-owner-dispute-${item.disputeId}`} key={item.disputeId} tabIndex={-1} className="scroll-mt-6 focus:outline-none focus:ring-2 focus:ring-ring">
      <CardHeader>
        <CardTitle className="text-base">{copy.claim} <ShortRef id={item.claimRef.recordId} /> · {copy.version} <bdi dir="ltr">{item.claimRef.businessVersion}</bdi></CardTitle>
        <CardDescription>{copy.disputed} <time dateTime={item.disputedAt}>{formatProjectDateTime(item.disputedAt, locale, timeZone)}</time></CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>{copy.reason}: <bdi dir="auto">{item.ownerReason}</bdi></p>
        {item.reResponse ? <><p className="font-medium">{copy.responded}</p><p>{copy.response}: <bdi dir="auto">{item.reResponse.reason}</bdi></p><p><time dateTime={item.reResponse.respondedAt}>{formatProjectDateTime(item.reResponse.respondedAt, locale, timeZone)}</time></p></> : <p className="font-medium">{copy.awaitingResponse}</p>}
      </CardContent>
    </Card>)}
  </section>;
}
