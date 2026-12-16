"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { drawingManageCopy, drawingManageError } from "@/lib/i18n/drawing-manage-copy";
import { DRAWING_TYPE_KEYS, drawingUploadCopy } from "@/lib/i18n/drawing-upload-copy";

// Owner decision 16 Dec 2026: the designer edits a drawing until it is approved; deleting it needs the consultant
// project director's approval (the director's own delete happens at once). The server checks every rule again.

export type DrawingManageView = {
  drawingNumber: string;
  title: string;
  drawingType: string;
  scale: string | null;
  sheetSize: string | null;
  recordVersion: number;
  canEdit: boolean;
  canRequestRemoval: boolean;
  canDecideRemoval: boolean;
  lockReason: "approved" | "frozen" | "transmitted" | "removed" | null;
  removalRequestedBy: string | null;
};

/** Reads the API's manage answer; anything unexpected shows no buttons. */
export function parseDrawingManageView(data: unknown): DrawingManageView | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (
    typeof d.drawing_number !== "string" ||
    typeof d.title !== "string" ||
    typeof d.drawing_type !== "string" ||
    !Number.isSafeInteger(d.record_version)
  ) {
    return null;
  }
  const lock = d.lock_reason;
  const request = d.removal_request as { requested_by_label?: unknown } | null | undefined;
  return {
    drawingNumber: d.drawing_number,
    title: d.title,
    drawingType: d.drawing_type,
    scale: typeof d.scale === "string" ? d.scale : null,
    sheetSize: typeof d.sheet_size === "string" ? d.sheet_size : null,
    recordVersion: d.record_version as number,
    canEdit: d.can_edit === true,
    canRequestRemoval: d.can_request_removal === true,
    canDecideRemoval: d.can_decide_removal === true,
    lockReason: lock === "approved" || lock === "frozen" || lock === "transmitted" || lock === "removed" ? lock : null,
    removalRequestedBy: requestedBy(request),
  };
}

function requestedBy(request: { requested_by_label?: unknown } | null | undefined): string | null {
  if (!request) return null;
  return typeof request.requested_by_label === "string" ? request.requested_by_label : "—";
}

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

async function send(
  url: string,
  method: "PUT" | "POST",
  body: unknown,
): Promise<{ ok: boolean; code?: string; data?: Record<string, unknown> }> {
  const csrf = csrfToken();
  if (!csrf) return { ok: false };
  try {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as { status?: string; code?: string; data?: Record<string, unknown> };
    return result.status === "ok" ? { ok: true, data: result.data } : { ok: false, code: result.code };
  } catch {
    return { ok: false };
  }
}

