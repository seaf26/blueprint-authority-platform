"use client";

import { useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { BlockerHelp } from "@/components/blocker-help";
import { Button } from "@/components/ui/button";
import { designBlockerCopy } from "@/lib/i18n/design-blocker-copy";
import { useDocumentLocale } from "@/lib/i18n/use-document-locale";

type SubmissionCopy = {
  submit: string;
  submitting: string;
  success: string;
  conflict: string;
  sessionExpired: string;
  unavailable: string;
  invalid: string;
  refreshSession: string;
  retry: string;
  networkError: string;
  authority: string;
  conceptGateUnconfigured: string;
  conceptApprovalRequired: string;
  conceptGateLink: string;
};

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export function SubmissionControls({
  projectId,
  drawingId,
  revision,
  canSubmit,
  copy,
}: {
  projectId: string;
  drawingId: string;
  revision: { revisionId: string; status: string; fileVersionId: string | null; businessVersion: number; recordVersion: number };
  canSubmit: boolean;
  copy: SubmissionCopy;
}) {
  const router = useRouter();
  const locale = useDocumentLocale();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [conceptGateState, setConceptGateState] = useState<"unconfigured" | "approval-required" | null>(null);
  const commandRef = useRef<{ intent: string; id: string } | null>(null);

  if (revision.status !== "draft" || !revision.fileVersionId || !canSubmit) return null;

  async function submit() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const intent = JSON.stringify([revision.revisionId, revision.businessVersion, revision.recordVersion]);
    if (commandRef.current?.intent !== intent) commandRef.current = { intent, id: crypto.randomUUID() };
    setMessage(null);
    setConceptGateState(null);
    startTransition(async () => {
      try {
        const response = await fetch(
          `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/submit`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({
              command_id: commandRef.current?.id,
              revision_id: revision.revisionId,
              business_version: revision.businessVersion,
              concurrency_version: revision.recordVersion,
            }),
          },
        );
        const body = await response.json().catch(() => null);
        if ((response.status === 201 && body?.status === "submitted") || (response.status === 200 && body?.status === "replayed")) {
          commandRef.current = null;
          setMessage(copy.success);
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
        } else if (response.status === 422 && body?.status === "concept-gate-unconfigured") {
          commandRef.current = null;
          setConceptGateState("unconfigured");
        } else if (response.status === 422 && body?.status === "concept-approval-required") {
          commandRef.current = null;
          setConceptGateState("approval-required");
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

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" size="sm" disabled={pending} onClick={() => void submit()}>
        {pending ? copy.submitting : copy.submit}
      </Button>
      <p className="text-muted-foreground text-xs">{copy.authority}</p>
      {message ? <p role="status" aria-live="polite" className="text-sm">{message}</p> : null}
      {conceptGateState ? (
        // Owner rule 17 Dec 2026: say why submit was refused, give the fixer a button, or name and tell who can fix it.
        <BlockerHelp
          projectId={projectId}
          notify
          title={designBlockerCopy[locale].submitTitle}
          blockers={[
            conceptGateState === "unconfigured"
              ? {
                  kind: "design.concept-gate-unconfigured",
                  reason: copy.conceptGateUnconfigured,
                  fixHref: `/dashboard/projects/${encodeURIComponent(projectId)}/design#concept-gate`,
                }
              : {
                  kind: "design.concept-approval-required",
                  reason: copy.conceptApprovalRequired,
                  fixHref: `/dashboard/projects/${encodeURIComponent(projectId)}/design#design-concept-approvals`,
                },
          ]}
        />
      ) : null}
    </div>
  );
}
