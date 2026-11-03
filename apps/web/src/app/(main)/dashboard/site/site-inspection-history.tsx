"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Inspection = {
  ref: { recordId: string; businessVersion: number };
  activity: string;
  locationGrid: string;
  discipline: string;
  state: string;
  submittedAt: string;
  dueAt: string | null;
};

export function SiteInspectionHistory({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const projectId = search.get("projectId");
  const copy = dashboardMessages[locale].siteInspectionHistory;
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [items, setItems] = useState<Inspection[]>([]);
  const load = useCallback(async () => {
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    setState("loading");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-my-inspection-requests`, {
        cache: "no-store",
      });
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3 px-6 pb-6">
        {state === "loading" ? <p role="status">{copy.loading}</p> : null}
        {state === "hidden" ? <p role="status">{copy.inaccessible}</p> : null}
        {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p role="status">{copy.empty}</p> : null}
        {state === "ready"
          ? items.map((item) => (
              <article className="rounded-md border p-3" key={item.ref.recordId}>
                <p className="font-medium">{item.activity}</p>
                <p className="text-muted-foreground text-sm">
                  {item.state} · {item.discipline} · {item.locationGrid}
                </p>
                <p className="text-muted-foreground text-sm">
                  {copy.submitted}{" "}
                  {new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(item.submittedAt))}
                </p>
                <p className="text-muted-foreground text-sm">
                  {item.dueAt
                    ? `${copy.due} ${new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.dueAt))}`
                    : copy.noDeadline}
                </p>
                {projectId ? (
                  <Link
                    className="text-primary text-sm underline underline-offset-4"
                    href={`/dashboard/site/inspections/${encodeURIComponent(item.ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId ?? "")}`}
                  >
                    {copy.openRequest}
                  </Link>
                ) : null}
              </article>
            ))
          : null}
      </div>
    </Card>
  );
}
