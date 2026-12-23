"use client";

import { useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type EscalationEntry = {
  reviewRef: { recordId: string };
  decision: "rejected" | "revise-and-resubmit";
  reason: string;
  discipline: string;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
  rejectionNumber: number;
  decidedAt: string;
};

type Escalation = EscalationEntry & {
  history: EscalationEntry[];
};

type ResponseBody = { status: string; items?: Escalation[] };

export function SiteContractorDrawingEscalations({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteDrawingEscalations;
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [items, setItems] = useState<Escalation[]>([]);

  useEffect(() => {
    let active = true;
    setState("loading");
    setItems([]);
    if (!contractId || !UUID.test(contractId)) {
      setState("inaccessible");
      return;
    }
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawing-escalations`, { cache: "no-store" })
      .then(async (response) => ({ response, body: (await response.json().catch(() => null)) as ResponseBody | null }))
      .then(({ response, body }) => {
        if (!active) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("inaccessible");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
        setState("ready");
      })
      .catch(() => active && setState("unavailable"));
    return () => {
      active = false;
    };
  }, [contractId]);

  // Owner decision 9 Dec 2026 (hide unusable): a part this account cannot use is left out, not shown as a refusal.
  if (state === "inaccessible") return null;
  return (
    <Card id="site-drawing-escalations" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "loading" ? <p role="status">{copy.loading}</p> : null}
        {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p>{copy.empty}</p> : null}
        {state === "ready"
          ? items.map((item) => (
              <article className="rounded-lg border p-4" key={item.reviewRef.recordId}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="font-semibold">
                    <bdi dir="auto">{item.drawingNumber}</bdi> · {item.title}
                  </h3>
                  <p className="text-muted-foreground text-sm">
                    {interpolate(copy.rejectionNumber, { number: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.rejectionNumber) })}
                  </p>
                </div>
                <p className="text-muted-foreground text-sm">
                  {item.discipline} · {interpolate(copy.revision, { number: item.seriesRevision })} · {formatProjectDateTime(item.decidedAt, locale, timeZone)}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm" dir="auto">{item.reason}</p>
                <details className="mt-3 border-t pt-2">
                  <summary className="cursor-pointer text-sm font-medium">{copy.fullHistory}</summary>
                  <ol className="mt-2 flex list-decimal flex-col gap-3 ps-5">
                    {item.history.map((entry) => (
                      <li key={entry.reviewRef.recordId}>
                        <p className="font-medium">{interpolate(copy.rejectionNumber, { number: entry.rejectionNumber })} · {copy.decisions[entry.decision]}</p>
                        <p className="text-muted-foreground text-sm">
                          {interpolate(copy.revision, { number: entry.seriesRevision })} · {formatProjectDateTime(entry.decidedAt, locale, timeZone)}
                        </p>
                        <p className="whitespace-pre-wrap text-sm" dir="auto">{entry.reason}</p>
                      </li>
                    ))}
                  </ol>
                </details>
              </article>
            ))
          : null}
      </CardContent>
    </Card>
  );
}
