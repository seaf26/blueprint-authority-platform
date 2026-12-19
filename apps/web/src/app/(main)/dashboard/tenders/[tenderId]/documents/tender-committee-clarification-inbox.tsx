"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "cn";
import { Gavel, SendHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { tenderClarificationChatCopy } from "@/lib/i18n/tender-clarification-chat-copy";
import type { TenderCommitteeClarificationRequest } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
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

export function TenderCommitteeClarificationInbox({
  tenderId,
  locale,
  timeZone,
  requests,
  serverTime,
}: {
  tenderId: string;
  locale: DashboardLocale;
  timeZone: string;
  requests: TenderCommitteeClarificationRequest[];
  serverTime: string;
}) {
  const copy = dashboardMessages[locale].issuedDocuments;
  const words = tenderClarificationChatCopy[locale].committee;
  const [message, setMessage] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [serverClock, setServerClock] = useState(() => ({
    serverTime,
    epochMilliseconds: Date.parse(serverTime),
  }));
  const commands = useRef(new Map<string, string>());

  useEffect(() => {
    const epochMilliseconds = Date.parse(serverTime);
    if (!Number.isFinite(epochMilliseconds)) {
      setServerClock({ serverTime, epochMilliseconds: Number.NaN });
      return;
    }
    const startedAt = performance.now();
    const update = () =>
      setServerClock({
        serverTime,
        epochMilliseconds: epochMilliseconds + performance.now() - startedAt,
      });
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [serverTime]);

  const serverNow =
    serverClock.serverTime === serverTime && Number.isFinite(serverClock.epochMilliseconds)
      ? serverClock.epochMilliseconds
      : null;

  async function submit(requestId: string, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const responseText = String(new FormData(form).get("response_text") ?? "");
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    if (!responseText.trim() || responseText.length > 10000) {
      setMessage(copy.responseLength);
      return;
    }
    const commandId = commands.current.get(requestId) ?? crypto.randomUUID();
    commands.current.set(requestId, commandId);
    setPendingId(requestId);
    setMessage("");
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(tenderId)}/committee-clarifications/${encodeURIComponent(requestId)}/responses`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
          body: JSON.stringify({ response_text: responseText }),
        },
      );
      const result = await response.json();
      if (response.ok && result.status === "submitted") {
        commands.current.delete(requestId);
        window.location.reload();
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 409) {
        commands.current.delete(requestId);
        setMessage(copy.responseConflict);
      } else if (response.status === 403 || response.status === 404) {
        setMessage(copy.responseUnavailable);
      } else {
        setMessage(copy.responseUnconfirmed);
      }
    } catch {
      setMessage(copy.responseUnconfirmed);
    } finally {
      setPendingId(null);
    }
  }

  // Owner request 19 Dec 2026: with nothing to answer, one quiet line instead of a whole box.
  if (!requests.length) {
    return (
      <div
        className="text-muted-foreground flex items-start gap-3 rounded-xl border border-dashed px-4 py-3 text-sm"
        lang={locale}
        dir={locale === "ar" ? "rtl" : "ltr"}
      >
        <Gavel aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>
          <span className="text-foreground font-medium">{words.title}</span>
          {" · "}
          {words.emptyLine}
        </p>
      </div>
    );
  }

  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  const open = requests.filter((request) => !request.responses.length).length;

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Gavel aria-hidden className="size-4" />
          {words.title}
          {open ? (
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300" variant="secondary">
              {numberFormat.format(open)} · {words.needsReply}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>{words.intro}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {requests.map((request) => {
          const deadlineEpoch = request.responseDeadline === null ? Number.NaN : Date.parse(request.responseDeadline);
          const deadlinePassed = serverNow !== null && Number.isFinite(deadlineEpoch) && deadlineEpoch <= serverNow;
          const replied = request.responses.length > 0;
          const status = deadlinePassed ? words.closed : replied ? words.replied : words.needsReply;
          return (
            <section key={request.requestId} className="overflow-hidden rounded-xl border">
              <div className="bg-muted/30 flex flex-wrap items-center gap-2 border-b px-4 py-2.5 text-xs">
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-medium",
                    deadlinePassed
                      ? "bg-muted text-muted-foreground"
                      : replied
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                  )}
                >
                  {status}
                </span>
                <Badge variant="outline" dir="auto">
                  {copy.bidVersion.replace("{version}", String(request.bidVersion))}
                </Badge>
                <span className="text-muted-foreground">
                  {copy.requested.replace("{date}", formatProjectDateTime(request.requestedAt, locale, timeZone))}
                </span>
                {request.responseDeadline && !deadlinePassed ? (
                  <span className="text-foreground ms-auto font-medium">
                    {words.dueIn.replace("{date}", formatProjectDateTime(request.responseDeadline, locale, timeZone))}
                  </span>
                ) : null}
              </div>
              <div className="space-y-3 p-4">
                <div className="grid gap-1">
                  <p className="text-muted-foreground text-xs font-medium">{words.request}</p>
                  <p
                    className="bg-muted/40 rounded-lg border-s-4 border-s-foreground/30 px-3 py-2 text-sm leading-6 whitespace-pre-wrap"
                    dir="auto"
                  >
                    {request.content}
                  </p>
                </div>
                {request.responses.map((response) => (
                  <div key={response.responseId} className="grid gap-1 ps-4">
                    <p className="text-xs font-medium">
                      {copy.yourResponse.replace("{number}", numberFormat.format(response.responseNumber))}
                      <span className="text-muted-foreground ms-2 font-normal">
                        {copy.submitted.replace(
                          "{date}",
                          formatProjectDateTime(response.submittedAt, locale, timeZone),
                        )}
                      </span>
                    </p>
                    <p className="bg-primary/5 rounded-lg px-3 py-2 text-sm leading-6 whitespace-pre-wrap" dir="auto">
                      {response.responseText}
                    </p>
                  </div>
                ))}
                {deadlinePassed ? (
                  <p className="text-muted-foreground text-sm">{copy.deadlinePassed}</p>
                ) : (
                  <form onSubmit={(event) => submit(request.requestId, event)}>
                    <label className="sr-only" htmlFor={`committee-response-${request.requestId}`}>
                      {copy.addResponse}
                    </label>
                    <div className="border-input focus-within:border-ring focus-within:ring-ring/40 rounded-2xl border shadow-xs focus-within:ring-[3px]">
                      <textarea
                        id={`committee-response-${request.requestId}`}
                        name="response_text"
                        required
                        maxLength={10000}
                        rows={3}
                        className="placeholder:text-muted-foreground block w-full resize-y rounded-t-2xl bg-transparent px-4 pt-3 pb-1 text-sm outline-none"
                        placeholder={replied ? copy.responsePlaceholder : words.replyPlaceholder}
                        dir="auto"
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && (event.ctrlKey || event.metaKey))
                            event.currentTarget.form?.requestSubmit();
                        }}
                      />
                      <div className="flex items-center justify-end gap-2 px-2.5 pb-2.5">
                        <span className="text-muted-foreground hidden text-[11px] sm:inline" dir="ltr">
                          Ctrl + Enter
                        </span>
                        <Button type="submit" size="sm" className="rounded-full px-4" disabled={pendingId !== null}>
                          <SendHorizontal aria-hidden className="size-4 rtl:-scale-x-100" />
                          {pendingId === request.requestId ? copy.submitting : copy.submitResponse}
                        </Button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </section>
          );
        })}
        {message ? (
          <p role="status" className="text-muted-foreground text-sm">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
