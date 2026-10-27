"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { DesignCommentAction } from "@/server/auth/dashboard-data.mjs";

type Action = "respond" | "resolve" | "close" | "dispute";
type CorrectionOption = { revisionId: string; revisionCode: string; businessVersion: number };
type Props = {
  projectId: string;
  commentId: string;
  recordVersion: number;
  businessVersion: number;
  viewerActions: DesignCommentAction[];
  correctionOptions: CorrectionOption[];
  resolveFileVersionId: string | null;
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

function actionName(action: Action): DesignCommentAction {
  return `design.comment.${action}` as DesignCommentAction;
}

function actionLabel(action: Action): string {
  const labels: Record<Action, string> = {
    respond: "Submit response",
    resolve: "Resolve with correcting evidence",
    close: "Close comment",
    dispute: "Dispute response",
  };
  return labels[action];
}

export function CommentActions(props: Props) {
  const router = useRouter();
  const commandIds = useRef<Record<string, string>>({});
  const [pending, setPending] = useState<Action | null>(null);
  const [message, setMessage] = useState("");

  async function submit(action: Action, form: HTMLFormElement) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
      return;
    }
    const values = new FormData(form);
    const text = String(values.get("text") ?? "").trim();
    const explanation = String(values.get("explanation") ?? "").trim();
    const correctingRevisionId = String(values.get("correcting_revision_id") ?? "");
    if (action === "respond" && text.length === 0) {
      setMessage("Enter a response before submitting.");
      return;
    }
    if (action === "dispute" && explanation.length === 0) {
      setMessage("Explain why the response is disputed.");
      return;
    }

    const fingerprint = JSON.stringify({ action, text, explanation, correctingRevisionId });
    const commandId = commandIds.current[fingerprint] ?? crypto.randomUUID();
    commandIds.current[fingerprint] = commandId;
    const body: Record<string, unknown> = {
      command_id: commandId,
      expected_record_version: props.recordVersion,
      expected_business_version: props.businessVersion,
    };
    if (action === "respond") {
      body.text = text;
      body.correcting_revision_id = correctingRevisionId || null;
    } else if (action === "resolve") {
      if (!props.resolveFileVersionId) {
        setMessage("The exact correcting file version is unavailable, so this action cannot be submitted.");
        return;
      }
      body.file_version_ids = [props.resolveFileVersionId];
    } else if (action === "dispute") {
      body.explanation = explanation;
    }

    setPending(action);
    setMessage("");
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(props.projectId)}/comments/${encodeURIComponent(props.commentId)}/${action}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (result?.status === "submitted") {
        delete commandIds.current[fingerprint];
        setMessage("The comment was updated.");
        router.refresh();
      } else {
        const textByStatus: Record<string, string> = {
          denied: "Your current role or project access does not allow this action.",
          inaccessible: "This comment is no longer available to your account.",
          conflict: "The comment changed. Refresh to review its current state before trying again.",
          invalid: "The request was not accepted. Check the form and current evidence, then try again.",
          unauthenticated: "Your session expired. Sign in again before continuing.",
        };
        setMessage(
          textByStatus[result?.status] ?? "The action could not be completed. Retry to use the same command safely.",
        );
        if (result?.status === "conflict" || result?.status === "invalid") delete commandIds.current[fingerprint];
        if (result?.status === "conflict") router.refresh();
      }
    } catch {
      setMessage("The request could not reach the server. Retry to use the same command safely.");
    } finally {
      setPending(null);
    }
  }

  const actions = new Set(props.viewerActions);
  const visibleActions = (["respond", "resolve", "close", "dispute"] as const).filter((action) =>
    actions.has(actionName(action)),
  );
  if (visibleActions.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" role="status">
        No actions are available to your current account for this comment.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {visibleActions.map((action) => {
        const label = actionLabel(action);
        return (
          <form
            className="space-y-3 rounded-md border p-4"
            key={action}
            onSubmit={(event) => {
              event.preventDefault();
              void submit(action, event.currentTarget);
            }}
          >
            <div>
              <h3 className="font-medium capitalize">{action === "respond" ? "Respond" : action}</h3>
              {action === "respond" ? (
                <p className="text-muted-foreground mt-1 text-xs">
                  You may reference an exact correcting revision; the API checks its ownership and evidence.
                </p>
              ) : null}
              {action === "resolve" ? (
                <p className="text-muted-foreground mt-1 text-xs">
                  Resolution uses the exact file version from your latest correcting revision.
                </p>
              ) : null}
            </div>
            {action === "respond" ? (
              <>
                <label className="block space-y-1 text-sm">
                  <span>Response</span>
                  <textarea
                    className="border-input bg-background min-h-24 w-full rounded-md border px-3 py-2 text-sm"
                    name="text"
                    maxLength={10000}
                    required
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span>Correcting revision (optional)</span>
                  <select
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                    name="correcting_revision_id"
                    defaultValue=""
                  >
                    <option value="">No correction attached</option>
                    {props.correctionOptions.map((revision) => (
                      <option key={revision.revisionId} value={revision.revisionId}>
                        {revision.revisionCode} · {revision.revisionId}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
            {action === "dispute" ? (
              <label className="block space-y-1 text-sm">
                <span>Reason</span>
                <textarea
                  className="border-input bg-background min-h-20 w-full rounded-md border px-3 py-2 text-sm"
                  name="explanation"
                  maxLength={10000}
                  required
                />
              </label>
            ) : null}
            {action === "resolve" && !props.resolveFileVersionId ? (
              <p className="text-muted-foreground text-sm" role="status">
                Exact correcting evidence is unavailable. Refresh or check that the latest response references an
                attached revision.
              </p>
            ) : null}
            <Button
              type="submit"
              size="sm"
              disabled={pending !== null || (action === "resolve" && !props.resolveFileVersionId)}
            >
              {pending === action ? "Submitting…" : label}
            </Button>
          </form>
        );
      })}
      {message ? (
        <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}
    </div>
  );
}
