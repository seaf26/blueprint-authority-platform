"use client";

import { type FormEvent, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { dashboardMessages, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

type Receipt = { id: string; recordedAt: string };
type Anchor = { x: number; y: number; z: number };

function csrfToken(): string | null {
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice("blueprint-csrf=".length)); } catch { return null; }
}

export function RaiseDesignCommentForm({
  projectId,
  drawingId,
  revisionId,
  locale,
  timeZone,
  anchor = null,
  anchorNote,
  onCancel,
  onPinned,
}: {
  projectId: string;
  drawingId: string;
  revisionId: string;
  locale: DashboardLocale;
  timeZone: string;
  /** A spot marked on the drawing: the form opens at once and pins the comment there. */
  anchor?: Anchor | null;
  /** Shown above a pinned comment's fields ("Your comment will be pinned to the spot you marked."). */
  anchorNote?: string;
  /** Closes a pinned comment's form (the drawing tools remove the marked spot). */
  onCancel?: () => void;
  /** After a pinned comment is recorded: the drawing tools clear the marked spot and say where to find it. */
  onPinned?: (commentId: string) => void;
}) {
  const copy = dashboardMessages[locale].workspace.design.revisionHistory.commentRaise;
  const router = useRouter();
  const pinned = anchor !== null;
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const idBase = pinned ? `pin-${revisionId}` : revisionId;
  const dirtyKey = `design-revision-comment-${idBase}`;
  const commandId = useRef<string | null>(null);
  const retryPayload = useRef<{ classification: "major" | "minor"; text: string; anchor?: Anchor } | null>(null);
  const [open, setOpen] = useState(pinned);
  const [pending, setPending] = useState(false);
  const [retryLocked, setRetryLocked] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [dirty, setDirty] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const classification = String(data.get("classification") ?? "");
    const text = String(data.get("text") ?? "").trim();
    const csrf = csrfToken();
    if (!csrf) { setStatus("csrf"); return; }
    if (!(classification === "major" || classification === "minor") || !text) { setStatus("invalid"); return; }

    const request = retryPayload.current ?? { classification, text, ...(anchor ? { anchor } : {}) };
    if (!commandId.current) {
      commandId.current = crypto.randomUUID();
      retryPayload.current = request;
      setRetryLocked(true);
    }
    setPending(true);
    setStatus(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/revisions/${encodeURIComponent(revisionId)}/comments`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ command_id: commandId.current, ...request }),
      });
      const body = await response.json().catch(() => null) as { status?: string; comment?: { id?: string; projectId?: string; drawingId?: string; revisionId?: string; classification?: string; state?: string; recordedAt?: string } } | null;
      if ((body?.status === "raised" || body?.status === "replayed") &&
          (response.status === 201 || response.status === 200) &&
          body.comment?.projectId === projectId && body.comment?.drawingId === drawingId &&
          body.comment?.revisionId === revisionId && body.comment?.classification === request.classification &&
          body.comment?.state === "open" && typeof body.comment.id === "string" &&
          typeof body.comment.recordedAt === "string" && Number.isFinite(Date.parse(body.comment.recordedAt))) {
        setReceipt({ id: body.comment.id, recordedAt: body.comment.recordedAt });
        commandId.current = null;
        retryPayload.current = null;
        setRetryLocked(false);
        form.reset();
        clearDirty(dirtyKey);
        setDirty(false);
        // A pinned comment shows on the drawing and in the review list once the page reloads its comments.
        if (pinned) {
          router.refresh();
          onPinned?.(body.comment.id);
        }
        return;
      }
      const nextStatus = body?.status ?? "unavailable";
      setStatus(nextStatus);
      if (["denied", "inaccessible", "frozen", "conflict", "invalid", "unauthenticated"].includes(nextStatus)) {
        commandId.current = null;
        retryPayload.current = null;
        setRetryLocked(false);
      }
    } catch {
      setStatus("unavailable");
    } finally {
      setPending(false);
    }
  }

  const statusCopy: Record<string, string> = {
    csrf: copy.refreshSession,
    unauthenticated: copy.sessionExpired,
    denied: copy.denied,
    inaccessible: copy.inaccessible,
    frozen: copy.frozen,
    conflict: copy.conflict,
    invalid: copy.invalid,
    unavailable: copy.unavailable,
  };

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="grid gap-2">
      {pinned && receipt ? null : (
        <Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={() => {
          if (open && dirty && !window.confirm(copy.leaveUnsavedConfirm)) return;
          if (open && dirty) {
            clearDirty(dirtyKey);
            setDirty(false);
          }
          if (pinned) {
            onCancel?.();
            return;
          }
          setOpen((value) => !value);
          setStatus(null);
        }}>
          {open ? copy.cancel : copy.open}
        </Button>
      )}
      {open && !receipt ? (
        <form className="grid gap-3 rounded-md border p-3" onSubmit={submit} onChange={() => { markDirty(dirtyKey); setDirty(true); }}>
          {pinned && anchorNote ? <p className="text-sm font-medium">{anchorNote}</p> : null}
          <p className="text-muted-foreground text-xs">{copy.description}</p>
          <label className="grid gap-1 text-sm" htmlFor={`comment-classification-${idBase}`}>
            {copy.classification}
            <select id={`comment-classification-${idBase}`} className="border-input bg-background h-10 rounded-md border px-3" name="classification" required disabled={pending || retryLocked}>
              <option value="major">{copy.major}</option>
              <option value="minor">{copy.minor}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm" htmlFor={`comment-text-${idBase}`}>
            {copy.text}
            <Textarea id={`comment-text-${idBase}`} name="text" maxLength={10000} required dir="auto" rows={4} disabled={pending || retryLocked} />
          </label>
          <p className="text-muted-foreground text-xs">{copy.textHint}</p>
          <Button type="submit" size="sm" disabled={pending}>{pending ? copy.submitting : copy.submit}</Button>
          {dirty ? <p className="text-muted-foreground text-xs" role="status">{copy.unsavedChanges}</p> : null}
          {status ? <p className="text-destructive text-sm" role="alert">{statusCopy[status] ?? copy.unavailable}</p> : null}
        </form>
      ) : null}
      {receipt ? (
        <div className="grid gap-1 rounded-md border p-3 text-sm" role="status">
          <p>{copy.success} <time dateTime={receipt.recordedAt}>{formatProjectDateTime(receipt.recordedAt, locale, timeZone)}</time></p>
          <Link className="text-primary underline underline-offset-4" href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments/${encodeURIComponent(receipt.id)}`}>
            {copy.viewComment}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
