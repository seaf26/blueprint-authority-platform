"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";

type Props = {
  tenderId: string;
  attemptId: string;
  attemptVersion: number;
  packageBusinessVersion: number;
  registrationRecordVersion: number;
  requirementsVersionId: string;
  locale: DashboardLocale;
};

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function TenderPrequalificationDecisionForm({
  tenderId,
  attemptId,
  attemptVersion,
  packageBusinessVersion,
  registrationRecordVersion,
  requirementsVersionId,
  locale,
}: Props) {
  const copy = dashboardMessages[locale].prequalificationReview;
  const router = useRouter();
  const [decision, setDecision] = useState<"" | "Pass" | "Fail">("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const command = useRef<{ fingerprint: string; id: string } | null>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    if (decision === "" || (decision === "Fail" && reason.trim().length === 0)) {
      setMessage(copy.decisionRequired);
      return;
    }
    const payload = {
      expected_concurrency_version: registrationRecordVersion,
      business_version: packageBusinessVersion,
      attempt_id: attemptId,
      attempt_version: attemptVersion,
      requirements_version_id: requirementsVersionId,
      decision,
      reason: reason.trim() || null,
    };
    const fingerprint = JSON.stringify(payload);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    const commandId = command.current.id;

    startTransition(async () => {
      setMessage(copy.saving);
      try {
        const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/evaluate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
          body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (response.status === 202 && result.status === "submitted") {
          command.current = null;
          setMessage(copy.saved);
          router.refresh();
          return;
        }
        if ([401, 403, 404, 409, 422].includes(response.status)) command.current = null;
        let failureMessage: string = copy.saveFailed;
        if (response.status === 403) failureMessage = copy.denied;
        else if (response.status === 409) failureMessage = copy.conflict;
        else if (response.status === 422) failureMessage = copy.invalid;
        setMessage(failureMessage);
      } catch {
        setMessage(copy.network);
      }
    });
  }

  return (
    <form className="grid gap-4 rounded-md border p-4" onSubmit={submit}>
      <h3 className="font-medium">{copy.title}</h3>
      <div className="grid gap-2">
        <Label htmlFor={`decision-${attemptId}`}>{copy.decision}</Label>
        <select
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
          disabled={pending}
          id={`decision-${attemptId}`}
          onChange={(event) => setDecision(event.target.value as "" | "Pass" | "Fail")}
          required
          value={decision}
        >
          <option value="" disabled>
            {copy.chooseDecision}
          </option>
          <option value="Pass">{copy.passDecision}</option>
          <option value="Fail">{copy.failDecision}</option>
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`reason-${attemptId}`}>
          {decision === "Fail" ? copy.failReasonRequired : copy.reasonOptional}
        </Label>
        <Textarea
          disabled={pending}
          id={`reason-${attemptId}`}
          onChange={(event) => setReason(event.target.value)}
          value={reason}
        />
      </div>
      <p className="text-muted-foreground text-xs">{copy.requirementsVersion}</p>
      <Button disabled={pending} type="submit">
        {pending ? copy.saving : copy.save}
      </Button>
      {message ? (
        <p aria-live="polite" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}
