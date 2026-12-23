"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { SiteEvidencePreview } from "./site-evidence-preview";

type ReviewItem = {
  ref: { recordType: "shop-drawing"; recordId: string; businessVersion: number };
  discipline: string;
  drawingNumber: string;
  title: string;
  sourceFileVersionId: string;
  submittedAt: string;
  designRevisionRef: { recordType: "design-drawing-revision"; recordId: string; businessVersion: number };
};
type DisputeItem = {
  disputeRef: { recordType: "site-contractor-drawing-dispute"; recordId: string; businessVersion: number };
  drawingRef: { recordType: "shop-drawing"; recordId: string; businessVersion: number };
  reviewRef: { recordType: "site-contractor-drawing-review"; recordId: string; businessVersion: number };
  decision: "rejected" | "revise-and-resubmit";
  discipline: string;
  drawingNumber: string;
  title: string;
  reason: string;
  status: "submitted";
  submittedAt: string;
  evidenceFileVersionIds: string[];
};
type QueueResponse = { status: string; items?: ReviewItem[]; submittedDisputes?: DisputeItem[] };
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

export function SiteContractorDrawingReviewQueue({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteDrawingReview;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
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
      if (!response.ok || !Array.isArray(body?.items) || !Array.isArray(body?.submittedDisputes)) {
        setState("unavailable");
        return;
      }
      setItems(body.items);
      setDisputes(body.submittedDisputes);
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

  // Owner decision 9 Dec 2026 (hide unusable): a part this account cannot use is left out, not shown as a refusal.
  if (state === "inaccessible") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "loading" ? <p role="status">{copy.loading}</p> : null}
        {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 && disputes.length === 0 ? <p role="status">{copy.empty}</p> : null}
        {state === "ready" && disputes.length > 0 ? (
          <section aria-labelledby="site-drawing-disputes-heading" className="space-y-3">
            <div>
              <h3 id="site-drawing-disputes-heading" className="font-semibold">{copy.disputeQueueTitle}</h3>
              <p className="text-muted-foreground text-sm">{copy.disputeQueueDescription}</p>
            </div>
            {disputes.map((dispute) => (
              <article key={dispute.disputeRef.recordId} className="space-y-2 rounded-md border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-medium">{dispute.drawingNumber} · {dispute.title}</h4>
                  <span className="text-muted-foreground text-sm">{copy.disputeSubmitted}</span>
                </div>
                <p className="text-muted-foreground text-sm">
                  {dispute.discipline} · {dispute.decision === "rejected" ? copy.disputeDecisionRejected : copy.disputeDecisionRevise} · {formatProjectDateTime(dispute.submittedAt, locale, timeZone)}
                </p>
                <p className="text-sm font-medium">{copy.disputeReason}</p>
                <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{dispute.reason}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {dispute.evidenceFileVersionIds.map((fileVersionId, index) => (
                    <SiteEvidencePreview
                      key={fileVersionId}
                      closeLabel={previewCopy.closePreview}
                      downloadLabel={previewCopy.openOrDownloadFile}
                      failedLabel={previewCopy.previewFailed}
                      href={`/api/contracts/${encodeURIComponent(contractId!)}/site-contractor-drawing-disputes/${encodeURIComponent(dispute.disputeRef.recordId)}/evidence/${encodeURIComponent(fileVersionId)}/content`}
                      label={`${copy.disputeEvidence} ${index + 1}`}
                      loadingLabel={previewCopy.previewLoading}
                      previewLabel={previewCopy.previewFile}
                      unsupportedLabel={previewCopy.previewUnsupported}
                    />
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">{copy.disputeReadOnly}</p>
              </article>
            ))}
          </section>
        ) : null}
        {items.map((item) => (
          <article key={item.ref.recordId} id={`site-drawing-${item.ref.recordId}`} className="rounded-md border p-4">
            <SiteEvidencePreview
              closeLabel={previewCopy.closePreview}
              downloadLabel={previewCopy.openOrDownloadFile}
              failedLabel={previewCopy.previewFailed}
              href={`/api/contracts/${encodeURIComponent(contractId!)}/site-contractor-drawings/${encodeURIComponent(item.ref.recordId)}/source/${encodeURIComponent(item.sourceFileVersionId)}/content`}
              label={`${item.drawingNumber} · ${item.title}`}
              loadingLabel={previewCopy.previewLoading}
              previewLabel={previewCopy.previewFile}
              unsupportedLabel={previewCopy.previewUnsupported}
            />
            <h3 className="font-medium">
              {item.drawingNumber} · {item.title}
            </h3>
            <p className="text-muted-foreground mt-2 text-sm">
              {(dashboardMessages[locale].workspace.design.disciplines as Record<string, string>)[item.discipline] ?? item.discipline}{" "}
              · {copy.designRevision} <bdi dir="ltr">{item.designRevisionRef.businessVersion}</bdi>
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
