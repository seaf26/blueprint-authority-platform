"use client";

import { useCallback, useEffect, useState } from "react";

import { cn } from "cn";
import { CheckIcon, CircleCheckIcon, CopyIcon, RotateCwIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react";

import { AiAllowance, AiMark, AiWorkingSteps } from "@/components/ai/ai-parts";
import { TRACE_CONTENT_RTL } from "@/components/ai-elements/plan";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken, formatDate } from "@/lib/onboarding-client";

/**
 * Spec 361 (AI job 8): AI review of the opened bid prices for the committee chair, the owner procurement manager and the
 * owner CEO. Owner decisions 18 Dec 2026: only after opening; may name a better choice (shown with an "AI's pick" badge
 * in the bid list); saved with every version kept; never in the award report; the CEO awards.
 *
 * Owner redesign 18 Dec 2026 ("too much information, hard to read"): the answer first (lowest bid, spread, points to
 * check), the AI's pick as a short card with one thing to check, and one filterable table of findings instead of four
 * long lists. AI Elements patterns: folded steps with the bids read, copy / write-again actions, a suggestion.
 */
export const priceReviewCopy = {
  en: {
    title: "AI price review",
    help: "The AI reads the opened prices and shows where the bids differ, unusual rates and risks. It can name the bid it sees as the better choice. The CEO awards.",
    write: "Write review",
    writeAgain: "Write again",
    copy: "Copy review",
    copied: "Copied",
    working: "Reviewing the opened prices…",
    steps: [
      "Reading every bid's priced BOQ",
      "Comparing rates line by line",
      "Looking for risks and missing lines",
      "Writing the review",
    ],
    meta: "Version {version} · {by} · {at}",
    versionLabel: "Version",
    latest: "{version} (latest)",
    lowest: "Lowest bid",
    spread: "Lowest to highest",
    pricedBids: "{count} priced bids",
    lowestEmpty: "{company} · not priced: {n}",
    pickEmpty: "Lines this bid left without a price: {n}. Priced at the others' average, its total would be {total}.",
    toCheck: "To check before deciding",
    toCheckNone: "Nothing to check",
    toCheckSome: "Missing lines and unusual rates",
    made: "Reviewed {bids} priced BOQs · {lines} lines",
    madeSteps: [
      "Read each bid's priced BOQ after the envelopes were opened",
      "Compared the rates line by line",
      "Looked for risks and missing lines",
      "Wrote the review; figures not in the bids were removed",
    ],
    sources: "Bids read",
    summary: "Summary",
    pick: "AI's view: the better choice",
    noPick: "The AI did not name a better choice from the prices.",
    checkFirst: "Before deciding:",
    found: "What the AI found",
    filters: { all: "All", check: "Check before deciding", difference: "Differences", risk: "Risks" },
    columns: { line: "Line", note: "What was found", bidder: "Bidder", rate: "Rate vs the others" },
    kinds: { missing: "Missing", check: "Check", difference: "Difference", risk: "Risk" },
    allBids: "All bids",
    noFindings: "Nothing found.",
    suggestLocale: "Write it in Arabic",
    otherLocale: "ar" as DashboardLocale,
    next: "Next",
    badge: "AI's pick",
    note: "Written by AI from the opened prices only (not technical scores). It can be wrong and decides nothing. The CEO awards. Saved with the tender; not in the award report.",
    left: "{count} AI answers left this month",
    unreadable: "This version could not be read.",
    failed: {
      PRICE_REVIEW_NOTHING_PRICED: "No opened bid has prices from the BOQ sheet.",
      ASSISTANT_DECLINED: "The AI could not review these prices.",
      ASSISTANT_LIMIT_REACHED: "Your company has used this month's AI answers.",
      ASSISTANT_UNAVAILABLE: "The AI did not answer. Try again in a moment.",
      ASSISTANT_DISABLED: "The AI is turned off.",
      other: "The review could not be written. Try again.",
    },
  },
  ar: {
    title: "مراجعة الأسعار بالذكاء الاصطناعي",
    help: "يقرأ الذكاء الاصطناعي الأسعار بعد فتح المظاريف ويوضح أين تختلف العطاءات، والأسعار غير المعتادة، والمخاطر. ويمكنه ذكر العطاء الذي يراه أفضل. الترسية للمدير التنفيذي.",
    write: "اكتب المراجعة",
    writeAgain: "اكتبها من جديد",
    copy: "نسخ المراجعة",
    copied: "تم النسخ",
    working: "جارٍ مراجعة الأسعار المفتوحة…",
    steps: ["قراءة مقايسة كل عطاء", "مقارنة الأسعار بندًا بندًا", "البحث عن المخاطر والبنود الناقصة", "كتابة المراجعة"],
    meta: "النسخة {version} · {by} · {at}",
    versionLabel: "النسخة",
    latest: "{version} (الأحدث)",
    lowest: "أقل عطاء",
    spread: "الفرق بين الأقل والأعلى",
    pricedBids: "{count} عطاءات مسعّرة",
    lowestEmpty: "{company} · بدون سعر: {n}",
    pickEmpty: "بنود تركها هذا العطاء بدون سعر: {n}. بمتوسط أسعار الآخرين يصبح إجماليه {total}.",
    toCheck: "نقاط تحتاج مراجعة قبل القرار",
    toCheckNone: "لا شيء للمراجعة",
    toCheckSome: "بنود ناقصة وأسعار غير معتادة",
    made: "راجع {bids} مقايسات مسعّرة · {lines} بندًا",
    madeSteps: [
      "قرأ مقايسة كل عطاء بعد فتح المظاريف",
      "قارن الأسعار بندًا بندًا",
      "بحث عن المخاطر والبنود الناقصة",
      "كتب المراجعة، وحُذفت أي أرقام ليست في العطاءات",
    ],
    sources: "العطاءات المقروءة",
    summary: "الخلاصة",
    pick: "رأي الذكاء الاصطناعي: الاختيار الأفضل",
    noPick: "لم يذكر الذكاء الاصطناعي اختيارًا أفضل من الأسعار.",
    checkFirst: "قبل القرار:",
    found: "ما وجده الذكاء الاصطناعي",
    filters: { all: "الكل", check: "تحقق قبل القرار", difference: "فروق", risk: "مخاطر" },
    columns: { line: "البند", note: "الملاحظة", bidder: "المقاول", rate: "السعر مقابل الآخرين" },
    kinds: { missing: "ناقص", check: "تحقق", difference: "فرق", risk: "خطر" },
    allBids: "الكل",
    noFindings: "لا شيء.",
    suggestLocale: "اكتبها بالإنجليزية",
    otherLocale: "en" as DashboardLocale,
    next: "التالي",
    badge: "اختيار الذكاء الاصطناعي",
    note: "كتبه الذكاء الاصطناعي من الأسعار المفتوحة فقط (وليس الدرجات الفنية). قد يخطئ ولا يقرر شيئًا. الترسية للمدير التنفيذي. يُحفظ مع المناقصة ولا يدخل تقرير الترسية.",
    left: "متبقٍ {count} إجابة هذا الشهر",
    unreadable: "تعذّرت قراءة هذه النسخة.",
    failed: {
      PRICE_REVIEW_NOTHING_PRICED: "لا يوجد عطاء مفتوح مسعّر من المقايسة.",
      ASSISTANT_DECLINED: "تعذّر على الذكاء الاصطناعي مراجعة هذه الأسعار.",
      ASSISTANT_LIMIT_REACHED: "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
      ASSISTANT_UNAVAILABLE: "لم يرد الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.",
      ASSISTANT_DISABLED: "الذكاء الاصطناعي متوقف.",
      other: "تعذّرت كتابة المراجعة. حاول مرة أخرى.",
    },
  },
} as const;

