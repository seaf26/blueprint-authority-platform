"use client";

import { useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { TenderTechnicalRecommendation, TenderTechnicalReview } from "@/server/auth/dashboard-data.mjs";

type RecommendationItem = NonNullable<TenderTechnicalRecommendation["recommendation"]>["items"][number];
type DraftItem = Omit<RecommendationItem, "position" | "assessmentId" | "assessmentVersion"> & {
  assessmentId: string;
  assessmentVersion: number;
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("ba_csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("ba_csrf=".length));
  } catch {
    return null;
  }
}

export function TechnicalRecommendationWorkspace({
  tenderId,
  locale,
  candidates,
  recommendationWorkspace,
}: {
  tenderId: string;
  locale: DashboardLocale;
  candidates: TenderTechnicalReview | null;
  recommendationWorkspace: TenderTechnicalRecommendation | null;
}) {
  const copy = dashboardMessages[locale].technical;
  const [items, setItems] = useState<DraftItem[]>([]);
  const [selectedBid, setSelectedBid] = useState("");
  const [decisionRationale, setDecisionRationale] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const existing = recommendationWorkspace?.recommendation ?? null;
  const assessed = candidates?.bids.filter((bid) => bid.assessmentId && bid.assessmentVersion !== null) ?? [];
  const available = assessed.filter((bid) => !items.some((item) => item.bidId === bid.bidId));
  const canDraft = candidates !== null && existing === null;

  function addBid() {
    const bid = assessed.find((item) => item.bidId === selectedBid);
    if (!bid || items.some((item) => item.bidId === bid.bidId)) return;
    const assessmentId = bid.assessmentId;
    const assessmentVersion = bid.assessmentVersion;
    if (!assessmentId || assessmentVersion === null) return;
    setItems((current) => [
      ...current,
      {
        bidId: bid.bidId,
        bidVersion: bid.bidVersion,
        assessmentId,
        assessmentVersion,
        disposition: current.length === 0 ? "preferred" : "alternative",
        rationale: "",
      },
    ]);
    setSelectedBid("");
  }

  function updateDisposition(bidId: string, disposition: DraftItem["disposition"]) {
    setItems((current) =>
      current.map((item) => {
        let nextDisposition = item.disposition;
        if (disposition === "preferred" && item.bidId !== bidId && item.disposition === "preferred") {
          nextDisposition = "alternative";
        }
        if (item.bidId === bidId) nextDisposition = disposition;
        return { ...item, disposition: nextDisposition };
      }),
    );
  }

  function moveItem(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;
    setItems((current) => {
      const reordered = [...current];
      [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
      return reordered;
    });
  }

  async function submitRecommendation() {
    const csrf = csrfToken();
    const workspace = candidates;
    if (
      !csrf ||
      !workspace ||
      items.length === 0 ||
      items.filter((item) => item.disposition === "preferred").length !== 1 ||
      items.some((item) => !item.rationale.trim())
    ) {
      setMessage(copy.recommendationFailed);
      return;
    }
    startTransition(async () => {
      try {
        const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/technical-recommendation`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({
            package_version: workspace.packageVersion,
            configuration_version: workspace.configurationVersion,
            items: items.map((item, index) => ({
              bid_id: item.bidId,
              bid_version: item.bidVersion,
              assessment_id: item.assessmentId,
              assessment_version: item.assessmentVersion,
              position: index + 1,
              disposition: item.disposition,
              rationale: item.rationale,
            })),
          }),
        });
        if (response.status === 201 || response.status === 200) {
          setMessage(copy.recommendationSaved);
          router.refresh();
        } else {
          setMessage(copy.recommendationFailed);
        }
      } catch {
        setMessage(copy.recommendationFailed);
      }
    });
  }

  async function decide(decision: "approved" | "returned" | "rejected") {
    const csrf = csrfToken();
    if (!csrf || !recommendationWorkspace || !existing || !decisionRationale.trim()) {
      setMessage(copy.recommendationFailed);
      return;
    }
    startTransition(async () => {
      try {
        const response = await fetch(
          `/api/tenders/${encodeURIComponent(tenderId)}/technical-recommendation/${encodeURIComponent(existing.recommendationId)}/decision`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-CSRF-Token": csrf,
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              package_version: recommendationWorkspace.packageVersion,
              configuration_version: recommendationWorkspace.configurationVersion,
              decision,
              rationale: decisionRationale,
            }),
          },
        );
        if (response.ok) {
          setMessage(copy.recommendationDecided);
          router.refresh();
        } else {
          setMessage(copy.recommendationFailed);
        }
      } catch {
        setMessage(copy.recommendationFailed);
      }
    });
  }

  let statusLabel: string = copy.recommendationNone;
  if (existing?.status === "approved") statusLabel = copy.recommendationApproved;
  else if (existing?.status === "returned") statusLabel = copy.recommendationReturned;
  else if (existing?.status === "rejected") statusLabel = copy.recommendationRejected;
  else if (existing) statusLabel = copy.recommendationPending;

  function dispositionLabel(disposition: DraftItem["disposition"]): string {
    if (disposition === "preferred") return copy.recommendationPreferred;
    if (disposition === "alternative") return copy.recommendationAlternative;
    return copy.recommendationClarification;
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{copy.recommendationTitle}</CardTitle>
          <CardDescription>{copy.recommendationIntro}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p role="status" className="text-sm font-medium">
            {statusLabel}
          </p>
          {existing ? (
            <div className="space-y-3">
              {existing.items.map((item) => (
                <div key={item.bidId} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">
                    {copy.recommendationBid.replace("{number}", String(item.position))} ·{" "}
                    {dispositionLabel(item.disposition)}
                  </p>
                  <p className="text-muted-foreground">{item.rationale}</p>
                </div>
              ))}
              {existing.decisionRationale ? (
                <p className="text-muted-foreground text-sm">{existing.decisionRationale}</p>
              ) : null}
              {recommendationWorkspace?.canDecide ? (
                <div className="space-y-3 border-t pt-4">
                  <Label htmlFor="technical-recommendation-decision">{copy.recommendationDecisionReason}</Label>
                  <Textarea
                    id="technical-recommendation-decision"
                    value={decisionRationale}
                    onChange={(event) => setDecisionRationale(event.target.value)}
                    maxLength={4000}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={pending || !decisionRationale.trim()} onClick={() => decide("approved")}>
                      {copy.recommendationApprove}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={pending || !decisionRationale.trim()}
                      onClick={() => decide("returned")}
                    >
                      {copy.recommendationReturn}
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={pending || !decisionRationale.trim()}
                      onClick={() => decide("rejected")}
                    >
                      {copy.recommendationReject}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          {!existing && canDraft ? (
            <div className="space-y-4">
              {assessed.length === 0 ? (
                <p className="text-muted-foreground text-sm">{copy.recommendationNoCandidates}</p>
              ) : null}
              {items.map((item, index) => (
                <div key={item.bidId} className="space-y-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {copy.recommendationBid.replace(
                        "{number}",
                        String(assessed.findIndex((bid) => bid.bidId === item.bidId) + 1),
                      )}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending || index === 0}
                        onClick={() => moveItem(index, -1)}
                      >
                        {copy.recommendationMoveUp}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending || index === items.length - 1}
                        onClick={() => moveItem(index, 1)}
                      >
                        {copy.recommendationMoveDown}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => setItems((current) => current.filter((entry) => entry.bidId !== item.bidId))}
                      >
                        {copy.recommendationRemove}
                      </Button>
                    </div>
                  </div>
                  <Label htmlFor={`disposition-${item.bidId}`}>{copy.recommendationDisposition}</Label>
                  <select
                    id={`disposition-${item.bidId}`}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                    value={item.disposition}
                    onChange={(event) => updateDisposition(item.bidId, event.target.value as DraftItem["disposition"])}
                  >
                    <option value="preferred">{copy.recommendationPreferred}</option>
                    <option value="alternative">{copy.recommendationAlternative}</option>
                    <option value="clarification_required">{copy.recommendationClarification}</option>
                  </select>
                  <Label htmlFor={`rationale-${item.bidId}`}>{copy.recommendationReason}</Label>
                  <Textarea
                    id={`rationale-${item.bidId}`}
                    value={item.rationale}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((entry) =>
                          entry.bidId === item.bidId ? { ...entry, rationale: event.target.value } : entry,
                        ),
                      )
                    }
                    maxLength={4000}
                  />
                </div>
              ))}
              {available.length ? (
                <div className="flex flex-wrap gap-2">
                  <select
                    className="border-input bg-background h-9 min-w-48 rounded-md border px-3 text-sm"
                    value={selectedBid}
                    onChange={(event) => setSelectedBid(event.target.value)}
                    aria-label={copy.recommendationAdd}
                  >
                    <option value="">{copy.recommendationAdd}</option>
                    {available.map((bid, index) => (
                      <option key={bid.bidId} value={bid.bidId}>
                        {copy.recommendationBid.replace("{number}", String(index + 1))}
                      </option>
                    ))}
                  </select>
                  <Button type="button" variant="outline" disabled={pending || !selectedBid} onClick={addBid}>
                    {copy.recommendationAdd}
                  </Button>
                </div>
              ) : null}
              <Button
                disabled={pending || items.length === 0 || items.some((item) => !item.rationale.trim())}
                onClick={submitRecommendation}
              >
                {pending ? copy.recommendationSaving : copy.recommendationSubmit}
              </Button>
            </div>
          ) : null}
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {message}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
