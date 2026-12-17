"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { BlockerHelp } from "@/components/blocker-help";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { designBlockerCopy } from "@/lib/i18n/design-blocker-copy";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Revision = {
  revisionId: string;
  status: string;
  fileVersionId: string | null;
  assignedReviewers?: string[];
  recordVersion: number;
  businessVersion: number;
  canSignoff?: boolean;
  canApproveCeo: boolean;
  canRejectCeo: boolean;
};
type Action = "signoff" | "approve" | "reject";
type DecisionCopy = {
  unsavedChanges: string;
  leaveUnsavedConfirm: string;
  confirmationTitle: string;
  cancel: string;
  confirmSignoff: string;
  confirmApprove: string;
  confirmReject: string;
  enterReason: string;
  refreshSession: string;
  signoffSuccess: string;
  approveSuccess: string;
  rejectSuccess: string;
  conflict: string;
  sessionExpired: string;
  unavailable: string;
  invalid: string;
  retry: string;
  networkError: string;
  signoffButton: string;
  signoffHelper: string;
  ownerHelper: string;
  approveButton: string;
  rejectButton: string;
  rejectionReason: string;
  rejectionPlaceholder: string;
  awaitingEvidence: string;
  approved: string;
  rejected: string;
  noAction: string;
};

function csrfToken(): string | null {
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

export function DecisionControls({
  projectId,
  drawingId,
  revision,
  canApproveCeo,
  canRejectCeo,
  copy,
  locale,
  waitingForSignoff,
  notSentToOwner,
}: {
  projectId: string;
  drawingId: string;
  revision: Revision;
  canApproveCeo: boolean;
  canRejectCeo: boolean;
  copy: DecisionCopy;
  locale: DashboardLocale;
  /** Shown instead of the sign-off button to everyone who is not the assigned reviewer. */
  waitingForSignoff: string;
  /** Owner request 17 Dec 2026: a submitted revision that no received transmittal carries yet says so, with the way there. */
  notSentToOwner?: { text: string; linkLabel: string; href: string };
}) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = `design-revision-decision-${revision.revisionId}`;
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [confirmationAction, setConfirmationAction] = useState<Action | null>(null);
  const commandRef = useRef<{ intent: string; id: string } | null>(null);

  async function decide(action: Action) {
    if (action === "reject" && reason.trim().length === 0) {
      setMessage(copy.enterReason);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }

    const intent = JSON.stringify([
      action,
      reason.trim(),
      revision.revisionId,
      revision.businessVersion,
      revision.recordVersion,
    ]);
    if (commandRef.current?.intent !== intent) commandRef.current = { intent, id: crypto.randomUUID() };
    const commandId = commandRef.current.id;
    setMessage(null);

    startTransition(async () => {
      try {
        const response = await fetch(
          `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revision.revisionId)}/${action}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({
              command_id: commandId,
              business_version: revision.businessVersion,
              concurrency_version: revision.recordVersion,
              ...(action === "reject" ? { reason: reason.trim() } : {}),
            }),
          },
        );
        const body = await response.json().catch(() => null);
        if (response.status === 201 && body?.status === "submitted") {
          commandRef.current = null;
          setReason("");
          clearDirty(dirtyKey);
          setMessage(action === "signoff" ? copy.signoffSuccess : action === "approve" ? copy.approveSuccess : copy.rejectSuccess);
          router.refresh();
        } else if (response.status === 409) {
          commandRef.current = null;
          setMessage(copy.conflict);
          router.refresh();
        } else if (response.status === 401) {
          commandRef.current = null;
          setMessage(copy.sessionExpired);
        } else if (response.status === 403 || response.status === 404) {
          commandRef.current = null;
          setMessage(copy.unavailable);
        } else if (response.status === 422) {
          commandRef.current = null;
          setMessage(copy.invalid);
        } else {
          setMessage(copy.retry);
        }
      } catch {
        setMessage(copy.networkError);
      }
    });
  }

  function requestDecision(action: Action) {
    if (action === "reject" && reason.trim().length === 0) {
      setMessage(copy.enterReason);
      return;
    }
    setMessage(null);
    setConfirmationAction(action);
  }

  const confirmationText = confirmationAction === "signoff"
    ? copy.confirmSignoff
    : confirmationAction === "approve"
      ? copy.confirmApprove
      : copy.confirmReject;
  const confirmationButton = confirmationAction === "signoff"
    ? copy.signoffButton
    : confirmationAction === "approve"
      ? copy.approveButton
      : copy.rejectButton;
  const confirmationDialog = (
    <Dialog open={confirmationAction !== null} onOpenChange={(open) => !open && !pending && setConfirmationAction(null)}>
      <DialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{copy.confirmationTitle}</DialogTitle>
          <DialogDescription>{confirmationText}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmationAction(null)}>
            {copy.cancel}
          </Button>
          <Button
            type="button"
            variant={confirmationAction === "reject" ? "destructive" : "default"}
            disabled={pending || confirmationAction === null}
            onClick={() => {
              if (confirmationAction === null) return;
              const action = confirmationAction;
              setConfirmationAction(null);
              void decide(action);
            }}
          >
            {confirmationButton}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (
    revision.status === "submitted" &&
    revision.fileVersionId &&
    revision.canSignoff !== true &&
    notSentToOwner &&
    (revision.assignedReviewers?.length ?? 0) === 0
  ) {
    // Owner rule 17 Dec 2026: a passive notice (no notify): the consultant document controller sees the button, everyone
    // else sees who sends it. The sign-off refusal itself carries no reason from the API, so it keeps its plain message.
    return (
      <BlockerHelp
        projectId={projectId}
        title={designBlockerCopy[locale].notSentTitle}
        blockers={[
          {
            kind: "design.revision-not-sent",
            subjectId: revision.revisionId,
            reason: notSentToOwner.text,
            fixHref: notSentToOwner.href,
          },
        ]}
      />
    );
  }
  if (revision.status === "submitted" && revision.fileVersionId && revision.canSignoff !== true) {
    return <p className="text-muted-foreground text-sm">{waitingForSignoff}</p>;
  }
  if (revision.status === "submitted" && revision.fileVersionId) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => requestDecision("signoff")}>
          {copy.signoffButton}
        </Button>
        <p className="text-muted-foreground text-xs">{copy.signoffHelper}</p>
        {message ? (
          <p role="status" aria-live="polite" className="text-sm">
            {message}
          </p>
        ) : null}
        {confirmationDialog}
      </div>
    );
  }

  if (revision.status === "pending-ceo-approval") {
    if (!canApproveCeo && !canRejectCeo) return <span className="text-muted-foreground">{copy.noAction}</span>;
    return (
      <div className="flex min-w-64 flex-col items-start gap-2">
        <p className="text-muted-foreground text-xs">{copy.ownerHelper}</p>
        <div className="flex flex-wrap gap-2">
          {canApproveCeo ? <Button type="button" size="sm" disabled={pending} onClick={() => requestDecision("approve")}>{copy.approveButton}</Button> : null}
          {canRejectCeo ? <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => requestDecision("reject")}>{copy.rejectButton}</Button> : null}
        </div>
        {canRejectCeo ? <>
        <label className="w-full text-xs font-medium" htmlFor={`rejection-reason-${revision.revisionId}`}>
          {copy.rejectionReason}
        </label>
        <Textarea
          id={`rejection-reason-${revision.revisionId}`}
          value={reason}
          dir="auto"
          maxLength={2000}
          disabled={pending}
          onChange={(event) => {
            const value = event.target.value;
            setReason(value);
            if (value) markDirty(dirtyKey);
            else clearDirty(dirtyKey);
          }}
          placeholder={copy.rejectionPlaceholder}
          rows={3}
        />
        </> : null}
        {hasUnsavedChanges ? <p className="text-muted-foreground text-xs" role="status">{copy.unsavedChanges}</p> : null}
        {message ? (
          <p role="status" aria-live="polite" className="text-sm">
            {message}
          </p>
        ) : null}
        {confirmationDialog}
      </div>
    );
  }

  if (revision.status === "awaiting_evidence") return <span className="text-muted-foreground">{copy.awaitingEvidence}</span>;
  if (revision.status === "draft") return null;
  if (revision.status === "approved") return <span className="text-muted-foreground">{copy.approved}</span>;
  if (revision.status === "rejected") return <span className="text-muted-foreground">{copy.rejected}</span>;
  return <span className="text-muted-foreground">{copy.noAction}</span>;
}
