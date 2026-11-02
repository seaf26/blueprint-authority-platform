"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Criteria = { id: string; version: number; document: Record<string, unknown> };
type Props = {
  tenderId: string;
  attemptId: string;
  attemptVersion: number;
  packageBusinessVersion: number;
  registrationRecordVersion: number;
  criteria: Criteria | null;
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
  criteria,
}: Props) {
  const router = useRouter();
  const [decision, setDecision] = useState<"" | "Pass" | "Fail">("");
  const [score, setScore] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const command = useRef<{ fingerprint: string; id: string } | null>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!criteria) return;
    const csrf = csrfToken();
    const numericScore = Number(score);
    if (!csrf) {
      setMessage("Refresh the page to restore your secure session.");
      return;
    }
    if (
      decision === "" ||
      !Number.isSafeInteger(numericScore) ||
      numericScore < 0 ||
      (decision === "Fail" && reason.trim().length === 0)
    ) {
      setMessage("Enter a whole-number score. A Fail decision also needs a reason.");
      return;
    }
    const payload = {
      expected_concurrency_version: registrationRecordVersion,
      business_version: packageBusinessVersion,
      attempt_id: attemptId,
      attempt_version: attemptVersion,
      criteria_id: criteria.id,
      criteria_version: criteria.version,
      decision,
      score: numericScore,
      reason: reason.trim() || null,
    };
    const fingerprint = JSON.stringify(payload);
    if (command.current?.fingerprint !== fingerprint) command.current = { fingerprint, id: crypto.randomUUID() };
    const commandId = command.current.id;

    startTransition(async () => {
      setMessage("Saving evaluation…");
      try {
        const response = await fetch(`/api/tenders/${encodeURIComponent(tenderId)}/prequalification/evaluate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
          body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (response.status === 202 && result.status === "submitted") {
          command.current = null;
          setMessage("Evaluation saved. Reloading the queue…");
          router.refresh();
          return;
        }
        if ([401, 403, 404, 409, 422].includes(response.status)) command.current = null;
        let failureMessage =
          "The evaluation could not be saved. Your entered decision is still here; retry if appropriate.";
        if (response.status === 403) failureMessage = "Your current role cannot evaluate this Tender.";
        else if (response.status === 409)
          failureMessage = "The submission changed or already has a decision. Refresh the queue before retrying.";
        else if (response.status === 422)
          failureMessage = "The evaluation could not be accepted. Check the score and reason, then refresh the queue.";
        setMessage(failureMessage);
      } catch {
        setMessage(
          "The evaluation could not reach the server. Your entered decision is still here; retry to reuse its request key.",
        );
      }
    });
  }

  return (
    <form className="grid gap-4 rounded-md border p-4" onSubmit={submit}>
      <h3 className="font-medium">Record evaluator decision</h3>
      {!criteria ? (
        <p className="text-muted-foreground text-sm">
          No active criteria are configured for this Project and Work Field. Decision entry is unavailable.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`decision-${attemptId}`}>Decision</Label>
              <select
                className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
                disabled={pending}
                id={`decision-${attemptId}`}
                onChange={(event) => setDecision(event.target.value as "" | "Pass" | "Fail")}
                required
                value={decision}
              >
                <option value="" disabled>
                  Choose a decision
                </option>
                <option value="Pass">Pass</option>
                <option value="Fail">Fail</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`score-${attemptId}`}>Score</Label>
              <Input
                id={`score-${attemptId}`}
                disabled={pending}
                min={0}
                onChange={(event) => setScore(event.target.value)}
                required
                step={1}
                type="number"
                value={score}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`reason-${attemptId}`}>
              Reason {decision === "Fail" ? "(required for Fail)" : "(optional)"}
            </Label>
            <Textarea
              disabled={pending}
              id={`reason-${attemptId}`}
              onChange={(event) => setReason(event.target.value)}
              value={reason}
            />
          </div>
          <p className="text-muted-foreground text-xs">
            The system records your score and decision against criteria version {criteria.version}; it does not
            calculate a pass threshold.
          </p>
          <Button disabled={pending} type="submit">
            {pending ? "Saving…" : "Save evaluation"}
          </Button>
        </>
      )}
      {message ? (
        <p aria-live="polite" className="text-muted-foreground text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}
