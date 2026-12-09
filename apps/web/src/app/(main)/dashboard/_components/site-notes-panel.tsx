"use client";

import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import type { DesignSiteNote, DesignSiteNoteCategory } from "@/server/auth/dashboard-data.mjs";

// Spec 300 phase 2: the site-attention notes panel, shared by the Design revision page (with pins over the
// Autodesk viewer) and the contract's field-drawing card (Resident Engineer and site readers, no pins).
// Everyone who can read sees the notes; the server decides who may add or withdraw (`canManage`).

const CATEGORIES: DesignSiteNoteCategory[] = ["coordination", "tolerance", "sequence", "safety", "missing-information", "other"];

export type SiteNotesCopy = {
  open: string;
  close: string;
  countLabel: string;
  loading: string;
  loadFailed: string;
  accessChanged: string;
  empty: string;
  readOnly: string;
  categories: Record<"coordination" | "tolerance" | "sequence" | "safety" | "missingInformation" | "other", string>;
  categoryLabel: string;
  titleLabel: string;
  bodyLabel: string;
  noteNumber: string;
  pinned: string;
  notPinned: string;
  showOnDrawing: string;
  addHeading: string;
  placePin: string;
  cancelPlacing: string;
  pinPlaced: string;
  clearPin: string;
  openViewerToPin: string;
  add: string;
  adding: string;
  addFailed: string;
  denied: string;
  conflict: string;
  invalid: string;
  refreshSession: string;
  withdraw: string;
  withdrawReason: string;
  withdrawConfirm: string;
  cancel: string;
  withdrawn: string;
  withdrawnReason: string;
  unsavedChanges: string;
  leaveUnsavedConfirm: string;
};

export type NotePoint = { x: number; y: number; z: number };

/** Supplied only where a drawing viewer is on the page, so notes can be pinned and shown as pins. */
export type NotePinControls = {
  viewerAvailable: boolean;
  viewerReady: boolean;
  placing: boolean;
  setPlacing: (value: boolean) => void;
  pin: NotePoint | null;
  setPin: (value: NotePoint | null) => void;
  selectedNoteId: string | null;
  setSelectedNoteId: (value: string | null) => void;
};

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "access-changed" }
  | { status: "ready"; canManage: boolean };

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

function categoryLabel(copy: SiteNotesCopy, category: DesignSiteNoteCategory): string {
  return category === "missing-information" ? copy.categories.missingInformation : copy.categories[category];
}

