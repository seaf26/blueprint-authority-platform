"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import Link from "next/link";

import {
  ArrowUpIcon,
  CalendarRangeIcon,
  CircleHelpIcon,
  ClipboardCheckIcon,
  ListTodoIcon,
  NotebookPenIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  UsersIcon,
} from "lucide-react";

import { AiAllowance, AiMark, AiStatus, AiWorkingSteps } from "@/components/ai/ai-parts";
import { Button } from "@/components/ui/button";
import { VoiceTextarea } from "@/components/voice-textarea";
import { askKey, readKeptChat, writeKeptChat } from "@/lib/ai/ask-history";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import { useViewerAccountId } from "../../_components/viewer-access";

/**
 * Spec 353 (AI job 4): "Ask your project" on the project Overview. Owner decisions 11 Dec 2026: managers only, site and
 * progress records only (no money). The box shows only when the API says this person may ask and the assistant is on.
 * Answers are read-only and link to the records they used. Owner request 13 Dec 2026: the chat is kept on this device
 * (per person and project) until "Start over" or sign-out, so leaving the page no longer loses it.
 */

type Source = {
  kind: "ncr" | "inspection" | "rfi" | "meeting" | "daily-report" | "task" | "programme";
  id: string;
  contractId: string;
  label: string;
  open: boolean;
};
type Turn = { role: "person"; text: string } | { role: "assistant"; text: string; sources: Source[] };

const SOURCE_KINDS = new Set(["ncr", "inspection", "rfi", "meeting", "daily-report", "task", "programme"]);
function isTurn(value: unknown): value is Turn {
  if (!value || typeof value !== "object") return false;
  const turn = value as { role?: unknown; text?: unknown; sources?: unknown };
  if (typeof turn.text !== "string") return false;
  if (turn.role === "person") return true;
  return (
    turn.role === "assistant" &&
    Array.isArray(turn.sources) &&
    turn.sources.every(
      (source) =>
        source &&
        typeof source === "object" &&
        SOURCE_KINDS.has((source as Source).kind) &&
        typeof (source as Source).id === "string" &&
        typeof (source as Source).contractId === "string" &&
        typeof (source as Source).label === "string" &&
        typeof (source as Source).open === "boolean",
    )
  );
}

export const projectAskCopy = {
  en: {
    title: "Ask your project",
    help: "Ask about NCRs, inspections, RFIs, meetings, daily reports, tasks or the programme. Answers use only records you can open.",
    label: "Your question",
    placeholder: "For example: which NCRs are still open on level 2?",
    examples: [
      "What is late right now?",
      "Which RFIs are still waiting for an answer?",
      "What happened on site this week?",
    ],
    ask: "Ask",
    asking: "Looking through the records…",
    ready: "Ready",
    working: "Working",
    steps: [
      "Checking which records you can open",
      "Reading NCRs and inspections",
      "Reading RFIs, meetings and daily reports",
      "Reading tasks and the programme",
      "Writing the answer",
    ],
    sourceNumber: "Source {count}",
    again: "Start over",
    you: "You",
    assistant: "Answer",
    sources: "Based on",
    notLinked: "open it from the Site page",
    paperCopy: "opens the printed copy (read only)",
    left: "{count} answers left this month",
    disclaimer:
      "Answers are written by AI and can be wrong: open the record to check. Nothing is changed. The chat stays on this device until you start over or sign out.",
    failed: {
      declined: "The assistant could not answer that. Try asking in another way.",
      "limit-reached": "Your company has used this month's answers.",
      busy: "The assistant did not answer. Try again in a moment.",
      other: "Something went wrong. Try again.",
    },
  },
  ar: {
    title: "اسأل عن مشروعك",
    help: "اسأل عن تقارير عدم المطابقة أو طلبات الفحص أو طلبات المعلومات أو الاجتماعات أو التقارير اليومية أو المهام أو البرنامج الزمني. الإجابات من السجلات التي يمكنك فتحها فقط.",
    label: "سؤالك",
    placeholder: "مثال: ما تقارير عدم المطابقة المفتوحة في الدور الثاني؟",
    examples: ["ما المتأخر الآن؟", "ما طلبات المعلومات التي تنتظر الرد؟", "ماذا حدث في الموقع هذا الأسبوع؟"],
    ask: "اسأل",
    asking: "جارٍ البحث في السجلات…",
    ready: "جاهز",
    working: "يعمل",
    steps: [
      "التحقق من السجلات التي يمكنك فتحها",
      "قراءة تقارير عدم المطابقة وطلبات الفحص",
      "قراءة طلبات المعلومات والاجتماعات والتقارير اليومية",
      "قراءة المهام والبرنامج الزمني",
      "كتابة الإجابة",
    ],
    sourceNumber: "المصدر {count}",
    again: "ابدأ من جديد",
    you: "أنت",
    assistant: "الإجابة",
    sources: "المصادر",
    notLinked: "افتحه من صفحة الموقع",
    paperCopy: "يفتح النسخة المطبوعة (للقراءة فقط)",
    left: "متبقٍ {count} إجابة هذا الشهر",
    disclaimer:
      "الإجابات من إعداد الذكاء الاصطناعي وقد تحتوي على أخطاء: افتح السجل للتأكد. لا يتغير أي شيء. تبقى المحادثة على هذا الجهاز حتى تبدأ من جديد أو تسجّل الخروج.",
    failed: {
      declined: "لم يستطع المساعد الإجابة. جرّب صياغة السؤال بطريقة أخرى.",
      "limit-reached": "استهلكت شركتك إجابات هذا الشهر.",
      busy: "لم يرد المساعد. حاول مرة أخرى بعد قليل.",
      other: "حدث خطأ. حاول مرة أخرى.",
    },
  },
} as const;

