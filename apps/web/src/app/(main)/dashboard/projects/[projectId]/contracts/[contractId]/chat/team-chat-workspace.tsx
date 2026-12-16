"use client";

import { type FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";

import { ChatSoundToggle } from "@/app/(main)/dashboard/_components/header/chat-sound-toggle";
import { ShortRef } from "@/components/short-ref";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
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

const BODY_MAX = 4000;
const POLL_MS = 30_000;
/** Typing indicator (owner request 16 Dec 2026): who is typing is checked this often while the page shows... */
const TYPING_POLL_MS = 3_000;
/** ...and a typing mark is renewed at most this often while the person keeps typing (a mark lasts 6 s). */
const TYPING_RENEW_MS = 3_000;

type Props = {
  readonly locale: DashboardLocale;
  readonly timeZone: string;
  readonly projectId: string;
  readonly contractId: string;
  readonly initial: TeamChat;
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

export function TeamChatWorkspace({ locale, timeZone, projectId, contractId, initial }: Props) {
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

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => {
      const log = logRef.current;
      if (log) log.scrollTop = log.scrollHeight;
    });
  }, []);

  useEffect(() => {
    scrollToEnd();
  }, [scrollToEnd]);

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

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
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
    void check();
    const timer = window.setInterval(() => void check(), TYPING_POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [contractId, refresh]);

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

  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_18rem]">
      {/* Channel first on narrow screens: it is what people come here for. */}
      <section
        aria-labelledby="team-chat-channel"
        className="order-first flex min-w-0 flex-col rounded-xl border lg:order-none lg:col-start-2 lg:row-start-1"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0 space-y-0.5">
            <h2 id="team-chat-channel" className="font-semibold">
              # {copy.channelTitle}
            </h2>
            <p className="text-muted-foreground text-xs">{copy.channelBody}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground hidden text-xs sm:inline">{copy.refreshNote}</span>
            <ChatSoundToggle locale={locale} showLabel />
            <Button type="button" size="sm" variant="outline" onClick={() => void refresh()} disabled={refreshing}>
              {refreshing ? copy.refreshing : copy.refresh}
            </Button>
          </div>
        </div>

        {loadFailed ? (
          <p role="alert" className="border-b px-4 py-2 text-sm">
            {copy.loadFailed}
          </p>
        ) : null}

        <ol
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-labelledby="team-chat-channel"
          className="max-h-[60vh] min-h-64 flex-1 space-y-4 overflow-y-auto px-4 py-4"
        >
          {hasMore ? (
            <li className="flex justify-center">
              <Button type="button" size="sm" variant="ghost" onClick={() => void loadOlder()} disabled={loadingOlder}>
                {loadingOlder ? copy.loadingOlder : copy.loadOlder}
              </Button>
            </li>
          ) : null}
          {messages.length === 0 ? (
            <li className="text-muted-foreground py-10 text-center text-sm">{copy.empty}</li>
          ) : null}
          {messages.map((message, index) => {
            const day = teamChatDayKey(message.postedAt, timeZone);
            const showDay = index === 0 || teamChatDayKey(messages[index - 1].postedAt, timeZone) !== day;
            return (
              <Fragment key={message.id}>
                {showDay ? (
                  <li aria-hidden="true" className="text-muted-foreground flex items-center gap-3 text-xs">
                    <span className="bg-border h-px flex-1" />
                    <span>{dayFormat.format(new Date(message.postedAt))}</span>
                    <span className="bg-border h-px flex-1" />
                  </li>
                ) : null}
                <MessageItem
                  message={message}
                  own={message.author.accountId === chat.viewer.accountId}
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
          className="text-muted-foreground flex min-h-6 items-center gap-2 px-4 text-xs"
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
          <form onSubmit={(event) => void send(event)} className="space-y-3 border-t px-4 py-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="team-chat-body">{copy.composerLabel}</Label>
              <Textarea
                id="team-chat-body"
                value={body}
                onChange={(event) => {
                  setBody(event.target.value);
                  noteTyping(event.target.value);
                }}
                onBlur={stopTyping}
                placeholder={copy.composerPlaceholder}
                rows={3}
                dir="auto"
                aria-describedby="team-chat-count team-chat-notice"
                aria-invalid={sendError === "empty" || sendError === "tooLong" ? true : undefined}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey))
                    event.currentTarget.form?.requestSubmit();
                }}
              />
              <p
                id="team-chat-count"
                className={`text-xs ${length > BODY_MAX ? "font-medium" : "text-muted-foreground"}`}
              >
                {interpolate(copy.characters, { count: number.format(length), max: number.format(BODY_MAX) })}
              </p>
            </div>

            {linkOpen ? (
              <fieldset className="space-y-3 rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">{copy.linkToggle}</legend>
                <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
                  <div className="space-y-1.5">
                    <Label htmlFor="team-chat-link-kind">{copy.linkKind}</Label>
                    <select
                      id="team-chat-link-kind"
                      className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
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
                  <div className="space-y-1.5">
                    <Label htmlFor="team-chat-link-ref">{copy.linkReference}</Label>
                    <input
                      id="team-chat-link-ref"
                      className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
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

            {errorText ? (
              <p role="alert" className="text-sm font-medium">
                {errorText}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="team-chat-notice" className="text-muted-foreground text-xs">
                {copy.composerNotice}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setLinkOpen((open) => !open);
                    setLinkText("");
                    setLinkKind("");
                    if (sendError === "linkInvalid" || sendError === "linkKindMissing" || sendError === "linkNotFound")
                      setSendError(null);
                  }}
                >
                  {linkOpen ? copy.linkRemove : copy.linkToggle}
                </Button>
                <Button type="submit" disabled={sending}>
                  {sending ? copy.sending : copy.send}
                </Button>
              </div>
            </div>
          </form>
        ) : null}
      </section>

      <aside className="space-y-4 lg:col-start-1 lg:row-start-1">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{copy.scopeTitle}</CardTitle>
            <CardDescription>{copy.scopeBody}</CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            {interpolate(copy.contractState, {
              state: copy.states[chat.contractState as keyof typeof copy.states] ?? chat.contractState,
            })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {interpolate(copy.membersTitle, { count: number.format(chat.members.length) })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {chat.members.length === 0 ? (
              <p className="text-muted-foreground text-sm">{copy.membersEmpty}</p>
            ) : (
              <ul className="space-y-3">
                {chat.members.map((member) => (
                  <li key={member.accountId} className="text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <bdi>{member.label}</bdi>
                      {member.accountId === chat.viewer.accountId ? <Badge variant="outline">{copy.you}</Badge> : null}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      <bdi>{member.companyLabel}</bdi> · {copy.sides[member.side]}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {chat.formerMembers.length > 0 ? (
              <div className="mt-5 space-y-2 border-t pt-4">
                <p className="text-sm font-medium">{copy.formerTitle}</p>
                <p className="text-muted-foreground text-xs">{copy.formerBody}</p>
                <ul className="space-y-2">
                  {chat.formerMembers.map((person) => (
                    <li key={person.accountId} className="text-sm">
                      <s className="text-muted-foreground">
                        <bdi>{person.label}</bdi>
                      </s>
                      <span className="text-muted-foreground block text-xs">
                        <bdi>{person.companyLabel}</bdi> · {copy.sides[person.side]}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </aside>

      <aside className="space-y-4 lg:col-span-2 lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0 xl:col-span-1 xl:col-start-3 xl:row-start-1 xl:block xl:space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{copy.accessTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm leading-6">
            <p>{copy.accessBody}</p>
            <p className="text-muted-foreground">{copy.accessEnds}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {interpolate(copy.recordsTitle, { count: number.format(linkedRecords.length) })}
            </CardTitle>
            <CardDescription>{copy.recordsNote}</CardDescription>
          </CardHeader>
          <CardContent>
            {linkedRecords.length === 0 ? (
              <p className="text-muted-foreground text-sm">{copy.recordsEmpty}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {linkedRecords.map((record) => {
                  const href = teamChatRecordHref({ ...record, projectId, contractId });
                  return (
                    <li
                      key={`${record.kind}:${record.id}`}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        {copy.recordKinds[record.kind]} · <ShortRef id={record.id} />
                      </span>
                      {href ? (
                        <Link href={href} className="underline underline-offset-4">
                          {copy.openRecord}
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{copy.keepingTitle}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-6">{copy.keepingBody}</CardContent>
        </Card>
      </aside>
    </div>
  );
}

function MessageItem({
  message,
  own,
  copy,
  time,
  day,
  projectId,
  contractId,
}: {
  readonly message: TeamChatMessage;
  readonly own: boolean;
  readonly copy: DashboardLocaleCopy<(typeof dashboardMessages)["en"]["teamChat"]>;
  readonly time: string;
  readonly day: string;
  readonly projectId: string;
  readonly contractId: string;
}) {
  const record = message.linkedRecord;
  const href = record ? teamChatRecordHref({ ...record, projectId, contractId }) : null;
  return (
    <li className={`max-w-[85%] space-y-1.5 ${own ? "ms-auto" : ""}`}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className="text-sm font-semibold">
          <bdi>{message.author.label}</bdi>
        </span>
        <span className="text-muted-foreground">
          <bdi>{message.author.companyLabel}</bdi> · {copy.sides[message.author.side]}
        </span>
        <time dateTime={message.postedAt} title={`${day} ${time}`} className="text-muted-foreground">
          {time}
        </time>
        {message.author.currentMember ? null : <Badge variant="outline">{copy.formerMember}</Badge>}
      </p>
      <div className={`rounded-lg border px-3 py-2 text-sm leading-6 ${own ? "bg-muted" : ""}`}>
        <p dir="auto" className="break-words whitespace-pre-wrap">
          {message.body}
        </p>
        {record ? (
          <div className="bg-background mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
            <span>
              <span className="font-medium">{copy.linkedRecord}:</span> {copy.recordKinds[record.kind]} ·{" "}
              <ShortRef id={record.id} />
            </span>
            {href ? (
              <Link href={href} className="font-medium underline underline-offset-4">
                {copy.openRecord}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
