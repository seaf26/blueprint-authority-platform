"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteInspectionQueueMessages } from "@/lib/dashboard-locale";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item = {
  id: string;
  activity: string;
  location_grid: string;
  inspection_type: string;
  submitted_at: string;
  due_at: string | null;
  work_item: { code: string; description: string; discipline: string };
};

export function SiteInspectionQueue({ locale }: { locale: DashboardLocale }) {
  const copy = siteInspectionQueueMessages[locale];
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const projectId = search.get("projectId");
  const [state, setState] = useState<"idle" | "loading" | "ready" | "unavailable" | "hidden">("idle");
  const [items, setItems] = useState<Item[]>([]);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimMessage, setClaimMessage] = useState("");
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
  const load = useCallback(async () => {
    if (!contractId || !UUID.test(contractId)) return;
    setState("loading");
    try {
      const response = await fetch(`/api/contracts/${contractId}/site-inspections`, { cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
      setState("ready");
    } catch {
      setState("unavailable");
    }
  }, [contractId]);
  useEffect(() => {
    void load();
  }, [load]);
  const claim = async (inspectionId: string) => {
    if (!contractId) return;
    setClaiming(inspectionId);
    setClaimMessage("");
    try {
      const response = await fetch(`/api/contracts/${contractId}/site-inspections/${inspectionId}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ commandId: crypto.randomUUID() }),
      });
      if (response.ok) {
        setClaimMessage(copy.claimSucceeded);
      } else if (response.status === 403) {
        setClaimMessage(copy.claimForbidden);
      } else if (response.status === 404 || response.status === 409) {
        setClaimMessage(copy.claimUnavailable);
      } else {
        setClaimMessage(copy.claimFailed);
      }
    } catch {
      setClaimMessage(copy.claimInterrupted);
    } finally {
      setClaiming(null);
      await load();
    }
  };
  if (!contractId || !UUID.test(contractId))
    return <Status locale={locale} title={copy.invalidScopeTitle} detail={copy.invalidScopeDetail} />;
  if (state === "hidden") return null;
  if (state === "loading" || state === "idle")
    return <Status locale={locale} title={copy.loadingTitle} detail={copy.loadingDetail} />;
  if (state === "unavailable")
    return <Status locale={locale} title={copy.unavailableTitle} detail={copy.unavailableDetail} />;
  if (!items.length)
    return <Status locale={locale} title={copy.emptyTitle} detail={claimMessage || copy.emptyDetail} />;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
        {claimMessage ? (
          <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
            {claimMessage}
          </p>
        ) : null}
      </div>
      {items.map((item) => (
        <Card key={item.id} id={`site-inspection-${item.id}`}>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>
                  <bdi dir="ltr">{item.work_item.code}</bdi>: {item.activity}
                </CardTitle>
                <CardDescription>
                  {item.work_item.description} · {item.location_grid} · {item.inspection_type}
                </CardDescription>
                <p className="text-muted-foreground text-sm">
                  {copy.submitted} {new Date(item.submitted_at).toLocaleString(locale)}
                </p>
                <p className="text-muted-foreground text-sm">
                  {item.due_at
                    ? `${copy.due} ${new Date(item.due_at).toLocaleString(locale)}`
                    : copy.deadlineNotConfigured}
                </p>
              </div>
              <Badge>{item.work_item.discipline}</Badge>
            </div>
            <Button disabled={claiming === item.id} onClick={() => void claim(item.id)}>
              {claiming === item.id ? copy.claiming : copy.claimInspection}
            </Button>
            {projectId && UUID.test(projectId) ? (
              <Button asChild variant="outline">
                <Link href={`/dashboard/site/inspections/${item.id}?contractId=${contractId}&projectId=${projectId}`}>
                  {copy.viewDetails}
                </Link>
              </Button>
            ) : null}
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
function Status({ detail, locale, title }: { detail: string; locale: DashboardLocale; title: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
