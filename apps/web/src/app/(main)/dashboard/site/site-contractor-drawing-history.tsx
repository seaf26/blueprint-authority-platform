"use client";

import { useEffect, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SiteEvidencePreview } from "./site-evidence-preview";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item = {
  drawingRef: { recordId: string; businessVersion: number };
  evidenceFileVersionId: string;
  reviewRef: { recordId: string; businessVersion: 1 };
  disputeRef: { recordId: string; businessVersion: 1 } | null;
  disputeStatus: "submitted" | null;
  disputeSubmittedAt: string | null;
  decision: "rejected" | "revise-and-resubmit";
  reason: string;
  discipline: string;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
  rejectionNumber: number;
  warningIssued: boolean;
  decidedAt: string;
};

function csrfToken(): string | null {
  const encoded = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
  if (!encoded) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

export function SiteContractorDrawingHistory({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteDrawingHistory;
  const previewCopy = dashboardMessages[locale].siteInspection;
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [reasonByReview, setReasonByReview] = useState<Record<string, string>>({});
  const [busyReview, setBusyReview] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, "submitted" | "conflict" | "denied" | "failed" | "session">>({});
  const [openReview, setOpenReview] = useState<string | null>(null);
  const commandIds = useRef<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    setItems([]);
    setState("loading");
    if (!contractId || !UUID.test(contractId)) {
      setState("inaccessible");
      return;
    }
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawing-history`, {
      cache: "no-store",
    })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => {
        if (!active) return;
        if (response.status === 401 || response.status === 403 || response.status === 404)
          return setState("inaccessible");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
        setState("ready");
      })
      .catch(() => active && setState("unavailable"));
    return () => {
      active = false;
    };
  }, [contractId]);

  async function submitDispute(item: Item) {
    if (!contractId || busyReview || !reasonByReview[item.reviewRef.recordId]?.trim()) return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessages((current) => ({ ...current, [item.reviewRef.recordId]: "session" }));
      return;
    }
    setBusyReview(item.reviewRef.recordId);
    const commandId = commandIds.current[item.reviewRef.recordId] ?? crypto.randomUUID();
    commandIds.current[item.reviewRef.recordId] = commandId;
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawing-reviews/${encodeURIComponent(item.reviewRef.recordId)}/dispute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf,
          "Idempotency-Key": commandId,
        },
        body: JSON.stringify({
          reason: reasonByReview[item.reviewRef.recordId].trim(),
          evidenceFileVersionIds: [item.evidenceFileVersionId],
        }),
      });
      const body = await response.json().catch(() => null);
      setMessages((current) => ({
        ...current,
        [item.reviewRef.recordId]: response.status === 201 || response.status === 200
          ? "submitted"
          : response.status === 409 ? "conflict" : response.status === 401 || response.status === 403 ? "denied" : "failed",
      }));
      if (body?.status === "submitted") setReasonByReview((current) => ({ ...current, [item.reviewRef.recordId]: "" }));
    } catch {
      setMessages((current) => ({ ...current, [item.reviewRef.recordId]: "failed" }));
    } finally {
      setBusyReview(null);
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
      <CardContent className="flex flex-col gap-3">
        {state === "loading" ? <p>{copy.loading}</p> : null}
        {state === "unavailable" ? <p>{copy.unavailable}</p> : null}
        {state === "ready" && items.length === 0 ? <p>{copy.empty}</p> : null}
        {state === "ready"
          ? items.map((item) => (
              <article className="rounded-md border p-3" key={item.reviewRef.recordId}>
                <p className="font-medium">
                  {item.drawingNumber} · {item.title}
                </p>
                <p className="text-muted-foreground text-sm">
                  {copy.decisions[item.decision]} · {item.discipline} ·{" "}
                  {interpolate(copy.revision, { revision: item.seriesRevision })}
                </p>
                <SiteEvidencePreview
                  href={`/api/contracts/${encodeURIComponent(contractId ?? "")}/site-contractor-drawing-reviews/${encodeURIComponent(item.reviewRef.recordId)}/evidence/${encodeURIComponent(item.evidenceFileVersionId)}/content`}
                  label={copy.drawingEvidence}
                  previewLabel={previewCopy.previewFile}
                  closeLabel={previewCopy.closePreview}
                  downloadLabel={previewCopy.openOrDownloadFile}
                  loadingLabel={previewCopy.previewLoading}
                  unsupportedLabel={previewCopy.previewUnsupported}
                  failedLabel={previewCopy.previewFailed}
                />
                {item.disputeStatus === "submitted" || messages[item.reviewRef.recordId] === "submitted" ? (
                  <p role="status" className="mt-3 text-sm">
                    {item.disputeStatus === "submitted" && item.disputeRef && item.disputeSubmittedAt
                      ? interpolate(copy.disputeSubmittedAt, {
                          id: item.disputeRef.recordId,
                          date: formatProjectDateTime(item.disputeSubmittedAt, locale, timeZone),
                        })
                      : copy.disputeSubmitted}
                  </p>
                ) : openReview === item.reviewRef.recordId ? (
                  <div className="mt-3 grid gap-2">
                    <Label htmlFor={`drawing-dispute-${item.reviewRef.recordId}`}>{copy.disputeReason}</Label>
                    <Textarea
                      id={`drawing-dispute-${item.reviewRef.recordId}`}
                      value={reasonByReview[item.reviewRef.recordId] ?? ""}
                      maxLength={10000}
                      onChange={(event) => {
                        delete commandIds.current[item.reviewRef.recordId];
                        setReasonByReview((current) => ({ ...current, [item.reviewRef.recordId]: event.target.value }));
                      }}
                    />
                    <p className="text-muted-foreground text-xs">{copy.disputeEvidence}</p>
                    {messages[item.reviewRef.recordId] === "conflict" ? <p role="alert" className="text-sm">{copy.disputeConflict}</p> : null}
                    {messages[item.reviewRef.recordId] === "denied" ? <p role="alert" className="text-sm">{copy.disputeForbidden}</p> : null}
                    {messages[item.reviewRef.recordId] === "session" ? <p role="alert" className="text-sm">{copy.disputeSession}</p> : null}
                    {messages[item.reviewRef.recordId] === "failed" ? <p role="alert" className="text-sm">{copy.disputeFailed}</p> : null}
                    <Button type="button" disabled={busyReview !== null || !(reasonByReview[item.reviewRef.recordId] ?? "").trim()} onClick={() => void submitDispute(item)}>
                      {busyReview === item.reviewRef.recordId ? copy.submittingDispute : copy.submitDispute}
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="outline" className="mt-3" onClick={() => setOpenReview(item.reviewRef.recordId)}>
                    {copy.dispute}
                  </Button>
                )}
                <p dir="auto" className="text-sm">{item.reason}</p>
                <p className="text-sm font-medium" role="status">
                  {interpolate(item.warningIssued ? copy.warning : copy.ruleUnavailable, {
                    number: item.rejectionNumber,
                  })}
                </p>
                <p className="text-muted-foreground text-sm">
                  {interpolate(copy.decided, {
                    date: formatProjectDateTime(item.decidedAt, locale, timeZone),
                  })}
                </p>
              </article>
            ))
          : null}
      </CardContent>
    </Card>
  );
}
