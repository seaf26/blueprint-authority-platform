"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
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

type ScoreDraft = { value: string; evidence: string; rationale: string };
type CvPreview = {
  memberId: string;
  status: "loading" | "ready" | "unsupported" | "error";
  format?: "pdf" | "text";
  text?: string;
  url?: string;
};

function csrfToken() {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

function criterionLabel(key: string, configuredLabel: string, locale: DashboardLocale) {
  if (locale !== "ar") return configuredLabel;
  if (key === "execution-methodology") return "منهجية التنفيذ";
  if (key === "team-capacity") return "كفاءة فريق العمل المقترح";
  return configuredLabel;
}

export function TenderTechnicalReviewWorkspace({
  workspace,
  history,
  locale,
}: {
  workspace: TenderTechnicalReview;
  history: Clarification[];
  locale: DashboardLocale;
}) {
  const copy = dashboardMessages[locale].technical;
  const [message, setMessage] = useState("");
  const [pendingBid, setPendingBid] = useState<string | null>(null);
  const [selectedBidId, setSelectedBidId] = useState(workspace.bids[0]?.bidId ?? "");
  const [cvPreview, setCvPreview] = useState<CvPreview | null>(null);
  const [scores, setScores] = useState<Record<string, Record<string, ScoreDraft>>>(() =>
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
  const clarificationCommands = useRef<Record<string, string>>({});
  const scoreCommands = useRef<Record<string, string>>({});
  const cvPreviewUrl = useRef<string | null>(null);
  const cvPreviewRequest = useRef(0);
  const selectedBid = workspace.bids.find((bid) => bid.bidId === selectedBidId) ?? workspace.bids[0];

  useEffect(
    () => () => {
      if (cvPreviewUrl.current) URL.revokeObjectURL(cvPreviewUrl.current);
    },
    [],
  );

  function clearCvPreview() {
    cvPreviewRequest.current += 1;
    if (cvPreviewUrl.current) {
      URL.revokeObjectURL(cvPreviewUrl.current);
      cvPreviewUrl.current = null;
    }
    setCvPreview(null);
  }

  async function toggleCvPreview(bid: TenderTechnicalReview["bids"][number], member: (typeof bid.teamMembers)[number]) {
    if (cvPreview?.memberId === member.member_id) {
      clearCvPreview();
      return;
    }

    clearCvPreview();
    const requestId = cvPreviewRequest.current;
    setCvPreview({ memberId: member.member_id, status: "loading" });
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/team-members/${encodeURIComponent(member.member_id)}/cv`,
        { cache: "no-store", credentials: "same-origin" },
      );
      if (
        !response.ok ||
        response.headers.get("content-type") !== "application/octet-stream" ||
        response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff"
      ) {
        throw new Error("CV preview request failed");
      }
      const file = await response.blob();
      if (requestId !== cvPreviewRequest.current) return;
      if (file.size > 20 * 1024 * 1024) {
        setCvPreview({ memberId: member.member_id, status: "unsupported" });
        return;
      }
      const bytes = await file.arrayBuffer();
      const signature = new TextDecoder().decode(bytes.slice(0, 5));
      if (signature === "%PDF-") {
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        cvPreviewUrl.current = url;
        setCvPreview({ memberId: member.member_id, status: "ready", format: "pdf", url });
        return;
      }
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const containsBinaryControl = Array.from(text).some((character) => {
        const code = character.charCodeAt(0);
        return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
      });
      if (containsBinaryControl) {
        setCvPreview({ memberId: member.member_id, status: "unsupported" });
        return;
      }
      setCvPreview({ memberId: member.member_id, status: "ready", format: "text", text });
    } catch {
      if (requestId === cvPreviewRequest.current) setCvPreview({ memberId: member.member_id, status: "error" });
    }
  }

  const draftPercentage = useMemo(() => {
    if (!selectedBid || workspace.criteria.length === 0) return null;
    const bidScores = scores[selectedBid.bidId] ?? {};
    let totalWeight = 0;
    let weightedScore = 0;
    for (const criterion of workspace.criteria) {
      const draft = bidScores[criterion.criterionId];
      const score = Number(draft?.value);
      if (
        !draft?.value ||
        !Number.isFinite(score) ||
        score < criterion.minimumScore ||
        score > criterion.maximumScore ||
        (criterion.evidenceRequired && !draft.evidence)
      ) {
        return null;
      }
      totalWeight += criterion.weight;
      weightedScore +=
        criterion.weight * ((score - criterion.minimumScore) / (criterion.maximumScore - criterion.minimumScore));
    }
    return totalWeight === 0 ? null : (weightedScore / totalWeight) * 100;
  }, [scores, selectedBid, workspace.criteria]);

  async function recordScore(bid: TenderTechnicalReview["bids"][number]) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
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
      setMessage(copy.completeFields);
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
          interpolate(copy.recorded, {
            version: result.assessmentVersion,
            score: Number(result.weightedScorePercentage).toFixed(1),
          }),
        );
      } else {
        setMessage(response.status === 409 ? copy.stale : copy.saveFailed);
      }
    } catch {
      setMessage(copy.resultUnconfirmed);
    } finally {
      setPendingBid(null);
    }
  }

  async function requestClarification(
    event: React.FormEvent<HTMLFormElement>,
    bid: TenderTechnicalReview["bids"][number],
  ) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    clarificationCommands.current[bid.bidId] ??= crypto.randomUUID();
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/committee-clarifications`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": clarificationCommands.current[bid.bidId],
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
        clarificationCommands.current[bid.bidId] = crypto.randomUUID();
        setMessage(copy.clarificationSaved);
        formElement.reset();
      } else {
        setMessage(copy.clarificationFailed);
      }
    } catch {
      setMessage(copy.clarificationUnconfirmed);
    }
  }

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-5" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      <header className="space-y-3">
        <Button asChild variant="outline" size="sm">
          <Link href={`/dashboard/tenders/${encodeURIComponent(workspace.tenderId)}/evaluation/recommendation`}>
            {copy.recommendationLink}
          </Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{copy.eyebrow}</Badge>
          <Badge variant="outline">
            {interpolate(copy.criteriaVersion, { version: workspace.configurationVersion })}
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-muted-foreground max-w-3xl text-sm leading-relaxed">{copy.intro}</p>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            <strong className="font-semibold">{workspace.bids.length}</strong> {copy.eligibleBids}
          </span>
          <span>
            <strong className="font-semibold">
              {workspace.bids.filter((bid) => bid.weightedScorePercentage !== null).length}
            </strong>{" "}
            {copy.reviewed}
          </span>
        </div>
      </header>

      {workspace.bids.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.noBidsTitle}</CardTitle>
            <CardDescription>{copy.noBidsDescription}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        selectedBid && (
          <>
            <section aria-label={copy.selectBid} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {workspace.bids.map((bid, index) => {
                const selected = bid.bidId === selectedBid.bidId;
                const status =
                  bid.weightedScorePercentage === null
                    ? copy.notAssessed
                    : `${bid.weightedScorePercentage.toFixed(1)}%`;
                return (
                  <Button
                    key={bid.bidId}
                    aria-pressed={selected}
                    className="h-auto justify-between gap-3 px-4 py-3 text-start"
                    onClick={() => {
                      clearCvPreview();
                      setSelectedBidId(bid.bidId);
                      setMessage("");
                    }}
                    type="button"
                    variant={selected ? "default" : "outline"}
                  >
                    <span className="grid min-w-0 gap-1">
                      <span className="font-medium">{interpolate(copy.bid, { number: index + 1 })}</span>
                      <span className="truncate font-mono text-xs opacity-80" dir="ltr">
                        {bid.companyId.slice(0, 8)}
                      </span>
                    </span>
                    <span className="text-xs opacity-85">{status}</span>
                  </Button>
                );
              })}
            </section>

            <Card>
              <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    {interpolate(copy.bid, {
                      number: workspace.bids.findIndex((bid) => bid.bidId === selectedBid.bidId) + 1,
                    })}
                    <span className="font-mono text-sm font-normal" dir="ltr">
                      {selectedBid.companyId.slice(0, 8)}
                    </span>
                  </CardTitle>
                  <CardDescription>
                    {interpolate(copy.bidVersion, {
                      bid: selectedBid.bidVersion,
                      package: selectedBid.packageVersion,
                    })}{" "}
                    · {interpolate(copy.teamMembers, { count: selectedBid.teamMembers.length })}
                  </CardDescription>
                </div>
                <Badge variant={selectedBid.weightedScorePercentage === null ? "secondary" : "outline"}>
                  {selectedBid.weightedScorePercentage === null
                    ? copy.notAssessed
                    : interpolate(copy.yourScore, {
                        version: selectedBid.assessmentVersion ?? 1,
                        score: selectedBid.weightedScorePercentage.toFixed(1),
                      })}
                </Badge>
              </CardHeader>

              <CardContent className="grid gap-6">
                <a
                  className="text-primary inline-flex w-fit items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
                  href={`/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(selectedBid.bidId)}/technical-document`}
                >
                  {copy.technicalDocument}
                  <span className="text-muted-foreground text-xs font-normal">· {copy.audited}</span>
                </a>

                <section aria-label={copy.team} className="grid gap-2">
                  <h2 className="text-sm font-semibold">{copy.team}</h2>
                  {selectedBid.teamMembers.length ? (
                    selectedBid.teamMembers.map((member) => {
                      const memberPreview = cvPreview?.memberId === member.member_id ? cvPreview : null;
                      let previewNotice: string | null = null;
                      if (memberPreview?.status === "unsupported") previewNotice = copy.unsupportedCv;
                      if (memberPreview?.status === "error") previewNotice = copy.failedCv;
                      return (
                        <div className="grid gap-2" key={member.member_id}>
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{member.name}</p>
                              <p className="text-muted-foreground text-xs">
                                {member.role} · {interpolate(copy.cvVersion, { version: member.cv_version })}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <Button
                                aria-controls={`cv-preview-${member.member_id}`}
                                aria-expanded={memberPreview !== null}
                                onClick={() => void toggleCvPreview(selectedBid, member)}
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                {memberPreview ? copy.closeCvPreview : copy.previewCv}
                              </Button>
                              <a
                                className="text-primary text-sm underline-offset-4 hover:underline"
                                href={`/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(selectedBid.bidId)}/team-members/${encodeURIComponent(member.member_id)}/cv`}
                              >
                                {copy.downloadCv}
                              </a>
                            </div>
                          </div>
                          {memberPreview ? (
                            <div className="grid gap-2" id={`cv-preview-${member.member_id}`}>
                              {memberPreview.status === "loading" ? (
                                <p className="text-muted-foreground rounded-lg border p-4 text-sm" role="status">
                                  {copy.loadingCv}
                                </p>
                              ) : null}
                              {memberPreview.status === "ready" &&
                              memberPreview.format === "pdf" &&
                              memberPreview.url ? (
                                <iframe
                                  className="h-[min(75vh,900px)] w-full rounded-lg border bg-white"
                                  referrerPolicy="no-referrer"
                                  src={memberPreview.url}
                                  title={interpolate(copy.cvPreviewTitle, { name: member.name })}
                                />
                              ) : null}
                              {memberPreview.status === "ready" && memberPreview.format === "text" ? (
                                <pre
                                  className="bg-muted/40 max-h-[min(75vh,900px)] overflow-auto rounded-lg border p-4 text-sm break-words whitespace-pre-wrap"
                                  dir="auto"
                                >
                                  {memberPreview.text}
                                </pre>
                              ) : null}
                              {previewNotice ? (
                                <p className="text-muted-foreground rounded-lg border p-4 text-sm" role="status">
                                  {previewNotice}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-muted-foreground text-sm">{copy.noTeam}</p>
                  )}
                </section>

                <section aria-label={copy.scoring} className="grid gap-3">
                  <div className="flex flex-wrap items-end justify-between gap-2 border-b pb-3">
                    <div>
                      <h2 className="font-semibold">{copy.scoring}</h2>
                      <p className="text-muted-foreground text-xs">
                        {interpolate(copy.criteriaRequired, { count: workspace.criteria.length })}
                      </p>
                    </div>
                    <div className="text-sm" aria-live="polite">
                      <span className="text-muted-foreground">{copy.scorePreview}: </span>
                      <strong className="tabular-nums">
                        {draftPercentage === null ? "—" : `${draftPercentage.toFixed(1)}${locale === "ar" ? "٪" : "%"}`}
                      </strong>
                    </div>
                  </div>

                  {workspace.criteria.map((criterion, index) => {
                    const label = criterionLabel(criterion.criterionId, criterion.label, locale);
                    const draft = scores[selectedBid.bidId]?.[criterion.criterionId] ?? {
                      value: "",
                      evidence: "",
                      rationale: "",
                    };
                    const hasScore = draft.value.trim() !== "";
                    const hasEvidence = !criterion.evidenceRequired || draft.evidence !== "";
                    const complete = hasScore && hasEvidence;
                    const evidence = [
                      { id: selectedBid.technicalFileVersionId, label: copy.technicalProposal },
                      ...selectedBid.teamMembers.map((member) => ({
                        id: member.cv_file_version_id,
                        label: `${member.name} · ${member.role} CV`,
                      })),
                    ];
                    return (
                      <details
                        className="rounded-xl border"
                        open={index === 0 || hasScore || draft.evidence !== ""}
                        key={`${selectedBid.bidId}:${criterion.criterionId}`}
                      >
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 marker:hidden [&::-webkit-details-marker]:hidden">
                          <span className="grid min-w-0 gap-1">
                            <span className="truncate text-sm font-semibold">{label}</span>
                            <span className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
                              <span>{interpolate(copy.weight, { weight: criterion.weight })}</span>
                              <span>
                                {interpolate(copy.range, { min: criterion.minimumScore, max: criterion.maximumScore })}
                              </span>
                            </span>
                          </span>
                          <Badge className="shrink-0" variant={complete ? "outline" : "secondary"}>
                            {complete ? copy.criterionComplete : copy.criterionNeedsInput}
                          </Badge>
                        </summary>
                        <fieldset className="grid gap-3 border-t p-4">
                          <legend className="sr-only">{label}</legend>
                          <div className="grid gap-3 md:grid-cols-2">
                            <Label className="grid gap-1.5 text-sm">
                              {copy.score}
                              <Input
                                aria-label={`${label} — ${copy.score}`}
                                inputMode="decimal"
                                max={criterion.maximumScore}
                                min={criterion.minimumScore}
                                onChange={(event) =>
                                  setScores((state) => ({
                                    ...state,
                                    [selectedBid.bidId]: {
                                      ...state[selectedBid.bidId],
                                      [criterion.criterionId]: { ...draft, value: event.target.value },
                                    },
                                  }))
                                }
                                step="any"
                                type="number"
                                value={draft.value}
                              />
                            </Label>
                            <Label className="grid gap-1.5 text-sm">
                              {copy.evidence}
                              {criterion.evidenceRequired ? " *" : ""}
                              <select
                                aria-label={`${label} — ${copy.evidence}`}
                                className="bg-background h-9 rounded-md border px-3 text-sm"
                                onChange={(event) =>
                                  setScores((state) => ({
                                    ...state,
                                    [selectedBid.bidId]: {
                                      ...state[selectedBid.bidId],
                                      [criterion.criterionId]: { ...draft, evidence: event.target.value },
                                    },
                                  }))
                                }
                                value={draft.evidence}
                              >
                                <option value="">{copy.chooseEvidence}</option>
                                {evidence.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.label}
                                  </option>
                                ))}
                              </select>
                            </Label>
                          </div>
                          <details className="group">
                            <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-xs underline-offset-4 hover:underline">
                              {copy.rationale}
                            </summary>
                            <textarea
                              aria-label={`${label} — ${copy.rationale}`}
                              className="bg-background mt-2 min-h-20 w-full rounded-md border p-3 text-sm"
                              onChange={(event) =>
                                setScores((state) => ({
                                  ...state,
                                  [selectedBid.bidId]: {
                                    ...state[selectedBid.bidId],
                                    [criterion.criterionId]: { ...draft, rationale: event.target.value },
                                  },
                                }))
                              }
                              placeholder={copy.rationalePlaceholder}
                              value={draft.rationale}
                            />
                          </details>
                        </fieldset>
                      </details>
                    );
                  })}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button disabled={pendingBid !== null} onClick={() => recordScore(selectedBid)} type="button">
                      {pendingBid === selectedBid.bidId ? copy.recording : copy.record}
                    </Button>
                    <span className="text-muted-foreground text-xs">{copy.versioned}</span>
                  </div>
                </section>

                <details className="rounded-xl border p-4">
                  <summary className="cursor-pointer font-medium">{copy.clarification}</summary>
                  <p className="text-muted-foreground my-2 text-sm">{copy.clarificationIntro}</p>
                  <form className="grid gap-3 pt-2" onSubmit={(event) => requestClarification(event, selectedBid)}>
                    <Label className="grid gap-1.5">
                      {copy.recipient}
                      <Input autoComplete="email" dir="ltr" name="recipient" required type="email" />
                    </Label>
                    <Label className="grid gap-1.5">
                      {copy.question}
                      <textarea
                        className="bg-background min-h-24 w-full rounded-md border p-3 text-sm"
                        maxLength={10000}
                        name="content"
                        required
                      />
                    </Label>
                    <Label className="grid gap-1.5">
                      {copy.deadline}
                      <Input dir="ltr" name="response_deadline" type="datetime-local" />
                    </Label>
                    <Button className="w-fit" type="submit" variant="outline">
                      {copy.recordClarification}
                    </Button>
                  </form>
                  <div className="mt-5 grid gap-2">
                    <h3 className="text-sm font-semibold">{copy.history}</h3>
                    {history
                      .filter((request) => request.bidId === selectedBid.bidId)
                      .map((request) => {
                        const date = new Date(request.requestedAt).toLocaleString(locale === "ar" ? "ar-EG" : "en-US");
                        return (
                          <article className="bg-muted/50 grid gap-2 rounded-lg p-3 text-sm" key={request.requestId}>
                            <p className="font-medium" dir="auto">
                              {request.recipient} · {date}
                            </p>
                            <p className="whitespace-pre-wrap">{request.content}</p>
                            {request.responseDeadline ? (
                              <p className="text-muted-foreground text-xs">
                                {interpolate(copy.responseDue, {
                                  date: new Date(request.responseDeadline).toLocaleString(
                                    locale === "ar" ? "ar-EG" : "en-US",
                                  ),
                                })}
                              </p>
                            ) : null}
                            {request.responses.map((reply) => (
                              <p className="border-s-2 ps-3" key={reply.responseId}>
                                {interpolate(copy.response, { number: reply.responseNumber })}: {reply.responseText}
                              </p>
                            ))}
                          </article>
                        );
                      })}
                  </div>
                </details>
              </CardContent>
            </Card>
          </>
        )
      )}

      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </main>
  );
}
