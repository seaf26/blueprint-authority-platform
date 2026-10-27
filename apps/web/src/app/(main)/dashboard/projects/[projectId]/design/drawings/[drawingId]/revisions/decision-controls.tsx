"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Revision = {
  revisionId: string;
  status: string;
  fileVersionId: string | null;
  recordVersion: number;
  businessVersion: number;
};
type Action = "signoff" | "approve" | "reject";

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
}: {
  projectId: string;
  drawingId: string;
  revision: Revision;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const commandRef = useRef<{ intent: string; id: string } | null>(null);

  async function decide(action: Action) {
    const prompt =
      action === "signoff"
        ? "Record technical sign-off for this exact revision?"
        : `Record the CEO ${action} decision for this exact revision?`;
    if (!window.confirm(prompt)) return;
    if (action === "reject" && reason.trim().length === 0) {
      setMessage("Enter a reason before rejecting this revision.");
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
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
          setMessage(action === "signoff" ? "Technical sign-off recorded." : `CEO ${action} recorded.`);
          router.refresh();
        } else if (response.status === 409) {
          commandRef.current = null;
          setMessage("This revision changed. Refresh the page before trying again.");
          router.refresh();
        } else if (response.status === 401) {
          commandRef.current = null;
          setMessage("Your session expired. Sign in again to continue.");
        } else if (response.status === 403 || response.status === 404) {
          commandRef.current = null;
          setMessage("This decision is not available for your current project access.");
        } else if (response.status === 422) {
          commandRef.current = null;
          setMessage("The decision could not be accepted. Check the revision and required review steps.");
        } else {
          setMessage("The decision could not be confirmed. Retry to safely check the same command.");
        }
      } catch {
        setMessage("The decision could not reach the server. Retry to safely check the same command.");
      }
    });
  }

  if (revision.status === "draft" && revision.fileVersionId) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => decide("signoff")}>
          Record technical sign-off
        </Button>
        <p className="text-muted-foreground text-xs">
          Assigned Owner Technical Reviewer; open Major comments block sign-off.
        </p>
        {message ? (
          <p role="status" aria-live="polite" className="text-sm">
            {message}
          </p>
        ) : null}
      </div>
    );
  }

  if (revision.status === "pending-ceo-approval") {
    return (
      <div className="flex min-w-64 flex-col items-start gap-2">
        <p className="text-muted-foreground text-xs">
          Owner CEO decision. The technical signer cannot decide this revision.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={pending} onClick={() => decide("approve")}>
            Approve
          </Button>
          <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => decide("reject")}>
            Reject
          </Button>
        </div>
        <label className="w-full text-xs font-medium" htmlFor={`rejection-reason-${revision.revisionId}`}>
          Rejection reason
        </label>
        <Textarea
          id={`rejection-reason-${revision.revisionId}`}
          value={reason}
          maxLength={2000}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Required only when rejecting"
          rows={3}
        />
        {message ? (
          <p role="status" aria-live="polite" className="text-sm">
            {message}
          </p>
        ) : null}
      </div>
    );
  }

  if (revision.status === "awaiting_evidence")
    return <span className="text-muted-foreground">Attach evidence first</span>;
  if (revision.status === "approved") return <span className="text-muted-foreground">CEO approved</span>;
  if (revision.status === "rejected") return <span className="text-muted-foreground">CEO rejected</span>;
  return <span className="text-muted-foreground">No decision action available</span>;
}
