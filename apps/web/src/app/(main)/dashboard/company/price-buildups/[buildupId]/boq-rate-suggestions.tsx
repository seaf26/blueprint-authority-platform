"use client";

import { useEffect, useState } from "react";

import { AiAllowance, AiMark, AiWorkingSteps } from "@/components/ai/ai-parts";
import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

/**
 * Spec 355 (AI job 6): the AI suggests the company's own rate-library items for BOQ lines with none. Owner decisions
 * 11 Dec 2026: only wording and units go to the AI (no quantities, costs or rates); each suggestion is accepted one by
 * one (or "Accept all"); nothing is saved until Save; only build-up editors see it.
 */
export const boqSuggestCopy = {
  en: {
    suggest: "Suggest rate items with AI",
    again: "Suggest for the remaining lines",
    working: "Matching lines to your rate library…",
    steps: ["Reading the BOQ lines", "Reading your rate library", "Matching work and units", "Checking the matches"],
    found: "Suggestions: {matched}. Lines with no good match: {none}.",
    nothingToDo: "Every line already has a rate item.",
    acceptAll: "Accept all",
    clear: "Clear suggestions",
    note: "The AI saw only descriptions and units, never your quantities, costs or rates. Check each suggestion; nothing is saved until you press Save.",
    left: "{count} AI answers left this month for your company.",
    suggestion: "AI suggests",
    accept: "Accept",
    ignore: "Ignore",
    unitDiffers: "Unit differs from the line's unit: check before accepting.",
    noMatch: "AI: no good match in your library.",
    failed: {
      "empty-library": "Your rate library has no items yet. Add items first.",
      declined: "The AI could not match these lines.",
      "limit-reached": "Your company has used this month's AI answers.",
      busy: "The AI did not answer. Try again in a moment.",
      disabled: "The AI is turned off.",
      other: "Suggestions could not be made. Try again.",
    },
  },
  ar: {
    suggest: "اقترح بنود الأسعار بالذكاء الاصطناعي",
    again: "اقترح للبنود المتبقية",
    working: "جارٍ مطابقة البنود مع مكتبة الأسعار…",
    steps: ["قراءة بنود المقايسة", "قراءة مكتبة أسعارك", "مطابقة الأعمال والوحدات", "مراجعة المطابقات"],
    found: "عدد الاقتراحات: {matched}، وبنود بلا مطابقة جيدة: {none}.",
    nothingToDo: "كل البنود لها بند سعر بالفعل.",
    acceptAll: "قبول الكل",
    clear: "مسح الاقتراحات",
    note: "لم يرَ الذكاء الاصطناعي إلا الأوصاف والوحدات، ولم يرَ الكميات أو التكاليف أو الأسعار. راجع كل اقتراح؛ لا يُحفظ شيء حتى تضغط حفظ.",
    left: "متبقٍ {count} إجابة هذا الشهر لشركتك.",
    suggestion: "اقتراح الذكاء الاصطناعي",
    accept: "قبول",
    ignore: "تجاهل",
    unitDiffers: "الوحدة تختلف عن وحدة البند: راجعها قبل القبول.",
    noMatch: "الذكاء الاصطناعي: لا توجد مطابقة جيدة في مكتبتك.",
    failed: {
      "empty-library": "مكتبة الأسعار فارغة. أضف بنودًا أولًا.",
      declined: "تعذّر على الذكاء الاصطناعي مطابقة هذه البنود.",
      "limit-reached": "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
      busy: "لم يرد الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.",
      disabled: "الذكاء الاصطناعي متوقف.",
      other: "تعذّر إعداد الاقتراحات. حاول مرة أخرى.",
    },
  },
} as const;

type Copy = (typeof boqSuggestCopy)[DashboardLocale];

/** A suggestion is tied to the line's wording when it was made, so it disappears if the line is edited or moved. */
export type LineSuggestion =
  | {
      kind: "match";
      description: string;
      rateItemId: string;
      code: string;
      itemDescription: string;
      unit: string;
      unitDiffers: boolean;
      reason: string;
    }
  | { kind: "none"; description: string; reason: string };

type SuggestLine = { ref: string | null; description: string; unit: string | null; rateItemId: string | null };

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

