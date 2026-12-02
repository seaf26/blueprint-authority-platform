"use client";

import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import type { TenderCommitteeClarificationRequest } from "@/server/auth/dashboard-data.mjs";

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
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
    const update = () => setServerClock({
      serverTime,
      epochMilliseconds: epochMilliseconds + performance.now() - startedAt,
    });
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [serverTime]);

  const serverNow = serverClock.serverTime === serverTime && Number.isFinite(serverClock.epochMilliseconds)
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
        setMessage(
          copy.responseConflict,
        );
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

  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.committeeInboxTitle}</CardTitle>
        <CardDescription>{copy.committeeInboxDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {requests.length ? (
          requests.map((request) => {
            const deadlineEpoch = request.responseDeadline === null ? Number.NaN : Date.parse(request.responseDeadline);
            const deadlinePassed = serverNow !== null && Number.isFinite(deadlineEpoch) && deadlineEpoch <= serverNow;
            return (
              <section key={request.requestId} className="space-y-3 rounded-md border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" dir="auto">{copy.bidVersion.replace("{version}", String(request.bidVersion))}</Badge>
                  <span className="text-muted-foreground text-xs">
                    {copy.requested.replace("{date}", formatProjectDateTime(request.requestedAt, locale, timeZone))}
                  </span>
                  {request.responseDeadline ? (
                    <span className="text-muted-foreground text-xs">
                      {copy.responseDeadline.replace("{date}", formatProjectDateTime(request.responseDeadline, locale, timeZone))}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm whitespace-pre-wrap" dir="auto">{request.content}</p>
                {request.responses.length ? (
                  <div className="space-y-2 border-s-2 ps-3">
                    {request.responses.map((response) => (
                      <div key={response.responseId} className="text-sm">
                        <p className="font-medium">{copy.yourResponse.replace("{number}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(response.responseNumber))}</p>
                        <p className="whitespace-pre-wrap" dir="auto">{response.responseText}</p>
                        <p className="text-muted-foreground text-xs">
                          {copy.submitted.replace("{date}", formatProjectDateTime(response.submittedAt, locale, timeZone))}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
                {deadlinePassed ? (
                  <p className="text-muted-foreground text-sm">{copy.deadlinePassed}</p>
                ) : (
                  <form className="space-y-2" onSubmit={(event) => submit(request.requestId, event)}>
                    <label className="text-sm font-medium" htmlFor={`committee-response-${request.requestId}`}>
                      {copy.addResponse}
                    </label>
                    <textarea
                      id={`committee-response-${request.requestId}`}
                      name="response_text"
                      required
                      maxLength={10000}
                      rows={4}
                      className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
                      placeholder={copy.responsePlaceholder}
                      dir="auto"
                    />
                    <Button type="submit" size="sm" disabled={pendingId !== null}>
                      {pendingId === request.requestId ? copy.submitting : copy.submitResponse}
                    </Button>
                  </form>
                )}
              </section>
            );
          })
        ) : (
          <p className="text-muted-foreground text-sm">
            {copy.noCommitteeRequests}
          </p>
        )}
        {message ? (
          <p role="status" className="text-muted-foreground text-sm">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
