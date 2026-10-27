"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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

export function SiteInspectionHistory() {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const projectId = search.get("projectId");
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
        <CardTitle>My inspection requests</CardTitle>
        <CardDescription>Requests submitted from your account in this contract.</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3 px-6 pb-6">
        {state === "loading" ? <p>Loading your requests…</p> : null}
        {state === "hidden" ? <p>Your current account cannot read requests in this contract.</p> : null}
        {state === "unavailable" ? <p>Your requests could not be loaded. Try again.</p> : null}
        {state === "ready" && items.length === 0 ? <p>No requests are available to your account.</p> : null}
        {state === "ready"
          ? items.map((item) => (
              <article className="rounded-md border p-3" key={item.ref.recordId}>
                <p className="font-medium">{item.activity}</p>
                <p className="text-muted-foreground text-sm">
                  {item.state} · {item.discipline} · {item.locationGrid}
                </p>
                <p className="text-muted-foreground text-sm">Submitted {new Date(item.submittedAt).toLocaleString()}</p>
                <p className="text-muted-foreground text-sm">
                  {item.dueAt ? `Due ${new Date(item.dueAt).toLocaleString()}` : "Deadline not set"}
                </p>
                {projectId ? (
                  <Link
                    className="text-primary text-sm underline underline-offset-4"
                    href={`/dashboard/site/inspections/${encodeURIComponent(item.ref.recordId)}?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId ?? "")}`}
                  >
                    Open request
                  </Link>
                ) : null}
              </article>
            ))
          : null}
      </div>
    </Card>
  );
}
