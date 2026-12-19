"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { MessagesSquare } from "lucide-react";

import {
  listenToTeamChat,
  type TeamChatSocketConfig,
} from "@/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/chat/team-chat-socket";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { tenderClarificationChatCopy } from "@/lib/i18n/tender-clarification-chat-copy";
import { chimeForMessage } from "@/lib/notifications/chat-chime";
import type { tenderClarifications } from "@/server/auth/bff";
import type { IssuedTenderDocumentPackage } from "@/server/auth/dashboard-data.mjs";

import { TenderClarificationAnswer } from "./tender-clarification-answer";
import { TenderClarificationResponse } from "./tender-clarification-response";
import { TenderDocumentActions } from "./tender-document-actions";

type Inbox = Extract<Awaited<ReturnType<typeof tenderClarifications>>, { status: "ready" }>["inbox"];
type Item = Inbox["clarifications"][number];

/** Without the instant connection the questions are still checked this often. */
const POLL_MS = 30_000;

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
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

function Avatar({ label, dark }: { label: string; dark: boolean }) {
  const letters = label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-full font-semibold text-[11px] select-none",
        dark ? "bg-foreground text-background" : "bg-muted-foreground/25 text-foreground",
      )}
    >
      {letters}
    </span>
  );
}

/**
 * Owner request 19 Dec 2026: the tender questions read like the team chat. A bidder sees its own questions on the right and
 * the project director's answers on the left; the project director sees it the other way round and answers under each
 * question. New questions and answers arrive at once over the team chat's WebSocket connection (Laravel Reverb).
 */