/** The app page each record opens on; the API says when the person cannot open it. */
export function sourceHref(projectId: string, source: Source): string {
  const context = new URLSearchParams({ projectId, contractId: source.contractId }).toString();
  const id = encodeURIComponent(source.id);
  switch (source.kind) {
    case "ncr":
      return `/dashboard/site?${context}#site-ncr-${id}`;
    case "inspection":
      return `/dashboard/site/inspections/${id}?${context}`;
    case "rfi":
      return `/dashboard/site?${context}#site-rfi-${id}`;
    case "meeting":
      return `/dashboard/site?${context}&meetingMinutesId=${id}#site-meeting-minutes`;
    case "daily-report":
      return `/dashboard/site/daily-reports/${id}?${context}`;
    case "task":
      return `/dashboard/site/tasks?${context}#staff-task-${id}`;
    default:
      return `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(source.contractId)}`;
  }
}

const SOURCE_ICONS = {
  ncr: TriangleAlertIcon,
  inspection: ClipboardCheckIcon,
  rfi: CircleHelpIcon,
  meeting: UsersIcon,
  "daily-report": NotebookPenIcon,
  task: ListTodoIcon,
  programme: CalendarRangeIcon,
} as const;

type Copy = (typeof projectAskCopy)[DashboardLocale];

/**
 * Owner request 13 Dec 2026: owner staff cannot open a single inspection (9 Dec decision), but they can read the
 * inspection-request register, so an inspection they cannot open links to its read-only printed copy instead.
 */
export function paperHref(projectId: string, source: Source): string | null {
  if (source.kind !== "inspection") return null;
  const query = new URLSearchParams({ kind: "ir", id: source.id, projectId, contractId: source.contractId });
  return `/dashboard/site/records/print?${query.toString()}`;
}

/** One numbered source: a link when the person can open the record, plain words when they cannot. */
function SourceLink({
  projectId,
  source,
  copy,
  className,
  children,
}: {
  projectId: string;
  source: Source;
  copy: Copy;
  className: string;
  children: ReactNode;
}) {
  const paper = source.open ? null : paperHref(projectId, source);
  if (paper) {
    return (
      <Link className={className} dir="auto" href={paper} title={`${source.label} (${copy.paperCopy})`}>
        {children}
      </Link>
    );
  }
  return source.open ? (
    <Link className={className} dir="auto" href={sourceHref(projectId, source)} title={source.label}>
      {children}
    </Link>
  ) : (
    <span className={className} dir="auto" title={`${source.label} (${copy.notLinked})`}>
      {children}
    </span>
  );
}

