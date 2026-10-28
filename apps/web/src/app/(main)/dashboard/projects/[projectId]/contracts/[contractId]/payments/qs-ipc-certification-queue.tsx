"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PendingQsIpcClaim } from "@/server/auth/dashboard-data.mjs";

type QueueResponse = { status: string; items?: PendingQsIpcClaim[] };
type Command = { fingerprint: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DECIMAL = /^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/;

function csrf() {
  return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
}

function decimalAtomic(value: string) {
  return BigInt(value.replace(".", ""));
}

export function QsIpcCertificationQueue({ contractId }: { contractId: string }) {
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PendingQsIpcClaim[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const commands = useRef<Record<string, Command>>({});

  const refresh = useCallback(async (alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/qs-queue`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as QueueResponse | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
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

  function changeQuantity(claimId: string, value: string) {
    setQuantities((current) => ({ ...current, [claimId]: value }));
    delete commands.current[claimId];
  }

  function changeReason(claimId: string, value: string) {
    setReasons((current) => ({ ...current, [claimId]: value }));
    delete commands.current[claimId];
  }

  async function certify(event: FormEvent<HTMLFormElement>, item: PendingQsIpcClaim) {
    event.preventDefault();
    const qsQuantity = quantities[item.claimId]?.trim() || item.submittedQuantity;
    const reductionReason = reasons[item.claimId]?.trim() || null;
    if (!DECIMAL.test(qsQuantity)) {
      setMessage("Enter a canonical decimal quantity with exactly nine fractional digits.");
      return;
    }
    if (decimalAtomic(qsQuantity) > decimalAtomic(item.submittedQuantity)) {
      setMessage("Certified quantity cannot exceed the submitted quantity.");
      return;
    }
    if (decimalAtomic(qsQuantity) < decimalAtomic(item.submittedQuantity) && !reductionReason) {
      setMessage("A reduced quantity requires a reason.");
      return;
    }
    const fingerprint = JSON.stringify({ item: item.claimId, businessVersion: item.businessVersion, concurrencyVersion: item.concurrencyVersion, qsQuantity, reductionReason });
    const command = commands.current[item.claimId];
    const commandId = command?.fingerprint === fingerprint ? command.id : crypto.randomUUID();
    commands.current[item.claimId] = { fingerprint, id: commandId };
    setBusy(item.claimId);
    setMessage("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/qs-certify`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
        body: JSON.stringify({ commandId, expectedBusinessVersion: item.businessVersion, expectedConcurrencyVersion: item.concurrencyVersion, qsQuantity, reductionReason }),
      });
      const body = (await response.json().catch(() => null)) as { status?: string; decision?: { certifiedQuantity?: string; reductionReason?: string | null } } | null;
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        setState("hidden");
        setMessage("This Contract is no longer available for your account.");
      } else if (response.status === 409) {
        delete commands.current[item.claimId];
        setMessage("The claim or Contract changed. Refresh and review the current queue.");
        await refresh();
      } else if (response.status === 422) {
        delete commands.current[item.claimId];
        setMessage("The quantity or reduction reason is no longer valid. Review the submitted quantity and try again.");
      } else if (!response.ok || !["certified", "replayed"].includes(body?.status ?? "")) {
        setMessage("The result is not confirmed. Retry the same quantity and reason safely.");
      } else {
        delete commands.current[item.claimId];
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(`QS decision recorded for ${body?.decision?.certifiedQuantity ?? qsQuantity}.`);
        await refresh();
      }
    } catch {
      setMessage("The result is not confirmed. Retry the same quantity and reason safely.");
    } finally {
      setBusy(null);
    }
  }

  if (state === "hidden") return <p role="status">This QS queue is unavailable for your current account.</p>;
  if (state === "loading") return <p role="status">Loading pending quantity claims…</p>;
  if (state === "unavailable") return <p role="status">The QS queue could not be loaded. Refresh to try again.</p>;
  if (items.length === 0) return <Card><CardContent className="pt-6 text-sm">No submitted quantity claims are pending QS certification.</CardContent></Card>;

  return (
    <section aria-labelledby="qs-certification-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="qs-certification-heading" className="text-xl font-semibold tracking-tight">QS quantity certification</h2>
        <p className="text-muted-foreground text-sm">Certify the submitted quantity or reduce it with a reason. This does not create money, an RE decision, Owner approval, or payment state.</p>
      </div>
      {items.map((item) => {
        const value = quantities[item.claimId] ?? item.submittedQuantity;
        return (
          <form key={item.claimId} onSubmit={(event) => certify(event, item)}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Claim {item.claimId.slice(0, 8)} · version {item.businessVersion}</CardTitle>
                <CardDescription>Submitted {item.submittedQuantity} · {new Date(item.submittedAt).toLocaleString()}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1 text-sm" aria-label="Submitted work items">
                  {item.lines.map((line) => (
                    <li key={line.workItemId} className="space-y-2">
                      <p>Work item {line.workItemId.slice(0, 8)} · submitted {line.submittedQuantity} {line.unit}</p>
                      {line.conditions.map((condition) => (
                        <Alert key={`${condition.responsibleCompanyId}-${condition.description}`} className="border-primary/50 bg-primary/5">
                          <TriangleAlert className="size-4" />
                          <AlertTitle>Open Grade B condition</AlertTitle>
                          <AlertDescription>{condition.description} This condition remains open for review and does not block certification.</AlertDescription>
                        </Alert>
                      ))}
                    </li>
                  ))}
                </ul>
                <div className="max-w-sm space-y-2">
                  <Label htmlFor={`qs-quantity-${item.claimId}`}>Certified quantity</Label>
                  <Input id={`qs-quantity-${item.claimId}`} value={value} inputMode="decimal" autoComplete="off" onChange={(event) => changeQuantity(item.claimId, event.target.value)} />
                  <p className="text-muted-foreground text-sm">Use a canonical decimal with exactly nine fractional digits.</p>
                </div>
                <div className="max-w-xl space-y-2">
                  <Label htmlFor={`qs-reason-${item.claimId}`}>Reduction reason</Label>
                  <Input id={`qs-reason-${item.claimId}`} value={reasons[item.claimId] ?? ""} maxLength={4000} onChange={(event) => changeReason(item.claimId, event.target.value)} placeholder="Required only when reducing the submitted quantity" />
                </div>
                <Button type="submit" disabled={busy === item.claimId}>{busy === item.claimId ? "Certifying…" : "Certify quantity"}</Button>
              </CardContent>
            </Card>
          </form>
        );
      })}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
    </section>
  );
}