export function SiteNotesPanel({
  baseUrl,
  dirtyKey,
  copy,
  pinControls,
  onNotesChange,
  defaultOpen = false,
}: {
  /** Notes list address; a note is withdrawn at `{baseUrl}/{noteId}/withdraw`. Plain strings only, so server pages can pass it. */
  baseUrl: string;
  dirtyKey: string;
  copy: SiteNotesCopy;
  pinControls?: NotePinControls;
  onNotesChange?: (notes: DesignSiteNote[]) => void;
  defaultOpen?: boolean;
}) {
  const [panelOpen, setPanelOpen] = useState(defaultOpen);
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [notes, setNotes] = useState<DesignSiteNote[]>([]);
  const [category, setCategory] = useState<DesignSiteNoteCategory>("coordination");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const panelId = `site-notes-${useId()}`;
  const commandAttempt = useRef<{ signature: string; id: string } | null>(null);
  const loadNumber = useRef(0);
  const { markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const pin = pinControls?.pin ?? null;
  const selectedNoteId = pinControls?.selectedNoteId ?? null;

  useEffect(() => {
    onNotesChange?.(notes);
  }, [notes, onNotesChange]);

  const loadNotes = useCallback(async () => {
    const run = ++loadNumber.current;
    setLoad({ status: "loading" });
    try {
      const response = await fetch(baseUrl, { cache: "no-store", credentials: "same-origin" });
      if (run !== loadNumber.current) return;
      if ([401, 403, 404].includes(response.status)) {
        setLoad({ status: "access-changed" });
        return;
      }
      if (!response.ok) {
        setLoad({ status: "error" });
        return;
      }
      const result = (await response.json()) as { canManage: boolean; notes: DesignSiteNote[] };
      if (run !== loadNumber.current) return;
      setNotes(result.notes);
      setLoad({ status: "ready", canManage: result.canManage });
    } catch {
      if (run === loadNumber.current) setLoad({ status: "error" });
    }
  }, [baseUrl]);

  useEffect(() => {
    if (panelOpen) void loadNotes();
    return () => {
      loadNumber.current += 1;
    };
  }, [panelOpen, loadNotes]);

  // A pin placed on the viewer counts as unsaved work on the form.
  useEffect(() => {
    if (pin) markDirty(dirtyKey);
  }, [pin, markDirty, dirtyKey]);

  function touch() {
    markDirty(dirtyKey);
    setMessage(null);
  }

  async function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const signature = JSON.stringify([category, title.trim(), body.trim(), pin]);
    if (commandAttempt.current?.signature !== signature) {
      commandAttempt.current = { signature, id: crypto.randomUUID() };
    }

    setSubmitting(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        command_id: commandAttempt.current.id,
        category,
        title: title.trim(),
        body: body.trim(),
      };
      if (pinControls) payload.anchor = pin;
      const response = await fetch(baseUrl, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { status?: string; note?: DesignSiteNote };
      if ((result.status === "created" || result.status === "replayed") && result.note) {
        const saved = result.note;
        setNotes((current) => (current.some((note) => note.noteId === saved.noteId) ? current : [...current, saved]));
        setTitle("");
        setBody("");
        pinControls?.setPin(null);
        pinControls?.setPlacing(false);
        commandAttempt.current = null;
        clearDirty(dirtyKey);
        return;
      }
      if (result.status === "conflict") commandAttempt.current = null;
      setMessage(failureMessage(result.status));
    } catch {
      setMessage(copy.addFailed);
    } finally {
      setSubmitting(false);
    }
  }

  function failureMessage(status: string | undefined): string {
    if (status === "denied") return copy.denied;
    if (status === "conflict") return copy.conflict;
    if (status === "invalid") return copy.invalid;
    return copy.addFailed;
  }

  async function submitWithdraw(noteId: string) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    setWithdrawBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`${baseUrl}/${encodeURIComponent(noteId)}/withdraw`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ reason: withdrawReason.trim() }),
      });
      const result = (await response.json()) as { status?: string; note?: DesignSiteNote };
      if (result.status === "withdrawn" && result.note) {
        const updated = result.note;
        setNotes((current) => current.map((note) => (note.noteId === updated.noteId ? updated : note)));
        setWithdrawingId(null);
        setWithdrawReason("");
        return;
      }
      setMessage(failureMessage(result.status));
    } catch {
      setMessage(copy.addFailed);
    } finally {
      setWithdrawBusy(false);
    }
  }

  const canManage = load.status === "ready" && load.canManage;
  const activeCount = notes.filter((note) => note.status === "active").length;
  const hasLoaded = load.status === "ready" || notes.length > 0;
  let toggleLabel = copy.open;
  if (panelOpen) toggleLabel = copy.close;
  else if (hasLoaded) toggleLabel = copy.countLabel.replace("{count}", String(activeCount));

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-controls={panelId}
          aria-expanded={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
        >
          {toggleLabel}
        </Button>
      </div>

      {panelOpen ? (
        <div id={panelId} className="grid gap-3 rounded-lg border p-3">
          {load.status === "loading" ? (
            <p role="status" className="text-muted-foreground text-sm">{copy.loading}</p>
          ) : null}
          {load.status === "error" ? (
            <p role="status" className="text-muted-foreground text-sm">{copy.loadFailed}</p>
          ) : null}
          {load.status === "access-changed" ? (
            <p role="status" className="text-muted-foreground text-sm">{copy.accessChanged}</p>
          ) : null}

          {load.status === "ready" ? (
            <>
              {notes.length === 0 ? <p className="text-muted-foreground text-sm">{copy.empty}</p> : null}
              <ol className="grid gap-2">
                {notes.map((note, index) => {
                  const selected = note.noteId === selectedNoteId;
                  return (
                    <li
                      key={note.noteId}
                      className={`grid gap-1 rounded-md border p-2 text-sm ${selected ? "border-primary" : ""} ${note.status === "withdrawn" ? "opacity-70" : ""}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{copy.noteNumber.replace("{n}", String(index + 1))}</span>
                        <span className="bg-muted rounded px-1.5 py-0.5 text-xs">{categoryLabel(copy, note.category)}</span>
                        <span className="text-muted-foreground text-xs">{note.anchor ? copy.pinned : copy.notPinned}</span>
                        {note.status === "withdrawn" ? <span className="text-muted-foreground text-xs">{copy.withdrawn}</span> : null}
                      </div>
                      <p className={`font-medium break-words ${note.status === "withdrawn" ? "line-through" : ""}`} dir="auto">{note.title}</p>
                      <p className="break-words whitespace-pre-wrap" dir="auto">{note.body}</p>
                      {note.status === "withdrawn" && note.withdrawReason ? (
                        <p className="text-muted-foreground text-xs" dir="auto">
                          {copy.withdrawnReason.replace("{reason}", note.withdrawReason)}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-2">
                        {note.anchor && pinControls?.viewerReady ? (
                          <Button type="button" size="sm" variant="ghost" onClick={() => pinControls.setSelectedNoteId(note.noteId)}>
                            {copy.showOnDrawing}
                          </Button>
                        ) : null}
                        {canManage && note.status === "active" && withdrawingId !== note.noteId ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setWithdrawingId(note.noteId);
                              setWithdrawReason("");
                            }}
                          >
                            {copy.withdraw}
                          </Button>
                        ) : null}
                      </div>
                      {withdrawingId === note.noteId ? (
                        <div className="grid gap-2">
                          <label className="grid gap-1" htmlFor={`${panelId}-withdraw-${note.noteId}`}>
                            <span>{copy.withdrawReason}</span>
                            <Textarea
                              id={`${panelId}-withdraw-${note.noteId}`}
                              value={withdrawReason}
                              onChange={(event) => setWithdrawReason(event.target.value)}
                              maxLength={500}
                              rows={2}
                              dir="auto"
                              disabled={withdrawBusy}
                            />
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={withdrawBusy || withdrawReason.trim().length === 0}
                              onClick={() => void submitWithdraw(note.noteId)}
                            >
                              {copy.withdrawConfirm}
                            </Button>
                            <Button type="button" size="sm" variant="ghost" disabled={withdrawBusy} onClick={() => setWithdrawingId(null)}>
                              {copy.cancel}
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>

              {canManage ? (
                <form className="grid gap-3 rounded-md border p-3" onSubmit={submitNote}>
                  <h4 className="font-medium">{copy.addHeading}</h4>
                  {title || body || pin ? <p className="text-muted-foreground text-xs">{copy.unsavedChanges}</p> : null}
                  <label className="grid gap-1" htmlFor={`${panelId}-category`}>
                    <span>{copy.categoryLabel}</span>
                    <select
                      id={`${panelId}-category`}
                      className="border-input bg-background h-10 rounded-md border px-3"
                      value={category}
                      disabled={submitting}
                      onChange={(event) => {
                        setCategory(event.target.value as DesignSiteNoteCategory);
                        touch();
                      }}
                    >
                      {CATEGORIES.map((value) => (
                        <option key={value} value={value}>
                          {categoryLabel(copy, value)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1" htmlFor={`${panelId}-title`}>
                    <span>{copy.titleLabel}</span>
                    <input
                      id={`${panelId}-title`}
                      className="border-input bg-background h-10 rounded-md border px-3"
                      value={title}
                      maxLength={120}
                      required
                      dir="auto"
                      disabled={submitting}
                      onChange={(event) => {
                        setTitle(event.target.value);
                        touch();
                      }}
                    />
                  </label>
                  <label className="grid gap-1" htmlFor={`${panelId}-body`}>
                    <span>{copy.bodyLabel}</span>
                    <Textarea
                      id={`${panelId}-body`}
                      value={body}
                      maxLength={2000}
                      rows={4}
                      required
                      dir="auto"
                      disabled={submitting}
                      onChange={(event) => {
                        setBody(event.target.value);
                        touch();
                      }}
                    />
                  </label>
                  {pinControls?.viewerAvailable ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {pinControls.viewerReady ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={submitting}
                            onClick={() => pinControls.setPlacing(!pinControls.placing)}
                          >
                            {pinControls.placing ? copy.cancelPlacing : copy.placePin}
                          </Button>
                          {pin ? (
                            <>
                              <span className="text-xs">{copy.pinPlaced}</span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={submitting}
                                onClick={() => {
                                  pinControls.setPin(null);
                                  setMessage(null);
                                }}
                              >
                                {copy.clearPin}
                              </Button>
                            </>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted-foreground text-xs">{copy.openViewerToPin}</span>
                      )}
                    </div>
                  ) : null}
                  {message ? <p role="status" className="text-sm">{message}</p> : null}
                  <div>
                    <Button type="submit" size="sm" disabled={submitting || title.trim().length === 0 || body.trim().length === 0}>
                      {submitting ? copy.adding : copy.add}
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="text-muted-foreground text-xs">{copy.readOnly}</p>
                  {message ? <p role="status" className="text-sm">{message}</p> : null}
                </>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