/** The answer, with the API's [1] [2] markers shown as small numbers that open the matching source. */
function AnswerText({
  text,
  sources,
  projectId,
  copy,
  numbers,
}: {
  text: string;
  sources: Source[];
  projectId: string;
  copy: Copy;
  numbers: Intl.NumberFormat;
}) {
  const parts = text.split(/\[(\d{1,2})\]/);
  return (
    <p className="leading-7 whitespace-pre-line" dir="auto">
      {parts.map((part, index) => {
        // Odd places are the marker numbers; the rest is the answer text.
        const key = `${index}-${part.slice(0, 12)}`;
        if (index % 2 === 0) return <span key={key}>{part}</span>;
        const source = sources[Number(part) - 1];
        if (!source) return null;
        return (
          <SourceLink
            className="bg-muted text-foreground hover:bg-accent mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md border px-1 align-text-top text-[11px] leading-none font-medium tabular-nums"
            copy={copy}
            key={key}
            projectId={projectId}
            source={source}
          >
            <span className="sr-only">{copy.sourceNumber.replace("{count}", numbers.format(Number(part)))}: </span>
            {numbers.format(Number(part))}
          </SourceLink>
        );
      })}
    </p>
  );
}

export function ProjectAskBox({
  projectId,
  locale,
  forRoles,
}: {
  projectId: string;
  locale: DashboardLocale;
  /** Show only to people holding one of these manager roles (the Site page: resident engineer and site manager). */
  forRoles?: readonly string[];
}) {
  const copy = projectAskCopy[locale];
  const id = useId();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  // A string, so a new array from the parent does not ask the server again on every render.
  const roleKey = forRoles?.join(",") ?? "";
  const accountId = useViewerAccountId();
  const storageKey = accountId ? askKey(accountId, projectId) : null;
  const [restored, setRestored] = useState(false);

  // The earlier chat comes back when the page opens again on this device.
  useEffect(() => {
    if (storageKey) setTurns(readKeptChat(storageKey, isTurn));
    setRestored(true);
  }, [storageKey]);

  useEffect(() => {
    if (restored && storageKey) writeKeptChat(storageKey, turns);
  }, [turns, restored, storageKey]);

  useEffect(() => {
    let live = true;
    void fetch(`/api/projects/${encodeURIComponent(projectId)}/ask`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        const wanted = roleKey ? roleKey.split(",") : null;
        const holds =
          !wanted || (Array.isArray(result?.roles) && result.roles.some((role: string) => wanted.includes(role)));
        if (live && result?.status === "ready" && result.available === true && holds)
          setRemaining(result.remainingThisMonth);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [projectId, roleKey]);

  useEffect(() => {
    if (turns.length > 0) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [turns]);

  // Spec 356: the Home "AI helpers" card links to #ask-your-project; the box appears only after its check, so scroll then.
  useEffect(() => {
    if (remaining === null || window.location.hash !== "#ask-your-project") return;
    document.getElementById("ask-your-project")?.scrollIntoView({ block: "start" });
    document.getElementById(`${id}-question`)?.focus({ preventScroll: true });
  }, [remaining, id]);

  if (remaining === null) return null;

  async function ask(text: string) {
    const asked = text.trim();
    if (!asked || busy) return;
    setBusy(true);
    setProblem("");
    const history = turns.map((turn) => ({ role: turn.role, text: turn.text }));
    setTurns((list) => [...list, { role: "person", text: asked }]);
    setQuestion("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/ask`, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
        body: JSON.stringify({ question: asked.slice(0, 500), history: history.slice(-16), locale }),
      });
      const result = await response.json().catch(() => null);
      if (result?.status === "ready" && typeof result.answer === "string") {
        setTurns((list) => [
          ...list,
          { role: "assistant", text: result.answer, sources: Array.isArray(result.sources) ? result.sources : [] },
        ]);
        setRemaining(Number.isSafeInteger(result.remainingThisMonth) ? result.remainingThisMonth : 0);
      } else {
        const key = result?.status as keyof typeof copy.failed;
        setProblem(copy.failed[key in copy.failed ? key : "other"]);
        // The question stays in the box so it can be asked again.
        setTurns((list) => list.slice(0, -1));
        setQuestion(asked);
      }
    } catch {
      setProblem(copy.failed.other);
      setTurns((list) => list.slice(0, -1));
      setQuestion(asked);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="bg-card flex scroll-mt-20 flex-col overflow-hidden rounded-xl border shadow-xs"
      data-testid="project-ask"
      id="ask-your-project"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 md:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <AiMark />
          <div className="flex min-w-0 flex-col">
            <h2 className="text-base font-semibold" id={`${id}-title`}>
              {copy.title}
            </h2>
            <p className="text-muted-foreground text-xs">{copy.help}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AiStatus busy={busy} label={busy ? copy.working : copy.ready} />
          {turns.length > 0 ? (
            <Button
              disabled={busy}
              onClick={() => {
                setTurns([]);
                setProblem("");
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              <RotateCcwIcon aria-hidden />
              {copy.again}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-5 px-4 py-4 md:px-5">
        {turns.length > 0 ? (
          <ol aria-live="polite" className="flex flex-col gap-5" data-testid="project-ask-turns">
            {turns.map((turn, index) => (
              <li
                // Turns are only ever appended or cleared, so their position is a stable key.
                // biome-ignore lint/suspicious/noArrayIndexKey: append-only list
                key={index}
                className={
                  turn.role === "person"
                    ? "bg-muted max-w-[85%] self-end rounded-2xl rounded-ee-md px-4 py-2 text-sm"
                    : "flex flex-col gap-3 text-sm"
                }
              >
                <span className="sr-only">{turn.role === "person" ? copy.you : copy.assistant}: </span>
                {turn.role === "assistant" ? (
                  <AnswerText
                    copy={copy}
                    numbers={numbers}
                    projectId={projectId}
                    sources={turn.sources}
                    text={turn.text}
                  />
                ) : (
                  <p className="whitespace-pre-line" dir="auto">
                    {turn.text}
                  </p>
                )}
                {turn.role === "assistant" && turn.sources.length > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-muted-foreground text-xs font-medium">{copy.sources}</span>
                    <ol className="grid gap-1.5 sm:grid-cols-2">
                      {turn.sources.map((source, place) => {
                        const Icon = SOURCE_ICONS[source.kind] ?? ClipboardCheckIcon;
                        const row = (
                          <>
                            <span className="bg-muted grid size-5 shrink-0 place-items-center rounded-md border text-[11px] font-medium tabular-nums">
                              {numbers.format(place + 1)}
                            </span>
                            <Icon aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
                            <span className="truncate">{source.label}</span>
                          </>
                        );
                        return (
                          <li className="min-w-0" key={`${source.kind}-${source.id}`}>
                            {source.open || paperHref(projectId, source) ? (
                              <SourceLink
                                className="hover:bg-muted flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs transition-colors"
                                copy={copy}
                                projectId={projectId}
                                source={source}
                              >
                                {row}
                              </SourceLink>
                            ) : (
                              <SourceLink
                                className="text-muted-foreground flex items-center gap-2 rounded-lg border border-dashed px-2 py-1.5 text-xs"
                                copy={copy}
                                projectId={projectId}
                                source={source}
                              >
                                {row}
                              </SourceLink>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ) : null}
              </li>
            ))}
            {busy ? (
              <li>
                <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.asking} />
              </li>
            ) : null}
          </ol>
        ) : (
          <div className="flex flex-wrap gap-2">
            {copy.examples.map((example) => (
              <button
                className="hover:bg-muted focus-visible:ring-ring/50 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:ring-3 focus-visible:outline-none disabled:opacity-50"
                disabled={busy}
                key={example}
                onClick={() => void ask(example)}
                type="button"
              >
                {example}
              </button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="bg-muted/30 flex flex-col gap-2 border-t px-4 py-3 md:px-5"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(question);
        }}
      >
        <div className="bg-background focus-within:ring-ring/50 flex flex-col rounded-xl border shadow-xs focus-within:ring-3">
          <label className="sr-only" htmlFor={`${id}-question`}>
            {copy.label}
          </label>
          <VoiceTextarea
            className="min-h-24 resize-none border-0 bg-transparent pb-11 shadow-none focus-visible:ring-0 dark:bg-transparent"
            dir="auto"
            disabled={busy}
            id={`${id}-question`}
            locale={locale}
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void ask(question);
              }
            }}
            placeholder={copy.placeholder}
            rows={2}
            value={question}
          />
          <div className="flex items-center justify-between gap-2 px-2 pb-2">
            <AiAllowance>{copy.left.replace("{count}", numbers.format(remaining))}</AiAllowance>
            <Button
              aria-label={busy ? copy.asking : copy.ask}
              className="rounded-full"
              disabled={busy || !question.trim()}
              size="icon"
              title={copy.ask}
              type="submit"
            >
              <ArrowUpIcon aria-hidden />
            </Button>
          </div>
        </div>
        {problem ? (
          <p className="text-destructive text-sm" role="alert">
            {problem}
          </p>
        ) : null}
        <p className="text-muted-foreground text-center text-xs">{copy.disclaimer}</p>
      </form>
    </section>
  );
}
