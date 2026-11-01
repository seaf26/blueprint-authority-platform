"use client";

import { useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item = {
  drawingRef: { recordId: string; businessVersion: number };
  reviewRef: { recordId: string; businessVersion: 1 };
  decision: "rejected" | "revise-and-resubmit";
  reason: string;
  discipline: string;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
  decidedAt: string;
};

export function SiteContractorDrawingHistory({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteDrawingHistory;
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    let active = true;
    setItems([]);
    setState("loading");
    if (!contractId || !UUID.test(contractId)) {
      setState("inaccessible");
      return;
    }
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawing-history`, {
      cache: "no-store",
    })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (!active) return;
        if (response.status === 401 || response.status === 403 || response.status === 404)
          return setState("inaccessible");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
        setState("ready");
      })
      .catch(() => active && setState("unavailable"));
    return () => {
      active = false;
    };
  }, [contractId]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {state === "loading" ? <p>{copy.loading}</p> : null}
        {state === "inaccessible" ? <p>{copy.inaccessible}</p> : null}
        {state === "unavailable" ? <p>{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p>{copy.empty}</p> : null}
        {state === "ready"
          ? items.map((item) => (
              <article className="rounded-md border p-3" key={item.reviewRef.recordId}>
                <p className="font-medium">
                  {item.drawingNumber} · {item.title}
                </p>
                <p className="text-muted-foreground text-sm">
                  {copy.decisions[item.decision]} · {item.discipline} ·{" "}
                  {interpolate(copy.revision, { revision: item.seriesRevision })}
                </p>
                <p className="text-sm">{item.reason}</p>
                <p className="text-muted-foreground text-sm">
                  {interpolate(copy.decided, {
                    date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
                      new Date(item.decidedAt),
                    ),
                  })}
                </p>
              </article>
            ))
          : null}
      </CardContent>
    </Card>
  );
}