type Kind = "missing" | "check" | "difference" | "risk";
type Finding = {
  kind: Kind;
  ref: string;
  line: string;
  bidId: string | null;
  company: string;
  note: string;
  rate: string | null;
  others: string[];
};
type Pick = { bidId: string; company: string; reasons: string[]; checkFirst?: string };
type Content = {
  format?: number;
  overview: string;
  pick: Pick | null;
  findings?: Finding[];
  totals?: { bidId: string; company: string; total: string; emptyLines?: number; adjustedTotal?: string }[];
  linesReviewed?: number;
  currency?: string;
  // Version 1 reviews (written before the redesign) keep four lists.
  differences?: string[];
  outliers?: string[];
  risks?: string[];
  gaps?: string[];
};
type Version = { version: number; createdAt: string; requestedBy: string; locale: string };
type Review = Version & { content: Content | null };
type Data = {
  available: boolean;
  remainingThisMonth: number;
  pickedBidId: string | null;
  versions: Version[];
  review: Review | null;
};
type Filter = "all" | "check" | "difference" | "risk";

/** Findings of either format; version 1 lists become rows with only the note. */
export function findingsOf(content: Content): Finding[] {
  if (content.findings) return content.findings;
  const row =
    (kind: Kind) =>
    (note: string): Finding => ({ kind, ref: "", line: "", bidId: null, company: "", note, rate: null, others: [] });
  return [
    ...(content.gaps ?? []).map(row("missing")),
    ...(content.outliers ?? []).map(row("check")),
    ...(content.differences ?? []).map(row("difference")),
    ...(content.risks ?? []).map(row("risk")),
  ];
}

