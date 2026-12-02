"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Clarification = {
  id: string;
  businessVersion: number;
  recordVersion: number;
  status: string;
  response: { version: number } | null;
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function TenderClarificationAnswer({ tenderId, item, locale }: { tenderId: string; item: Clarification; locale: DashboardLocale }) {
  const copy = dashboardMessages[locale].issuedDocuments;
  const command = useRef<{ fingerprint: string; id: string } | null>(null);
  const draftKey = `tender:clarification-answer:${tenderId}:${item.id}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.answerLeaveConfirm);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [disposition, setDisposition] = useState("Answered");
  if (item.status !== "submitted" || item.response) return null;

  async function answer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const disposition = data.get("status");
    const answerText = data.get("answer-text");
    const reason = data.get("reason");
    if (
      !["Answered", "OutOfScope", "ScopeChangePending"].includes(String(disposition)) ||
      typeof answerText !== "string" ||
      !answerText.trim()
    )
      return;
    if (disposition === "OutOfScope" && (typeof reason !== "string" || !reason.trim())) {
      setMessage(copy.outOfScopeReasonRequiredValidation);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    const payload = {
      expected_concurrency_version: item.recordVersion,
      business_version: item.businessVersion,
      question_version: item.businessVersion,
      status: disposition,
      answer_text: answerText.trim(),
      ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    const attempt = command.current!;
    setPending(true);
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(tenderId)}/clarifications/${encodeURIComponent(item.id)}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": attempt.id },
          body: JSON.stringify(payload),
        },
      );
      if (response.status === 202 || response.status === 200) {
        command.current = null;
        clearDirty(draftKey);
        window.location.reload();
        return;
      }
      if ([403, 404, 409, 422].includes(response.status)) command.current = null;
      else if (response.status >= 500 || response.ok) setUncertain(true);
      setMessage(
        response.status === 409
          ? copy.questionChanged
          : response.status === 422
            ? copy.answerInvalid
            : copy.answerFailed,
      );
    } catch {
      setUncertain(true);
      setMessage(copy.answerNetwork);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="bg-muted/40 mt-3 grid gap-2 rounded-md p-3"
      onChange={() => {
        markDirty(draftKey);
        setMessage("");
      }}
      onSubmit={answer}
    >
      {hasUnsavedChanges ? <p role="status" className="text-muted-foreground text-sm">{copy.answerUnsavedStatus}</p> : null}
      {uncertain ? <p role="alert" className="text-destructive text-sm">{copy.answerUnconfirmed}</p> : null}
      <fieldset disabled={pending || uncertain} className="contents">
      <label className="grid gap-1 text-sm font-medium">
        {copy.answerDecision}
        <select
          name="status"
          required
          value={disposition}
          onChange={(event) => setDisposition(event.currentTarget.value)}
          className="border-input bg-background h-9 rounded-lg border px-3 text-sm"
        >
          <option value="Answered">{copy.answerOnly}</option>
          <option value="ScopeChangePending">{copy.scopeChangeNeeded}</option>
          <option value="OutOfScope">{copy.outOfScope}</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">
        {copy.officialResponseLabel}
        <textarea
          name="answer-text"
          required
          maxLength={10000}
          rows={3}
          dir="auto"
          className="border-input bg-background rounded-lg border px-3 py-2 text-sm"
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        {disposition === "OutOfScope" ? copy.outOfScopeReasonRequired : copy.outOfScopeReasonOptional}
        <textarea
          name="reason"
          required={disposition === "OutOfScope"}
          onInvalid={(event) => {
            if (disposition === "OutOfScope") {
              event.preventDefault();
              setMessage(copy.outOfScopeReasonRequiredValidation);
            }
          }}
          aria-invalid={disposition === "OutOfScope" && message === copy.outOfScopeReasonRequiredValidation}
          aria-describedby={disposition === "OutOfScope" ? "tender-clarification-reason-help" : undefined}
          maxLength={10000}
          rows={2}
          dir="auto"
          className="border-input bg-background rounded-lg border px-3 py-2 text-sm"
        />
      </label>
      {disposition === "OutOfScope" ? (
        <p id="tender-clarification-reason-help" className="text-muted-foreground text-sm">
          {copy.outOfScopeReasonRequiredValidation}
        </p>
      ) : null}
      <div>
        <Button type="submit" size="sm" disabled={pending || uncertain}>
          {pending ? copy.saving : copy.recordOfficialResponse}
        </Button>
      </div>
      </fieldset>
      {message ? (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}
