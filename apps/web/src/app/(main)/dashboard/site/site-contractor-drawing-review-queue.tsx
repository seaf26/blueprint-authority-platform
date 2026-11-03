"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type ReviewItem = {
  ref: { recordType: "shop-drawing"; recordId: string; businessVersion: number };
  discipline: string;
  drawingNumber: string;
  title: string;
  designRevisionRef: { recordType: "design-drawing-revision"; recordId: string; businessVersion: number };
};
type QueueResponse = { status: string; items?: ReviewItem[] };
type Decision = "approved-for-field" | "rejected" | "revise-and-resubmit";
type ReviewCommand = { commandId: string; decision: Decision };
type ReviewCopy = {
  reject: string;
  revise: string;
  approve: string;
  recording: string;
  retryReject: string;
  retryRevise: string;
  retryApprove: string;
  rejected: string;
  returned: string;
  approved: string;
};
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

function decisionLabel(decision: Decision, copy: ReviewCopy): string {
  if (decision === "rejected") return copy.reject;
  if (decision === "revise-and-resubmit") return copy.revise;
  return copy.approve;
}

function reviewButtonLabel(isBusy: boolean, hasPendingReview: boolean, decision: Decision, copy: ReviewCopy): string {
  if (isBusy) return copy.recording;
  if (!hasPendingReview) return decisionLabel(decision, copy);
  if (decision === "rejected") return copy.retryReject;
  if (decision === "revise-and-resubmit") return copy.retryRevise;
  return copy.retryApprove;
}

function committedMessage(decision: Decision, copy: ReviewCopy): string {
  if (decision === "rejected") return copy.rejected;
  if (decision === "revise-and-resubmit") return copy.returned;
  return copy.approved;
}

export function SiteContractorDrawingReviewQueue({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteDrawingReview;
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [reviewCommands, setReviewCommands] = useState<Record<string, ReviewCommand>>({});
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

  async function review(item: ReviewItem) {
    if (!contractId) return;
    const reason = reasons[item.ref.recordId] ?? "";
    const decision = decisions[item.ref.recordId] ?? "approved-for-field";
    if (!reason.trim()) {
      setMessage(copy.reasonRequired);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const previous = reviewCommands[item.ref.recordId];
    const commandId = previous?.decision === decision ? previous.commandId : crypto.randomUUID();
    setReviewCommands((current) => ({ ...current, [item.ref.recordId]: { commandId, decision } }));
    setBusy(item.ref.recordId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawings/${encodeURIComponent(item.ref.recordId)}/approve`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            commandId,
            businessVersion: item.ref.businessVersion,
            decision,
            reason: reason.trim(),
          }),
        },
      );
      if (response.ok) {
        setMessage(committedMessage(decision, copy));
        await refresh(contractId);
      } else if (response.status === 409) {
        setMessage(copy.conflict);
        await refresh(contractId);
      } else if (response.status === 403 || response.status === 404) {
        setMessage(copy.accessChanged);
        await refresh(contractId);
      } else {
        setMessage(copy.decisionNotConfirmed);
      }
    } catch {
      setMessage(copy.connectionInterrupted);
    } finally {
      setBusy("");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "loading" ? <p role="status">{copy.loading}</p> : null}
        {state === "inaccessible" ? <p role="status">{copy.inaccessible}</p> : null}
        {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p role="status">{copy.empty}</p> : null}
        {items.map((item) => (
          <article key={item.ref.recordId} id={`site-drawing-${item.ref.recordId}`} className="rounded-md border p-4">
            <h3 className="font-medium">
              {item.drawingNumber} · {item.title}
            </h3>
            <p className="text-muted-foreground mt-2 text-sm">
              {item.discipline} · Design revision {item.designRevisionRef.businessVersion}
            </p>
            <label
              htmlFor={`contractor-drawing-decision-${item.ref.recordId}`}
              className="mt-3 block text-sm font-medium"
            >
              {copy.decision}
            </label>
            <NativeSelect
              id={`contractor-drawing-decision-${item.ref.recordId}`}
              disabled={busy === item.ref.recordId}
              value={decisions[item.ref.recordId] ?? "approved-for-field"}
              onChange={(event) =>
                setDecisions((previous) => ({ ...previous, [item.ref.recordId]: event.target.value as Decision }))
              }
            >
              <option value="approved-for-field">{copy.approve}</option>
              <option value="rejected">{copy.reject}</option>
              <option value="revise-and-resubmit">{copy.revise}</option>
            </NativeSelect>
            <label
              htmlFor={`contractor-drawing-reason-${item.ref.recordId}`}
              className="mt-3 block text-sm font-medium"
            >
              {copy.reason}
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
                onClick={() => void review(item)}
              >
                {reviewButtonLabel(
                  busy === item.ref.recordId,
                  Boolean(reviewCommands[item.ref.recordId]),
                  decisions[item.ref.recordId] ?? "approved-for-field",
                  copy,
                )}
              </Button>
              {reviewCommands[item.ref.recordId] ? (
                <span className="text-muted-foreground text-xs">{copy.retryPreserves}</span>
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