const kindStyle: Record<Kind, string> = {
  missing: "bg-destructive/10 text-destructive",
  check: "bg-warning-bg text-warning",
  difference: "bg-info-bg text-info",
  risk: "bg-muted text-foreground",
};

function inFilter(kind: Kind, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "check") return kind === "missing" || kind === "check";
  return kind === filter;
}

function Tile({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div
      className={cn("flex flex-col gap-1 rounded-lg border p-4", warn ? "border-warning/30 bg-warning-bg" : "bg-card")}
    >
      <span className={cn("text-xs", warn ? "text-warning" : "text-muted-foreground")}>{label}</span>
      {sub ? <span className="truncate text-sm font-semibold">{sub}</span> : null}
      <bdi className={cn("font-mono text-2xl font-semibold tabular-nums", warn && "text-warning")} dir="ltr">
        {value}
      </bdi>
    </div>
  );
}

export function PriceReviewCard({
  tenderId,
  locale,
  onPick,
}: {
  tenderId: string;
  locale: DashboardLocale;
  onPick: (bidId: string | null) => void;
}) {
  const copy = priceReviewCopy[locale];
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [copied, setCopied] = useState(false);
  const tag = locale === "ar" ? "ar-EG" : "en-GB";
  const count = new Intl.NumberFormat(tag);
  const figure = (value: string | null | undefined, digits = 2) =>
    value === null || value === undefined || value === "" || Number.isNaN(Number(value))
      ? "—"
      : Number(value).toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const path = `/api/tenders/${encodeURIComponent(tenderId)}/opening-session/price-review`;

  const load = useCallback(
    async (version?: number) => {
      try {
        const response = await fetch(version ? `${path}?version=${version}` : path, { cache: "no-store" });
        const result = (await response.json().catch(() => null)) as { status?: string; data?: Data } | null;
        if (response.ok && result?.status === "ok" && result.data) {
          setData(result.data);
          onPick(result.data.pickedBidId);
        }
      } catch {
        // Not shown: nothing to review, or not for this viewer.
      }
    },
    [path, onPick],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Only the chair, the procurement manager and the CEO get an answer; everyone else sees nothing.
  if (!data) return null;

  async function write(language: DashboardLocale = locale) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const response = await fetch(path, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
        body: JSON.stringify({ locale: language }),
      });
      const result = (await response.json().catch(() => null)) as {
        status?: string;
        code?: string;
        data?: Data;
      } | null;
      if (response.ok && result?.status === "ok" && result.data) {
        setData(result.data);
        setFilter("all");
        onPick(result.data.pickedBidId);
      } else {
        const code = (result?.code ?? "other") as keyof typeof copy.failed;
        setProblem(copy.failed[code in copy.failed ? code : "other"]);
      }
    } catch {
      setProblem(copy.failed.other);
    } finally {
      setBusy(false);
    }
  }

  const review = data.review;
  const content = review?.content ?? null;
  // Notes often start with a company name in English: follow the review's language, not the first letter.
  const dir = review?.locale === "ar" ? "rtl" : "ltr";
  const findings = content ? findingsOf(content) : [];
  const shown = findings.filter((finding) => inFilter(finding.kind, filter));
  const totals = content?.totals ?? [];
  const lowest = totals[0];
  const pickBid = totals.find((bid) => bid.bidId === content?.pick?.bidId);
  const highest = totals[totals.length - 1];
  const spread =
    lowest && highest && Number(lowest.total) > 0
      ? ((Number(highest.total) - Number(lowest.total)) / Number(lowest.total)) * 100
      : null;
  const toCheck = findings.filter((finding) => finding.kind === "missing" || finding.kind === "check").length;
  const filters: Filter[] = ["all", "check", "difference", "risk"];

  async function copyText() {
    if (!content) return;
    const lines = [
      content.overview,
      content.pick
        ? `${copy.pick}: ${content.pick.company}. ${content.pick.reasons.join(" ")} ${content.pick.checkFirst ?? ""}`.trim()
        : "",
      ...findings.map((finding) =>
        [
          copy.kinds[finding.kind],
          finding.ref && `${finding.ref} ${finding.line}`,
          finding.company,
          finding.note,
          finding.rate,
        ]
          .filter(Boolean)
          .join(" — "),
      ),
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // The browser refused the clipboard: nothing to do.
    }
  }

  return (
    <Card data-testid="price-review">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <AiMark className="size-9 rounded-lg" />
          <div className="min-w-0">
            <CardTitle className="text-base">{copy.title}</CardTitle>
            <CardDescription>
              {review
                ? copy.meta
                    .replace("{version}", count.format(review.version))
                    .replace("{by}", review.requestedBy)
                    .replace("{at}", formatDate(review.createdAt, locale))
                : copy.help}
            </CardDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.versions.length > 1 ? (
            <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
              {copy.versionLabel}
              <select
                className="bg-background text-foreground h-8 rounded-md border px-2 text-sm"
                disabled={busy}
                onChange={(event) => void load(Number(event.target.value))}
                value={review?.version ?? ""}
              >
                {data.versions.map((version, index) => (
                  <option key={version.version} value={version.version}>
                    {index === 0
                      ? copy.latest.replace("{version}", count.format(version.version))
                      : count.format(version.version)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {content ? (
            <Button
              aria-label={copied ? copy.copied : copy.copy}
              onClick={() => void copyText()}
              size="icon"
              title={copy.copy}
              type="button"
              variant="ghost"
            >
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            </Button>
          ) : null}
          <Button
            disabled={!data.available || busy}
            onClick={() => void write()}
            size="sm"
            type="button"
            variant={review ? "outline" : "default"}
          >
            {review ? <RotateCwIcon aria-hidden /> : <SparklesIcon aria-hidden />}
            {review ? copy.writeAgain : copy.write}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 pt-5 text-sm">
        {!review && data.available ? (
          <div>
            <AiAllowance>{copy.left.replace("{count}", count.format(data.remainingThisMonth))}</AiAllowance>
          </div>
        ) : null}
        {problem ? (
          <p className="text-destructive" role="alert">
            {problem}
          </p>
        ) : null}

        {busy ? (
          <div aria-live="polite" className="flex flex-col gap-3">
            <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.working} />
            <div aria-hidden className="flex flex-col gap-2">
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-2/3" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-20" />
                <Skeleton className="h-20" />
              </div>
            </div>
          </div>
        ) : null}

        {review && !busy ? (
          content ? (
            <>
              {lowest ? (
                <section className="grid gap-3 sm:grid-cols-3">
                  <Tile
                    label={copy.lowest}
                    sub={
                      lowest.emptyLines
                        ? copy.lowestEmpty
                            .replace("{company}", lowest.company)
                            .replace("{n}", count.format(lowest.emptyLines))
                        : lowest.company
                    }
                    value={`${figure(lowest.total, 0)} ${content.currency ?? ""}`.trim()}
                    warn={Boolean(lowest.emptyLines)}
                  />
                  <Tile
                    label={copy.spread}
                    sub={copy.pricedBids.replace("{count}", count.format(totals.length))}
                    value={spread === null ? "—" : `${spread.toLocaleString(tag, { maximumFractionDigits: 1 })}%`}
                  />
                  <Tile
                    label={copy.toCheck}
                    sub={toCheck ? copy.toCheckSome : copy.toCheckNone}
                    value={count.format(toCheck)}
                    warn={toCheck > 0}
                  />
                </section>
              ) : null}

              {totals.length ? (
                <Trace className="bg-muted/30 rounded-lg border px-3 py-2">
                  <TraceCollapsible>
                    <TraceCollapsibleTrigger>
                      <TraceLine>
                        <TraceIcon>
                          <CircleCheckIcon className="text-success" />
                        </TraceIcon>
                        <TraceTitle className="whitespace-normal">
                          {copy.made
                            .replace("{bids}", count.format(totals.length))
                            .replace("{lines}", count.format(content.linesReviewed ?? 0))}
                        </TraceTitle>
                      </TraceLine>
                    </TraceCollapsibleTrigger>
                    <TraceCollapsibleContent className={TRACE_CONTENT_RTL}>
                      <Trace className="gap-1.5">
                        {copy.madeSteps.map((step) => (
                          <TraceLine className="text-xs" key={step}>
                            <TraceIcon>
                              <CircleCheckIcon />
                            </TraceIcon>
                            <TraceTitle className="whitespace-normal">{step}</TraceTitle>
                          </TraceLine>
                        ))}
                        <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
                          {copy.sources}
                          {totals.map((bid) => (
                            <span className="bg-background rounded-full border px-2 py-0.5" key={bid.bidId}>
                              {bid.company}
                            </span>
                          ))}
                        </div>
                      </Trace>
                    </TraceCollapsibleContent>
                  </TraceCollapsible>
                </Trace>
              ) : null}

              <section className="grid gap-4 lg:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <h3 className="text-muted-foreground text-xs font-semibold">{copy.summary}</h3>
                  {content.overview ? (
                    <p className="max-w-prose text-base leading-relaxed" dir={dir}>
                      {content.overview}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-3 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground text-xs font-semibold">{copy.pick}</span>
                    {content.pick ? <span className="text-base font-semibold">{content.pick.company}</span> : null}
                  </div>
                  {content.pick ? (
                    <>
                      <ul className="flex flex-col gap-1.5">
                        {content.pick.reasons.map((reason) => (
                          <li className="flex items-start gap-2" dir={dir} key={reason}>
                            <CheckIcon aria-hidden className="text-success mt-0.5 size-4 shrink-0" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                      {pickBid?.emptyLines && pickBid.adjustedTotal ? (
                        <p className="bg-warning-bg text-warning flex items-start gap-2 rounded-md px-3 py-2">
                          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                          <span>
                            {copy.pickEmpty
                              .replace("{n}", count.format(pickBid.emptyLines))
                              .replace(
                                "{total}",
                                `${figure(pickBid.adjustedTotal, 0)} ${content.currency ?? ""}`.trim(),
                              )}
                          </span>
                        </p>
                      ) : null}
                      {content.pick.checkFirst ? (
                        <p className="bg-warning-bg text-warning flex items-start gap-2 rounded-md px-3 py-2" dir={dir}>
                          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                          <span>
                            <strong>{copy.checkFirst}</strong> {content.pick.checkFirst}
                          </span>
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-muted-foreground">{copy.noPick}</p>
                  )}
                </div>
              </section>

              <section className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold">{copy.found}</h3>
                  <fieldset aria-label={copy.found} className="m-0 flex border-0 p-0 flex-wrap gap-1.5">
                    {filters.map((key) => {
                      const size = findings.filter((finding) => inFilter(finding.kind, key)).length;
                      return (
                        <Button
                          aria-pressed={filter === key}
                          className="h-8 rounded-full"
                          key={key}
                          onClick={() => setFilter(key)}
                          size="sm"
                          type="button"
                          variant={filter === key ? "default" : "outline"}
                        >
                          {copy.filters[key]}
                          <bdi className="font-mono tabular-nums">{count.format(size)}</bdi>
                        </Button>
                      );
                    })}
                  </fieldset>
                </div>
                {shown.length ? (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full min-w-[600px] text-sm">
                      <thead className="bg-muted/60 text-muted-foreground text-xs">
                        <tr>
                          <th className="w-[30%] px-3 py-2 text-start font-semibold" scope="col">
                            {copy.columns.line}
                          </th>
                          <th className="w-[36%] px-3 py-2 text-start font-semibold" scope="col">
                            {copy.columns.note}
                          </th>
                          <th className="w-[16%] px-3 py-2 text-start font-semibold" scope="col">
                            {copy.columns.bidder}
                          </th>
                          <th className="w-[18%] px-3 py-2 text-end font-semibold" scope="col">
                            {copy.columns.rate}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map((finding, index) => (
                          <tr
                            className="border-t align-top"
                            key={`${finding.kind}-${finding.ref}-${finding.bidId}-${index}`}
                          >
                            <th className="px-3 py-3 text-start font-normal" scope="row">
                              {finding.ref ? (
                                <span className="flex flex-col">
                                  <bdi className="text-muted-foreground font-mono text-xs">{finding.ref}</bdi>
                                  <span className="line-clamp-2 font-medium" title={finding.line}>
                                    {finding.line}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </th>
                            <td className="px-3 py-3">
                              <span className="flex flex-col items-start gap-1">
                                <span
                                  className={cn(
                                    "inline-flex rounded px-2 py-0.5 text-xs font-semibold",
                                    kindStyle[finding.kind],
                                  )}
                                >
                                  {copy.kinds[finding.kind]}
                                </span>
                                <span dir={dir}>{finding.note}</span>
                              </span>
                            </td>
                            <td className="px-3 py-3">{finding.company || copy.allBids}</td>
                            <td className="px-3 py-3 text-end">
                              {finding.rate !== null ? (
                                <span className="flex flex-col items-end">
                                  <bdi className="font-mono font-semibold tabular-nums">{figure(finding.rate)}</bdi>
                                  {finding.others.length ? (
                                    <bdi className="text-muted-foreground font-mono text-xs tabular-nums">
                                      {finding.others.map((rate) => figure(rate)).join(" · ")}
                                    </bdi>
                                  ) : null}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-muted-foreground">{copy.noFindings}</p>
                )}
              </section>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground text-xs">{copy.next}</span>
                <Suggestions>
                  <Suggestion
                    disabled={!data.available || busy}
                    onClick={() => void write(copy.otherLocale)}
                    type="button"
                  >
                    {copy.suggestLocale}
                  </Suggestion>
                </Suggestions>
                {data.available ? (
                  <AiAllowance>{copy.left.replace("{count}", count.format(data.remainingThisMonth))}</AiAllowance>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">{copy.unreadable}</p>
          )
        ) : null}

        {review ? <p className="text-muted-foreground border-t pt-3 text-xs">{copy.note}</p> : null}
      </CardContent>
    </Card>
  );
}

export function AiPickBadge({ locale }: { locale: DashboardLocale }) {
  return (
    <span className="bg-primary text-primary-foreground ms-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 align-middle text-xs font-semibold">
      <SparklesIcon aria-hidden className="size-3" />
      {priceReviewCopy[locale].badge}
    </span>
  );
}
