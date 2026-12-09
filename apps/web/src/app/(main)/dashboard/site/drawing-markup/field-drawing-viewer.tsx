"use client";

import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";

import { ChevronLeft, ChevronRight, Eye, EyeOff, Maximize2, Minus, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { keptDrawingFile } from "@/lib/offline/client";
import type { FieldDrawingMarkup } from "@/server/auth/field-drawing-markups";

import { clampZoom, safePixelRatio, shapeElements, visibleMarkups } from "./markup-geometry.mjs";
import { drawingViewerCopy } from "./viewer-copy";

type PdfDocument = Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]>["promise"]>;
type RenderTask = { cancel: () => void; promise: Promise<void> };

/** pdf.js is loaded only when a drawing is opened. The legacy build also runs on older phone browsers. */
async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(
      new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
      { type: "module" },
    );
  }
  return pdfjs;
}

/**
 * The drawing bytes: the copy kept on this phone when there is one for this exact file (spec 347; files never change),
 * otherwise the same exact-version stream the download uses.
 */
async function drawingBytes(contractId: string, shopDrawingId: string, fileVersionId: string) {
  const kept = await keptDrawingFile(fileVersionId);
  if (kept) return { data: new Uint8Array(await kept.arrayBuffer()), fromPhone: true };
  const response = await fetch(
    `/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/content`,
    { cache: "no-store" },
  );
  if (!response.ok) throw new Error(`drawing ${response.status}`);
  return { data: new Uint8Array(await response.arrayBuffer()), fromPhone: false };
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

/**
 * Spec 348 phase 2: a field drawing in a full-screen viewer, pages, zoom (buttons, two fingers, Ctrl + wheel) and the
 * markups this person may see drawn over the sheet. Read-only; the tools arrive in phase 3.
 */
export function FieldDrawingViewer({
  locale,
  contractId,
  shopDrawingId,
  fileVersionId,
  label,
  onClose,
}: {
  locale: DashboardLocale;
  contractId: string;
  shopDrawingId: string;
  fileVersionId: string;
  label: string;
  onClose: () => void;
}) {
  const copy = drawingViewerCopy[locale];
  const format = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
  const scroller = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const renderTask = useRef<RenderTask | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  const [documentState, setDocumentState] = useState<
    { status: "loading" } | { status: "failed" } | { status: "ready"; pdf: PdfDocument; fromPhone: boolean }
  >({ status: "loading" });
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [markups, setMarkups] = useState<FieldDrawingMarkup[] | null>(null);
  const [marksFailed, setMarksFailed] = useState(false);
  const [showMarks, setShowMarks] = useState(true);

  // Open the drawing.
  useEffect(() => {
    let alive = true;
    let loading: { destroy: () => Promise<void> } | null = null;
    void (async () => {
      try {
        const [pdfjs, bytes] = await Promise.all([loadPdfjs(), drawingBytes(contractId, shopDrawingId, fileVersionId)]);
        if (!alive) return;
        // No scripts or forms from the file are ever run (pdf.js 6 has no eval path).
        const task = pdfjs.getDocument({ data: bytes.data, enableXfa: false });
        loading = task;
        const pdf = await task.promise;
        if (alive) setDocumentState({ status: "ready", pdf, fromPhone: bytes.fromPhone });
      } catch {
        if (alive) setDocumentState({ status: "failed" });
      }
    })();
    return () => {
      alive = false;
      renderTask.current?.cancel();
      if (loading) void loading.destroy();
    };
  }, [contractId, shopDrawingId, fileVersionId]);

  // The marks this person may see (shared ones and their own company's drafts).
  useEffect(() => {
    let alive = true;
    fetch(
      `/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/markups`,
      { cache: "no-store" },
    )
      .then(async (response) => {
        const body = response.ok ? await response.json().catch(() => null) : null;
        if (!alive) return;
        if (Array.isArray(body?.markups)) setMarkups(body.markups);
        else setMarksFailed(true);
      })
      .catch(() => alive && setMarksFailed(true));
    return () => {
      alive = false;
    };
  }, [contractId, shopDrawingId]);

  // Draw the page at the current zoom, sharp on high-density screens but within phone memory.
  const render = useCallback(async () => {
    if (documentState.status !== "ready" || !scroller.current || !canvas.current) return;
    const pdfPage = await documentState.pdf.getPage(page);
    const natural = pdfPage.getViewport({ scale: 1 });
    const fit = Math.min(
      (scroller.current.clientWidth - 16) / natural.width,
      (scroller.current.clientHeight - 16) / natural.height,
    );
    const cssWidth = Math.floor(natural.width * fit * zoom);
    const cssHeight = Math.floor(natural.height * fit * zoom);
    const ratio = safePixelRatio(cssWidth, cssHeight, window.devicePixelRatio);
    const viewport = pdfPage.getViewport({ scale: fit * zoom * ratio });
    const target = canvas.current;
    renderTask.current?.cancel();
    target.width = Math.floor(viewport.width);
    target.height = Math.floor(viewport.height);
    target.style.width = `${cssWidth}px`;
    target.style.height = `${cssHeight}px`;
    const task = pdfPage.render({ canvas: target, viewport }) as unknown as RenderTask;
    renderTask.current = task;
    setSize({ width: cssWidth, height: cssHeight });
    await task.promise.catch(() => undefined);
  }, [documentState, page, zoom]);

  useEffect(() => {
    void render();
    const onResize = () => void render();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [render]);

  // Escape closes; focus starts on Close so keyboard users are inside the dialog.
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  // Ctrl + wheel (and trackpad pinch) zooms the sheet, not the page.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((current) => clampZoom(current * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  // Two fingers zoom: the sheet is stretched while fingers move, then redrawn sharp when they lift.
  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onPointerDown = (event: ReactPointerEvent) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) pinch.current = { distance: distance(), zoom };
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2 && sheet.current && pinch.current.distance > 0) {
      const next = clampZoom((pinch.current.zoom * distance()) / pinch.current.distance);
      sheet.current.style.transform = `scale(${next / zoom})`;
    }
  };
  const onPointerEnd = (event: ReactPointerEvent) => {
    const wasPinching = pinch.current && pointers.current.size === 2;
    const next =
      wasPinching && pinch.current ? clampZoom((pinch.current.zoom * distance()) / pinch.current.distance) : null;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2 && pinch.current) {
      pinch.current = null;
      if (sheet.current) sheet.current.style.transform = "";
      if (next !== null) setZoom(next);
    }
  };

  const pages = documentState.status === "ready" ? documentState.pdf.numPages : 0;
  const pageMarkups = markups ? visibleMarkups(markups, fileVersionId, page) : [];
  const allMarkups = markups
    ? markups.filter((markup) => markup.fileVersionId === fileVersionId && !markup.replacedByMarkupId)
    : [];
  const sharedCount = allMarkups.filter((markup) => markup.state === "shared").length;
  const draftCount = allMarkups.length - sharedCount;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Button ref={closeButton} type="button" size="icon" variant="ghost" onClick={onClose} aria-label={copy.close}>
          <X aria-hidden="true" />
        </Button>
        <p className="min-w-0 flex-1 truncate font-medium">
          <bdi dir="auto">{label}</bdi>
        </p>
        {pages > 1 ? (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              aria-label={copy.previousPage}
            >
              <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
            <span className="text-sm tabular-nums" aria-live="polite">
              {fill(copy.page, { page: format(page), pages: format(pages) })}
            </span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
              aria-label={copy.nextPage}
            >
              <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          </div>
        ) : null}
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={zoom <= 1}
            onClick={() => setZoom(clampZoom(zoom / 1.25))}
            aria-label={copy.zoomOut}
          >
            <Minus aria-hidden="true" />
          </Button>
          <span className="w-14 text-center text-sm tabular-nums">
            <span className="sr-only">{fill(copy.zoomLevel, { zoom: format(Math.round(zoom * 100)) })}</span>
            <span aria-hidden="true">{format(Math.round(zoom * 100))}%</span>
          </span>
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={zoom >= 8}
            onClick={() => setZoom(clampZoom(zoom * 1.25))}
            aria-label={copy.zoomIn}
          >
            <Plus aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={zoom === 1}
            onClick={() => setZoom(1)}
            aria-label={copy.fit}
          >
            <Maximize2 aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant={showMarks ? "default" : "outline"}
            onClick={() => setShowMarks(!showMarks)}
            aria-pressed={showMarks}
            aria-label={showMarks ? copy.hideMarks : copy.showMarks}
          >
            {showMarks ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
          </Button>
        </div>
      </div>
      <div className="text-muted-foreground flex flex-wrap gap-x-3 px-3 py-1 text-xs" role="status">
        {documentState.status === "ready" && documentState.fromPhone ? <span>{copy.fromPhone}</span> : null}
        {markups ? (
          <span>{fill(copy.marksCount, { shared: format(sharedCount), drafts: format(draftCount) })}</span>
        ) : null}
        {marksFailed ? <span>{copy.marksUnavailable}</span> : null}
        <span className="hidden sm:inline">{copy.hint}</span>
      </div>
      <div
        ref={scroller}
        className="relative flex-1 overflow-auto bg-muted/40"
        style={{ touchAction: "pan-x pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        dir="ltr"
      >
        {documentState.status === "loading" ? (
          <p className="p-6 text-center" role="status" dir={locale === "ar" ? "rtl" : "ltr"}>
            {copy.loading}
          </p>
        ) : null}
        {documentState.status === "failed" ? (
          <p className="p-6 text-center" role="alert" dir={locale === "ar" ? "rtl" : "ltr"}>
            {copy.failed}
          </p>
        ) : null}
        <div
          className="flex min-h-full min-w-fit items-center justify-center p-2"
          hidden={documentState.status !== "ready"}
        >
          <div ref={sheet} className="relative bg-white shadow-sm" style={{ transformOrigin: "center center" }}>
            <canvas ref={canvas} role="img" aria-label={fill(copy.sheet, { page: format(page) })} className="block" />
            {size && showMarks && pageMarkups.length ? (
              <svg
                className="pointer-events-none absolute inset-0"
                width={size.width}
                height={size.height}
                viewBox={`0 0 ${size.width} ${size.height}`}
                aria-hidden="true"
              >
                {pageMarkups.map((markup) => (
                  <g key={markup.markupId} opacity={markup.state === "shared" ? 1 : 0.75} data-state={markup.state}>
                    {markup.shapes.flatMap((shape, index) =>
                      shapeElements(shape, size.width, size.height).map((element, part) => {
                        const Tag = element.tag;
                        return (
                          // biome-ignore lint/suspicious/noArrayIndexKey: shapes have no ids and never reorder while shown
                          <Tag key={`${index}-${part}`} {...element.attributes}>
                            {element.text}
                          </Tag>
                        );
                      }),
                    )}
                  </g>
                ))}
              </svg>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A button that opens the viewer for one field drawing. */
export function OpenFieldDrawingButton(props: {
  locale: DashboardLocale;
  contractId: string;
  shopDrawingId: string;
  fileVersionId: string;
  label: string;
  size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Button type="button" size={props.size ?? "sm"} onClick={() => setOpen(true)}>
        {drawingViewerCopy[props.locale].open}
      </Button>
      {open ? (
        <FieldDrawingViewer
          locale={props.locale}
          contractId={props.contractId}
          shopDrawingId={props.shopDrawingId}
          fileVersionId={props.fileVersionId}
          label={props.label}
          onClose={close}
        />
      ) : null}
    </>
  );
}
