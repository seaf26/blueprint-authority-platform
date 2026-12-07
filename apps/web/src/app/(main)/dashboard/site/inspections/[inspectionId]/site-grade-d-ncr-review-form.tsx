"use client";

import type { FormEvent } from "react";
import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type GradeDNcrReviewCopy = (typeof dashboardMessages)[DashboardLocale]["siteInspection"]["gradeDNcrReview"];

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
  copy,
  locale,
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
  copy: GradeDNcrReviewCopy;
  locale: DashboardLocale;
}) {
  const router = useRouter();
  const draftKey = `site-grade-d-review:${ncrId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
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
            ...(closeMode && redoInspectionRef
              ? { redoInspectionRef: { recordType: "inspection-request", ...redoInspectionRef } }
              : {}),
          }),
        },
      );
      if (!response.ok) {
        if (response.status === 409) {
          setMessage(copy.messages.changed);
        } else if (response.status === 403) {
          setMessage(copy.messages.accessDenied);
        } else {
          setMessage(copy.messages.notConfirmed);
        }
        return;
      }
      setMessage(closeMode ? copy.messages.closed : copy.messages.instructionsSaved);
      clearDirty(draftKey);
      router.refresh();
    } catch {
      setMessage(copy.messages.interrupted);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-4 flex flex-col gap-3 rounded-md border p-4"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      onSubmit={submit}
      onChange={() => markDirty(draftKey)}
    >
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
      <div>
        <h3 className="font-medium">{copy.title}</h3>
        <p className="text-muted-foreground text-sm">
          {closeMode ? copy.closeDescription : copy.instructionsDescription}
        </p>
      </div>
      <Label htmlFor="grade-d-review-reason">{copy.reason}</Label>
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
          <Label htmlFor="grade-d-further-instructions">{copy.furtherInstructions}</Label>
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
          {copy.acceptedQuantityReference}:{" "}
          {acceptedQuantityRef ? <bdi dir="ltr">{acceptedQuantityRef.recordId}</bdi> : copy.unavailable} ·{" "}
          {copy.reinspectionVersion}{" "}
          {redoInspectionRef ? <bdi dir="ltr">v{redoInspectionRef.businessVersion}</bdi> : copy.unavailable}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={busy || !reason.trim() || (!closeMode && !instructions.trim()) || (closeMode && !canClose)}
        >
          {buttonLabel(copy, busy, started, closeMode)}
        </Button>
        {!started && canReview && canClose && redoInspectionRef ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              markDirty(draftKey);
              setCloseMode((value) => !value);
            }}
            disabled={busy}
          >
            {closeMode ? copy.buttons.keepOpen : copy.buttons.closeAfterGradeA}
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

function buttonLabel(copy: GradeDNcrReviewCopy, busy: boolean, started: boolean, closeMode: boolean) {
  if (busy) return copy.buttons.saving;
  if (started) return closeMode ? copy.buttons.retryClose : copy.buttons.retryInstructions;
  return closeMode ? copy.buttons.closeNcr : copy.buttons.sendInstructions;
}
