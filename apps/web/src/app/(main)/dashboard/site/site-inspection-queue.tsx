"use client";

import { useCallback, useEffect, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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

export function SiteInspectionQueue() {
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
        setClaimMessage("Inspection claimed. The queue has been refreshed.");
      } else if (response.status === 403) {
        setClaimMessage("Your current access does not allow this claim. The queue has been refreshed.");
      } else if (response.status === 404 || response.status === 409) {
        setClaimMessage("This inspection is no longer available to claim. The queue has been refreshed.");
      } else {
        setClaimMessage("The claim was not confirmed. The queue has been refreshed; retry if it remains available.");
      }
    } catch {
      setClaimMessage(
        "The claim result could not be confirmed. The queue has been refreshed; retry if it remains available.",
      );
    } finally {
      setClaiming(null);
      await load();
    }
  };
  if (!contractId || !UUID.test(contractId))
    return (
      <Status title="Select a contract" detail="Open this page with a permitted contractId from a project contract." />
    );
  if (state === "hidden") return null;
  if (state === "loading" || state === "idle")
    return <Status title="Loading site inspections" detail="Checking your current contract access." />;
  if (state === "unavailable")
    return (
      <Status title="Site inspections unavailable" detail="Your queue could not be loaded with your current access." />
    );
  if (!items.length)
    return (
      <Status
        title="No open inspections"
        detail={claimMessage || "There are no current Site inspection requests you can claim."}
      />
    );
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Site inspections</h1>
        <p className="text-muted-foreground text-sm">
          Claim only inspections available to your current appointment and grant.
        </p>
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
                  {item.work_item.code}: {item.activity}
                </CardTitle>
                <CardDescription>
                  {item.work_item.description} · {item.location_grid} · {item.inspection_type}
                </CardDescription>
                <p className="text-muted-foreground text-sm">
                  Submitted {new Date(item.submitted_at).toLocaleString()}
                </p>
                <p className="text-muted-foreground text-sm">
                  {item.due_at ? `Due ${new Date(item.due_at).toLocaleString()}` : "Deadline not configured"}
                </p>
              </div>
              <Badge>{item.work_item.discipline}</Badge>
            </div>
            <Button disabled={claiming === item.id} onClick={() => void claim(item.id)}>
              {claiming === item.id ? "Claiming…" : "Claim inspection"}
            </Button>
            {projectId && UUID.test(projectId) ? (
              <Button asChild variant="outline">
                <Link href={`/dashboard/site/inspections/${item.id}?contractId=${contractId}&projectId=${projectId}`}>
                  View details
                </Link>
              </Button>
            ) : null}
          </CardHeader>
        </Card>
      ))}
    </div>
  );
}
function Status({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{detail}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
