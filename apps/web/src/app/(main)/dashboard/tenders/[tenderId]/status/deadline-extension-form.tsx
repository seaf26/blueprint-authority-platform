"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { tenderHubCopy } from "@/lib/i18n/tender-hub-copy";

function csrfToken(): string | null {
  const value = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!value) return null;
  try { return decodeURIComponent(value.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function DeadlineExtensionForm({
  tenderId,
  locale,
  currentDeadline,
  timeZone,
  packageBusinessVersion,
  bidDeadlineVersion,
  questions,
}: {
  tenderId: string;
  locale: DashboardLocale;
  currentDeadline: string;
  timeZone: string;
  packageBusinessVersion: number;
  bidDeadlineVersion: number;
  /** Set to move the question deadline instead; currentDeadline then stays the bid deadline, the latest allowed. */
  questions?: { closesAt: string | null };
}) {
  const bidCopy = dashboardMessages[locale].tenderStatus.deadlineExtension;
  const copy = questions ? { ...bidCopy, ...tenderHubCopy[locale].questionForm } : bidCopy;
  const [deadline, setDeadline] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [commandId, setCommandId] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    const proposedAt = projectDateTimeInputToIso(deadline, timeZone);
    if (!csrf) return setMessage(copy.sessionExpired);
    if (!proposedAt) return setMessage(dashboardMessages[locale].projectTimeInputInvalid);
    const proposed = Date.parse(proposedAt);
    const outOfRange = questions
      ? proposed <= Math.max(Date.now(), Date.parse(questions.closesAt ?? "") || 0) || proposed > Date.parse(currentDeadline)
      : proposed <= Date.parse(currentDeadline);
    if (outOfRange || reason.trim().length === 0 || reason.length > 1000) {
      return setMessage(copy.invalid);
    }
    const key = commandId ?? crypto.randomUUID();
    setCommandId(key);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/${questions ? "clarification-deadline" : "deadline"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": key },
        body: JSON.stringify({
          ...(questions ? {} : { expected_concurrency_version: bidDeadlineVersion, business_version: packageBusinessVersion }),
          deadline_at: proposedAt,
          reason: reason.trim(),
        }),
      });
      const result = await response.json();
      if (response.ok && (result.status === "extended" || result.status === "ok")) {
        setCommandId(null);
        setMessage(copy.saved);
        window.location.reload();
      } else if (response.status === 401) {
        setMessage(copy.sessionExpired);
      } else if (response.status === 409) {
        setCommandId(null);
        setMessage(copy.conflict);
      } else if (response.status === 422) {
        setCommandId(null);
        setMessage(copy.invalid);
      } else {
        setMessage(copy.unavailable);
      }
    } catch {
      setMessage(copy.unconfirmed);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        <ProjectTimeZoneNote locale={locale} timeZone={timeZone} />
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          <label className="grid min-w-0 gap-1 text-sm">
            {copy.newDeadline}
            <input type="datetime-local" dir="ltr" required value={deadline} onChange={(event) => setDeadline(event.target.value)} className="bg-background h-10 w-full min-w-0 rounded-md border px-2" />
          </label>
          <label className="grid gap-1 text-sm">
            {copy.reason}
            <textarea required maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} className="bg-background min-h-20 rounded-md border px-3 py-2" />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>{pending ? copy.saving : copy.submit}</Button>
            {message ? <p role="status" className="text-muted-foreground text-sm">{message}</p> : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
