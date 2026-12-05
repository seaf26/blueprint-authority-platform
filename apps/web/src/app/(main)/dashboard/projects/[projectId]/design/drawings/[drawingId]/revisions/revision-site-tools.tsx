"use client";

import { useEffect, useMemo, useState } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { DesignSiteNote } from "@/server/auth/dashboard-data.mjs";

import { type NotePoint, type NotePinControls, SiteNotesPanel, type SiteNotesCopy } from "../../../../../../_components/site-notes-panel";
import { DesignRevisionDrawingViewer, type ViewerPin } from "./drawing-viewer";

// Spec 300 phase 2 on the Design revision page: the Autodesk viewer (when available) with numbered pins, and
// the shared notes panel. Pins use the viewer's own coordinates; placing one clicks a point on the drawing.

type ViewerCopy = Parameters<typeof DesignRevisionDrawingViewer>[0]["copy"];

export function DesignRevisionSiteTools({
  projectId,
  drawingId,
  revisionId,
  revisionCode,
  locale,
  viewerAvailable,
  viewerCopy,
  notesCopy,
}: {
  projectId: string;
  drawingId: string;
  revisionId: string;
  revisionCode: string;
  locale: DashboardLocale;
  viewerAvailable: boolean;
  viewerCopy: ViewerCopy;
  notesCopy: SiteNotesCopy;
}) {
  const [notes, setNotes] = useState<DesignSiteNote[]>([]);
  const [viewerReady, setViewerReady] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [pin, setPin] = useState<NotePoint | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  useEffect(() => {
    if (!viewerReady) setPlacing(false);
  }, [viewerReady]);

  const pins: ViewerPin[] = useMemo(
    () =>
      notes.flatMap((note, index) =>
        note.anchor ? [{ id: note.noteId, label: String(index + 1), ...note.anchor, withdrawn: note.status === "withdrawn" }] : [],
      ),
    [notes],
  );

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
    <div className="grid gap-3" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {viewerAvailable ? (
        <DesignRevisionDrawingViewer
          projectId={projectId}
          drawingId={drawingId}
          revisionId={revisionId}
          revisionCode={revisionCode}
          locale={locale}
          copy={viewerCopy}
          pins={pins}
          pendingPin={pin}
          placing={placing}
          selectedPinId={selectedNoteId}
          onPlace={(point) => {
            setPin(point);
            setPlacing(false);
          }}
          onPinSelect={setSelectedNoteId}
          onReadyChange={setViewerReady}
        />
      ) : null}
      <SiteNotesPanel
        baseUrl={base}
        withdrawUrl={(noteId) => `${base}/${encodeURIComponent(noteId)}/withdraw`}
        dirtyKey={`design-site-note-${revisionId}`}
        copy={notesCopy}
        pinControls={pinControls}
        onNotesChange={setNotes}
      />
    </div>
  );
}