export function TenderClarificationChat({
  tenderId,
  locale,
  timeZone,
  initialInbox,
  packageData,
  packageNumber,
  socket,
  accountId,
  questionsCloseAt,
  title,
  description,
}: {
  tenderId: string;
  locale: DashboardLocale;
  timeZone: string;
  initialInbox: Inbox;
  /** Missing for the project director, who answers questions without access to the issued files. */
  packageData?: IssuedTenderDocumentPackage;
  packageNumber: string | null;
  socket: TeamChatSocketConfig | null;
  /** The signed-in account, for a bidder's own channel. */
  accountId: string | null;
  /** When the owner stops taking questions; null = no window was opened; undefined = not known. */
  questionsCloseAt?: string | null;
  title: string;
  description: string;
}) {
  const copy = dashboardMessages[locale].issuedDocuments;
  const chat = tenderClarificationChatCopy[locale];
  const [inbox, setInbox] = useState(initialInbox);
  const [live, setLive] = useState(false);
  const thread = useRef<HTMLOListElement>(null);
  const seen = useRef(new Set(initialInbox.clarifications.map((item) => `${item.id}:${item.response ? 1 : 0}`)));
  const asker = inbox.viewerRole === "requester";
  const [now, setNow] = useState(() => Date.now());
  const closesAt = typeof questionsCloseAt === "string" ? Date.parse(questionsCloseAt) : Number.NaN;
  const closed = asker && (questionsCloseAt === null || now >= closesAt);
  // Close the box at the deadline while the page stays open (a timer cannot wait longer than about 24 days).
  useEffect(() => {
    const wait = closesAt - Date.now();
    if (!(wait > 0 && wait < 2_000_000_000)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), wait);
    return () => window.clearTimeout(timer);
  }, [closesAt]);
  const closedText = questionsCloseAt
    ? chat.closedAt.replace("{date}", formatProjectDateTime(questionsCloseAt, locale, timeZone))
    : chat.noWindow;

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/clarifications`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) return;
      const body = (await response.json()) as { status?: string; inbox?: Inbox };
      if (body.status !== "ready" || !body.inbox) return;
      // A short chime, as in the team chat, when something from the other side arrives.
      const fresh = body.inbox.clarifications.filter(
        (item) => !seen.current.has(`${item.id}:${item.response ? 1 : 0}`),
      );
      for (const item of fresh) seen.current.add(`${item.id}:${item.response ? 1 : 0}`);
      const fromOthers = fresh.find((item) => (asker ? item.response : !item.response));
      if (fromOthers) chimeForMessage(`${fromOthers.id}:${fromOthers.response ? "a" : "q"}`);
      setInbox(body.inbox);
    } catch {
      // The next check tries again.
    }
  }, [asker, tenderId]);

  useEffect(() => {
    if (!socket || (asker && !accountId)) return;
    return listenToTeamChat({
      config: socket,
      contractId: tenderId,
      csrfToken,
      onActivity: () => void refresh(),
      onLive: setLive,
      channel: `private-tender-clarifications.${tenderId}.${asker ? accountId : "answerers"}`,
      authUrl: `/api/tenders/${encodeURIComponent(tenderId)}/clarifications/socket-auth`,
      authBody: { audience: asker ? "mine" : "answerers" },
    });
  }, [accountId, asker, refresh, socket, tenderId]);

  useEffect(() => {
    if (live) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [live, refresh]);

  // Keep the newest message in view, as a chat does.
  const count = inbox.clarifications.length + inbox.clarifications.filter((item) => item.response).length;
  useEffect(() => {
    const list = thread.current;
    if (list && count > 0) list.scrollTop = list.scrollHeight;
  }, [count]);

  const label = (item: Item) => {
    const about = packageData?.documents.find((document) => document.fileVersionId === item.sourceFileVersionId);
    return about ? (copy[about.kind as keyof typeof copy] ?? about.kind) : null;
  };
  const ordered = [...inbox.clarifications].sort((a, b) => Date.parse(a.askedAt) - Date.parse(b.askedAt));

  return (
    <div
      className="bg-card flex flex-col overflow-hidden rounded-xl border"
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-muted-foreground text-xs">{description}</p>
        </div>
        <p
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
            live ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
          )}
          role="status"
        >
          <span
            aria-hidden
            className={cn("size-2 rounded-full", live ? "animate-pulse bg-emerald-500" : "bg-muted-foreground/40")}
          />
          {live ? chat.live : chat.notLive}
        </p>
      </header>
      {ordered.length ? (
        <ol
          ref={thread}
          className="bg-muted/20 flex h-[min(55vh,560px)] min-h-72 flex-col gap-5 overflow-y-auto p-3 sm:p-5"
        >
          {ordered.map((item) => {
            const about = label(item);
            const question = asker ? chat.you : chat.bidder;
            const answerer = asker ? chat.director : chat.you;
            return (
              <li id={`clarification-${item.id}`} key={item.id} className="grid scroll-mt-24 gap-3 text-sm">
                <div className={cn("flex gap-2.5", asker && "flex-row-reverse")}>
                  <Avatar label={question} dark={false} />
                  <div className={cn("flex max-w-[82%] min-w-0 flex-col gap-1 sm:max-w-[72%]", asker && "items-end")}>
                    <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
                      <span className="text-sm font-semibold">{question}</span>
                      <time dateTime={item.askedAt} className="text-muted-foreground">
                        {formatProjectDateTime(item.askedAt, locale, timeZone)}
                      </time>
                    </p>
                    <div
                      className={cn(
                        "rounded-2xl px-3.5 py-2 leading-6",
                        asker
                          ? "bg-primary text-primary-foreground rounded-se-md"
                          : "bg-foreground/[0.07] rounded-ss-md",
                      )}
                    >
                      <p dir="auto" className="break-words whitespace-pre-wrap">
                        {item.questionText}
                      </p>
                      {about ? (
                        <p className="mt-1 text-xs opacity-70">
                          {chat.about}: {about}
                        </p>
                      ) : null}
                    </div>
                    {item.response ? null : <span className="text-muted-foreground text-xs">{chat.waiting}</span>}
                    {asker && item.status === "scope_change_pending" && !item.response ? (
                      <span className="text-muted-foreground text-xs">{copy.scopeChangePendingForRequester}</span>
                    ) : null}
                  </div>
                </div>
                {item.response ? (
                  <div className={cn("flex gap-2.5", !asker && "flex-row-reverse")}>
                    <Avatar label={answerer} dark />
                    <div
                      className={cn("flex max-w-[82%] min-w-0 flex-col gap-1 sm:max-w-[72%]", !asker && "items-end")}
                    >
                      <p className="text-sm font-semibold">{answerer}</p>
                      <div
                        className={cn(
                          "rounded-2xl px-3.5 py-2 leading-6",
                          asker
                            ? "bg-foreground/[0.07] rounded-ss-md"
                            : "bg-primary text-primary-foreground rounded-se-md",
                        )}
                      >
                        <TenderClarificationResponse
                          answeredAtLabel={formatProjectDateTime(item.response.answeredAt, locale, timeZone)}
                          copy={copy}
                          locale={locale}
                          response={item.response}
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
                {asker ? null : <TenderClarificationAnswer tenderId={tenderId} item={item} locale={locale} />}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="bg-muted/20 flex min-h-60 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
          <span className="bg-background text-muted-foreground flex size-11 items-center justify-center rounded-full border">
            <MessagesSquare aria-hidden className="size-5" />
          </span>
          <p className="text-sm font-medium">{chat.emptyTitle}</p>
          {closed ? null : (
            <p className="text-muted-foreground max-w-sm text-xs leading-5">
              {asker ? chat.emptyAsker : chat.emptyDirector}
            </p>
          )}
        </div>
      )}
      <footer className="border-t p-3 sm:p-4">
        {closed ? (
          <div className="space-y-0.5 text-sm" role="status">
            <p className="font-medium">{chat.closedTitle}</p>
            <p className="text-muted-foreground text-xs">{closedText}</p>
          </div>
        ) : asker && packageData ? (
          <TenderDocumentActions
            part="chat"
            copy={copy}
            locale={locale}
            packageNumber={packageNumber}
            tenderId={tenderId}
            packageData={packageData}
            onAsked={() => void refresh()}
          />
        ) : (
          <p className="text-muted-foreground text-xs">{copy.scopeChange}</p>
        )}
      </footer>
    </div>
  );
}
