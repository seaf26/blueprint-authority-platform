"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import {
  ArrowUpRightIcon,
  CalculatorIcon,
  CameraIcon,
  ClipboardCheckIcon,
  FileSearchIcon,
  type LucideIcon,
  MessageCircleQuestionIcon,
  MessagesSquareIcon,
  MicIcon,
} from "lucide-react";

import { AiAllowance, AiMark } from "@/components/ai/ai-parts";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { aiAssistantHref } from "../projects/[projectId]/project-ask-box";

/**
 * Spec 356 (owner decision 12 Dec 2026): an "AI helpers" row on Home, under what waits on the person. One card per AI
 * helper this person's job can use, each opening the page where it lives, ready to use. The server lists only helpers
 * whose own access check lets the person open them, and nothing while the AI is switched off: then the row is not drawn.
 */
type Key = "daily-report" | "inspection-request" | "rfi" | "ncr" | "ask" | "prequal-summary" | "boq-suggestions";
type Place = {
  projectId: string | null;
  contractId: string | null;
  tenderId: string | null;
  projectLabel: string | null;
};
type Helper = { key: Key; places: Place[] };

export const aiHelpersCopy = {
  en: {
    title: "AI helpers",
    intro: "The AI drafts; you check and decide.",
    left: "{count} AI answers left this month for your company.",
    usedUp: "Your company has used this month's AI answers.",
    also: "Also:",
    helpers: {
      "daily-report": { name: "Daily report by voice", hint: "Say what happened today; the AI fills in the report." },
      "inspection-request": { name: "Inspection request", hint: "Snap and speak; the AI drafts the request." },
      rfi: { name: "RFI by photo", hint: "Snap the problem; the AI drafts the question." },
      ncr: { name: "NCR by photo", hint: "Snap the defect; the AI drafts the NCR for you to check." },
      ask: { name: "Ask your project", hint: "Ask what is late or waiting; answers link to the records." },
      "prequal-summary": { name: "Prequalification summary", hint: "A short summary of each contractor's answers." },
      "boq-suggestions": { name: "Rate item suggestions", hint: "Match BOQ lines to your own rate library." },
    },
  },
  ar: {
    title: "مساعدات الذكاء الاصطناعي",
    intro: "الذكاء الاصطناعي يجهّز المسودة، وأنت تراجع وتقرر.",
    left: "متبقٍ {count} إجابة هذا الشهر لشركتك.",
    usedUp: "استخدمت شركتك إجابات الذكاء الاصطناعي لهذا الشهر.",
    also: "أيضًا:",
    helpers: {
      "daily-report": { name: "التقرير اليومي بالصوت", hint: "احكِ ما حدث اليوم ويملأ الذكاء الاصطناعي التقرير." },
      "inspection-request": { name: "طلب الاستلام", hint: "صوّر وتكلّم ويجهّز الذكاء الاصطناعي الطلب." },
      rfi: { name: "استفسار فني (RFI) بالصورة", hint: "صوّر المشكلة ويكتب الذكاء الاصطناعي الاستفسار." },
      ncr: { name: "عدم مطابقة (NCR) بالصورة", hint: "صوّر العيب ويجهّز الذكاء الاصطناعي التقرير لتراجعه." },
      ask: { name: "اسأل مشروعك", hint: "اسأل عمّا تأخر أو ينتظر، والإجابات مرتبطة بالسجلات." },
      "prequal-summary": { name: "ملخص التأهيل المسبق", hint: "ملخص قصير لإجابات كل مقاول." },
      "boq-suggestions": { name: "اقتراح بنود الأسعار", hint: "طابق بنود المقايسة مع مكتبة أسعارك." },
    },
  },
} as const;

const ICONS: Record<Key, LucideIcon> = {
  "daily-report": MicIcon,
  "inspection-request": ClipboardCheckIcon,
  rfi: MessageCircleQuestionIcon,
  ncr: CameraIcon,
  ask: MessagesSquareIcon,
  "prequal-summary": FileSearchIcon,
  "boq-suggestions": CalculatorIcon,
};

