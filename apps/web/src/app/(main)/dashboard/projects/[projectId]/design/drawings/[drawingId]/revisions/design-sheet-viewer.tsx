"use client";

import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Scan, ZoomIn, ZoomOut } from "lucide-react";

import { clampZoom, safePixelRatio } from "@/app/(main)/dashboard/site/drawing-markup/markup-geometry.mjs";
import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { drawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";

// The in-app drawing viewer for design revisions (owner, 10 Dec 2026: "Better in-app viewer" instead of sending
// PDFs to Autodesk). PDF pages are drawn by pdf.js on this device, images are shown as they are. Zoom with the
// buttons, Ctrl + wheel, two fingers or a double-click; drag to move; page arrows; full screen. Nothing is sent
// anywhere: the file is the same exact-version stream the download uses.

type PdfDocument = Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]>["promise"]>;
type RenderTask = { promise: Promise<void>; cancel: () => void };

export type SheetSource = { kind: "pdf"; bytes: Uint8Array } | { kind: "image"; url: string };

/** pdf.js is loaded only when a drawing is opened. The legacy build also runs on older phone browsers. */
async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(
      new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
      {
        type: "module",
      },
    );
  }
  return pdfjs;
}

type Size = { width: number; height: number };
type Pointer = { x: number; y: number };

