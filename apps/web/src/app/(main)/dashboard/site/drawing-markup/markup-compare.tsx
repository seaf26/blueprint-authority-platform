"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { FieldDrawingMarkup } from "@/server/auth/field-drawing-markups";

import { clampZoom, safePixelRatio, visibleMarkups } from "./markup-geometry.mjs";
import { ShapeList } from "./markup-shapes";
import { drawingViewerCopy } from "./viewer-copy";

type PdfDocument = Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]>["promise"]>;
type RenderTask = { cancel: () => void; promise: Promise<void> };
export type CompareSource = { kind: "earlier" | "design"; id: string; label: string; revision: number | null };

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

/** One sheet page fitted to its box at the shared zoom, with the marks of its own file version drawn on top. */
function ComparePane({
  title,
  pdf,
  page,
  zoom,
  markups,
  fileVersionId,
  scroller,
  onScroll,
  pageMissing,
  alt,
}: {
  title: string;
  pdf: PdfDocument;
  page: number;
  zoom: number;
  markups: FieldDrawingMarkup[];
  fileVersionId: string;
  scroller: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  pageMissing: string | null;
  alt: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<RenderTask | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const shown = Math.min(page, pdf.numPages);

  const render = useCallback(async () => {
    const box = scroller.current;
    const target = canvas.current;
    if (!box || !target) return;
    const pdfPage = await pdf.getPage(shown);
    const natural = pdfPage.getViewport({ scale: 1 });
    const fit = Math.min((box.clientWidth - 16) / natural.width, (box.clientHeight - 16) / natural.height);
    const width = Math.floor(natural.width * fit * zoom);
    const height = Math.floor(natural.height * fit * zoom);
    const ratio = safePixelRatio(width, height, window.devicePixelRatio);
    const viewport = pdfPage.getViewport({ scale: fit * zoom * ratio });
    task.current?.cancel();
    target.width = Math.floor(viewport.width);
    target.height = Math.floor(viewport.height);
    target.style.width = `${width}px`;
    target.style.height = `${height}px`;
    const next = pdfPage.render({ canvas: target, viewport }) as unknown as RenderTask;
    task.current = next;
    setSize({ width, height });
    await next.promise.catch(() => undefined);
  }, [pdf, shown, zoom, scroller]);

  useEffect(() => {
    void render();
    const onResize = () => void render();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      task.current?.cancel();
    };
  }, [render]);

  const marks = visibleMarkups(markups, fileVersionId, shown);
  return (
    <section
      className="flex min-h-0 flex-1 flex-col border-b md:border-s md:border-b-0 first:md:border-s-0"
      aria-label={title}
    >
      <h2 className="truncate border-b bg-muted/60 px-2 py-1 text-sm font-medium">
        <bdi dir="auto">{title}</bdi>
      </h2>
      {pageMissing ? (
        <p role="status" className="bg-amber-100 px-2 py-1 text-amber-950 text-xs">
          {pageMissing}
        </p>
      ) : null}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto bg-muted/40" dir="ltr" onScroll={onScroll}>
        <div className="flex min-h-full min-w-fit items-center justify-center p-2">
          <div className="relative bg-white shadow-sm">
            <canvas ref={canvas} role="img" aria-label={alt} className="block" />
            {size && marks.length ? (
              <svg
                className="pointer-events-none absolute inset-0 overflow-visible"
                width={size.width}
                height={size.height}
                viewBox={`0 0 ${size.width} ${size.height}`}
                aria-hidden="true"
              >
                {marks.map((markup) => (
                  <g key={markup.markupId}>
                    <ShapeList shapes={markup.shapes} width={size.width} height={size.height} />
                  </g>
                ))}
              </svg>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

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
 * Spec 348 phase 6: the current field drawing beside an earlier sent-back submission or the design drawing it is based on.
 * Same page and zoom in both, scrolling together; stacked on a phone, side by side on a wide screen. Marks are shown
 * only on the current sheet (they belong to its exact file version).
 */
export function MarkupCompare({
  locale,
  contractId,
  shopDrawingId,
  fileVersionId,
  label,
  currentPdf,
  currentMarkups,
  initialPage,
  onClose,
}: {
  locale: DashboardLocale;
  contractId: string;
  shopDrawingId: string;
  fileVersionId: string;
  label: string;
  currentPdf: PdfDocument;
  currentMarkups: FieldDrawingMarkup[];
  initialPage: number;
  onClose: () => void;
}) {
  const copy = drawingViewerCopy[locale];
  const format = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);
  const [sources, setSources] = useState<
    { status: "loading" } | { status: "failed" } | { status: "ready"; items: CompareSource[] }
  >({
    status: "loading",
  });
  const [chosen, setChosen] = useState<string>("");
  const [other, setOther] = useState<
    { status: "idle" } | { status: "loading" } | { status: "failed" } | { status: "ready"; pdf: PdfDocument }
  >({
    status: "idle",
  });
  const [page, setPage] = useState(initialPage);
  const [zoom, setZoom] = useState(1);
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const base = `/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/compare-sources`;

  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    fetch(base, { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => {
        const body = response.ok ? await response.json().catch(() => null) : null;
        if (!alive) return;
        const items = Array.isArray(body?.sources?.items) ? (body.sources.items as CompareSource[]) : null;
        if (!items) return setSources({ status: "failed" });
        setSources({ status: "ready", items });
        const first = items[0];
        if (first) setChosen(`${first.kind}:${first.id}`);
      })
      .catch(() => alive && setSources({ status: "failed" }));
    return () => {
      alive = false;
    };
  }, [base]);

  useEffect(() => {
    if (!chosen) return;
    const [kind, id] = chosen.split(":");
    let alive = true;
    let loading: { destroy: () => Promise<void> } | null = null;
    setOther({ status: "loading" });
    (async () => {
      try {
        const response = await fetch(`${base}/${kind}/${id}/content`, {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!response.ok) throw new Error(`source ${response.status}`);
        const [pdfjs, bytes] = await Promise.all([loadPdfjs(), response.arrayBuffer()]);
        if (!alive) return;
        const task = pdfjs.getDocument({ data: new Uint8Array(bytes), enableXfa: false });
        loading = task;
        const pdf = await task.promise;
        if (alive) setOther({ status: "ready", pdf });
      } catch {
        if (alive) setOther({ status: "failed" });
      }
    })();
    return () => {
      alive = false;
      if (loading) void loading.destroy();
    };
  }, [chosen, base]);

  // Scrolling one sheet moves the other by the same share of its scroll range.
  const follow = (from: React.RefObject<HTMLDivElement | null>, to: React.RefObject<HTMLDivElement | null>) => () => {
    if (syncing.current || !from.current || !to.current) return;
    syncing.current = true;
    const share = (value: number, total: number) => (total > 0 ? value / total : 0);
    const a = from.current;
    const b = to.current;
    b.scrollLeft = share(a.scrollLeft, a.scrollWidth - a.clientWidth) * (b.scrollWidth - b.clientWidth);
    b.scrollTop = share(a.scrollTop, a.scrollHeight - a.clientHeight) * (b.scrollHeight - b.clientHeight);
    window.requestAnimationFrame(() => {
      syncing.current = false;
    });
  };

  const items = sources.status === "ready" ? sources.items : [];
  const pick = items.find((item) => `${item.kind}:${item.id}` === chosen) ?? null;
  const sourceName = (item: CompareSource) =>
    item.kind === "design"
      ? copy.compareDesign
      : fill(copy.compareEarlier, { n: format((item.revision ?? 0) + 1), title: item.label });
  const pages = Math.max(currentPdf.numPages, other.status === "ready" ? other.pdf.numPages : 1);

  return (
    <div
      className="fixed inset-x-0 top-0 z-[60] flex h-dvh flex-col bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={copy.compareTitle}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Button ref={closeButton} type="button" size="icon" variant="ghost" onClick={onClose} aria-label={copy.close}>
          <X aria-hidden="true" />
        </Button>
        <p className="min-w-0 flex-1 truncate font-medium">{copy.compareTitle}</p>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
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
            <span className="w-14 text-center text-sm tabular-nums">{format(Math.round(zoom * 100))}%</span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => setZoom(clampZoom(zoom * 1.25))}
              aria-label={copy.zoomIn}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b p-2 text-sm">
        {sources.status === "loading" ? <span role="status">{copy.compareLoading}</span> : null}
        {sources.status === "failed" ? (
          <span role="alert" className="text-destructive">
            {copy.compareFailed}
          </span>
        ) : null}
        {sources.status === "ready" && items.length === 0 ? <span role="status">{copy.compareNone}</span> : null}
        {items.length > 0 ? (
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0">{copy.compareWith}</span>
            <NativeSelect className="min-w-0 flex-1" value={chosen} onChange={(event) => setChosen(event.target.value)}>
              {items.map((item) => (
                <option key={`${item.kind}:${item.id}`} value={`${item.kind}:${item.id}`}>
                  {sourceName(item)}
                </option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <ComparePane
          title={fill(copy.compareCurrent, { label })}
          pdf={currentPdf}
          page={page}
          zoom={zoom}
          markups={currentMarkups}
          fileVersionId={fileVersionId}
          scroller={left}
          onScroll={follow(left, right)}
          pageMissing={
            page > currentPdf.numPages
              ? fill(copy.compareNoPage, { page: format(page), shown: format(currentPdf.numPages) })
              : null
          }
          alt={fill(copy.sheet, { page: format(Math.min(page, currentPdf.numPages)) })}
        />
        {other.status === "ready" && pick ? (
          <ComparePane
            title={sourceName(pick)}
            pdf={other.pdf}
            page={page}
            zoom={zoom}
            markups={[]}
            fileVersionId=""
            scroller={right}
            onScroll={follow(right, left)}
            pageMissing={
              page > other.pdf.numPages
                ? fill(copy.compareNoPage, { page: format(page), shown: format(other.pdf.numPages) })
                : null
            }
            alt={fill(copy.sheet, { page: format(Math.min(page, other.pdf.numPages)) })}
          />
        ) : (
          <section
            className="flex min-h-0 flex-1 items-center justify-center border-b p-4 text-center md:border-s md:border-b-0"
            aria-label={copy.compareWith}
          >
            {other.status === "loading" ? <p role="status">{copy.compareOpening}</p> : null}
            {other.status === "failed" ? (
              <p role="alert" className="text-destructive">
                {copy.compareSourceFailed}
              </p>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