export function BoqSuggestPanel({
  buildupId,
  locale,
  lines,
  open,
  onResult,
  onAcceptAll,
  onClear,
}: {
  buildupId: string;
  locale: DashboardLocale;
  lines: SuggestLine[];
  /** Suggestions still shown, by line position. */
  open: Record<number, LineSuggestion>;
  onResult: (found: Record<number, LineSuggestion>) => void;
  onAcceptAll: () => void;
  onClear: () => void;
}) {
  const copy = boqSuggestCopy[locale];
  const [remaining, setRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [summary, setSummary] = useState("");
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");

  useEffect(() => {
    let live = true;
    void fetch(`/api/company/price-buildups/${encodeURIComponent(buildupId)}/rate-suggestions`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (live && result?.status === "ready" && result.available === true) setRemaining(result.remainingThisMonth);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [buildupId]);

  if (remaining === null) return null;

  const waiting = lines
    .map((line, index) => ({ ...line, index }))
    .filter((line) => !line.rateItemId && line.description.trim() && !open[line.index]);
  const matches = Object.values(open).filter((item) => item.kind === "match").length;

  async function suggest() {
    if (busy) return;
    const batch = waiting.slice(0, 150);
    if (batch.length === 0) {
      setSummary(copy.nothingToDo);
      return;
    }
    setBusy(true);
    setProblem("");
    setSummary("");
    try {
      const response = await fetch(`/api/company/price-buildups/${encodeURIComponent(buildupId)}/rate-suggestions`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
        body: JSON.stringify({
          locale,
          lines: batch.map((line) => ({
            line: line.index,
            ref: line.ref?.trim().slice(0, 40) || null,
            description: line.description.trim().slice(0, 600),
            unit: line.unit?.trim().slice(0, 20) || null,
          })),
        }),
      });
      const result = await response.json().catch(() => null);
      if (result?.status !== "ready" || !Array.isArray(result.suggestions)) {
        const key = result?.status as keyof Copy["failed"];
        setProblem(copy.failed[key in copy.failed ? key : "other"]);
        return;
      }
      const sentText = new Map(batch.map((line) => [line.index, line.description]));
      const found: Record<number, LineSuggestion> = {};
      for (const item of result.suggestions) {
        const description = sentText.get(item.line);
        if (description === undefined) continue;
        found[item.line] = {
          kind: "match",
          description,
          rateItemId: item.rateItemId,
          code: item.code,
          itemDescription: item.description,
          unit: item.unit,
          unitDiffers: item.unitDiffers === true,
          reason: item.reason,
        };
      }
      for (const item of Array.isArray(result.noMatch) ? result.noMatch : []) {
        const description = sentText.get(item.line);
        if (description !== undefined) found[item.line] = { kind: "none", description, reason: item.reason };
      }
      onResult(found);
      const matched = Object.values(found).filter((item) => item.kind === "match").length;
      setSummary(
        fill(copy.found, {
          matched: numbers.format(matched),
          none: numbers.format(Object.keys(found).length - matched),
        }),
      );
      setRemaining(Number.isSafeInteger(result.remainingThisMonth) ? result.remainingThisMonth : 0);
    } catch {
      setProblem(copy.failed.other);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-3 text-sm" data-testid="boq-suggest">
      {busy ? (
        <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.working} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={remaining <= 0 || waiting.length === 0}
            onClick={suggest}
            size="sm"
            type="button"
            variant="outline"
          >
            <AiMark className="size-5 rounded-md" />
            {Object.keys(open).length > 0 ? copy.again : copy.suggest}
          </Button>
          {matches > 0 ? (
            <Button onClick={onAcceptAll} size="sm" type="button">
              {copy.acceptAll} ({numbers.format(matches)})
            </Button>
          ) : null}
          {Object.keys(open).length > 0 ? (
            <Button onClick={onClear} size="sm" type="button" variant="ghost">
              {copy.clear}
            </Button>
          ) : null}
          {summary ? (
            <span className="text-muted-foreground" role="status">
              {summary}
            </span>
          ) : null}
        </div>
      )}
      {problem ? (
        <p className="text-destructive" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-muted-foreground text-xs">{copy.note}</p>
        <AiAllowance>{fill(copy.left, { count: numbers.format(remaining) })}</AiAllowance>
      </div>
    </section>
  );
}

/** Shown under a line's description while its suggestion is open. */
export function BoqLineSuggestion({
  suggestion,
  locale,
  onAccept,
  onIgnore,
}: {
  suggestion: LineSuggestion;
  locale: DashboardLocale;
  onAccept: () => void;
  onIgnore: () => void;
}) {
  const copy = boqSuggestCopy[locale];
  if (suggestion.kind === "none") {
    return (
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 px-2 text-xs" data-testid="boq-no-match">
        <AiMark className="size-4 rounded" />
        <span dir="auto">
          {copy.noMatch}
          {suggestion.reason ? ` ${suggestion.reason}` : ""}
        </span>
        <button className="underline underline-offset-2" onClick={onIgnore} type="button">
          {copy.ignore}
        </button>
      </div>
    );
  }
  return (
    <div
      className="border-primary/30 bg-primary/5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-2 py-1.5 text-xs"
      data-testid="boq-suggestion"
    >
      <AiMark className="size-4 rounded" />
      <span className="font-medium">{copy.suggestion}:</span>
      <bdi className="font-medium" dir="auto">
        {suggestion.code} · {suggestion.itemDescription} ({suggestion.unit})
      </bdi>
      {suggestion.reason ? (
        <span className="text-muted-foreground" dir="auto">
          {suggestion.reason}
        </span>
      ) : null}
      {suggestion.unitDiffers ? <span className="text-destructive">{copy.unitDiffers}</span> : null}
      <span className="ms-auto flex gap-1">
        <Button className="h-7 px-2 text-xs" onClick={onAccept} size="sm" type="button">
          {copy.accept}
        </Button>
        <Button className="h-7 px-2 text-xs" onClick={onIgnore} size="sm" type="button" variant="ghost">
          {copy.ignore}
        </Button>
      </span>
    </div>
  );
}