export function DrawingManageActions({
  projectId,
  drawingId,
  locale,
  view,
  registerHref,
}: {
  projectId: string;
  drawingId: string;
  locale: DashboardLocale;
  view: DrawingManageView;
  registerHref: string;
}) {
  const t = drawingManageCopy[locale];
  const types = drawingUploadCopy[locale].drawingTypes;
  const router = useRouter();
  const base = `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}`;

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [number, setNumber] = useState(view.drawingNumber);
  const [title, setTitle] = useState(view.title);
  const [drawingType, setDrawingType] = useState(view.drawingType);
  const [scale, setScale] = useState(view.scale ?? "");
  const [sheetSize, setSheetSize] = useState(view.sheetSize ?? "");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const typeOptions: string[] = [...DRAWING_TYPE_KEYS];
  if (!typeOptions.includes(view.drawingType)) typeOptions.unshift(view.drawingType);
  const typeLabel = (value: string) => (value in types ? types[value as keyof typeof types] : value);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await send(base, "PUT", {
      expected_record_version: view.recordVersion,
      drawing_number: number.trim(),
      title: title.trim(),
      drawing_type: drawingType,
      scale: scale.trim() || null,
      sheet_size: sheetSize.trim() || null,
    });
    setPending(false);
    if (!result.ok) {
      setError(drawingManageError(t, result.code));
      return;
    }
    setEditOpen(false);
    setNotice(t.saved);
    router.refresh();
  }

  async function askDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) return;
    setPending(true);
    setError(null);
    const result = await send(`${base}/request-removal`, "POST", {
      expected_record_version: view.recordVersion,
      reason: reason.trim(),
    });
    setPending(false);
    if (!result.ok) {
      setError(drawingManageError(t, result.code));
      return;
    }
    setDeleteOpen(false);
    if (result.data?.outcome === "removed") {
      setNotice(t.deletedGoBack);
      router.push(registerHref);
      return;
    }
    setNotice(t.requested);
    router.refresh();
  }

  let deleteLabel = view.canDecideRemoval ? t.deleteNow : t.sendRequest;
  if (pending) deleteLabel = t.sending;
  const lockText = view.lockReason ? t.locked[view.lockReason] : null;
  const waiting = view.removalRequestedBy ? interpolate(t.waiting, { name: view.removalRequestedBy }) : null;
  const canDelete = view.canRequestRemoval && (view.removalRequestedBy === null || view.canDecideRemoval);

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {view.canEdit ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setError(null);
              setEditOpen(true);
            }}
          >
            <Pencil aria-hidden="true" />
            {t.edit}
          </Button>
        ) : null}
        {canDelete ? (
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            onClick={() => {
              setError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 aria-hidden="true" />
            {t.delete}
          </Button>
        ) : null}
      </div>
      {notice || waiting || (lockText && view.lockReason !== "transmitted") ? (
        <p role="status" className="max-w-md text-end text-muted-foreground text-xs">
          {notice ?? waiting ?? lockText}
        </p>
      ) : null}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent dir={locale === "ar" ? "rtl" : "ltr"}>
          <DialogHeader>
            <DialogTitle>{t.editTitle}</DialogTitle>
            <DialogDescription>{t.editHint}</DialogDescription>
          </DialogHeader>
          <form className="grid gap-3" onSubmit={save}>
            <label className="grid gap-1 text-sm" htmlFor="manage-drawing-number">
              {t.number}
              <Input
                id="manage-drawing-number"
                required
                maxLength={128}
                dir="ltr"
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="manage-drawing-title">
              {t.title}
              <Input
                id="manage-drawing-title"
                required
                maxLength={255}
                dir="auto"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm" htmlFor="manage-drawing-type">
              {t.type}
              <select
                id="manage-drawing-type"
                required
                value={drawingType}
                onChange={(event) => setDrawingType(event.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {typeOptions.map((value) => (
                  <option key={value} value={value}>
                    {typeLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm" htmlFor="manage-drawing-scale">
                {t.scale}
                <Input
                  id="manage-drawing-scale"
                  maxLength={64}
                  dir="ltr"
                  value={scale}
                  onChange={(event) => setScale(event.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm" htmlFor="manage-drawing-sheet">
                {t.sheetSize}
                <Input
                  id="manage-drawing-sheet"
                  maxLength={32}
                  dir="ltr"
                  value={sheetSize}
                  onChange={(event) => setSheetSize(event.target.value)}
                />
              </label>
            </div>
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setEditOpen(false)} disabled={pending}>
                {t.cancel}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? t.saving : t.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent dir={locale === "ar" ? "rtl" : "ltr"}>
          <DialogHeader>
            <DialogTitle>{t.deleteTitle}</DialogTitle>
            <DialogDescription>{view.canDecideRemoval ? t.deleteDirectHint : t.deleteAskHint}</DialogDescription>
          </DialogHeader>
          <form className="grid gap-3" onSubmit={askDelete}>
            <p className="font-medium text-sm">
              <bdi dir="ltr">{view.drawingNumber}</bdi> · <bdi dir="auto">{view.title}</bdi>
            </p>
            <label className="grid gap-1 text-sm" htmlFor="manage-drawing-reason">
              {t.reason}
              <Textarea
                id="manage-drawing-reason"
                required
                maxLength={500}
                dir="auto"
                rows={3}
                placeholder={t.reasonPlaceholder}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDeleteOpen(false)} disabled={pending}>
                {t.cancel}
              </Button>
              <Button type="submit" variant="destructive" disabled={pending || !reason.trim()}>
                {deleteLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
