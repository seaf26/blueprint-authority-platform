"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PendingReIpcClaim } from "@/server/auth/dashboard-data.mjs";

type QueueResponse = { status: string; items?: PendingReIpcClaim[] };
type Command = { fingerprint: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csrf() {
  return document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
}

export function ReIpcCertificationQueue({ contractId }: { contractId: string }) {
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "unavailable">("loading");
  const [items, setItems] = useState<PendingReIpcClaim[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const commands = useRef<Record<string, Command>>({});

  const refresh = useCallback(
    async (alive?: () => boolean) => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/re-queue`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as QueueResponse | null;
        if (alive && !alive()) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
        setState("ready");
      } catch {
        if (!alive || alive()) setState("unavailable");
      }
    },
    [contractId],
  );

  useEffect(() => {
    let alive = true;
    if (!UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(() => alive);
    return () => {
      alive = false;
    };
  }, [contractId, refresh]);

  async function certify(item: PendingReIpcClaim) {
    const fingerprint = JSON.stringify({
      claimId: item.claimId,
      businessVersion: item.businessVersion,
      concurrencyVersion: item.concurrencyVersion,
    });
    const existing = commands.current[item.claimId];
    const commandId = existing?.fingerprint === fingerprint ? existing.id : crypto.randomUUID();
    commands.current[item.claimId] = { fingerprint, id: commandId };
    setBusy(item.claimId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/payment-ipc-claims/${encodeURIComponent(item.claimId)}/re-certify`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf(), "Idempotency-Key": commandId },
          body: JSON.stringify({
            commandId,
            expectedBusinessVersion: item.businessVersion,
            expectedConcurrencyVersion: item.concurrencyVersion,
          }),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        status?: string;
        certification?: { certifiedQuantity?: string; clockStartedAt?: string };
      } | null;
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        setState("hidden");
        setMessage("This Contract is no longer available for your account.");
      } else if (response.status === 409) {
        delete commands.current[item.claimId];
        setMessage("The claim, QS decision, or Contract changed. Refresh and review the current queue.");
        await refresh();
      } else if (
        !response.ok ||
        !["certified", "replayed"].includes(body?.status ?? "") ||
        !body?.certification?.clockStartedAt
      ) {
        setMessage("The result is not confirmed. Retry the same action safely.");
      } else {
        delete commands.current[item.claimId];
        setItems((current) => current.filter((claim) => claim.claimId !== item.claimId));
        setMessage(
          `RE certification recorded for ${body.certification.certifiedQuantity}. Payment clock starts ${new Date(body.certification.clockStartedAt).toLocaleString()}. No due date is calculated here.`,
        );
        await refresh();
      }
    } catch {
      setMessage("The result is not confirmed. Retry the same action safely.");
    } finally {
      setBusy(null);
    }
  }

  if (state === "hidden") return <p role="status">This RE queue is unavailable for your current account.</p>;
  if (state === "loading") return <p role="status">Loading QS-certified claims…</p>;
  if (state === "unavailable") return <p role="status">The RE queue could not be loaded. Refresh to try again.</p>;
  if (items.length === 0)
    return (
      <Card>
        <CardContent className="pt-6 text-sm">
          No QS-certified quantity claims are pending RE certification.
        </CardContent>
      </Card>
    );

  return (
    <section aria-labelledby="re-certification-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="re-certification-heading" className="text-xl font-semibold tracking-tight">
          Resident Engineer certification
        </h2>
        <p className="text-muted-foreground text-sm">
          Review the QS quantity. Certifying starts the payment clock; this step does not calculate a due date or
          amount, approve payment, or mark anything paid.
        </p>
      </div>
      {items.map((item) => (
        <Card key={item.claimId}>
          <CardHeader>
            <CardTitle className="text-base">
              Claim {item.claimId.slice(0, 8)} · version {item.businessVersion}
            </CardTitle>
            <CardDescription>
              Submitted {item.submittedQuantity} · QS certified {item.certifiedQuantity} · QS decision{" "}
              {new Date(item.qsCertifiedAt).toLocaleString()}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="space-y-1 text-sm" aria-label="QS-certified work items">
              {item.lines.map((line) => (
                <li key={line.workItemId} className="space-y-2">
                  <p>Work item {line.workItemId.slice(0, 8)} · claimed {line.submittedQuantity} {line.unit}</p>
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
            <Button type="button" disabled={busy === item.claimId} onClick={() => void certify(item)}>
              {busy === item.claimId ? "Certifying…" : "Certify and start payment clock"}
            </Button>
          </CardContent>
        </Card>
      ))}
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </section>
  );
}