export function DesignSheetViewer({
  source,
  title,
  locale,
  fallback,
}: {
  source: SheetSource;
  title: string;
  locale: DashboardLocale;
  /** Shown instead when this device cannot draw the file (for a PDF: the browser's own viewer). */
  fallback?: ReactNode;
}) {
  const copy = drawingWorkspaceCopy[locale].sheet;
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderTask = useRef<RenderTask | null>(null);
  const drawing = useRef(0);
  const pointers = useRef(new Map<number, Pointer>());
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const pendingScroll = useRef<{ left: number; top: number } | null>(null);

  const [pdf, setPdf] = useState<PdfDocument | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [page, setPage] = useState(1);
  const [natural, setNatural] = useState<Size | null>(null);
  const [box, setBox] = useState<Size | null>(null);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [grabbing, setGrabbing] = useState(false);

  // Open the file.
  useEffect(() => {
    setStatus("loading");
    setPage(1);
    setZoom(1);
    if (source.kind === "image") {
      const image = new Image();
      image.onload = () => {
        setNatural({ width: image.naturalWidth, height: image.naturalHeight });
        setStatus("ready");
      };
      image.onerror = () => setStatus("failed");
      image.src = source.url;
      return;
    }
    let alive = true;
    let loading: { destroy: () => Promise<void> } | null = null;
    void (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (!alive) return;
        // pdf.js takes over the buffer it is given, so it gets its own copy. No scripts or forms from the file run.
        const task = pdfjs.getDocument({ data: source.bytes.slice(), enableXfa: false });
        loading = task;
        const document = await task.promise;
        if (alive) setPdf(document);
      } catch {
        if (alive) setStatus("failed");
      }
    })();
    return () => {
      alive = false;
      renderTask.current?.cancel();
      setPdf(null);
      if (loading) void loading.destroy();
    };
  }, [source]);

  // The page's own size, for fitting it to the screen.
  useEffect(() => {
    if (!pdf) return;
    let alive = true;
    void pdf
      .getPage(page)
      .then((pdfPage) => {
        if (!alive) return;
        const viewport = pdfPage.getViewport({ scale: 1 });
        setNatural({ width: viewport.width, height: viewport.height });
        setStatus("ready");
      })
      .catch(() => alive && setStatus("failed"));
    return () => {
      alive = false;
    };
  }, [pdf, page]);

  // The space the drawing has, which changes with the window and full screen.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setBox({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fit =
    natural && box ? Math.max(0.01, Math.min((box.width - 16) / natural.width, (box.height - 16) / natural.height)) : 0;
  const shown =
    natural && fit
      ? { width: Math.floor(natural.width * fit * zoom), height: Math.floor(natural.height * fit * zoom) }
      : null;
  const shownWidth = shown?.width ?? 0;
  const shownHeight = shown?.height ?? 0;

  // Draw the PDF page sharp at the shown size, shortly after zooming stops (the canvas stretches meanwhile).
  useEffect(() => {
    if (!pdf || !shownWidth || !canvas.current) return;
    const target = canvas.current;
    const timer = window.setTimeout(async () => {
      // Only the newest request draws; an older one that is still waiting stops here.
      const mine = ++drawing.current;
      try {
        const pdfPage = await pdf.getPage(page);
        const ratio = safePixelRatio(shownWidth, shownHeight, window.devicePixelRatio);
        const base = pdfPage.getViewport({ scale: 1 });
        const viewport = pdfPage.getViewport({ scale: (shownWidth / base.width) * ratio });
        // pdf.js refuses a second drawing on a canvas until the first one has really stopped.
        const previous = renderTask.current;
        if (previous) {
          previous.cancel();
          await previous.promise.catch(() => undefined);
        }
        if (mine !== drawing.current) return;
        target.width = Math.floor(viewport.width);
        target.height = Math.floor(viewport.height);
        const task = pdfPage.render({ canvas: target, viewport }) as unknown as RenderTask;
        renderTask.current = task;
        await task.promise.catch(() => undefined);
      } catch {
        // A page that cannot be drawn keeps its last picture; the download still works.
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pdf, page, shownWidth, shownHeight]);

  // Keep the point under the cursor or fingers in place while zooming.
  const zoomAt = useCallback((next: number, clientX?: number, clientY?: number) => {
    const element = scroller.current;
    const target = clampZoom(next);
    if (!element) return setZoom(target);
    const rect = element.getBoundingClientRect();
    const ax = clientX === undefined ? element.clientWidth / 2 : clientX - rect.left;
    const ay = clientY === undefined ? element.clientHeight / 2 : clientY - rect.top;
    setZoom((current) => {
      const ratio = target / current;
      pendingScroll.current = {
        left: (element.scrollLeft + ax) * ratio - ax,
        top: (element.scrollTop + ay) * ratio - ay,
      };
      return target;
    });
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each zoom change to apply the kept scroll point.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || !pendingScroll.current) return;
    element.scrollLeft = pendingScroll.current.left;
    element.scrollTop = pendingScroll.current.top;
    pendingScroll.current = null;
  }, [zoom]);

  // Ctrl + wheel (and trackpad pinch) zooms the drawing, not the page.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((current) => {
        const next = clampZoom(current * (event.deltaY < 0 ? 1.15 : 1 / 1.15));
        const rect = element.getBoundingClientRect();
        const ax = event.clientX - rect.left;
        const ay = event.clientY - rect.top;
        const ratio = next / current;
        pendingScroll.current = {
          left: (element.scrollLeft + ax) * ratio - ax,
          top: (element.scrollTop + ay) * ratio - ay,
        };
        return next;
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  // Escape leaves full screen.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      drag.current = null;
      pinch.current = { distance: spread().distance, zoom };
    } else if (pointers.current.size === 1) {
      drag.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
      setGrabbing(true);
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2 && pinch.current.distance > 0) {
      const now = spread();
      zoomAt((pinch.current.zoom * now.distance) / pinch.current.distance, now.x, now.y);
    } else if (drag.current) {
      event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
      event.currentTarget.scrollTop = drag.current.top - (event.clientY - drag.current.y);
    }
  }

  function onPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      drag.current = null;
      setGrabbing(false);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "+" || event.key === "=") zoomAt(zoom * 1.25);
    else if (event.key === "-") zoomAt(zoom / 1.25);
    else if (event.key === "0") setZoom(1);
    else return;
    event.preventDefault();
  }

  if (status === "failed" && fallback) return <>{fallback}</>;

  const pageCount = pdf?.numPages ?? 1;
  // On the page the box takes the sheet's shape (no tall empty box for a wide sheet on a phone), up to 75% of the screen.
  const boxHeight =
    !expanded && natural && box
      ? `min(75vh, 900px, ${Math.max(240, Math.round((box.width - 16) * (natural.height / natural.width)) + 16)}px)`
      : undefined;
  let sheet: ReactNode = (
    <p role="status" className="text-muted-foreground text-sm">
      {copy.loading}
    </p>
  );
  if (status !== "loading" && shown && source.kind === "pdf") {
    sheet = <canvas ref={canvas} className="bg-white shadow-sm" style={{ width: shown.width, height: shown.height }} />;
  } else if (status !== "loading" && shown && source.kind === "image") {
    sheet = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={source.url}
        alt=""
        draggable={false}
        className="bg-white shadow-sm"
        style={{ width: shown.width, height: shown.height, maxWidth: "none" }}
      />
    );
  }
  const number = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);

  return (
    <div
      className={
        expanded ? "bg-background fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)_auto] gap-2 p-3" : "grid gap-2"
      }
    >
      <div role="toolbar" aria-label={copy.toolbar} className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={copy.zoomOut}
          title={copy.zoomOut}
          disabled={zoom <= 1}
          onClick={() => zoomAt(zoom / 1.25)}
        >
          <ZoomOut aria-hidden />
        </Button>
        <span className="text-muted-foreground min-w-14 text-center text-sm tabular-nums" aria-live="polite">
          {copy.zoomLevel.replace("{percent}", number(Math.round(zoom * 100)))}
        </span>
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={copy.zoomIn}
          title={copy.zoomIn}
          disabled={zoom >= 8}
          onClick={() => zoomAt(zoom * 1.25)}
        >
          <ZoomIn aria-hidden />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={copy.fit}
          title={copy.fit}
          disabled={zoom === 1}
          onClick={() => setZoom(1)}
        >
          <Scan aria-hidden />
        </Button>
        {pageCount > 1 ? (
          <span className="ms-2 flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={copy.previousPage}
              title={copy.previousPage}
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              <ChevronLeft aria-hidden className="rtl:rotate-180" />
            </Button>
            <span className="text-sm tabular-nums">
              {copy.page.replace("{page}", number(page)).replace("{count}", number(pageCount))}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={copy.nextPage}
              title={copy.nextPage}
              disabled={page >= pageCount}
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </Button>
          </span>
        ) : null}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="ms-auto"
          aria-label={expanded ? copy.exitFullScreen : copy.fullScreen}
          title={expanded ? copy.exitFullScreen : copy.fullScreen}
          aria-pressed={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
        </Button>
      </div>

      {/* The drawing itself reads left to right in both languages, so scrolling maths stays simple. */}
      <div
        ref={scroller}
        dir="ltr"
        role="application"
        aria-label={title}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll the drawing with arrows and zoom with + / - / 0.
        tabIndex={0}
        className={`bg-muted/30 focus-visible:ring-ring relative touch-none overflow-auto rounded-lg border select-none focus-visible:ring-2 focus-visible:outline-none ${
          expanded ? "h-full" : "h-[min(75vh,900px)]"
        } ${grabbing ? "cursor-grabbing" : "cursor-grab"}`}
        style={boxHeight ? { height: boxHeight } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={(event) => zoomAt(zoom >= 4 ? 1 : zoom * 2, event.clientX, event.clientY)}
        onKeyDown={onKeyDown}
      >
        <div
          className="flex min-h-full min-w-full items-center justify-center p-2"
          style={shown ? { width: shown.width + 16, height: shown.height + 16 } : undefined}
        >
          {sheet}
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{copy.hint}</p>
    </div>
  );
}
