"use client";

import { useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TenderTechnicalReview } from "@/server/auth/dashboard-data.mjs";

type Clarification = {
  requestId: string;
  bidId: string;
  bidVersion: number;
  packageVersion: number;
  recipient: string;
  content: string;
  responseDeadline: string | null;
  requestedAt: string;
  responses: Array<{ responseId: string; responseNumber: number; responseText: string; submittedAt: string }>;
};

function csrfToken() {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderTechnicalReviewWorkspace({
  workspace,
  history,
}: {
  workspace: TenderTechnicalReview;
  history: Clarification[];
}) {
  const [message, setMessage] = useState("");
  const [pendingBid, setPendingBid] = useState<string | null>(null);
  const [scores, setScores] = useState<
    Record<string, Record<string, { value: string; evidence: string; rationale: string }>>
  >(() =>
    Object.fromEntries(
      workspace.bids.map((bid) => [
        bid.bidId,
        Object.fromEntries(
          workspace.criteria.map((criterion) => {
            const existing = bid.scores.find((score) => score.criterion_id === criterion.criterionId);
            return [
              criterion.criterionId,
              {
                value: existing ? String(existing.score) : "",
                evidence: existing?.evidence_file_version_id ?? "",
                rationale: existing?.rationale ?? "",
              },
            ];
          }),
        ),
      ]),
    ),
  );
  const clarificationCommand = useRef<string | null>(null);
  const scoreCommands = useRef<Record<string, string>>({});

  async function recordScore(bid: TenderTechnicalReview["bids"][number]) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    const bidScores = scores[bid.bidId] ?? {};
    const payload = workspace.criteria.map((criterion) => ({
      criterion_id: criterion.criterionId,
      score: Number(bidScores[criterion.criterionId]?.value),
      evidence_file_version_id: bidScores[criterion.criterionId]?.evidence || null,
      rationale: bidScores[criterion.criterionId]?.rationale.trim() || null,
    }));
    if (
      payload.some(
        (item) =>
          !Number.isFinite(item.score) ||
          (workspace.criteria.find((criterion) => criterion.criterionId === item.criterion_id)?.evidenceRequired &&
            !item.evidence_file_version_id),
      )
    ) {
      setMessage("Complete each criterion score and its required evidence reference.");
      return;
    }
    scoreCommands.current[bid.bidId] ??= crypto.randomUUID();
    setPendingBid(bid.bidId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/technical-assessment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": scoreCommands.current[bid.bidId],
          },
          body: JSON.stringify({
            package_version: workspace.packageVersion,
            configuration_version: workspace.configurationVersion,
            bid_version: bid.bidVersion,
            scores: payload,
          }),
        },
      );
      const result = await response.json();
      if (response.ok && result.status === "recorded") {
        scoreCommands.current[bid.bidId] = crypto.randomUUID();
        setMessage(
          `Technical assessment v${result.assessmentVersion} recorded at ${result.weightedScorePercentage.toFixed(1)}%. This is an individual assessor score, not a ranking or award.`,
        );
      } else
        setMessage(
          response.status === 409
            ? "The Tender or bid version changed. Reload the review workspace."
            : "The assessment could not be recorded. Check access and criteria values.",
        );
    } catch {
      setMessage("The result is not confirmed. Reload the review workspace before retrying.");
    } finally {
      setPendingBid(null);
    }
  }

  async function requestClarification(
    event: React.FormEvent<HTMLFormElement>,
    bid: TenderTechnicalReview["bids"][number],
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
    clarificationCommand.current ??= crypto.randomUUID();
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/committee-clarifications`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": clarificationCommand.current,
          },
          body: JSON.stringify({
            package_version: workspace.packageVersion,
            expected_concurrency_version: workspace.packageRecordVersion,
            bid_version: bid.bidVersion,
            recipient: form.get("recipient"),
            content: form.get("content"),
            response_deadline: form.get("response_deadline") || null,
          }),
        },
      );
      const result = await response.json();
      if (response.ok && result.status === "recorded") {
        clarificationCommand.current = null;
        setMessage("Clarification request recorded. No email was sent; email delivery is disabled.");
      } else
        setMessage("Clarification request could not be recorded. Check the recipient and current bid eligibility.");
    } catch {
      setMessage("The request result is not confirmed. Reload the workspace to check its history.");
    }
  }

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-5">
      <header className="space-y-2">
        <div className="flex gap-2">
          <Badge variant="secondary">Technical only</Badge>
          <Badge variant="outline">Criteria v{workspace.configurationVersion}</Badge>
        </div>
        <h1 className="text-2xl font-semibold">Submitted bid technical review</h1>
        <p className="text-muted-foreground text-sm">
          Record your own weighted technical assessment against the published criteria. Each assessor’s score is
          versioned separately. This workspace does not rank contractors or reveal financial envelopes.
        </p>
      </header>
      {workspace.bids.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No eligible submitted bids</CardTitle>
            <CardDescription>Submitted bids appear after passing the initial qualification gate.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        workspace.bids.map((bid) => {
          const evidence = [
            { id: bid.technicalFileVersionId, label: "Technical submission" },
            ...bid.teamMembers.map((member) => ({
              id: member.cv_file_version_id,
              label: `${member.name} · ${member.role} CV`,
            })),
          ];
          return (
            <Card key={bid.bidId}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Contractor {bid.companyId.slice(0, 8)}</CardTitle>
                    <CardDescription>
                      Bid v{bid.bidVersion} · package v{bid.packageVersion} · {bid.teamMembers.length} named team
                      members
                    </CardDescription>
                  </div>
                  {bid.weightedScorePercentage !== null ? (
                    <Badge variant="outline">
                      Your score v{bid.assessmentVersion}: {bid.weightedScorePercentage.toFixed(1)}%
                    </Badge>
                  ) : (
                    <Badge variant="secondary">Not assessed</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="grid gap-5">
                <a
                  className="inline-block text-sm underline"
                  href={`/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/technical-document`}
                >
                  Download technical submission (audited)
                </a>
                <section className="grid gap-2" aria-label="Proposed team">
                  {bid.teamMembers.map((member) => (
                    <div className="rounded-md border p-3 text-sm" key={member.member_id}>
                      <p className="font-medium">
                        {member.name} · {member.role}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        CV version {member.cv_version} · {member.cv_file_version_id}
                      </p>
                      <a
                        className="mt-2 inline-block underline"
                        href={`/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/team-members/${encodeURIComponent(member.member_id)}/cv`}
                      >
                        Download CV (audited)
                      </a>
                    </div>
                  ))}
                </section>
                <section className="grid gap-3" aria-label="Technical scoring criteria">
                  {workspace.criteria.map((criterion) => {
                    const totalWeight = workspace.criteria.reduce((total, item) => total + item.weight, 0);
                    const value = Number(scores[bid.bidId]?.[criterion.criterionId]?.value);
                    const contribution =
                      totalWeight > 0 && Number.isFinite(value) && value >= criterion.minimumScore && value <= criterion.maximumScore
                        ? ((value - criterion.minimumScore) / (criterion.maximumScore - criterion.minimumScore)) *
                          (criterion.weight / totalWeight) *
                          100
                        : null;
                    return (
                      <div className="grid gap-2 rounded-md border p-3 md:grid-cols-3" key={criterion.criterionId}>
                        <div>
                          <p className="font-medium">{criterion.label}</p>
                          <p className="text-muted-foreground text-xs">
                            Weight {criterion.weight}% · range {criterion.minimumScore}–{criterion.maximumScore}
                          </p>
                          <p className="text-muted-foreground text-xs">
                            Weighted contribution: {contribution === null ? "—" : `${contribution.toFixed(2)} percentage points`}
                          </p>
                        </div>
                        <label
                          htmlFor={`technical-score-${bid.bidId}-${criterion.criterionId}`}
                          className="grid gap-1 text-sm"
                        >
                          Score
                          <Input
                            id={`technical-score-${bid.bidId}-${criterion.criterionId}`}
                            aria-label={`${criterion.label} score`}
                            type="number"
                            min={criterion.minimumScore}
                            max={criterion.maximumScore}
                            step="any"
                            value={scores[bid.bidId]?.[criterion.criterionId]?.value ?? ""}
                            onChange={(event) =>
                              setScores((state) => ({
                                ...state,
                                [bid.bidId]: {
                                  ...state[bid.bidId],
                                  [criterion.criterionId]: {
                                    ...state[bid.bidId]?.[criterion.criterionId],
                                    value: event.target.value,
                                  },
                                },
                              }))
                            }
                          />
                        </label>
                        <label className="grid gap-1 text-sm">
                          Evidence reference
                          <select
                            className="bg-background h-9 rounded-md border px-2"
                            value={scores[bid.bidId]?.[criterion.criterionId]?.evidence ?? ""}
                            onChange={(event) =>
                              setScores((state) => ({
                                ...state,
                                [bid.bidId]: {
                                  ...state[bid.bidId],
                                  [criterion.criterionId]: {
                                    ...state[bid.bidId]?.[criterion.criterionId],
                                    evidence: event.target.value,
                                  },
                                },
                              }))
                            }
                          >
                            <option value="">No evidence selected</option>
                            {evidence.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-1 text-sm md:col-span-3">
                          Rationale
                          <textarea
                            className="bg-background min-h-16 rounded-md border p-2"
                            value={scores[bid.bidId]?.[criterion.criterionId]?.rationale ?? ""}
                            onChange={(event) =>
                              setScores((state) => ({
                                ...state,
                                [bid.bidId]: {
                                  ...state[bid.bidId],
                                  [criterion.criterionId]: {
                                    ...state[bid.bidId]?.[criterion.criterionId],
                                    rationale: event.target.value,
                                  },
                                },
                              }))
                            }
                          />
                        </label>
                      </div>
                    );
                  })}
                </section>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => recordScore(bid)} disabled={pendingBid !== null}>
                    {pendingBid === bid.bidId ? "Recording…" : "Record technical assessment"}
                  </Button>
                  <span className="text-muted-foreground self-center text-xs">
                    Each save creates an immutable version.
                  </span>
                </div>
                <details className="rounded-md border p-3">
                  <summary className="cursor-pointer font-medium">Request clarification and view history</summary>
                  <p className="text-muted-foreground my-2 text-xs">
                    This records the request for the selected contractor. No email is sent from this screen.
                  </p>
                  <form onSubmit={(event) => requestClarification(event, bid)} className="grid gap-3">
                    <Label>
                      Contractor contact email
                      <Input name="recipient" type="email" required />
                    </Label>
                    <Label>
                      Question or clarification request
                      <textarea
                        name="content"
                        required
                        maxLength={10000}
                        className="bg-background min-h-24 w-full rounded-md border p-2"
                      />
                    </Label>
                    <Label>
                      Response deadline (optional)
                      <Input name="response_deadline" type="datetime-local" />
                    </Label>
                    <Button type="submit" variant="outline">
                      Record clarification request
                    </Button>
                  </form>
                  <div className="mt-4 grid gap-3">
                    {history
                      .filter((request) => request.bidId === bid.bidId)
                      .map((request) => (
                        <article className="bg-muted/50 rounded-md p-3 text-sm" key={request.requestId}>
                          <p className="font-medium">
                            To {request.recipient} · {new Date(request.requestedAt).toLocaleString()}
                          </p>
                          <p className="my-2 whitespace-pre-wrap">{request.content}</p>
                          {request.responseDeadline ? (
                            <p className="text-muted-foreground text-xs">
                              Response due {new Date(request.responseDeadline).toLocaleString()}
                            </p>
                          ) : null}
                          {request.responses.map((reply) => (
                            <p className="mt-2 border-l-2 pl-3" key={reply.responseId}>
                              Response {reply.responseNumber}: {reply.responseText}
                            </p>
                          ))}
                        </article>
                      ))}
                  </div>
                </details>
              </CardContent>
            </Card>
          );
        })
      )}
      {message ? (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </main>
  );
}
