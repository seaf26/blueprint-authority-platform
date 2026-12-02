"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronDown } from "lucide-react";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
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
  const selectedBidScores = selectedBid ? scores[selectedBid.bidId] ?? {} : {};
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
  const formatCount = (value: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(value);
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
      ? [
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
        }) ?? null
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
      } else {
        setMessage(copy.clarificationFailed);
      }
    } catch {
      setMessage(copy.clarificationUnconfirmed);
    } finally {
      setPendingClarificationBid(null);
    }
  }

  return (
    <main className="mx-auto grid w-full max-w-7xl gap-5" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
      {hasUnsavedChanges ? <Alert role="status"><AlertDescription>{copy.unsavedPageChanges}</AlertDescription></Alert> : null}
      <header className="space-y-3">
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
        <>
          <section aria-label={copy.filterBids} className="grid gap-3 rounded-xl border bg-muted/20 p-4 md:grid-cols-[minmax(0,1fr)_minmax(12rem,0.55fr)_auto] md:items-end">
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
          </section>

          <div id="technical-bid-list">
            {visibleBids.length === 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>{copy.noMatchingBids}</CardTitle>
                  <CardDescription>{copy.noMatchingBidsDescription}</CardDescription>
                </CardHeader>
              </Card>
            ) : selectedBid ? (
              <>
                <section aria-label={copy.selectBid} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleBids.map((bid) => {
                    const index = workspace.bids.findIndex((candidate) => candidate.bidId === bid.bidId);
                    const selected = bid.bidId === selectedBid.bidId;
                    const status =
                      bid.weightedScorePercentage === null
                        ? copy.notAssessed
                        : formatPercentage(bid.weightedScorePercentage);
                    return (
                      <Button
                        key={bid.bidId}
                        aria-pressed={selected}
                        className="h-auto justify-between gap-3 px-4 py-3 text-start"
                        onClick={() => {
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
                        }}
                        type="button"
                        variant={selected ? "default" : "outline"}
                      >
                        <span className="grid min-w-0 gap-1">
                          <span className="font-medium">{interpolate(copy.bid, { number: index + 1 })}</span>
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
                        score: formatScore(selectedBid.weightedScorePercentage),
                      })}
                </Badge>
              </CardHeader>

              <CardContent className="grid gap-6">
                <details className="group rounded-xl border p-4" key={selectedBid.bidId}>
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-medium">
                    <span>{copy.submissionMaterials}</span>
                    <span className="text-muted-foreground text-sm font-normal">
                      {interpolate(copy.submissionMaterialsCount, {
                        files: formatCount(1 + selectedBid.teamMembers.length),
                        members: formatCount(selectedBid.teamMembers.length),
                      })}
                    </span>
                    <ChevronDown aria-hidden="true" className="ms-auto size-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
                  </summary>
                  <div className="mt-4 grid gap-5">
                <section className="grid gap-2" aria-label={copy.technicalDocument}>
                  <p className="text-muted-foreground text-xs">{copy.audited}</p>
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
                              <p className="truncate text-sm font-medium"><bdi dir="auto">{member.name}</bdi></p>
                              <p className="text-muted-foreground text-xs">
                                <bdi dir="auto">{member.role}</bdi> · {interpolate(copy.cvVersion, { version: member.cv_version })}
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
                              {memberPreview.status === "ready" && memberPreview.format === "image" && memberPreview.url ? (
                                <div className="max-h-[min(75vh,900px)] overflow-auto rounded-lg border bg-muted/20 p-2">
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
                  </div>
                </details>

                <section aria-label={copy.scoring} className="grid gap-3">
                  <div className="flex flex-wrap items-end justify-between gap-2 border-b pb-3">
                    <div>
                      <h2 className="font-semibold">{copy.scoring}</h2>
                      <p className="text-muted-foreground text-xs">
                        {interpolate(copy.criteriaRequired, { count: workspace.criteria.length })}
                      </p>
                      <p className="text-muted-foreground mt-1 text-xs" aria-live="polite">
                        {interpolate(copy.criteriaProgress, {
                          complete: formatCount(completeCriterionCount),
                          total: formatCount(workspace.criteria.length),
                        })}
                      </p>
                      {hasUnsavedScores ? (
                        <p className="mt-1 text-amber-700 text-xs dark:text-amber-300" role="status">
                          {copy.unsavedChanges}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-sm" aria-live="polite">
                      <span className="text-muted-foreground">{copy.scorePreview}: </span>
                      <strong className="tabular-nums">
                        {draftPercentage === null ? "—" : formatPercentage(draftPercentage)}
                      </strong>
                    </div>
                  </div>

                  {activeCriterion ? (
                    <div className="grid gap-4 md:grid-cols-[minmax(12rem,0.8fr)_minmax(0,2fr)]">
                      <nav
                        aria-label={copy.criteriaNavigation}
                        className="flex gap-1.5 overflow-x-auto pb-1 md:grid md:content-start md:overflow-visible md:pb-0"
                      >
                        {workspace.criteria.map((criterion) => {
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
                            <Button
                              aria-current={active ? "step" : undefined}
                              className="h-auto min-h-12 min-w-40 shrink-0 justify-between gap-2 px-3 py-2 text-start md:min-w-0"
                              key={criterion.criterionId}
                              onClick={() => setActiveCriterionId(criterion.criterionId)}
                              type="button"
                              variant={active ? "secondary" : "ghost"}
                            >
                              <span className="grid min-w-0 gap-1">
                                <span className="truncate text-sm font-medium">
                                  {criterionLabel(criterion.criterionId, criterion.label, locale, criterion.labelAr)}
                                </span>
                                <span className="text-muted-foreground text-xs">
                                  {interpolate(copy.weight, { weight: formatScoreBound(criterion.weight) })}
                                </span>
                              </span>
                              <Badge className="shrink-0" variant={complete ? "outline" : "secondary"}>
                                {complete ? copy.criterionComplete : copy.criterionPending}
                              </Badge>
                            </Button>
                          );
                        })}
                      </nav>

                      {(() => {
                        const criterion = activeCriterion;
                        const label = criterionLabel(criterion.criterionId, criterion.label, locale, criterion.labelAr);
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
                          inputIssues.push(interpolate(copy.scoreOutOfRange, {
                            min: formatScoreBound(criterion.minimumScore),
                            max: formatScoreBound(criterion.maximumScore),
                          }));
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
                            className="grid content-start gap-4 rounded-xl border p-4"
                            disabled={pendingBid === selectedBid.bidId}
                            key={`${selectedBid.bidId}:${criterion.criterionId}`}
                          >
                            <legend className="sr-only">{label}</legend>
                            <div className="grid gap-1">
                              <h3 className="font-semibold">{label}</h3>
                              <p className="text-muted-foreground text-xs">
                                {interpolate(copy.weight, { weight: formatScoreBound(criterion.weight) })} ·{" "}
                                {interpolate(copy.range, {
                                  min: formatScoreBound(criterion.minimumScore),
                                  max: formatScoreBound(criterion.maximumScore),
                                })}
                              </p>
                            </div>
                            <div className="grid gap-3 md:grid-cols-2">
                              <Label className="grid gap-1.5 text-sm">
                                {copy.score}
                                <Input
                                  aria-label={`${label} — ${copy.score}`}
                                  inputMode="decimal"
                                  max={criterion.maximumScore}
                                  min={criterion.minimumScore}
                                  onChange={(event) => {
                                    markDirty("tender-technical-scores");
                                    setScores((state) => ({
                                      ...state,
                                      [selectedBid.bidId]: {
                                        ...state[selectedBid.bidId],
                                        [criterion.criterionId]: { ...draft, value: event.target.value },
                                      },
                                    }));
                                  }}
                                  step="any"
                                  type="number"
                                  value={draft.value}
                                />
                              </Label>
                              {criterion.evidenceRequired ? (
                                <Label className="grid gap-1.5 text-sm">
                                  {copy.evidence} <span aria-hidden="true">*</span>
                                  <select
                                    aria-label={`${label} — ${copy.evidence}`}
                                    aria-required="true"
                                    className="bg-background h-9 rounded-md border px-3 text-sm"
                                    onChange={(event) => {
                                      markDirty("tender-technical-scores");
                                      setScores((state) => ({
                                        ...state,
                                        [selectedBid.bidId]: {
                                          ...state[selectedBid.bidId],
                                          [criterion.criterionId]: { ...draft, evidence: event.target.value },
                                        },
                                      }));
                                    }}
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
                              ) : (
                                <details className="group rounded-md border px-3 py-2">
                                  <summary className="flex min-h-8 cursor-pointer items-center justify-between gap-3 text-sm">
                                    <span>{draft.evidence ? copy.optionalEvidenceSelected : copy.optionalEvidence}</span>
                                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
                                  </summary>
                                  <Label className="mt-3 grid gap-1.5 text-sm">
                                    {copy.evidence}
                                    <select
                                      aria-label={`${label} — ${copy.evidence}`}
                                      className="bg-background h-9 rounded-md border px-3 text-sm"
                                      onChange={(event) => {
                                        markDirty("tender-technical-scores");
                                        setScores((state) => ({
                                          ...state,
                                          [selectedBid.bidId]: {
                                            ...state[selectedBid.bidId],
                                            [criterion.criterionId]: { ...draft, evidence: event.target.value },
                                          },
                                        }));
                                      }}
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
                                </details>
                              )}
                            </div>
                            <details className="group">
                              <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-xs underline-offset-4 hover:underline">
                                {copy.rationale}
                              </summary>
                              <textarea
                                aria-label={`${label} — ${copy.rationale}`}
                                className="bg-background mt-2 min-h-20 w-full rounded-md border p-3 text-sm"
                                onChange={(event) => {
                                  markDirty("tender-technical-scores");
                                  setScores((state) => ({
                                    ...state,
                                    [selectedBid.bidId]: {
                                      ...state[selectedBid.bidId],
                                      [criterion.criterionId]: { ...draft, rationale: event.target.value },
                                    },
                                  }));
                                }}
                                placeholder={copy.rationalePlaceholder}
                                value={draft.rationale}
                              />
                            </details>
                            {inputIssues.length > 0 ? (
                              <ul className="text-muted-foreground list-inside list-disc space-y-1 text-xs" role="status">
                                {inputIssues.map((issue) => <li key={issue}>{issue}</li>)}
                              </ul>
                            ) : null}
                          </fieldset>
                        );
                      })()}
                    </div>
                  ) : (
                    <p className="text-muted-foreground rounded-lg border p-4 text-sm">{copy.criteriaEmpty}</p>
                  )}

                  {activeCriterion ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={activeCriterionIndex === 0}
                        onClick={() => setActiveCriterionId(workspace.criteria[activeCriterionIndex - 1]?.criterionId ?? "")}
                      >
                        {copy.previousCriterion}
                      </Button>
                      <span className="text-muted-foreground text-xs tabular-nums" aria-current="step">
                        {interpolate(copy.criterionPosition, {
                          current: formatCount(activeCriterionIndex + 1),
                          total: formatCount(workspace.criteria.length),
                        })}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!nextIncompleteCriterion}
                        onClick={() => {
                          if (nextIncompleteCriterion) setActiveCriterionId(nextIncompleteCriterion.criterionId);
                        }}
                      >
                        {copy.nextIncompleteCriterion}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={activeCriterionIndex >= workspace.criteria.length - 1}
                        onClick={() => setActiveCriterionId(workspace.criteria[activeCriterionIndex + 1]?.criterionId ?? "")}
                      >
                        {copy.nextCriterion}
                      </Button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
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

                <details className="rounded-xl border p-4">
                  <summary className="cursor-pointer font-medium">{copy.clarification}</summary>
                  <p className="text-muted-foreground my-2 text-sm">{copy.clarificationIntro}</p>
                  <form className="grid gap-3 pt-2" onChange={() => markDirty(`tender-clarification:${selectedBid.bidId}`)} onSubmit={(event) => requestClarification(event, selectedBid)}>
                    <Label className="grid gap-1.5">
                      {copy.recipient}
                      <Input autoComplete="email" dir="ltr" disabled={pendingClarificationBid === selectedBid.bidId} name="recipient" required type="email" />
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
                      <Input dir="ltr" disabled={pendingClarificationBid === selectedBid.bidId} name="response_deadline" type="datetime-local" />
                    </Label>
                    <ProjectTimeZoneNote locale={locale} timeZone={timeZone} className="text-muted-foreground text-xs" />
                    <Button className="w-fit" disabled={pendingClarificationBid === selectedBid.bidId} type="submit" variant="outline">
                      {pendingClarificationBid === selectedBid.bidId ? copy.recording : copy.recordClarification}
                    </Button>
                  </form>
                  <div className="mt-5 grid gap-2">
                    <h3 className="text-sm font-semibold">{copy.history}</h3>
                    {history
                      .filter((request) => request.bidId === selectedBid.bidId)
                      .map((request) => {
                        const date = formatProjectDateTime(request.requestedAt, locale, timeZone);
                        return (
                          <article className="bg-muted/50 grid gap-2 rounded-lg p-3 text-sm" key={request.requestId}>
                            <p className="font-medium" dir="auto">
                              {request.recipient} · {date}
                            </p>
                            <p dir="auto" className="whitespace-pre-wrap">{request.content}</p>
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
                        );
                      })}
                  </div>
                </details>
              </CardContent>
            </Card>
            <TenderAlternatives
              tenderId={workspace.tenderId}
              bidId={selectedBid.bidId}
              bidVersion={selectedBid.bidVersion}
              locale={locale}
              timeZone={timeZone}
              mode="review"
              configurationVersion={workspace.configurationVersion}
            />
          </>
            ) : null}
          </div>
        </>
      )}

      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </main>
  );
}
