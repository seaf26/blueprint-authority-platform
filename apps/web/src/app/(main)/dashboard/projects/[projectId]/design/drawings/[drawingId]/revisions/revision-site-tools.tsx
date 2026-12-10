"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { DesignSiteNote } from "@/server/auth/dashboard-data.mjs";

import { type NotePoint, type NotePinControls, SiteNotesPanel, type SiteNotesCopy } from "../../../../../../_components/site-notes-panel";
import { COMMENT_PIN_EVENT, type CommentPin } from "./comment-pins";
import { DesignRevisionDrawingViewer, type ViewerPin } from "./drawing-viewer";
import { RaiseDesignCommentForm } from "./raise-comment-form";

// Spec 300 phase 2 on the Design revision page: the Autodesk viewer (when available) with numbered pins, and
// the shared notes panel. Pins use the viewer's own coordinates; placing one clicks a point on the drawing.

type ViewerCopy = Parameters<typeof DesignRevisionDrawingViewer>[0]["copy"];
type PinCopy = {
  commentOnDrawing: string;
  cancel: string;
  pickSpot: string;
  pinned: string;
  moveSpot: string;
  openViewerFirst: string;
  openViewerToPin: string;
  saved: string;
};

export function DesignRevisionSiteTools({
  projectId,
  drawingId,
  revisionId,
  revisionCode,
  locale,
  viewerAvailable,
  viewerCopy,
  notesCopy,
  commentPins = [],
  canRaiseComment = false,
  timeZone,
  pinCopy,
}: {
  projectId: string;
  drawingId: string;
  revisionId: string;
  revisionCode: string;
  locale: DashboardLocale;
  viewerAvailable: boolean;
  viewerCopy: ViewerCopy;
  notesCopy: SiteNotesCopy;
  /** Reviewers' comments pinned on this revision (owner, 10 Dec 2026: pins are comments placed on the drawing). */
  commentPins?: CommentPin[];
  canRaiseComment?: boolean;
  timeZone: string;
  pinCopy: PinCopy;
}) {
  const [notes, setNotes] = useState<DesignSiteNote[]>([]);
  const [viewerReady, setViewerReady] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [pin, setPin] = useState<NotePoint | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  // A reviewer's comment pinned to a spot: pick the spot, then write the comment beside the drawing.
  const [placingComment, setPlacingComment] = useState(false);
  const [commentSpot, setCommentSpot] = useState<NotePoint | null>(null);
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null);
  const [viewerNeeded, setViewerNeeded] = useState<string | null>(null);
  const [commentSaved, setCommentSaved] = useState(false);
  const toolsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!viewerReady) {
      setPlacing(false);
      setPlacingComment(false);
    } else {
      setViewerNeeded(null);
    }
  }, [viewerReady]);

  // "Show on drawing" in the review list selects that comment's pin here.
  useEffect(() => {
    function select(event: Event) {
      const commentId = (event as CustomEvent<{ commentId?: string }>).detail?.commentId;
      const pin = commentPins.find((item) => item.id === commentId);
      if (!pin) return;
      toolsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      if (viewerReady) {
        setSelectedNoteId(null);
        setSelectedCommentId(pin.id);
      } else {
        setViewerNeeded(pinCopy.openViewerFirst.replace("{label}", pin.label));
      }
    }
    window.addEventListener(COMMENT_PIN_EVENT, select);
    return () => window.removeEventListener(COMMENT_PIN_EVENT, select);
  }, [commentPins, viewerReady, pinCopy.openViewerFirst]);

  const pins: ViewerPin[] = useMemo(
    () =>
      notes.flatMap((note, index) =>
        note.anchor ? [{ id: note.noteId, label: String(index + 1), ...note.anchor, withdrawn: note.status === "withdrawn" }] : [],
      ),
    [notes],
  );
  const allPins: ViewerPin[] = useMemo(
    () => [
      ...pins,
      ...commentPins.map((pin) => ({
        id: pin.id,
        label: pin.label,
        x: pin.x,
        y: pin.y,
        z: pin.z,
        kind: "comment" as const,
        tone: pin.classification,
      })),
    ],
    [pins, commentPins],
  );
  const commentPinIds = useMemo(() => new Set(commentPins.map((pin) => pin.id)), [commentPins]);

  let commentButtonLabel = pinCopy.commentOnDrawing;
  if (placingComment) commentButtonLabel = pinCopy.cancel;
  else if (commentSpot) commentButtonLabel = pinCopy.moveSpot;

  function selectPin(id: string) {
    if (commentPinIds.has(id)) {
      setSelectedNoteId(null);
      setSelectedCommentId(id);
      // The matching comment in the review list, if it is on screen.
      document.getElementById(`design-comment-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    setSelectedCommentId(null);
    setSelectedNoteId(id);
  }

  const pinControls: NotePinControls = {
    viewerAvailable,
    viewerReady,
    placing,
    setPlacing,
    pin,
    setPin,
    selectedNoteId,
    setSelectedNoteId,
  };

  const base = `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/site-notes`;

  return (
    <div ref={toolsRef} className="grid scroll-mt-16 gap-3" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {viewerAvailable ? (
        <DesignRevisionDrawingViewer
          projectId={projectId}
          drawingId={drawingId}
          revisionId={revisionId}
          revisionCode={revisionCode}
          locale={locale}
          copy={placingComment ? { ...viewerCopy, placeHint: pinCopy.pickSpot } : viewerCopy}
          pins={allPins}
          pendingPin={commentSpot ?? pin}
          placing={placing || placingComment}
          selectedPinId={selectedCommentId ?? selectedNoteId}
          onPlace={(point) => {
            if (placingComment) {
              setCommentSpot(point);
              setPlacingComment(false);
              return;
            }
            setPin(point);
            setPlacing(false);
          }}
          onPinSelect={selectPin}
          onReadyChange={setViewerReady}
        />
      ) : null}
      {viewerAvailable && canRaiseComment ? (
        <div className="grid gap-2">
          {viewerReady ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={placingComment ? "secondary" : "default"}
                aria-pressed={placingComment}
                onClick={() => {
                  setPlacing(false);
                  setCommentSaved(false);
                  setPlacingComment((value) => !value);
                }}
              >
                {commentButtonLabel}
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground text-xs">{pinCopy.openViewerToPin}</p>
          )}
          {commentSpot ? (
            <RaiseDesignCommentForm
              key={`${commentSpot.x}:${commentSpot.y}:${commentSpot.z}`}
              projectId={projectId}
              drawingId={drawingId}
              revisionId={revisionId}
              locale={locale}
              timeZone={timeZone}
              anchor={commentSpot}
              anchorNote={pinCopy.pinned}
              onCancel={() => setCommentSpot(null)}
              onPinned={() => {
                setCommentSpot(null);
                setCommentSaved(true);
              }}
            />
          ) : null}
          {commentSaved ? (
            <p className="text-sm" role="status">
              {pinCopy.saved}
            </p>
          ) : null}
        </div>
      ) : null}
      {viewerNeeded ? (
        <p className="text-muted-foreground text-sm" role="status">
          {viewerNeeded}
        </p>
      ) : null}
      <SiteNotesPanel
        baseUrl={base}
        dirtyKey={`design-site-note-${revisionId}`}
        copy={notesCopy}
        pinControls={pinControls}
        onNotesChange={setNotes}
      />
    </div>
  );
}
