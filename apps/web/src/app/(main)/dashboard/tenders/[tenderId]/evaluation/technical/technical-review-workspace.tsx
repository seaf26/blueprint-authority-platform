"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { cn } from "cn";
import { Check, CheckCircle2, ChevronDown, Circle, FileText, MessageSquare, Users } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { technicalReviewLayoutCopy } from "@/lib/i18n/technical-review-copy";
import { readBoundedPrivateFilePreview } from "@/lib/tenders/private-file-preview.mjs";
import { parseTenderTechnicalScore } from "@/lib/tenders/technical-score.mjs";
import type { TenderTechnicalReview } from "@/server/auth/dashboard-data.mjs";

import { TenderPrivateFilePreview } from "../../documents/private-file-preview";
import { TenderAlternatives } from "../../documents/tender-alternatives";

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
  format?: "pdf" | "image" | "text";
  mediaType?: "image/png" | "image/jpeg" | "image/webp";
  text?: string;
  url?: string;
};

function csrfToken() {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function criterionLabel(key: string, configuredLabel: string, locale: DashboardLocale, arabicLabel: string | null) {
  if (locale !== "ar") return configuredLabel;
  if (arabicLabel?.trim()) return arabicLabel;
  if (key === "execution-methodology") return "منهجية التنفيذ";
  if (key === "team-capacity") return "كفاءة فريق العمل المقترح";
  return configuredLabel;
}

function initialScoreDrafts(workspace: TenderTechnicalReview): Record<string, Record<string, ScoreDraft>> {
  return Object.fromEntries(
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
  );
}

export function TenderTechnicalReviewWorkspace({
  workspace,
  history,
  locale,
  timeZone,
}: {
  workspace: TenderTechnicalReview;
  history: Clarification[];
  locale: DashboardLocale;
  timeZone: string;
}) {
  const copy = dashboardMessages[locale].technical;
  const layout = technicalReviewLayoutCopy[locale];
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const [message, setMessage] = useState("");
  const [pendingBid, setPendingBid] = useState<string | null>(null);
  const [pendingClarificationBid, setPendingClarificationBid] = useState<string | null>(null);
  const [selectedBidId, setSelectedBidId] = useState(workspace.bids[0]?.bidId ?? "");
  const [bidSearch, setBidSearch] = useState("");
  const [bidListFilter, setBidListFilter] = useState<"all" | "pending" | "reviewed">("all");
  const [cvPreview, setCvPreview] = useState<CvPreview | null>(null);
  const [scores, setScores] = useState<Record<string, Record<string, ScoreDraft>>>(() => initialScoreDrafts(workspace));
  const [savedScores, setSavedScores] = useState<Record<string, Record<string, ScoreDraft>>>(() =>
    initialScoreDrafts(workspace),
  );
  const [activeCriterionId, setActiveCriterionId] = useState(() => {
    const firstBid = workspace.bids[0];
    const firstIncomplete = workspace.criteria.find((criterion) => {
      const existing = firstBid?.scores.find((score) => score.criterion_id === criterion.criterionId);
      const score = existing ? Number(existing.score) : Number.NaN;
      return (
        !existing ||
        !Number.isFinite(score) ||
        score < criterion.minimumScore ||
        score > criterion.maximumScore ||
        (criterion.evidenceRequired && !existing.evidence_file_version_id)
      );
    });
    return firstIncomplete?.criterionId ?? workspace.criteria[0]?.criterionId ?? "";
  });
  const clarificationCommands = useRef<Record<string, string>>({});
  const scoreCommands = useRef<Record<string, string>>({});
  const cvPreviewUrl = useRef<string | null>(null);
  const cvPreviewRequest = useRef(0);
  const cvPreviewAbort = useRef<AbortController | null>(null);
  const bidListLocale = locale === "ar" ? "ar-EG" : "en-US";
  const normalizedBidSearch = bidSearch.trim().toLocaleLowerCase(bidListLocale);
  const visibleBids = workspace.bids.filter((bid, index) => {
    const bidLabel = interpolate(copy.bid, { number: index + 1 }).toLocaleLowerCase(bidListLocale);
    const matchesSearch = normalizedBidSearch === "" || bidLabel.includes(normalizedBidSearch);
    const reviewed = bid.weightedScorePercentage !== null;
    const matchesStatus = bidListFilter === "all" || (bidListFilter === "reviewed" ? reviewed : !reviewed);
    return matchesSearch && matchesStatus;
  });
  const selectedBid = visibleBids.find((bid) => bid.bidId === selectedBidId) ?? visibleBids[0];
  const selectedBidScores = selectedBid ? (scores[selectedBid.bidId] ?? {}) : {};
  const completeCriterionCount = workspace.criteria.filter((criterion) => {
    const draft = selectedBidScores[criterion.criterionId];
    const score = Number(draft?.value);
    return (
      draft?.value.trim() !== "" &&
      Number.isFinite(score) &&
      score >= criterion.minimumScore &&
      score <= criterion.maximumScore &&
      (!criterion.evidenceRequired || Boolean(draft?.evidence))
    );
  }).length;
  const formatCount = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(value);
  const formatScore = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value);
  const formatScoreBound = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", {
      maximumFractionDigits: 8,
    }).format(value);
  const formatPercentage = (value: number) => `${formatScore(value)}${locale === "ar" ? "٪" : "%"}`;
  const activeCriterionIndex = Math.max(
    0,
    workspace.criteria.findIndex((criterion) => criterion.criterionId === activeCriterionId),
  );
  const nextIncompleteCriterion =
    selectedBid && workspace.criteria.length > 1
      ? ([
          ...workspace.criteria.slice(activeCriterionIndex + 1),
          ...workspace.criteria.slice(0, activeCriterionIndex),
        ].find((criterion) => {
          const draft = selectedBidScores[criterion.criterionId];
          const score = Number(draft?.value);
          return (
            !draft?.value.trim() ||
            !Number.isFinite(score) ||
            score < criterion.minimumScore ||
            score > criterion.maximumScore ||
            (criterion.evidenceRequired && !draft.evidence)
          );
        }) ?? null)
      : null;
  const activeCriterion = workspace.criteria[activeCriterionIndex];
  const hasUnsavedScores = useMemo(() => JSON.stringify(scores) !== JSON.stringify(savedScores), [scores, savedScores]);

  useEffect(() => {
    if (hasUnsavedScores) markDirty("tender-technical-scores");
    else clearDirty("tender-technical-scores");
  }, [clearDirty, hasUnsavedScores, markDirty]);

  useEffect(
    () => () => {
      cvPreviewRequest.current += 1;
      cvPreviewAbort.current?.abort();
      cvPreviewAbort.current = null;
      if (cvPreviewUrl.current) URL.revokeObjectURL(cvPreviewUrl.current);
      cvPreviewUrl.current = null;
    },
    [],
  );

  function clearCvPreview() {
    cvPreviewRequest.current += 1;
    cvPreviewAbort.current?.abort();
    cvPreviewAbort.current = null;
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
    const controller = new AbortController();
    cvPreviewAbort.current = controller;
    setCvPreview({ memberId: member.member_id, status: "loading" });
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(bid.bidId)}/team-members/${encodeURIComponent(member.member_id)}/cv`,
        { cache: "no-store", credentials: "same-origin", signal: controller.signal },
      );
      if (
        !response.ok ||
        response.headers.get("content-type") !== "application/octet-stream" ||
        response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff"
      ) {
        throw new Error("CV preview request failed");
      }
      const preview = await readBoundedPrivateFilePreview(response);
      if (requestId !== cvPreviewRequest.current || controller.signal.aborted) return;
      if (cvPreviewAbort.current === controller) cvPreviewAbort.current = null;
      if (preview.status === "unsupported") {
        setCvPreview({ memberId: member.member_id, status: "unsupported" });
        return;
      }
      if (preview.format === "pdf") {
        const url = URL.createObjectURL(new Blob([preview.bytes], { type: "application/pdf" }));
        cvPreviewUrl.current = url;
        setCvPreview({ memberId: member.member_id, status: "ready", format: "pdf", url });
        return;
      }
      if (preview.format === "image") {
        const url = URL.createObjectURL(new Blob([preview.bytes], { type: preview.mediaType }));
        cvPreviewUrl.current = url;
        setCvPreview({
          memberId: member.member_id,
          status: "ready",
          format: "image",
          mediaType: preview.mediaType,
          url,
        });
        return;
      }
      setCvPreview({ memberId: member.member_id, status: "ready", format: "text", text: preview.text });
    } catch {
      if (cvPreviewAbort.current === controller) cvPreviewAbort.current = null;
      if (requestId === cvPreviewRequest.current && !controller.signal.aborted) {
        setCvPreview({ memberId: member.member_id, status: "error" });
      }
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
    if (workspace.criteria.length === 0) {
      setMessage(copy.criteriaEmpty);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const bidScores = scores[bid.bidId] ?? {};
    const parsedScores = workspace.criteria.map((criterion) => ({
      criterion,
      score: parseTenderTechnicalScore(bidScores[criterion.criterionId]?.value),
      evidenceFileVersionId: bidScores[criterion.criterionId]?.evidence || null,
    }));
    if (
      parsedScores.some(({ criterion, score, evidenceFileVersionId }) => {
        return (
          score === null ||
          score < criterion.minimumScore ||
          score > criterion.maximumScore ||
          (criterion.evidenceRequired && !evidenceFileVersionId)
        );
      })
    ) {
      setMessage(copy.completeFields);
      return;
    }
    const payload = parsedScores.map(({ criterion, score, evidenceFileVersionId }) => ({
      criterion_id: criterion.criterionId,
      score: score as number,
      evidence_file_version_id: evidenceFileVersionId,
      rationale: bidScores[criterion.criterionId]?.rationale.trim() || null,
    }));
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
        setSavedScores((state) => ({ ...state, [bid.bidId]: { ...bidScores } }));
        setMessage(
          interpolate(copy.recorded, {
            version: result.assessmentVersion,
            score: formatScore(Number(result.weightedScorePercentage)),
          }),
        );
        // The bid cards and "your score" come from the server: reload them so the saved score shows.
        router.refresh();
      } else if (response.status === 401) {
        setMessage(layout.signedOut);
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
    const responseDeadlineInput = form.get("response_deadline");
    const responseDeadline =
      typeof responseDeadlineInput === "string" && responseDeadlineInput !== ""
        ? projectDateTimeInputToIso(responseDeadlineInput, timeZone)
        : null;
    if (responseDeadlineInput && !responseDeadline) {
      setMessage(dashboardMessages[locale].projectTimeInputInvalid);
      return;
    }
    clarificationCommands.current[bid.bidId] ??= crypto.randomUUID();
    setPendingClarificationBid(bid.bidId);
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
            response_deadline: responseDeadline,
          }),
        },
      );
      const result = await response.json();
      if (response.ok && result.status === "recorded") {
        clarificationCommands.current[bid.bidId] = crypto.randomUUID();
        clearDirty(`tender-clarification:${bid.bidId}`);
        setMessage(copy.clarificationSaved);
        formElement.reset();
      } else if (response.status === 401) {
        setMessage(layout.signedOut);
      } else {
        setMessage(copy.clarificationFailed);
      }
    } catch {
      setMessage(copy.clarificationUnconfirmed);
    } finally {
      setPendingClarificationBid(null);
    }
  }

  const bidNumber = (bidId: string) => workspace.bids.findIndex((bid) => bid.bidId === bidId) + 1;
  const reviewedCount = workspace.bids.filter((bid) => bid.weightedScorePercentage !== null).length;
  const selectedHistory = selectedBid ? history.filter((request) => request.bidId === selectedBid.bidId) : [];
  const progressPercent =
    workspace.criteria.length === 0 ? 0 : Math.round((completeCriterionCount / workspace.criteria.length) * 100);

  function selectBid(bid: TenderTechnicalReview["bids"][number]) {
    clearCvPreview();
    setSelectedBidId(bid.bidId);
    const bidScores = scores[bid.bidId] ?? {};
    const nextCriterion = workspace.criteria.find((criterion) => {
      const draft = bidScores[criterion.criterionId];
      const score = Number(draft?.value);
      return (
        !draft?.value.trim() ||
        !Number.isFinite(score) ||
        score < criterion.minimumScore ||
        score > criterion.maximumScore ||
        (criterion.evidenceRequired && !draft.evidence)
      );
    });
    setActiveCriterionId(nextCriterion?.criterionId ?? workspace.criteria[0]?.criterionId ?? "");
    setMessage("");
  }

  function updateDraft(bidId: string, criterionId: string, draft: ScoreDraft, change: Partial<ScoreDraft>) {
    markDirty("tender-technical-scores");
    setScores((state) => ({
      ...state,
      [bidId]: { ...state[bidId], [criterionId]: { ...draft, ...change } },
    }));
  }

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-6" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      {hasUnsavedChanges ? (
        <Alert role="status">
          <AlertDescription>{copy.unsavedPageChanges}</AlertDescription>
        </Alert>
      ) : null}
      <PageHeader
        locale={locale}
        title={copy.title}
        description={copy.intro}
        meta={
          <>
            <Badge variant="outline">
              {interpolate(copy.criteriaVersion, { version: workspace.configurationVersion })}
            </Badge>
            <span>
              <strong className="text-foreground font-semibold">{formatCount(workspace.bids.length)}</strong>{" "}
              {copy.eligibleBids}
            </span>
            <span>
              <strong className="text-foreground font-semibold">{formatCount(reviewedCount)}</strong> {copy.reviewed}
            </span>
          </>
        }
      />

      {/* Owner request 19 Dec 2026: say plainly how the review goes before any form. */}
      <ol aria-label={layout.stepsLabel} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {layout.steps.map((step, index) => (
          <li key={step} className="bg-card flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm">
            <span className="bg-foreground text-background inline-flex size-6 flex-none items-center justify-center rounded-full text-xs font-semibold tabular-nums">
              {formatCount(index + 1)}
            </span>
            <span className="font-medium">{step}</span>
          </li>
        ))}
      </ol>

      {workspace.bids.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{copy.noBidsTitle}</CardTitle>
            <CardDescription>{copy.noBidsDescription}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <section aria-labelledby="technical-bid-picker" className="grid gap-3">
            <h2 id="technical-bid-picker" className="text-base font-semibold">
              {copy.selectBid}
            </h2>
            {workspace.bids.length > 6 ? (
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,0.5fr)_auto] md:items-end">
                <Label className="grid gap-1.5 text-sm">
                  {copy.searchBids}
                  <Input
                    aria-controls="technical-bid-list"
                    autoComplete="off"
                    onChange={(event) => setBidSearch(event.target.value)}
                    placeholder={copy.searchBidsPlaceholder}
                    type="search"
                    value={bidSearch}
                  />
                </Label>
                <Label className="grid gap-1.5 text-sm">
                  {copy.filterByAssessment}
                  <select
                    aria-controls="technical-bid-list"
                    className="bg-background h-9 rounded-md border px-3 text-sm"
                    onChange={(event) => setBidListFilter(event.target.value as typeof bidListFilter)}
                    value={bidListFilter}
                  >
                    <option value="all">{copy.allBids}</option>
                    <option value="pending">{copy.needsAssessment}</option>
                    <option value="reviewed">{copy.reviewedBids}</option>
                  </select>
                </Label>
                <p aria-live="polite" className="text-muted-foreground pb-2 text-xs tabular-nums">
                  {interpolate(copy.showingBids, {
                    visible: formatCount(visibleBids.length),
                    total: formatCount(workspace.bids.length),
                  })}
                </p>
              </div>
            ) : null}
            <div id="technical-bid-list" className="flex flex-wrap gap-2">
              {visibleBids.map((bid) => {
                const selected = bid.bidId === selectedBid?.bidId;
                const reviewed = bid.weightedScorePercentage !== null;
                return (
                  <button
                    key={bid.bidId}
                    aria-pressed={selected}
                    className={cn(
                      "flex min-w-40 items-center gap-3 rounded-lg border px-4 py-3 text-start transition-colors",
                      selected ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted",
                    )}
                    onClick={() => selectBid(bid)}
                    type="button"
                  >
                    {reviewed ? (
                      <CheckCircle2 aria-hidden="true" className="size-5 flex-none" />
                    ) : (
                      <Circle aria-hidden="true" className="size-5 flex-none opacity-60" />
                    )}
                    <span className="grid gap-0.5">
                      <span className="text-sm font-semibold">
                        {interpolate(copy.bid, { number: bidNumber(bid.bidId) })}
                      </span>
                      <span className="text-xs opacity-80">
                        {bid.weightedScorePercentage === null
                          ? copy.notAssessed
                          : formatPercentage(bid.weightedScorePercentage)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {visibleBids.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{copy.noMatchingBids}</CardTitle>
                <CardDescription>{copy.noMatchingBidsDescription}</CardDescription>
              </CardHeader>
            </Card>
          ) : selectedBid ? (
            <>
              {/* The bid's progress and the Save button stay in view while scoring. */}
              <section
                aria-label={layout.summaryLabel}
                className="bg-card sticky top-2 z-10 grid gap-3 rounded-xl border p-4 shadow-sm md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
              >
                <div className="grid gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h2 className="text-lg font-semibold">
                      {interpolate(copy.bid, { number: bidNumber(selectedBid.bidId) })}
                    </h2>
                    <span className="text-muted-foreground text-xs">
                      {interpolate(copy.bidVersion, {
                        bid: selectedBid.bidVersion,
                        package: selectedBid.packageVersion,
                      })}
                    </span>
                    {selectedBid.weightedScorePercentage !== null ? (
                      <Badge variant="outline">
                        {interpolate(copy.yourScore, {
                          version: selectedBid.assessmentVersion ?? 1,
                          score: formatScore(selectedBid.weightedScorePercentage),
                        })}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <div
                      aria-label={layout.progressLabel}
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={progressPercent}
                      className="bg-muted h-2 w-40 overflow-hidden rounded-full"
                      role="progressbar"
                    >
                      <div
                        className="bg-foreground h-full rounded-full transition-[width]"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <span className="tabular-nums" aria-live="polite">
                      {interpolate(layout.progress, {
                        complete: formatCount(completeCriterionCount),
                        total: formatCount(workspace.criteria.length),
                      })}
                    </span>
                    <span className="text-muted-foreground">·</span>
                    <span>
                      <span className="text-muted-foreground">{copy.scorePreview}: </span>
                      <strong className="tabular-nums">
                        {draftPercentage === null ? "—" : formatPercentage(draftPercentage)}
                      </strong>
                    </span>
                    {hasUnsavedScores ? (
                      <span className="text-warning text-xs font-medium" role="status">
                        {copy.unsavedChanges}
                      </span>
                    ) : null}
                  </div>
                  {message ? (
                    <p className="text-sm font-medium" role="status">
                      {message}
                    </p>
                  ) : null}
                </div>
                <div className="grid gap-1 md:justify-items-end">
                  <Button
                    disabled={pendingBid !== null || workspace.criteria.length === 0}
                    onClick={() => recordScore(selectedBid)}
                    type="button"
                  >
                    {pendingBid === selectedBid.bidId ? copy.recording : copy.record}
                  </Button>
                  <span className="text-muted-foreground text-xs">{copy.versioned}</span>
                </div>
              </section>

              <div className="grid items-start gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>{layout.readTitle}</CardTitle>
                    <CardDescription>
                      {layout.readHint} {copy.audited}.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-6">
                    <section aria-labelledby="technical-proposal-title" className="grid gap-2">
                      <h3 id="technical-proposal-title" className="flex items-center gap-2 text-sm font-semibold">
                        <FileText aria-hidden="true" className="size-4" />
                        {copy.technicalDocument}
                      </h3>
                      <TenderPrivateFilePreview
                        key={selectedBid.bidId}
                        copy={{
                          previewFile: copy.previewTechnicalDocument,
                          closePreview: copy.closeTechnicalPreview,
                          download: copy.downloadTechnicalDocument,
                          previewLoading: copy.loadingTechnicalDocument,
                          previewFailed: copy.failedTechnicalDocument,
                          previewUnsupported: copy.unsupportedTechnicalDocument,
                          previewTitle: copy.technicalDocumentPreviewTitle,
                        }}
                        fileLabel={copy.technicalDocument}
                        fileUrl={`/api/tenders/${encodeURIComponent(workspace.tenderId)}/bids/${encodeURIComponent(selectedBid.bidId)}/technical-document`}
                        locale={locale}
                      />
                    </section>

                    <section aria-labelledby="technical-team-title" className="grid gap-2">
                      <h3 id="technical-team-title" className="flex items-center gap-2 text-sm font-semibold">
                        <Users aria-hidden="true" className="size-4" />
                        {copy.team}
                        <span className="text-muted-foreground font-normal">
                          ({formatCount(selectedBid.teamMembers.length)})
                        </span>
                      </h3>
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
                                  <p className="truncate text-sm font-medium">
                                    <bdi dir="auto">{member.name}</bdi>
                                  </p>
                                  <p className="text-muted-foreground text-xs">
                                    <bdi dir="auto">{member.role}</bdi> ·{" "}
                                    {interpolate(copy.cvVersion, { version: member.cv_version })}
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
                                  {memberPreview.status === "ready" &&
                                  memberPreview.format === "image" &&
                                  memberPreview.url ? (
                                    <div className="bg-muted/20 max-h-[min(75vh,900px)] overflow-auto rounded-lg border p-2">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        className="mx-auto h-auto max-w-full object-contain"
                                        src={memberPreview.url}
                                        alt={member.name}
                                        onError={() => {
                                          if (cvPreviewUrl.current !== memberPreview.url) return;
                                          URL.revokeObjectURL(memberPreview.url);
                                          cvPreviewUrl.current = null;
                                          setCvPreview((current) =>
                                            current?.memberId === member.member_id && current.url === memberPreview.url
                                              ? { memberId: member.member_id, status: "unsupported" }
                                              : current,
                                          );
                                        }}
                                      />
                                    </div>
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
                  </CardContent>
                </Card>

                <Card className="lg:sticky lg:top-40">
                  <CardHeader>
                    <CardTitle>{layout.scoreTitle}</CardTitle>
                    <CardDescription>{layout.scoreHint}</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    {activeCriterion ? (
                      <>
                        <nav aria-label={copy.criteriaNavigation} className="grid gap-1.5">
                          {workspace.criteria.map((criterion, index) => {
                            const draft = scores[selectedBid.bidId]?.[criterion.criterionId] ?? {
                              value: "",
                              evidence: "",
                              rationale: "",
                            };
                            const score = Number(draft.value);
                            const complete =
                              draft.value.trim() !== "" &&
                              Number.isFinite(score) &&
                              score >= criterion.minimumScore &&
                              score <= criterion.maximumScore &&
                              (!criterion.evidenceRequired || Boolean(draft.evidence));
                            const active = criterion.criterionId === activeCriterion.criterionId;
                            return (
                              <button
                                aria-current={active ? "step" : undefined}
                                className={cn(
                                  "flex items-center gap-3 rounded-lg border px-3 py-2 text-start transition-colors",
                                  active ? "border-foreground bg-muted" : "hover:bg-muted/60",
                                )}
                                key={criterion.criterionId}
                                onClick={() => setActiveCriterionId(criterion.criterionId)}
                                type="button"
                              >
                                <span
                                  className={cn(
                                    "inline-flex size-6 flex-none items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                                    complete && "border-foreground bg-foreground text-background",
                                  )}
                                >
                                  {complete ? (
                                    <Check aria-hidden="true" className="size-3.5" />
                                  ) : (
                                    formatCount(index + 1)
                                  )}
                                </span>
                                <span className="grid min-w-0 flex-1 gap-0.5">
                                  <span className="truncate text-sm font-medium">
                                    {criterionLabel(criterion.criterionId, criterion.label, locale, criterion.labelAr)}
                                  </span>
                                  <span className="text-muted-foreground text-xs">
                                    {interpolate(copy.weight, { weight: formatScoreBound(criterion.weight) })}
                                  </span>
                                </span>
                                <span className="text-muted-foreground text-xs tabular-nums">
                                  {complete ? formatScoreBound(score) : copy.criterionPending}
                                </span>
                              </button>
                            );
                          })}
                        </nav>

                        {(() => {
                          const criterion = activeCriterion;
                          const label = criterionLabel(
                            criterion.criterionId,
                            criterion.label,
                            locale,
                            criterion.labelAr,
                          );
                          const draft = scores[selectedBid.bidId]?.[criterion.criterionId] ?? {
                            value: "",
                            evidence: "",
                            rationale: "",
                          };
                          const score = Number(draft.value);
                          const inputIssues: string[] = [];
                          if (draft.value.trim() === "") {
                            inputIssues.push(copy.scoreMissing);
                          } else if (
                            !Number.isFinite(score) ||
                            score < criterion.minimumScore ||
                            score > criterion.maximumScore
                          ) {
                            inputIssues.push(
                              interpolate(copy.scoreOutOfRange, {
                                min: formatScoreBound(criterion.minimumScore),
                                max: formatScoreBound(criterion.maximumScore),
                              }),
                            );
                          }
                          if (criterion.evidenceRequired && !draft.evidence) {
                            inputIssues.push(copy.requiredEvidenceMissing);
                          }
                          const evidence = [
                            { id: selectedBid.technicalFileVersionId, label: copy.technicalProposal },
                            ...selectedBid.teamMembers.map((member) => ({
                              id: member.cv_file_version_id,
                              label: `${member.name} · ${member.role} CV`,
                            })),
                          ];
                          return (
                            <fieldset
                              className="bg-muted/30 grid content-start gap-4 rounded-xl border p-4"
                              disabled={pendingBid === selectedBid.bidId}
                              key={`${selectedBid.bidId}:${criterion.criterionId}`}
                            >
                              <legend className="sr-only">{label}</legend>
                              <div className="grid gap-1">
                                <p className="text-muted-foreground text-xs tabular-nums">
                                  {interpolate(copy.criterionPosition, {
                                    current: formatCount(activeCriterionIndex + 1),
                                    total: formatCount(workspace.criteria.length),
                                  })}
                                </p>
                                <h3 className="font-semibold">{label}</h3>
                                <p className="text-muted-foreground text-xs">
                                  {interpolate(copy.weight, { weight: formatScoreBound(criterion.weight) })} ·{" "}
                                  {interpolate(copy.range, {
                                    min: formatScoreBound(criterion.minimumScore),
                                    max: formatScoreBound(criterion.maximumScore),
                                  })}
                                </p>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                                <Label className="grid gap-1.5 text-sm">
                                  {copy.score}
                                  <Input
                                    aria-label={`${label} — ${copy.score}`}
                                    className="text-lg font-semibold tabular-nums"
                                    inputMode="decimal"
                                    max={criterion.maximumScore}
                                    min={criterion.minimumScore}
                                    onChange={(event) =>
                                      updateDraft(selectedBid.bidId, criterion.criterionId, draft, {
                                        value: event.target.value,
                                      })
                                    }
                                    step="any"
                                    type="number"
                                    value={draft.value}
                                  />
                                </Label>
                                {/* UX plan step 4 (owner request 11 Dec 2026): optional evidence shows at once, not in a fold. */}
                                <Label className="grid gap-1.5 text-sm">
                                  <span>
                                    {criterion.evidenceRequired ? copy.evidence : copy.optionalEvidence}
                                    {criterion.evidenceRequired ? <span aria-hidden="true"> *</span> : null}
                                  </span>
                                  <select
                                    aria-label={`${label} — ${copy.evidence}`}
                                    aria-required={criterion.evidenceRequired || undefined}
                                    className="bg-background h-9 rounded-md border px-3 text-sm"
                                    onChange={(event) =>
                                      updateDraft(selectedBid.bidId, criterion.criterionId, draft, {
                                        evidence: event.target.value,
                                      })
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
                              <Label className="grid gap-1.5 text-sm">
                                {copy.rationale}
                                <textarea
                                  aria-label={`${label} — ${copy.rationale}`}
                                  className="bg-background min-h-20 w-full rounded-md border p-3 text-sm"
                                  onChange={(event) =>
                                    updateDraft(selectedBid.bidId, criterion.criterionId, draft, {
                                      rationale: event.target.value,
                                    })
                                  }
                                  placeholder={copy.rationalePlaceholder}
                                  value={draft.rationale}
                                />
                              </Label>
                              {inputIssues.length > 0 ? (
                                <ul
                                  className="text-muted-foreground list-inside list-disc space-y-1 text-xs"
                                  role="status"
                                >
                                  {inputIssues.map((issue) => (
                                    <li key={issue}>{issue}</li>
                                  ))}
                                </ul>
                              ) : null}
                            </fieldset>
                          );
                        })()}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={activeCriterionIndex === 0}
                            onClick={() =>
                              setActiveCriterionId(workspace.criteria[activeCriterionIndex - 1]?.criterionId ?? "")
                            }
                          >
                            {copy.previousCriterion}
                          </Button>
                          <div className="flex flex-wrap gap-2">
                            {nextIncompleteCriterion ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setActiveCriterionId(nextIncompleteCriterion.criterionId)}
                              >
                                {copy.nextIncompleteCriterion}
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              disabled={activeCriterionIndex >= workspace.criteria.length - 1}
                              onClick={() =>
                                setActiveCriterionId(workspace.criteria[activeCriterionIndex + 1]?.criterionId ?? "")
                              }
                            >
                              {copy.nextCriterion}
                            </Button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="text-muted-foreground rounded-lg border p-4 text-sm">{copy.criteriaEmpty}</p>
                    )}
                  </CardContent>
                </Card>
              </div>

              <TenderAlternatives
                tenderId={workspace.tenderId}
                bidId={selectedBid.bidId}
                bidVersion={selectedBid.bidVersion}
                locale={locale}
                timeZone={timeZone}
                mode="review"
                configurationVersion={workspace.configurationVersion}
              />

              <details
                className="group bg-card rounded-xl border"
                key={`ask-${selectedBid.bidId}`}
                open={selectedHistory.length > 0}
              >
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-6 py-4">
                  <MessageSquare aria-hidden="true" className="size-5 flex-none" />
                  <span className="grid flex-1 gap-0.5">
                    <span className="font-semibold">{layout.askTitle}</span>
                    <span className="text-muted-foreground text-sm">{copy.clarificationIntro}</span>
                  </span>
                  {selectedHistory.length > 0 ? (
                    <Badge variant="secondary">
                      {interpolate(layout.askCount, { count: formatCount(selectedHistory.length) })}
                    </Badge>
                  ) : null}
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                  />
                </summary>
                <div className="grid gap-6 border-t px-6 py-5 lg:grid-cols-2">
                  <form
                    className="grid content-start gap-3"
                    onChange={() => markDirty(`tender-clarification:${selectedBid.bidId}`)}
                    onSubmit={(event) => requestClarification(event, selectedBid)}
                  >
                    <h3 className="text-sm font-semibold">{copy.clarification}</h3>
                    <Label className="grid gap-1.5">
                      {copy.recipient}
                      <Input
                        autoComplete="email"
                        dir="ltr"
                        disabled={pendingClarificationBid === selectedBid.bidId}
                        name="recipient"
                        required
                        type="email"
                      />
                    </Label>
                    <Label className="grid gap-1.5">
                      {copy.question}
                      <textarea
                        className="bg-background min-h-24 w-full rounded-md border p-3 text-sm"
                        disabled={pendingClarificationBid === selectedBid.bidId}
                        maxLength={10000}
                        name="content"
                        required
                      />
                    </Label>
                    <Label className="grid gap-1.5">
                      {copy.deadline}
                      <Input
                        dir="ltr"
                        disabled={pendingClarificationBid === selectedBid.bidId}
                        name="response_deadline"
                        type="datetime-local"
                      />
                    </Label>
                    <ProjectTimeZoneNote
                      locale={locale}
                      timeZone={timeZone}
                      className="text-muted-foreground text-xs"
                    />
                    <Button
                      className="w-fit"
                      disabled={pendingClarificationBid === selectedBid.bidId}
                      type="submit"
                      variant="outline"
                    >
                      {pendingClarificationBid === selectedBid.bidId ? copy.recording : copy.recordClarification}
                    </Button>
                  </form>
                  <div className="grid content-start gap-2">
                    <h3 className="text-sm font-semibold">{copy.history}</h3>
                    {selectedHistory.length === 0 ? (
                      <p className="text-muted-foreground text-sm">{layout.askNone}</p>
                    ) : (
                      selectedHistory.map((request) => (
                        <article className="bg-muted/50 grid gap-2 rounded-lg p-3 text-sm" key={request.requestId}>
                          <p className="font-medium" dir="auto">
                            {request.recipient} · {formatProjectDateTime(request.requestedAt, locale, timeZone)}
                          </p>
                          <p dir="auto" className="whitespace-pre-wrap">
                            {request.content}
                          </p>
                          {request.responseDeadline ? (
                            <p className="text-muted-foreground text-xs">
                              {interpolate(copy.responseDue, {
                                date: formatProjectDateTime(request.responseDeadline, locale, timeZone),
                              })}
                            </p>
                          ) : null}
                          {request.responses.map((reply) => (
                            <p className="border-s-2 ps-3" key={reply.responseId}>
                              {interpolate(copy.response, { number: reply.responseNumber })}: {reply.responseText}
                            </p>
                          ))}
                        </article>
                      ))
                    )}
                  </div>
                </div>
              </details>
            </>
          ) : null}
        </>
      )}

      {message && !selectedBid ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </main>
  );
}