/** Where each helper lives. A "#" names the form or box, which opens and scrolls into view there. */
export function helperHref(key: Key, place: Place): string | null {
  const site = (anchor: string) =>
    place.projectId && place.contractId
      ? `/dashboard/site?projectId=${encodeURIComponent(place.projectId)}&contractId=${encodeURIComponent(place.contractId)}#${anchor}`
      : null;
  switch (key) {
    case "daily-report":
      return site("site-daily-progress-report");
    case "inspection-request":
      return site("site-inspection-request");
    case "rfi":
      return site("site-rfi-form");
    case "ncr":
      return site("site-ncr-workflow");
    case "ask":
      // Owner request 16 Dec 2026: every manager asks on the project's AI assistant page.
      return place.projectId ? aiAssistantHref(place.projectId) : null;
    case "prequal-summary":
      return place.tenderId
        ? `/dashboard/tenders/${encodeURIComponent(place.tenderId)}/evaluation#prequal-answers`
        : null;
    case "boq-suggestions":
      return "/dashboard/company/price-buildups";
  }
}

export function AiHelpersRow({ locale }: { locale: DashboardLocale }) {
  const copy = aiHelpersCopy[locale];
  const [data, setData] = useState<{ remainingThisMonth: number; helpers: Helper[] } | null>(null);
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");

  useEffect(() => {
    let live = true;
    void fetch("/api/assistant/helpers", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (live && result?.status === "ready" && Array.isArray(result.helpers) && result.helpers.length > 0)
          setData({ remainingThisMonth: result.remainingThisMonth, helpers: result.helpers });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const cards = (data?.helpers ?? [])
    .map((helper) => ({
      ...helper,
      links: helper.places
        .map((place) => ({ place, href: helperHref(helper.key, place) }))
        .filter((link): link is { place: Place; href: string } => link.href !== null),
    }))
    .filter((helper) => helper.links.length > 0);
  // The AI is off, or this person has no helper: no empty box (owner rule).
  if (!data || cards.length === 0) return null;
  const several = new Set(cards.flatMap((card) => card.links.map((link) => link.place.projectId))).size > 1;

  return (
    <section aria-labelledby="home-ai-helpers" className="flex min-w-0 flex-col gap-3" data-testid="home-ai-helpers">
      {/* Owner 16 Dec 2026 ("the ai card position here not great"): a short list at the top of Home's side column. */}
      <div className="flex flex-col gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <AiMark />
          <div className="min-w-0">
            <h2 className="text-base leading-tight font-semibold" id="home-ai-helpers">
              {copy.title}
            </h2>
            <p className="text-muted-foreground text-sm">{copy.intro}</p>
          </div>
        </div>
        <AiAllowance>
          {data.remainingThisMonth > 0
            ? copy.left.replace("{count}", numbers.format(data.remainingThisMonth))
            : copy.usedUp}
        </AiAllowance>
      </div>
      <ul className="flex flex-col divide-y">
        {cards.map((card) => {
          const Icon = ICONS[card.key];
          const words = copy.helpers[card.key];
          const [first, ...others] = card.links;
          return (
            <li
              className="group hover:bg-muted/40 relative -mx-2 flex items-start gap-3 rounded-lg px-2 py-3 transition-colors"
              data-helper={card.key}
              key={card.key}
            >
              <span
                aria-hidden
                className="bg-primary/10 text-primary grid size-9 shrink-0 place-items-center rounded-lg"
              >
                <Icon className="size-4.5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link
                  className="leading-snug font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none"
                  href={first.href}
                  prefetch={false}
                >
                  {words.name}
                </Link>
                <p className="text-muted-foreground text-sm leading-snug">{words.hint}</p>
                {several && first.place.projectLabel ? (
                  <p className="text-muted-foreground relative z-10 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <bdi className="text-foreground">{first.place.projectLabel}</bdi>
                    {others.length > 0 ? (
                      <>
                        <span>· {copy.also}</span>
                        {others.map((link) => (
                          <Link
                            className="underline underline-offset-2"
                            href={link.href}
                            key={link.href}
                            prefetch={false}
                          >
                            <bdi>{link.place.projectLabel}</bdi>
                          </Link>
                        ))}
                      </>
                    ) : null}
                  </p>
                ) : null}
              </div>
              <ArrowUpRightIcon
                aria-hidden
                className="text-muted-foreground group-hover:text-foreground mt-1 size-4 shrink-0 transition-colors rtl:-scale-x-100"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
