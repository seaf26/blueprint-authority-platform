"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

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
    .find((item) => item.startsWith("ba_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("ba_csrf=".length)) : null;
}

export function TenderClarificationAnswer({ tenderId, item }: { tenderId: string; item: Clarification }) {
  const command = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  if (item.status !== "submitted" || item.response) return null;

  async function answer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh this page to restore the secure session.");
      return;
    }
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
    command.current ??= crypto.randomUUID();
    setPending(true);
    try {
      const response = await fetch(
        `/api/tenders/${encodeURIComponent(tenderId)}/clarifications/${encodeURIComponent(item.id)}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": command.current },
          body: JSON.stringify({
            expected_concurrency_version: item.recordVersion,
            business_version: item.businessVersion,
            question_version: item.businessVersion,
            status: disposition,
            answer_text: answerText.trim(),
            ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}),
          }),
        },
      );
      if (response.status === 202 || response.status === 200) {
        command.current = null;
        window.location.reload();
        return;
      }
      if ([403, 404, 409, 422].includes(response.status)) command.current = null;
      setMessage(
        response.status === 409
          ? "This question changed. Refresh and review the latest version."
          : "The answer could not be recorded. Check the required fields and try again.",
      );
    } catch {
      setMessage("The request could not reach the server. Retry with the same answer.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="bg-muted/40 mt-3 grid gap-2 rounded-md p-3" onSubmit={answer}>
      <label className="grid gap-1 text-sm font-medium">
        Decision
        <select name="status" required className="border-input bg-background h-9 rounded-lg border px-3 text-sm">
          <option value="Answered">Answer only</option>
          <option value="ScopeChangePending">Scope change needed (Owner addendum required)</option>
          <option value="OutOfScope">Out of scope</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Official response
        <textarea
          name="answer-text"
          required
          maxLength={10000}
          rows={3}
          className="border-input bg-background rounded-lg border px-3 py-2 text-sm"
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Reason (required for out-of-scope decisions)
        <textarea
          name="reason"
          maxLength={10000}
          rows={2}
          className="border-input bg-background rounded-lg border px-3 py-2 text-sm"
        />
      </label>
      <div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Record official response"}
        </Button>
      </div>
      {message ? (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}
