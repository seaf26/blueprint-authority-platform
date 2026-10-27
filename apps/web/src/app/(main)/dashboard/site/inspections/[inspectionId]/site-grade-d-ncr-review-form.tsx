"use client";

import type { FormEvent } from "react";
import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const csrf = () =>
  typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

export function SiteGradeDNcrReviewForm({
  contractId,
  ncrId,
  businessVersion,
  responseId,
  responseBusinessVersion,
  decisionBusinessVersion,
  canClose,
  redoInspectionRef,
  acceptedQuantityRef,
  canReview,
}: {
  contractId: string;
  ncrId: string;
  businessVersion: number;
  responseId: string;
  responseBusinessVersion: number;
  decisionBusinessVersion: number;
  canClose: boolean;
  redoInspectionRef: null | { recordId: string; businessVersion: number };
  acceptedQuantityRef: null | { recordId: string; businessVersion: number };
  canReview: boolean;
}) {
  const router = useRouter();
  const command = useRef<{ decisionId: string; commandId: string } | null>(null);
  const [reason, setReason] = useState("");
  const [instructions, setInstructions] = useState("");
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [closeMode, setCloseMode] = useState(!canReview);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !reason.trim() ||
      (!closeMode && !instructions.trim()) ||
      (closeMode && (!canClose || !redoInspectionRef)) ||
      busy
    )
      return;
    setBusy(true);
    setStarted(true);
    setMessage("");
    command.current ??= { decisionId: crypto.randomUUID(), commandId: crypto.randomUUID() };
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-grade-d-ncrs/${encodeURIComponent(ncrId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({
            businessVersion,
            commandId: command.current.commandId,
            decisionBusinessVersion,
            decisionId: command.current.decisionId,
            decision: closeMode ? "closed" : "further-instructions",
            furtherInstructions: closeMode ? "" : instructions.trim(),
            reason: reason.trim(),
            responseBusinessVersion,
            responseId,
            ...(closeMode && redoInspectionRef ? { redoInspectionRef } : {}),
          }),
        },
      );
      if (!response.ok) {
        if (response.status === 409) {
          setMessage("The NCR or response changed. Refresh and review its latest status.");
        } else if (response.status === 403) {
          setMessage("Your current role is not allowed to review this NCR.");
        } else {
          setMessage("The Consultant instruction was not confirmed. Keep this draft and retry.");
        }
        return;
      }
      setMessage(
        closeMode
          ? "The NCR was closed against the accepted Grade A reinspection."
          : "Instructions saved. The NCR remains open for the Contractor to respond again.",
      );
      router.refresh();
    } catch {
      setMessage("The connection was interrupted. Keep this draft unchanged and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 flex flex-col gap-3 rounded-md border p-4" onSubmit={submit}>
      <div>
        <h3 className="font-medium">Consultant review</h3>
        <p className="text-muted-foreground text-sm">
          {closeMode
            ? "Close this NCR using the accepted Grade A reinspection already linked to it. No quantity is added here."
            : "Record why more work is needed and give the Contractor clear instructions. This keeps the NCR open."}
        </p>
      </div>
      <Label htmlFor="grade-d-review-reason">Review reason</Label>
      <Textarea
        id="grade-d-review-reason"
        maxLength={10000}
        required
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        disabled={busy || started}
      />
      {!closeMode ? (
        <>
          <Label htmlFor="grade-d-further-instructions">Further instructions</Label>
          <Textarea
            id="grade-d-further-instructions"
            maxLength={10000}
            required
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            disabled={busy || started}
          />
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          Accepted quantity reference: {acceptedQuantityRef?.recordId ?? "unavailable"} · reinspection version{" "}
          {redoInspectionRef?.businessVersion}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={busy || !reason.trim() || (!closeMode && !instructions.trim()) || (closeMode && !canClose)}
        >
          {buttonLabel(busy, started, closeMode)}
        </Button>
        {!started && canReview && canClose && redoInspectionRef ? (
          <Button type="button" variant="outline" onClick={() => setCloseMode((value) => !value)} disabled={busy}>
            {closeMode ? "Keep NCR open instead" : "Close after Grade A"}
          </Button>
        ) : null}
      </div>
      {message ? (
        <p aria-live="polite" className="text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}

function buttonLabel(busy: boolean, started: boolean, closeMode: boolean) {
  if (busy) return "Saving…";
  if (started) return closeMode ? "Retry close" : "Retry instructions";
  return closeMode ? "Close NCR" : "Send instructions";
}
