"use client";

import { type FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";

import { cn } from "cn";
import {
  ArrowLeftIcon,
  FileTextIcon,
  Link2Icon,
  MessagesSquareIcon,
  RefreshCwIcon,
  SendHorizontalIcon,
  ShieldCheckIcon,
  XIcon,
} from "lucide-react";

import { ChatSoundToggle } from "@/app/(main)/dashboard/_components/header/chat-sound-toggle";
import { ShortRef } from "@/components/short-ref";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  type DashboardLocale,
  type DashboardLocaleCopy,
  dashboardMessages,
  interpolate,
} from "@/lib/i18n/dashboard-locale";
import { chimeForMessage } from "@/lib/notifications/chat-chime";

import {
  mergeTeamChatMessages,
  parseRecordReference,
  parseTeamChat,
  parseTeamChatMessage,
  parseTeamChatTyping,
  TEAM_CHAT_LINK_KINDS,
  type TeamChat,
  type TeamChatLinkKind,
  type TeamChatMessage,
  type TeamChatPerson,
  teamChatDayKey,
  teamChatRecordHref,
  teamChatTypingLine,
} from "./team-chat-records.mjs";
import { listenToTeamChat, type TeamChatSocketConfig } from "./team-chat-socket";

const BODY_MAX = 4000;
const POLL_MS = 30_000;
/** Typing indicator (owner request 16 Dec 2026): who is typing is checked this often while the page shows... */
const TYPING_POLL_MS = 3_000;
/** ...and a typing mark is renewed at most this often while the person keeps typing (a mark lasts 6 s). */
const TYPING_RENEW_MS = 3_000;
/** Messages from one person this close together are shown as one group, without repeating the name. */
const GROUP_MS = 5 * 60_000;
/** With the instant connection open, typing is still re-checked this often in case a mark ran out on its own. */
const TYPING_IDLE_MS = 20_000;

type Props = {
  readonly locale: DashboardLocale;
  readonly timeZone: string;
  readonly projectId: string;
  readonly contractId: string;
  readonly initial: TeamChat;
  /** Instant updates over a WebSocket (owner request 18 Dec 2026); null keeps the regular checks only. */
  readonly socket: TeamChatSocketConfig | null;
};

type SendError = keyof (typeof dashboardMessages)["en"]["teamChat"]["errors"];

function csrfToken(): string | null {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : null;
}

