"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { interpolate, type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Copy = DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.revisionHistory.revisionReservation>;

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function messageForStatus(status: string, copy: Copy): string {
  if (status === "unauthenticated") return copy.sessionExpired;
  if (status === "forbidden") return copy.denied;
  if (status === "inaccessible") return copy.inaccessible;
  if (status === "duplicate") return copy.duplicate;
  if (status === "frozen") return copy.frozen;
  if (status === "superseded") return copy.superseded;
  if (status === "conflict") return copy.conflict;
  if (status === "invalid") return copy.invalid;
  return copy.unavailable;
}

export function RevisionReservationForm({
  projectId,
  drawingId,
  revisions,
  locale,
  copy,
}: {
  projectId: string;
  drawingId: string;
  revisions: { revisionId: string; revisionCode: string; status: string; supersededBy: { revisionId: string; revisionCode: string } | null }[];
  locale: DashboardLocale;
  copy: Copy;
}) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = `design-revision-reservation-${drawingId}`;
  const commandId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const reservedPredecessorIds = new Set(
    revisions
      .filter((revision) => revision.status === "awaiting_evidence")
      .map((revision) => revision.supersedesRevisionId)
      .filter((revisionId): revisionId is string => revisionId !== null),
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const value = new FormData(formElement).get("revision_code");
    const supersedesValue = new FormData(formElement).get("supersedes_revision_id");
    if (typeof value !== "string" || !value.trim() || value.length > 64) {
      setMessage(copy.invalid);
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.sessionExpired);
      return;
    }
    let currentCommandId = commandId.current;
    if (!currentCommandId) {
      currentCommandId = crypto.randomUUID();
      commandId.current = currentCommandId;
    }
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ command_id: currentCommandId, revision_code: value, supersedes_revision_id: typeof supersedesValue === "string" && supersedesValue ? supersedesValue : null }),
        },
      );
      const result = await response.json();
      if ((result?.status === "created" || result?.status === "replayed") && typeof result.revisionCode === "string") {
        commandId.current = null;
        formElement.reset();
        clearDirty(dirtyKey);
        setMessage(interpolate(copy.reserved, { code: result.revisionCode }));
        router.refresh();
      } else {
        if (result?.status !== "unavailable") commandId.current = null;
        setMessage(messageForStatus(typeof result?.status === "string" ? result.status : "unavailable", copy));
        if (result?.status === "unauthenticated") window.location.assign("/auth/v2/login");
      }
    } catch {
      setMessage(copy.network);
    } finally {
      setPending(false);
    }
  }

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-3 rounded-lg border p-4">
      <div className="space-y-1">
        <h2 className="font-medium">{copy.title}</h2>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
        <p className="text-muted-foreground text-xs">{copy.authorityNote}</p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={submit}
        onChange={() => {
          commandId.current = null;
          setMessage(null);
          markDirty(dirtyKey);
        }}
      >
        <label className="grid min-w-52 gap-1 text-sm" htmlFor={`design-revision-code-${drawingId}`}>
          {copy.revisionCode}
          <Input
            id={`design-revision-code-${drawingId}`}
            name="revision_code"
            required
            maxLength={64}
            dir="auto"
            disabled={pending}
          />
        </label>
        {revisions.some((revision) => revision.status !== "awaiting_evidence" && revision.supersededBy === null && !reservedPredecessorIds.has(revision.revisionId)) ? (
          <label className="grid min-w-52 gap-1 text-sm" htmlFor={`design-revision-supersedes-${drawingId}`}>
            {copy.supersedesRevision}
            <select id={`design-revision-supersedes-${drawingId}`} name="supersedes_revision_id" defaultValue="" disabled={pending} className="bg-background h-10 rounded-md border px-3 font-normal">
              <option value="">{copy.noSupersededRevision}</option>
              {revisions.filter((revision) => revision.status !== "awaiting_evidence" && revision.supersededBy === null && !reservedPredecessorIds.has(revision.revisionId)).map((revision) => (
                <option value={revision.revisionId} key={revision.revisionId}>{revision.revisionCode}</option>
              ))}
            </select>
          </label>
        ) : null}
        <Button type="submit" disabled={pending}>{pending ? copy.submitting : copy.submit}</Button>
        {hasUnsavedChanges ? <p role="status" className="text-muted-foreground text-sm">{copy.unsavedChanges}</p> : null}
        {message ? <p role="status" aria-live="polite" className="text-muted-foreground text-sm">{message}</p> : null}
      </form>
    </section>
  );
}
