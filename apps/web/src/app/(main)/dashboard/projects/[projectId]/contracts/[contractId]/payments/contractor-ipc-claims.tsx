"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PaymentIpcClaimOption } from "@/server/auth/dashboard-data.mjs";

type OptionsResponse = { status: string; items?: PaymentIpcClaimOption[] };
type FormLine = { acceptedQuantityId: string; acceptedQuantityBusinessVersion: number; claimedQuantity: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/;

export function ContractorIpcClaims({ contractId }: { contractId: string }) {
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PaymentIpcClaimOption[]>([]);
  const [selectedWorkItemRef, setSelectedWorkItemRef] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const command = useRef<{ fingerprint: string; id: string } | null>(null);

  const refresh = useCallback(async (alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claim-options`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as OptionsResponse | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
      setSelectedWorkItemRef((current) => body.items?.some((item) => item.workItemRef === current) ? current : body.items?.[0]?.workItemRef ?? "");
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
    void refresh(() => alive);
    return () => { alive = false; };
  }, [contractId, refresh]);

  const updateQuantity = (itemId: string, value: string) => {
    setQuantities((current) => ({ ...current, [itemId]: value }));
    command.current = null;
  };

  const workItems = [...new Map(items.map((item) => [item.workItemRef, { id: item.workItemRef, code: item.workItemCode, unit: item.unit }])).values()];
  const visibleItems = items.filter((item) => item.workItemRef === selectedWorkItemRef);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lines: FormLine[] = visibleItems.flatMap((item) => {
      const claimedQuantity = quantities[item.acceptedQuantityRef.recordId]?.trim() ?? "";
      return claimedQuantity && !/^0(?:\.0{1,9})?$/.test(claimedQuantity)
        ? [{ acceptedQuantityId: item.acceptedQuantityRef.recordId, acceptedQuantityBusinessVersion: item.acceptedQuantityRef.businessVersion, claimedQuantity }]
        : [];
    });
    if (lines.length === 0 || lines.some((line) => !DECIMAL.test(line.claimedQuantity))) {
      setMessage("Enter a positive claim quantity for at least one accepted Site item.");
      return;
    }
    const fingerprint = JSON.stringify(lines);
    if (!command.current || command.current.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commandId: command.current.id, lines }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string } | null;
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        setMessage("This Contract is no longer available for your account.");
      } else if (response.status === 409) {
        command.current = null;
        setMessage("The Contract or accepted Site sources changed. Refresh and check the current quantities.");
      } else if (response.status === 422) {
        command.current = null;
        setMessage("A claim quantity exceeds what remains accepted. Refresh and review the available quantities.");
      } else if (!response.ok || !["submitted", "replayed"].includes(body?.status ?? "")) {
        setMessage("The result is not confirmed. Retry the same quantities safely.");
      } else {
        command.current = null;
        setQuantities({});
        setMessage("Quantity claim submitted. It is not certified or paid.");
        await refresh();
      }
    } catch {
      setMessage("The result is not confirmed. Retry the same quantities safely.");
    } finally {
      setSubmitting(false);
    }
  }

  if (state === "hidden") return <p role="status">This Contract is unavailable for your current account.</p>;
  if (state === "loading") return <p role="status">Loading current accepted Site quantities…</p>;
  if (state === "unavailable") return <p role="status">Claim options could not be loaded. Refresh to try again.</p>;
  if (items.length === 0) return <Card><CardContent className="pt-6 text-sm">No unclaimed accepted Grade A or B quantities are available.</CardContent></Card>;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {workItems.length > 1 ? (
        <div className="max-w-md space-y-2">
          <Label htmlFor="claim-work-item">Contract work item</Label>
          <Select value={selectedWorkItemRef} onValueChange={(value) => { setSelectedWorkItemRef(value); setQuantities({}); command.current = null; setMessage(""); }}>
            <SelectTrigger id="claim-work-item" className="w-full"><SelectValue placeholder="Choose a work item" /></SelectTrigger>
            <SelectContent>
              {workItems.map((item) => <SelectItem key={item.id} value={item.id}>{item.code} · {item.unit}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-sm">Submit one claim per Contract work item so quantities use the same unit.</p>
        </div>
      ) : null}
      {visibleItems.map((item) => {
        const id = item.acceptedQuantityRef.recordId;
        return (
          <Card key={id}>
            <CardHeader>
              <CardTitle className="text-base">{item.workItemCode} · Grade {item.grade}</CardTitle>
              <CardDescription>
                Accepted {item.acceptedQuantity} {item.unit} · Already claimed {item.alreadyClaimedQuantity} {item.unit} · Available {item.remainingClaimableQuantity} {item.unit}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {item.conditions.map((condition) => (
                <p key={`${id}-${condition.description}`} className="rounded-md border p-3 text-sm">
                  Grade B condition: {condition.description} (open)
                </p>
              ))}
              <div className="max-w-xs space-y-2">
                <Label htmlFor={`claim-${id}`}>Claim quantity ({item.unit})</Label>
                <Input
                  id={`claim-${id}`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Leave blank to skip"
                  value={quantities[id] ?? ""}
                  onChange={(event) => updateQuantity(id, event.target.value)}
                />
              </div>
            </CardContent>
          </Card>
        );
      })}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
      <Button type="submit" disabled={submitting} className="self-start">
        {submitting ? "Submitting…" : "Submit quantity claim"}
      </Button>
    </form>
  );
}