async function readChat(contractId: string, before?: string): Promise<TeamChat | null> {
  try {
    // The newest page is on screen, so it counts as read for this person (owner request 16 Dec 2026).
    const query = before ? `?before=${encodeURIComponent(before)}` : "?seen=1";
    const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/team-chat${query}`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = (await response.json().catch(() => null)) as { data?: unknown } | null;
    return parseTeamChat(body?.data);
  } catch {
    return null;
  }
}

export function TeamChatWorkspace({ locale, timeZone, projectId, contractId, initial, socket }: Props) {
  const copy = dashboardMessages[locale].teamChat;
  const intlLocale = locale === "ar" ? "ar-EG" : "en-GB";
  const [chat, setChat] = useState(initial);
  const [messages, setMessages] = useState(initial.messages);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [body, setBody] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkKind, setLinkKind] = useState<TeamChatLinkKind | "">("");
  const [linkText, setLinkText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<SendError | "linkInvalid" | "linkKindMissing" | null>(null);
  const draftKey = useRef<{ key: string; fingerprint: string } | null>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  // The people panel starts open only where there is room beside the chat (xl screens).
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<"members" | "records">("members");
  useEffect(() => {
    setPanelOpen(window.matchMedia("(min-width: 80rem)").matches);
  }, []);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [typingPeople, setTypingPeople] = useState<TeamChatPerson[]>([]);
  const typingCount = useRef(0);
  /** When this person last said they are typing; 0 when they are not. */
  const saidTyping = useRef<number>(0);

  const number = useMemo(() => new Intl.NumberFormat(intlLocale), [intlLocale]);
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(intlLocale, { timeZone, hour: "2-digit", minute: "2-digit" }),
    [intlLocale, timeZone],
  );
  const dayFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        timeZone,
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [intlLocale, timeZone],
  );

  // Scrolling waits until the new messages are on screen; the first view opens at the newest message.
  const wantsEnd = useRef<boolean>(true);
  const scrollToEnd = useCallback(() => {
    wantsEnd.current = true;
  }, []);

  useEffect(() => {
    if (!wantsEnd.current || messages.length === 0) return;
    wantsEnd.current = false;
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const latest = await readChat(contractId);
    setRefreshing(false);
    if (!latest) {
      setLoadFailed(true);
      return;
    }
    setLoadFailed(false);
    setChat(latest);
    const current = messagesRef.current;
    // A short chime for the newest new message from someone else (owner request 16 Dec 2026).
    const known = new Set(current.map((message) => message.id));
    const fromOthers = latest.messages.filter(
      (message) => !known.has(message.id) && message.author.accountId !== latest.viewer.accountId,
    );
    const newestFromOthers = fromOthers.at(-1);
    if (newestFromOthers) chimeForMessage(newestFromOthers.id);
    const newest = current.at(-1);
    if (newest && latest.hasMore && !latest.messages.some((message) => message.id === newest.id)) {
      // More than a page arrived since the last check: show the newest page rather than leave a hidden gap.
      setMessages(latest.messages);
      setHasMore(true);
      scrollToEnd();
      return;
    }
    const merged = mergeTeamChatMessages(current, latest.messages);
    if (current.length === 0) setHasMore(latest.hasMore);
    if (merged.length !== current.length) {
      setMessages(merged);
      scrollToEnd();
    }
  }, [contractId, scrollToEnd]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  // Only "typing" or "stopped" is sent, never what is being written.
  const sendTyping = useCallback(
    (typing: boolean) => {
      const token = csrfToken();
      if (!token) return;
      void fetch(`/api/contracts/${encodeURIComponent(contractId)}/team-chat/typing`, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
        body: JSON.stringify({ typing }),
      }).catch(() => undefined);
    },
    [contractId],
  );

  const noteTyping = useCallback(
    (text: string) => {
      const now = Date.now();
      if (text.trim() === "") {
        if (saidTyping.current !== 0) {
          saidTyping.current = 0;
          sendTyping(false);
        }
      } else if (now - saidTyping.current > TYPING_RENEW_MS) {
        saidTyping.current = now;
        sendTyping(true);
      }
    },
    [sendTyping],
  );

  const stopTyping = useCallback(() => {
    if (saidTyping.current === 0) return;
    saidTyping.current = 0;
    sendTyping(false);
  }, [sendTyping]);

  useEffect(() => stopTyping, [stopTyping]);

  /** Runs the typing check now; set by the typing effect below so instant updates can call it. */
  const checkTypingNow = useRef<() => void>(() => undefined);
  const live = useRef<boolean>(false);

  useEffect(() => {
    let stopped = false;
    let lastCheck = 0;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      lastCheck = Date.now();
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/team-chat/typing`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!response.ok || stopped) return;
        const result = (await response.json().catch(() => null)) as { data?: unknown } | null;
        const people = parseTeamChatTyping(result?.data);
        if (!people || stopped) return;
        // Someone stopped typing, most likely because they sent it: show their message now, not in 30 seconds.
        if (people.length < typingCount.current) void refresh();
        typingCount.current = people.length;
        setTypingPeople(people);
      } catch {
        // The next check shows the true state.
      }
    };
    checkTypingNow.current = () => void check();
    void check();
    const timer = window.setInterval(() => {
      // Instant updates say when typing changes; only a mark that runs out by itself still needs a look.
      if (live.current && typingCount.current === 0 && Date.now() - lastCheck < TYPING_IDLE_MS) return;
      void check();
    }, TYPING_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      checkTypingNow.current = () => undefined;
    };
  }, [contractId, refresh]);

  // Instant updates: a new message or a typing change is fetched at once. The 30-second check stays as a safety net.
  useEffect(() => {
    if (!socket) return;
    return listenToTeamChat({
      config: socket,
      contractId,
      csrfToken,
      onActivity: (kind) => {
        if (kind === "message") void refresh();
        else checkTypingNow.current();
      },
      onLive: (now) => {
        // Catch up on anything sent while the connection was down.
        if (now && !live.current) {
          void refresh();
          checkTypingNow.current();
        }
        live.current = now;
      },
    });
  }, [socket, contractId, refresh]);

  async function loadOlder() {
    const oldest = messages[0];
    if (!oldest) return;
    setLoadingOlder(true);
    const page = await readChat(contractId, oldest.id);
    setLoadingOlder(false);
    if (!page) {
      setLoadFailed(true);
      return;
    }
    setMessages((current) => mergeTeamChatMessages(page.messages, current));
    setHasMore(page.hasMore);
  }

  const reference = parseRecordReference(linkText);
  const effectiveKind: TeamChatLinkKind | null = reference?.kind ?? (linkKind || null);
  const trimmed = body.trim();
  const length = Array.from(trimmed).length;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSendError(null);
    if (length === 0) return setSendError("empty");
    if (length > BODY_MAX) return setSendError("tooLong");
    let linked: { kind: TeamChatLinkKind; id: string } | null = null;
    if (linkOpen && linkText.trim() !== "") {
      if (!reference) return setSendError("linkInvalid");
      if (!effectiveKind) return setSendError("linkKindMissing");
      linked = { kind: effectiveKind, id: reference.id };
    }
    const token = csrfToken();
    if (!token) return setSendError("csrf");

    // One key per message: an unchanged retry reuses it, so a lost reply never posts the message twice.
    const fingerprint = JSON.stringify([trimmed, linked]);
    if (draftKey.current?.fingerprint !== fingerprint) draftKey.current = { key: crypto.randomUUID(), fingerprint };

    setSending(true);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/team-chat/messages`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": token, "Idempotency-Key": draftKey.current.key },
        body: JSON.stringify(linked ? { body: trimmed, linked_record: linked } : { body: trimmed }),
      });
      const result = (await response.json().catch(() => ({}))) as { data?: unknown; code?: string; status?: string };
      const message = response.ok ? parseTeamChatMessage(result.data) : null;
      if (message) {
        setMessages((current) => mergeTeamChatMessages(current, [message]));
        saidTyping.current = 0; // Sending clears the typing mark on the server.
        setBody("");
        setLinkText("");
        setLinkKind("");
        setLinkOpen(false);
        draftKey.current = null;
        scrollToEnd();
        return;
      }
      if (response.status === 401) setSendError("session");
      else if (response.status === 403) setSendError("csrf");
      else if (response.status === 404) setSendError("notFound");
      else if (result.code === "LINKED_RECORD_NOT_FOUND") setSendError("linkNotFound");
      else if (result.code === "INVALID_MESSAGE") setSendError("tooLong");
      else setSendError("failed");
    } catch {
      setSendError("failed");
    } finally {
      setSending(false);
    }
  }

  const linkedRecords = useMemo(() => {
    const seen = new Map<string, { kind: TeamChatLinkKind; id: string }>();
    for (const message of messages) {
      if (message.linkedRecord)
        seen.set(`${message.linkedRecord.kind}:${message.linkedRecord.id}`, message.linkedRecord);
    }
    return [...seen.values()];
  }, [messages]);

  let errorText: string | null = null;
  if (sendError === "linkInvalid" || sendError === "linkKindMissing") errorText = copy[sendError];
  else if (sendError !== null) errorText = copy.errors[sendError];

  const memberCount = number.format(chat.members.length);
  const stateText = interpolate(copy.contractState, {
    state: copy.states[chat.contractState as keyof typeof copy.states] ?? chat.contractState,
  });
  const contractHref = `/dashboard/projects/${encodeURIComponent(projectId)}/contracts/${encodeURIComponent(contractId)}`;

  return (
    <div className="bg-card text-card-foreground relative flex h-[calc(100dvh-11.5rem)] min-h-[30rem] overflow-hidden rounded-xl border md:h-[calc(100dvh-9.5rem)]">
      <section aria-labelledby="team-chat-channel" className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b px-3 py-2.5 sm:gap-3 sm:px-4">
          <Button asChild size="icon-sm" variant="ghost" className="shrink-0">
            <Link href={contractHref} aria-label={copy.backShort} title={copy.backShort}>
              <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 id="team-chat-channel" className="truncate text-base font-semibold">
              {copy.title}
            </h1>
            <p className="text-muted-foreground truncate text-xs">
              # {copy.channelTitle} · {stateText}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPanelOpen((open) => !open)}
            aria-expanded={panelOpen}
            aria-controls="team-chat-panel"
            aria-label={copy.membersButtonLabel}
            title={copy.membersButtonLabel}
            className={cn(
              "hover:bg-muted focus-visible:ring-ring/50 flex h-8 shrink-0 items-center gap-2 rounded-full border ps-3 pe-3 sm:ps-1 text-xs font-medium outline-none focus-visible:ring-3",
              panelOpen && "bg-muted",
            )}
          >
            <span aria-hidden className="hidden -space-x-2 sm:flex rtl:space-x-reverse">
              {chat.members.slice(0, 4).map((member) => (
                <PersonAvatar key={member.accountId} person={member} size="xs" />
              ))}
            </span>
            <span>{interpolate(copy.membersButton, { count: memberCount })}</span>
          </button>
          <ChatSoundToggle locale={locale} />
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label={refreshing ? copy.refreshing : copy.refresh}
            title={refreshing ? copy.refreshing : copy.refresh}
          >
            <RefreshCwIcon aria-hidden className={refreshing ? "motion-safe:animate-spin" : undefined} />
          </Button>
        </header>

        <div
          className="bg-muted/60 text-muted-foreground flex items-center gap-2 border-b px-4 py-1.5 text-xs"
          role="note"
        >
          <ShieldCheckIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0">{copy.ruleLine}</span>
          <Popover>
            <PopoverTrigger className="text-foreground shrink-0 font-medium underline underline-offset-4">
              {copy.ruleMore}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-4" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
              <p className="font-semibold">{copy.infoTitle}</p>
              <ul className="list-disc space-y-2 ps-4 text-sm leading-6">
                {copy.infoPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        </div>

        {loadFailed ? (
          <p role="alert" className="border-b px-4 py-2 text-sm font-medium">
            {copy.loadFailed}
          </p>
        ) : null}

        <ol
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-labelledby="team-chat-channel"
          className="flex-1 overflow-y-auto px-3 py-4 sm:px-5"
        >
          {hasMore ? (
            <li className="mb-3 flex justify-center">
              <Button type="button" size="sm" variant="ghost" onClick={() => void loadOlder()} disabled={loadingOlder}>
                {loadingOlder ? copy.loadingOlder : copy.loadOlder}
              </Button>
            </li>
          ) : null}
          {messages.length === 0 ? (
            <li className="flex h-full items-center justify-center py-8 text-center">
              <div className="max-w-sm space-y-3">
                <span className="bg-muted mx-auto flex size-14 items-center justify-center rounded-2xl">
                  <MessagesSquareIcon aria-hidden className="size-7" />
                </span>
                <p className="text-lg font-semibold">{copy.emptyTitle}</p>
                <p className="text-muted-foreground text-sm leading-6">
                  {interpolate(copy.emptyBody, { count: memberCount })}
                </p>
                {chat.viewer.canPost ? (
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {copy.starters.map((starter) => (
                      <Button
                        key={starter}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        onClick={() => {
                          setBody(`${starter} `);
                          bodyRef.current?.focus();
                        }}
                      >
                        {starter}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          ) : null}
          {messages.map((message, index) => {
            const day = teamChatDayKey(message.postedAt, timeZone);
            const previous = index > 0 ? messages[index - 1] : null;
            const showDay = !previous || teamChatDayKey(previous.postedAt, timeZone) !== day;
            const continued =
              !showDay &&
              previous !== null &&
              previous.author.accountId === message.author.accountId &&
              Date.parse(message.postedAt) - Date.parse(previous.postedAt) < GROUP_MS;
            return (
              <Fragment key={message.id}>
                {showDay ? (
                  <li aria-hidden="true" className="text-muted-foreground my-4 flex items-center gap-3 text-xs">
                    <span className="bg-border h-px flex-1" />
                    <span>{dayFormat.format(new Date(message.postedAt))}</span>
                    <span className="bg-border h-px flex-1" />
                  </li>
                ) : null}
                <MessageItem
                  message={message}
                  own={message.author.accountId === chat.viewer.accountId}
                  continued={continued}
                  copy={copy}
                  time={timeFormat.format(new Date(message.postedAt))}
                  day={dayFormat.format(new Date(message.postedAt))}
                  projectId={projectId}
                  contractId={contractId}
                />
              </Fragment>
            );
          })}
        </ol>

        <p
          aria-live="polite"
          className="text-muted-foreground flex min-h-6 items-center gap-2 px-4 text-xs sm:px-5"
          data-testid="team-chat-typing"
        >
          {typingPeople.length > 0 ? (
            <>
              <span aria-hidden className="flex items-center gap-0.5">
                {[0, 150, 300].map((delay) => (
                  <span
                    className="bg-muted-foreground size-1 rounded-full motion-safe:animate-bounce"
                    key={delay}
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </span>
              <span dir="auto">{teamChatTypingLine(typingPeople, locale)}</span>
            </>
          ) : null}
        </p>

        {chat.viewer.canPost ? (
          <form onSubmit={(event) => void send(event)} className="px-3 pb-3 sm:px-4" noValidate>
            <div className="focus-within:border-ring focus-within:ring-ring/30 rounded-xl border transition-colors focus-within:ring-3">
              <Label htmlFor="team-chat-body" className="sr-only">
                {copy.composerLabel}
              </Label>
              <Textarea
                ref={bodyRef}
                id="team-chat-body"
                value={body}
                onChange={(event) => {
                  setBody(event.target.value);
                  noteTyping(event.target.value);
                }}
                onBlur={stopTyping}
                placeholder={copy.composerPlaceholder}
                rows={2}
                dir="auto"
                className="max-h-48 min-h-16 resize-none border-0 bg-transparent px-3.5 pt-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
                aria-describedby="team-chat-count team-chat-notice"
                aria-invalid={sendError === "empty" || sendError === "tooLong" ? true : undefined}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey))
                    event.currentTarget.form?.requestSubmit();
                }}
              />

              {linkOpen ? (
                <fieldset className="mx-2.5 mb-1 space-y-2 rounded-lg border border-dashed p-2.5">
                  <legend className="px-1 text-xs font-medium">{copy.linkToggle}</legend>
                  <div className="grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                    <div className="space-y-1">
                      <Label htmlFor="team-chat-link-kind" className="text-xs">
                        {copy.linkKind}
                      </Label>
                      <select
                        id="team-chat-link-kind"
                        className="bg-background h-8 w-full rounded-md border px-2 text-sm"
                        value={reference?.kind ?? linkKind}
                        disabled={Boolean(reference?.kind)}
                        onChange={(event) => setLinkKind(event.target.value as TeamChatLinkKind | "")}
                      >
                        <option value="">{copy.linkKindChoose}</option>
                        {TEAM_CHAT_LINK_KINDS.map((kind) => (
                          <option key={kind} value={kind}>
                            {copy.recordKinds[kind]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="team-chat-link-ref" className="text-xs">
                        {copy.linkReference}
                      </Label>
                      <input
                        id="team-chat-link-ref"
                        className="bg-background h-8 w-full rounded-md border px-2 text-sm"
                        dir="ltr"
                        value={linkText}
                        onChange={(event) => setLinkText(event.target.value)}
                        aria-describedby="team-chat-link-hint"
                        aria-invalid={sendError === "linkInvalid" || sendError === "linkNotFound" ? true : undefined}
                      />
                    </div>
                  </div>
                  <p id="team-chat-link-hint" className="text-muted-foreground text-xs">
                    {copy.linkReferenceHint}
                  </p>
                </fieldset>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground"
                  aria-expanded={linkOpen}
                  onClick={() => {
                    setLinkOpen((open) => !open);
                    setLinkText("");
                    setLinkKind("");
                    if (sendError === "linkInvalid" || sendError === "linkKindMissing" || sendError === "linkNotFound")
                      setSendError(null);
                  }}
                >
                  {linkOpen ? <XIcon aria-hidden /> : <Link2Icon aria-hidden />}
                  {linkOpen ? copy.linkRemove : copy.linkToggle}
                </Button>
                <span className="flex-1" />
                <span
                  id="team-chat-count"
                  className={cn(
                    "text-xs",
                    length > BODY_MAX ? "font-medium" : "text-muted-foreground",
                    length < BODY_MAX - 400 && "sr-only",
                  )}
                >
                  {interpolate(copy.characters, { count: number.format(length), max: number.format(BODY_MAX) })}
                </span>
                <span className="text-muted-foreground hidden text-xs md:inline" dir="ltr">
                  {copy.sendHint}
                </span>
                <Button type="submit" size="lg" disabled={sending} className="px-4">
                  {sending ? copy.sending : copy.send}
                  <SendHorizontalIcon aria-hidden className="rtl:-scale-x-100" />
                </Button>
              </div>
            </div>

            {errorText ? (
              <p role="alert" className="mt-2 text-sm font-medium">
                {errorText}
              </p>
            ) : null}
            <p id="team-chat-notice" className="text-muted-foreground mt-1.5 text-center text-[11px]">
              {copy.composerNotice}
            </p>
          </form>
        ) : null}
      </section>

      {panelOpen ? (
        <aside
          id="team-chat-panel"
          aria-labelledby="team-chat-panel-tabs"
          className="bg-card absolute inset-y-0 end-0 z-10 flex w-[min(20rem,100%)] flex-col border-s shadow-xl xl:static xl:w-72 xl:shadow-none"
        >
          <div className="flex items-center gap-2 border-b px-3 py-2.5">
            <div id="team-chat-panel-tabs" role="tablist" className="flex min-w-0 flex-1 gap-1">
              {(["members", "records"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={panelTab === tab}
                  onClick={() => setPanelTab(tab)}
                  className={cn(
                    "focus-visible:ring-ring/50 rounded-md px-2.5 py-1 text-xs whitespace-nowrap outline-none focus-visible:ring-3",
                    panelTab === tab ? "bg-muted font-semibold" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab === "members"
                    ? interpolate(copy.membersTab, { count: memberCount })
                    : interpolate(copy.recordsTab, { count: number.format(linkedRecords.length) })}
                </button>
              ))}
            </div>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => setPanelOpen(false)}
              aria-label={copy.closePanel}
              title={copy.closePanel}
            >
              <XIcon aria-hidden />
            </Button>
          </div>

          <div role="tabpanel" className="flex-1 overflow-y-auto px-2 py-2">
            {panelTab === "members" ? (
              <>
                {chat.members.length === 0 ? (
                  <p className="text-muted-foreground p-2 text-sm">{copy.membersEmpty}</p>
                ) : null}
                {SIDE_ORDER.map((side) => {
                  const group = chat.members.filter((member) => member.side === side);
                  if (group.length === 0) return null;
                  return (
                    <div key={side} className="mb-2">
                      <p className="text-muted-foreground flex justify-between px-2 pt-2 pb-1 text-xs font-medium">
                        <span>{copy.sides[side]}</span>
                        <span>{number.format(group.length)}</span>
                      </p>
                      <ul>
                        {group.map((member) => {
                          const { name, role } = splitLabel(member.label);
                          return (
                            <li key={member.accountId} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
                              <PersonAvatar person={member} />
                              <div className="min-w-0">
                                <p className="flex items-center gap-1.5 text-sm leading-5 font-medium">
                                  <bdi className="truncate">{name}</bdi>
                                  {member.accountId === chat.viewer.accountId ? (
                                    <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                                      {copy.you}
                                    </Badge>
                                  ) : null}
                                </p>
                                <p className="text-muted-foreground truncate text-xs leading-4">
                                  <bdi>{role ?? member.companyLabel}</bdi>
                                </p>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
                {chat.formerMembers.length > 0 ? (
                  <div className="mt-2 border-t px-2 pt-3">
                    <p className="text-sm font-medium">{copy.formerTitle}</p>
                    <p className="text-muted-foreground mb-2 text-xs">{copy.formerBody}</p>
                    <ul className="space-y-1.5">
                      {chat.formerMembers.map((person) => (
                        <li key={person.accountId} className="text-muted-foreground flex items-center gap-2.5 text-sm">
                          <PersonAvatar person={person} faded />
                          <span className="min-w-0">
                            <s className="block truncate">
                              <bdi>{person.label}</bdi>
                            </s>
                            <span className="block truncate text-xs">
                              <bdi>{person.companyLabel}</bdi> · {copy.sides[person.side]}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <p className="bg-muted text-muted-foreground m-1 rounded-lg p-2.5 text-xs leading-5">
                  {copy.recordsNote}
                </p>
                {linkedRecords.length === 0 ? (
                  <p className="text-muted-foreground p-2 text-sm">{copy.recordsEmpty}</p>
                ) : (
                  <ul className="mt-1 space-y-0.5 text-sm">
                    {linkedRecords.map((record) => {
                      const href = teamChatRecordHref({ ...record, projectId, contractId });
                      return (
                        <li
                          key={`${record.kind}:${record.id}`}
                          className="hover:bg-muted flex items-center justify-between gap-2 rounded-md px-2 py-2"
                        >
                          <span className="min-w-0">
                            {copy.recordKinds[record.kind]} · <ShortRef id={record.id} />
                          </span>
                          {href ? (
                            <Link href={href} className="shrink-0 text-xs font-medium underline underline-offset-4">
                              {copy.openRecord}
                            </Link>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>
        </aside>
      ) : null}
    </div>
  );
}

const SIDE_ORDER = ["owner", "consultant", "contractor"] as const;

/** Labels read "Name (Role)"; the panel shows the name and role on separate lines. */
function splitLabel(label: string): { name: string; role: string | null } {
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(label);
  return match ? { name: match[1], role: match[2] } : { name: label, role: null };
}

function initials(label: string): string {
  const words = splitLabel(label).name.split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

const SIDE_AVATAR: Record<TeamChatPerson["side"], string> = {
  owner: "bg-foreground text-background",
  consultant: "bg-muted-foreground/25 text-foreground",
  contractor: "bg-background text-foreground ring-foreground ring-1 ring-inset",
};

function PersonAvatar({
  person,
  size = "md",
  faded = false,
}: {
  readonly person: TeamChatPerson;
  readonly size?: "xs" | "md";
  readonly faded?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none",
        size === "xs" ? "border-card size-6 border-2 text-[9px]" : "size-8 text-[11px]",
        SIDE_AVATAR[person.side],
        faded ? "opacity-50" : undefined,
      )}
    >
      {initials(person.label)}
    </span>
  );
}

function MessageItem({
  message,
  own,
  continued,
  copy,
  time,
  day,
  projectId,
  contractId,
}: {
  readonly message: TeamChatMessage;
  readonly own: boolean;
  readonly continued: boolean;
  readonly copy: DashboardLocaleCopy<(typeof dashboardMessages)["en"]["teamChat"]>;
  readonly time: string;
  readonly day: string;
  readonly projectId: string;
  readonly contractId: string;
}) {
  const record = message.linkedRecord;
  const href = record ? teamChatRecordHref({ ...record, projectId, contractId }) : null;
  const { name, role } = splitLabel(message.author.label);
  return (
    <li className={cn("flex gap-2.5", own && "flex-row-reverse", continued ? "mt-1" : "mt-4 first:mt-0")}>
      {continued ? <span aria-hidden className="w-8 shrink-0" /> : <PersonAvatar person={message.author} />}
      <div className={cn("flex max-w-[82%] min-w-0 flex-col gap-1 sm:max-w-[72%]", own && "items-end")}>
        <p
          className={cn(
            "flex flex-wrap items-baseline gap-x-1.5 text-xs",
            own && "justify-end",
            continued && "sr-only",
          )}
        >
          <span className="text-sm font-semibold">{own ? copy.you : <bdi>{name}</bdi>}</span>
          {own ? null : (
            <span className="text-muted-foreground">
              {role ? (
                <>
                  <bdi>{role}</bdi> ·{" "}
                </>
              ) : null}
              <bdi>{message.author.companyLabel}</bdi> · {copy.sides[message.author.side]}
            </span>
          )}
          <time dateTime={message.postedAt} title={`${day} ${time}`} className="text-muted-foreground">
            {time}
          </time>
          {message.author.currentMember ? null : <Badge variant="outline">{copy.formerMember}</Badge>}
        </p>
        <div
          className={cn(
            "rounded-2xl px-3.5 py-2 text-sm leading-6",
            own ? "bg-primary text-primary-foreground rounded-se-md" : "bg-foreground/[0.07] rounded-ss-md",
          )}
          title={continued ? `${day} ${time}` : undefined}
        >
          <p dir="auto" className="break-words whitespace-pre-wrap">
            {message.body}
          </p>
          {record ? (
            <div className="bg-background text-foreground mt-2 mb-1 flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2 text-xs">
              <FileTextIcon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="sr-only">{copy.linkedRecord}: </span>
                {copy.recordKinds[record.kind]} · <ShortRef id={record.id} />
              </span>
              {href ? (
                <Link href={href} className="font-medium underline underline-offset-4">
                  {copy.openRecord}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}
