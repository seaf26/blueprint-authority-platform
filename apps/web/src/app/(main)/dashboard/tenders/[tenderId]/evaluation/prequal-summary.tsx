"use client";

import { useEffect, useState } from "react";

import { XIcon } from "lucide-react";

import { AiAllowance, AiMark, AiWorkingSteps } from "@/components/ai/ai-parts";
import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

/**
 * Spec 354 (AI job 5): a short AI summary of one contractor's pre-qualification answers for the technical evaluator.
 * Owner decisions 11 Dec 2026: figures as the contractor stated them, no comparison or Pass/Fail hint, nothing kept.
 */
export const prequalSummaryCopy = {
  en: {
    summarise: "Summarise with AI",
    working: "Summarising the answers…",
    steps: [
      "Reading this contractor's answers",
      "Picking out the key facts",
      "Checking for missing or unclear answers",
      "Writing the summary",
    ],
    title: "AI summary",
    facts: "Key facts",
    gaps: "Missing or unclear",
    noGaps: "Nothing missing or unclear.",
    note: "Written by AI from this contractor's answers only. It can be wrong and decides nothing: check the answers below. Not saved.",
    left: "{count} AI answers left this month for your company.",
    hide: "Hide summary",
    failed: {
      "no-answers": "This contractor has not answered any question yet.",
      declined: "The AI could not summarise these answers. Read them below.",
      "limit-reached": "Your company has used this month's AI answers.",
      busy: "The AI did not answer. Try again in a moment.",
      disabled: "The AI is turned off.",
      other: "The summary could not be made. Try again.",
    },
  },
  ar: {
    summarise: "لخّص بالذكاء الاصطناعي",
    working: "جارٍ تلخيص الإجابات…",
    steps: [
      "قراءة إجابات هذا المقاول",
      "استخراج أهم الحقائق",
      "البحث عن الإجابات الناقصة أو غير الواضحة",
      "كتابة الملخص",
    ],
    title: "ملخص بالذكاء الاصطناعي",
    facts: "أهم الحقائق",
    gaps: "ناقص أو غير واضح",
    noGaps: "لا يوجد نقص أو غموض.",
    note: "كتبه الذكاء الاصطناعي من إجابات هذا المقاول فقط. قد يخطئ ولا يقرر شيئًا: راجع الإجابات أدناه. لا يُحفظ.",
    left: "متبقٍ {count} إجابة هذا الشهر لشركتك.",
    hide: "إخفاء الملخص",
    failed: {
      "no-answers": "لم يُجب هذا المقاول عن أي سؤال بعد.",
      declined: "تعذّر على الذكاء الاصطناعي تلخيص هذه الإجابات. اقرأها أدناه.",
      "limit-reached": "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
      busy: "لم يرد الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.",
      disabled: "الذكاء الاصطناعي متوقف.",
      other: "تعذّر إعداد الملخص. حاول مرة أخرى.",
    },
  },
} as const;

type Summary = { overview: string; facts: string[]; gaps: string[] };

// One availability check per tender, shared by every contractor's button on the page.
const availability = new Map<string, Promise<number | null>>();

function remainingFor(tenderId: string): Promise<number | null> {
  let pending = availability.get(tenderId);
  if (!pending) {
    pending = fetch(`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/summary`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => (result?.status === "ready" && result.available === true ? result.remainingThisMonth : null))
      .catch(() => null);
    availability.set(tenderId, pending);
  }
  return pending;
}

export function PrequalSummary({
  tenderId,
  registrationId,
  locale,
}: {
  tenderId: string;
  registrationId: string;
  locale: DashboardLocale;
}) {
  const copy = prequalSummaryCopy[locale];
  const [remaining, setRemaining] = useState<number | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");

  useEffect(() => {
    let live = true;
    void remainingFor(tenderId).then((value) => {
      if (live) setRemaining(value);
    });
    return () => {
      live = false;
    };
  }, [tenderId]);

  if (remaining === null) return null;

  async function summarise() {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/summary`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
        body: JSON.stringify({ registrationId, locale }),
      });
      const result = await response.json().catch(() => null);
      if (result?.status === "ready" && typeof result.overview === "string") {
        setSummary({
          overview: result.overview,
          facts: Array.isArray(result.facts) ? result.facts : [],
          gaps: Array.isArray(result.gaps) ? result.gaps : [],
        });
        setRemaining(Number.isSafeInteger(result.remainingThisMonth) ? result.remainingThisMonth : 0);
      } else {
        const key = result?.status as keyof typeof copy.failed;
        setProblem(copy.failed[key in copy.failed ? key : "other"]);
      }
    } catch {
      setProblem(copy.failed.other);
    } finally {
      setBusy(false);
    }
  }

  if (!summary) {
    return (
      <div className="flex flex-col gap-2" data-testid="prequal-summary">
        {busy ? (
          <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.working} />
        ) : (
          <div>
            <Button disabled={remaining <= 0} onClick={summarise} size="sm" type="button" variant="outline">
              <AiMark className="size-5 rounded-md" />
              {copy.summarise}
            </Button>
          </div>
        )}
        {problem ? (
          <p className="text-destructive text-sm" role="alert">
            {problem}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <section className="bg-muted/30 flex flex-col gap-3 rounded-lg border p-3 text-sm" data-testid="prequal-summary">
      <div className="flex items-center gap-2">
        <AiMark className="size-6 rounded-md" />
        <h4 className="font-semibold">{copy.title}</h4>
        <Button
          aria-label={copy.hide}
          className="ms-auto"
          onClick={() => setSummary(null)}
          size="icon"
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden className="size-4" />
        </Button>
      </div>
      {summary.overview ? (
        <p className="leading-relaxed" dir="auto">
          {summary.overview}
        </p>
      ) : null}
      {summary.facts.length ? (
        <div className="flex flex-col gap-1">
          <h5 className="text-muted-foreground text-xs font-medium">{copy.facts}</h5>
          <ul className="list-disc space-y-0.5 ps-5">
            {summary.facts.map((fact) => (
              <li dir="auto" key={fact}>
                {fact}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <h5 className="text-muted-foreground text-xs font-medium">{copy.gaps}</h5>
        {summary.gaps.length ? (
          <ul className="list-disc space-y-0.5 ps-5">
            {summary.gaps.map((gap) => (
              <li dir="auto" key={gap}>
                {gap}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{copy.noGaps}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-muted-foreground text-xs">{copy.note}</p>
        <AiAllowance>{copy.left.replace("{count}", numbers.format(remaining))}</AiAllowance>
      </div>
    </section>
  );
}
