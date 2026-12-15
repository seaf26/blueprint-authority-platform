"use client";

import { type ReactNode, useEffect, useId, useState } from "react";

import Link from "next/link";

import {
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
import { PromptInput } from "@/components/ai-elements/prompt-input";
import {
  InlineCitation,
  inlineCitationClass,
  SourceNumber,
  Sources,
  sourceRowClass,
} from "@/components/ai-elements/sources";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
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
    basedOn: "Based on {count} records",
    basedOnOne: "Based on 1 record",
    openRecord: "Click to open the record.",
    toEnd: "Go to the latest answer",
    open: "Open the AI assistant",
    linkHelp: "Ask about NCRs, inspections, RFIs, meetings, daily reports, tasks or the programme, on a full page.",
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
    basedOn: "بناءً على {count} سجلات",
    basedOnOne: "بناءً على سجل واحد",
    openRecord: "اضغط لفتح السجل.",
    toEnd: "انتقل إلى آخر إجابة",
    open: "افتح المساعد الذكي",
    linkHelp:
      "اسأل عن تقارير عدم المطابقة وطلبات الفحص وطلبات المعلومات والاجتماعات والتقارير اليومية والمهام والبرنامج الزمني، في صفحة كاملة.",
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
        const Icon = SOURCE_ICONS[source.kind] ?? ClipboardCheckIcon;
        return (
          <InlineCitation
            key={key}
            trigger={
              <SourceLink className={inlineCitationClass} copy={copy} projectId={projectId} source={source}>
                <span className="sr-only">{copy.sourceNumber.replace("{count}", numbers.format(Number(part)))}: </span>
                {numbers.format(Number(part))}
              </SourceLink>
            }
          >
            <span className="flex items-center gap-2 font-medium">
              <Icon aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
              <bdi>{source.label}</bdi>
            </span>
            <span className="text-muted-foreground">
              {source.open ? copy.openRecord : paperHref(projectId, source) ? copy.paperCopy : copy.notLinked}
            </span>
          </InlineCitation>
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
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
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

  const allowance = useAskAllowance(projectId, forRoles);
  useEffect(() => {
    if (typeof allowance === "number") setRemaining(allowance);
  }, [allowance]);

  // The question box is ready to type in when the page opens.
  const ready = remaining !== null;
  useEffect(() => {
    if (ready) document.getElementById(`${id}-question`)?.focus({ preventScroll: true });
  }, [ready, id]);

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

  const startOver = () => {
    setTurns([]);
    setProblem("");
  };

  // Owner request 16 Dec 2026: the chat has its own full-height page (Ask tab of the AI assistant), with a centred
  // reading column, the question box fixed at the bottom and the thread scrolling between.
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex h-full min-h-0 flex-col"
      data-testid="project-ask"
      id="ask-your-project"
    >
      <h2 className="sr-only" id={`${id}-title`}>
        {copy.title}
      </h2>
      {turns.length > 0 ? (
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="min-h-0 flex-1">
            <MessageScrollerViewport aria-label={copy.title}>
              <MessageScrollerContent
                aria-busy={busy}
                className="mx-auto w-full max-w-3xl gap-6 px-4 py-6 md:px-6"
                data-testid="project-ask-turns"
              >
                <div className="flex items-center justify-end gap-2">
                  <AiStatus busy={busy} label={busy ? copy.working : copy.ready} />
                  <Button disabled={busy} onClick={startOver} size="sm" type="button" variant="ghost">
                    <RotateCcwIcon aria-hidden />
                    {copy.again}
                  </Button>
                </div>
                {turns.map((turn, index) => {
                  // Turns are only ever appended or cleared, so their position is a stable id.
                  const messageId = `turn-${index}`;
                  if (turn.role === "person") {
                    return (
                      <MessageScrollerItem key={messageId} messageId={messageId} scrollAnchor>
                        <Message align="end">
                          <MessageContent>
                            <span className="sr-only">{copy.you}: </span>
                            <Bubble align="end" variant="muted">
                              <BubbleContent className="whitespace-pre-line" dir="auto">
                                {turn.text}
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    );
                  }
                  return (
                    <MessageScrollerItem key={messageId} messageId={messageId}>
                      <Message>
                        <MessageContent className="gap-3">
                          <span className="sr-only">{copy.assistant}: </span>
                          <AnswerText
                            copy={copy}
                            numbers={numbers}
                            projectId={projectId}
                            sources={turn.sources}
                            text={turn.text}
                          />
                          {turn.sources.length > 0 ? (
                            <Sources
                              title={
                                turn.sources.length === 1
                                  ? copy.basedOnOne
                                  : copy.basedOn.replace("{count}", numbers.format(turn.sources.length))
                              }
                            >
                              {turn.sources.map((source, place) => {
                                const Icon = SOURCE_ICONS[source.kind] ?? ClipboardCheckIcon;
                                const reachable = source.open || paperHref(projectId, source) !== null;
                                return (
                                  <li className="min-w-0" key={`${source.kind}-${source.id}`}>
                                    <SourceLink
                                      className={sourceRowClass(reachable)}
                                      copy={copy}
                                      projectId={projectId}
                                      source={source}
                                    >
                                      <SourceNumber>{numbers.format(place + 1)}</SourceNumber>
                                      <Icon aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
                                      <span className="truncate">{source.label}</span>
                                    </SourceLink>
                                  </li>
                                );
                              })}
                            </Sources>
                          ) : null}
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  );
                })}
                {busy ? (
                  <MessageScrollerItem messageId="working">
                    <Message>
                      <MessageContent>
                        <AiWorkingSteps active={busy} locale={locale} steps={copy.steps} title={copy.asking} />
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton aria-label={copy.toEnd} title={copy.toEnd} />
          </MessageScroller>
        </MessageScrollerProvider>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 overflow-y-auto px-4 py-8 text-center">
          <AiMark className="size-12 rounded-xl [&_svg]:size-6" />
          <div className="flex max-w-xl flex-col gap-2">
            <p className="text-xl font-semibold">{copy.title}</p>
            <p className="text-muted-foreground text-sm">{copy.help}</p>
          </div>
          <Suggestions className="max-w-2xl justify-center">
            {copy.examples.map((example) => (
              <Suggestion disabled={busy} key={example} onClick={() => void ask(example)}>
                {example}
              </Suggestion>
            ))}
          </Suggestions>
        </div>
      )}

      <div className="bg-background border-t">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-3 md:px-6">
          <PromptInput
            busy={busy}
            id={`${id}-question`}
            label={copy.label}
            locale={locale}
            maxLength={500}
            onSubmit={() => void ask(question)}
            onValueChange={setQuestion}
            placeholder={copy.placeholder}
            rows={2}
            submitLabel={busy ? copy.asking : copy.ask}
            tools={<AiAllowance>{copy.left.replace("{count}", numbers.format(remaining))}</AiAllowance>}
            value={question}
          />
          {problem ? (
            <p className="text-destructive text-sm" role="alert">
              {problem}
            </p>
          ) : null}
          <p className="text-muted-foreground text-center text-xs">{copy.disclaimer}</p>
        </div>
      </div>
    </section>
  );
}

/** The project's AI assistant page; `tab` opens the Agent tab instead of Ask. */
export function aiAssistantHref(projectId: string, tab?: "ask" | "agent", contractId?: string): string {
  const query = new URLSearchParams();
  if (tab === "agent") query.set("tab", "agent");
  if (contractId) query.set("contractId", contractId);
  const text = query.toString();
  return `/dashboard/projects/${encodeURIComponent(projectId)}/assistant${text ? `?${text}` : ""}`;
}

/**
 * This month's answers left when the person may ask about this project (managers only, spec 353); null when they may
 * not, undefined while checking. With `forRoles`, only for people holding one of those roles.
 */
export function useAskAllowance(projectId: string, forRoles?: readonly string[]): number | null | undefined {
  const [remaining, setRemaining] = useState<number | null | undefined>(undefined);
  // A string, so a new array from the parent does not ask the server again on every render.
  const roleKey = forRoles?.join(",") ?? "";
  useEffect(() => {
    let live = true;
    setRemaining(undefined);
    void fetch(`/api/projects/${encodeURIComponent(projectId)}/ask`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        const wanted = roleKey ? roleKey.split(",") : null;
        const holds =
          !wanted || (Array.isArray(result?.roles) && result.roles.some((role: string) => wanted.includes(role)));
        if (!live) return;
        setRemaining(
          result?.status === "ready" && result.available === true && holds
            ? Number.isSafeInteger(result.remainingThisMonth)
              ? result.remainingThisMonth
              : 0
            : null,
        );
      })
      .catch(() => live && setRemaining(null));
    return () => {
      live = false;
    };
  }, [projectId, roleKey]);
  return remaining;
}

/**
 * Owner request 16 Dec 2026: the Overview and Site pages keep only this one-line card; the chat itself is on the AI
 * assistant page. Drawn only for people who may ask.
 */
export function AskYourProjectLink({
  projectId,
  locale,
  forRoles,
}: {
  projectId: string;
  locale: DashboardLocale;
  forRoles?: readonly string[];
}) {
  const copy = projectAskCopy[locale];
  const allowance = useAskAllowance(projectId, forRoles);
  if (typeof allowance !== "number") return null;
  return (
    <section
      className="bg-card flex scroll-mt-20 flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 shadow-xs md:px-5"
      data-testid="project-ask-link"
      id="ask-your-project"
    >
      <div className="flex min-w-0 items-center gap-3">
        <AiMark />
        <div className="flex min-w-0 flex-col">
          <h2 className="text-base font-semibold">{copy.title}</h2>
          <p className="text-muted-foreground text-xs">{copy.linkHelp}</p>
        </div>
      </div>
      <Button asChild size="sm">
        <Link href={aiAssistantHref(projectId)} prefetch={false}>
          {copy.open}
        </Link>
      </Button>
    </section>
  );
}
