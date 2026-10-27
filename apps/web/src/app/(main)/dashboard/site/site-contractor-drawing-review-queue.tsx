"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

type ReviewItem = {
  ref: { recordType: "shop-drawing"; recordId: string; businessVersion: number };
  discipline: string;
  drawingNumber: string;
  title: string;
  designRevisionRef: { recordType: "design-drawing-revision"; recordId: string; businessVersion: number };
};
type QueueResponse = { status: string; items?: ReviewItem[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csrfToken(): string {
  const part = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!part) return "";
  try {
    return decodeURIComponent(part.slice("blueprint-csrf=".length));
  } catch {
    return "";
  }
}

function approvalLabel(isBusy: boolean, hasPendingApproval: boolean): string {
  if (isBusy) return "Approving…";
  if (hasPendingApproval) return "Retry approval";
  return "Approve for field use";
}

export function SiteContractorDrawingReviewQueue() {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [approvalCommands, setApprovalCommands] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async (id: string, alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(id)}/site-contractor-drawings/review-queue`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as QueueResponse | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        setState("inaccessible");
        return;
      }
      if (!response.ok || !Array.isArray(body?.items)) {
        setState("unavailable");
        return;
      }
      setItems(body.items);
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("inaccessible");
      return;
    }
    void refresh(contractId, () => alive);
    return () => {
      alive = false;
    };
  }, [contractId, refresh]);

  async function approve(item: ReviewItem) {
    if (!contractId) return;
    const reason = reasons[item.ref.recordId] ?? "";
    if (!reason.trim()) {
      setMessage("Record an approval reason before approving this drawing.");
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
      return;
    }
    const commandId = approvalCommands[item.ref.recordId] || crypto.randomUUID();
    setApprovalCommands((previous) => ({ ...previous, [item.ref.recordId]: commandId }));
    setBusy(item.ref.recordId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawings/${encodeURIComponent(item.ref.recordId)}/approve`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ commandId, businessVersion: item.ref.businessVersion, reason: reason.trim() }),
        },
      );
      if (response.ok) {
        setMessage("Drawing approved for field use.");
        await refresh(contractId);
      } else if (response.status === 409) {
        setMessage("This drawing or its Design source changed. Refresh the review queue before retrying.");
        await refresh(contractId);
      } else if (response.status === 403 || response.status === 404) {
        setMessage("Your current appointment or access no longer permits this approval. Refresh the review queue.");
        await refresh(contractId);
      } else {
        setMessage("The approval was not confirmed. Retry with the same reason to keep it safe.");
      }
    } catch {
      setMessage("The connection was interrupted. Retry with the same reason to keep it safe.");
    } finally {
      setBusy("");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contractor drawing review</CardTitle>
        <CardDescription>
          Approve only current submitted drawings within your appointed Contract and discipline scope.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "loading" ? <p role="status">Loading submitted drawings…</p> : null}
        {state === "inaccessible" ? (
          <p role="status">No submitted drawings are available for review in this Contract.</p>
        ) : null}
        {state === "unavailable" ? (
          <p role="status">The review queue is temporarily unavailable. Refresh to try again.</p>
        ) : null}
        {state === "ready" && items.length === 0 ? (
          <p role="status">No Contractor drawings are waiting for review.</p>
        ) : null}
        {items.map((item) => (
          <article key={item.ref.recordId} className="rounded-md border p-4">
            <h3 className="font-medium">
              {item.drawingNumber} · {item.title}
            </h3>
            <p className="text-muted-foreground mt-2 text-sm">
              {item.discipline} · Design revision {item.designRevisionRef.businessVersion}
            </p>
            <label
              htmlFor={`contractor-drawing-reason-${item.ref.recordId}`}
              className="mt-3 block text-sm font-medium"
            >
              Approval reason
            </label>
            <Textarea
              id={`contractor-drawing-reason-${item.ref.recordId}`}
              disabled={busy === item.ref.recordId}
              maxLength={10000}
              rows={3}
              value={reasons[item.ref.recordId] ?? ""}
              onChange={(event) => setReasons((previous) => ({ ...previous, [item.ref.recordId]: event.target.value }))}
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                disabled={busy === item.ref.recordId || !(reasons[item.ref.recordId] ?? "").trim()}
                onClick={() => void approve(item)}
              >
                {approvalLabel(busy === item.ref.recordId, Boolean(approvalCommands[item.ref.recordId]))}
              </Button>
              {approvalCommands[item.ref.recordId] ? (
                <span className="text-muted-foreground text-xs">Retry preserves the same approval request.</span>
              ) : null}
            </div>
          </article>
        ))}
        {message ? (
          <p role="status" aria-live="polite">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
