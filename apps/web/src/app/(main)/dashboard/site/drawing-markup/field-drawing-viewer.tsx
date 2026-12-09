"use client";

import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";

import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  CopyPlus,
  Eye,
  EyeOff,
  Maximize2,
  Minus,
  PenLine,
  Plus,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { keptDrawingFile } from "@/lib/offline/client";
import type { FieldDrawingMarkup, MarkupShape } from "@/server/auth/field-drawing-markups";

import { markupApi } from "./markup-api";
import { MarkupCompare } from "./markup-compare";
import {
  clampZoom,
  fitsLimits,
  formatMetres,
  measureMetres,
  metresPerPointFromKnownLength,
  metresPerPointFromSheetScale,
  nextPinNumber,
  ownDraft,
  pagePins,
  penShape,
  pictureBox,
  replaceableShared,
  safePixelRatio,
  shapeElements,
  shapeFromDrag,
  toPage,
  visibleMarkups,
  withMarkup,
} from "./markup-geometry.mjs";
import { saveMarkupHandoff } from "./markup-handoff";
import { blobToDataUrl, markedAreaPicture, screenArea } from "./markup-picture";
import { ShapeList } from "./markup-shapes";
import {
  MarkupActionBar,
  type MarkupColor,
  MarkupConfirm,
  MarkupPinCard,
  MarkupScalePanel,
  MarkupTextForm,
  type MarkupTool,
  MarkupToolRow,
  type RaiseOptions,
} from "./markup-toolbar";
import { drawingViewerCopy } from "./viewer-copy";

type PdfDocument = Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]>["promise"]>;
type RenderTask = { cancel: () => void; promise: Promise<void> };
type Point = [number, number];
/** The draft being drawn: a new one (not saved yet) or the caller's own saved draft. */
type Draft = { markupId: string; recordVersion: number; saved: boolean; replacesMarkupId: string | null };
/** The measuring scale for one file page, kept on this phone. */
type Scale = { metresPerPoint: number; denominator: number | null };
const scaleKey = (fileVersionId: string, page: number) => `ba-markup-scale:${fileVersionId}:${page}`;
function readScale(fileVersionId: string, page: number): Scale | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(scaleKey(fileVersionId, page)) ?? "null");
    return value && typeof value.metresPerPoint === "number" && value.metresPerPoint > 0 ? value : null;
  } catch {
    return null;
  }
}
type Confirm = { kind: "share" } | { kind: "discard" } | { kind: "leave"; then: "finish" | "close" };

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
  const [notice, setNotice] = useState<string | null>(null);

  // Marking up (phase 3): one draft at a time, on the page shown.
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<MarkupTool>("pen");
  const [color, setColor] = useState<MarkupColor>("red");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [shapes, setShapes] = useState<MarkupShape[]>([]);
  const [history, setHistory] = useState<MarkupShape[][]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [textAt, setTextAt] = useState<Point | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [scale, setScale] = useState<Scale | null>(null);
  const [scalePanel, setScalePanel] = useState<{ calibrating: boolean; line: [Point, Point] | null } | null>(null);
  const [stroke, setStroke] = useState<{ tool: MarkupTool; points: Point[] } | null>(null);
  const strokePointer = useRef<number | null>(null);
  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  const escapeAction = useRef<() => void>(() => undefined);
  // Phase 5: a tapped pin, and what the caller may start from it (asked once per opening).
  const [pinCard, setPinCard] = useState<{ markup: FieldDrawingMarkup; shape: MarkupShape } | null>(null);
  const [raiseOptions, setRaiseOptions] = useState<RaiseOptions | null>(null);
  const [raising, setRaising] = useState(false);
  // Phase 6: side-by-side compare with an earlier submission or the design drawing.
  const [comparing, setComparing] = useState(false);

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
    setPageSize({ width: natural.width, height: natural.height });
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
      if (event.key === "Escape") escapeAction.current();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      document.documentElement.style.overflow = rootOverflow;
    };
  }, []);

  // Leaving the page with unsaved marks asks first.
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [dirty]);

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

  // The measuring scale saved on this phone for this exact file and page.
  useEffect(() => {
    setScale(readScale(fileVersionId, page));
    setPinCard(null);
  }, [fileVersionId, page]);

  // --- Marking up -------------------------------------------------------------------------------------------------
  const startEditing = (replacing: FieldDrawingMarkup | null) => {
    if (!markups) return;
    setPinCard(null);
    const existing = replacing ? null : ownDraft(markups, fileVersionId, page);
    if (existing) {
      setDraft({
        markupId: existing.markupId,
        recordVersion: existing.recordVersion,
        saved: true,
        replacesMarkupId: existing.replacesMarkupId,
      });
      setShapes(existing.shapes);
    } else {
      setDraft({
        markupId: crypto.randomUUID(),
        recordVersion: 0,
        saved: false,
        replacesMarkupId: replacing?.markupId ?? null,
      });
      setShapes(replacing ? replacing.shapes : []);
    }
    setHistory([]);
    setDirty(Boolean(replacing));
    setMessage(null);
    setNotice(null);
    setConfirm(null);
    setTool("pen");
    setShowMarks(true);
    setEditing(true);
  };
  const endEditing = () => {
    setEditing(false);
    setDraft(null);
    setShapes([]);
    setHistory([]);
    setDirty(false);
    setConfirm(null);
    setTextAt(null);
    setStroke(null);
    setMessage(null);
    setScalePanel(null);
  };
  const requestLeave = (then: "finish" | "close") => {
    if (editing && dirty) setConfirm({ kind: "leave", then });
    else if (then === "close") onClose();
    else endEditing();
  };
  escapeAction.current = () => {
    if (comparing) setComparing(false);
    else if (pinCard) {
      if (!raising) setPinCard(null);
    } else if (scalePanel) setScalePanel(null);
    else if (textAt) setTextAt(null);
    else if (confirm) setConfirm(null);
    else requestLeave("close");
  };
  const addShape = (shape: MarkupShape | null) => {
    if (!shape) return;
    if (!fitsLimits(shapes, shape.points.length)) {
      setMessage({ text: copy.tooMany, error: true });
      return;
    }
    setHistory([...history, shapes]);
    setShapes([...shapes, shape]);
    setDirty(true);
    setMessage(null);
  };
  const undo = () => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(history.slice(0, -1));
    setShapes(previous);
    setDirty(true);
  };
  const failure = (reason: "offline" | "conflict" | "invalid" | "denied" | "failed") =>
    setMessage({ text: copy[reason === "failed" ? "saveFailed" : reason], error: true });
  const save = async (): Promise<Draft | null> => {
    if (!draft) return null;
    setBusy(true);
    const result = draft.saved
      ? await markupApi.update(contractId, shopDrawingId, draft.markupId, draft.recordVersion, shapes)
      : await markupApi.create(contractId, shopDrawingId, {
          markupId: draft.markupId,
          fileVersionId,
          page,
          shapes,
          replacesMarkupId: draft.replacesMarkupId,
        });
    setBusy(false);
    if (!result.ok || !result.markup) {
      failure(result.ok ? "failed" : result.reason);
      return null;
    }
    const markup = result.markup;
    setMarkups((current) => withMarkup(current ?? [], markup));
    const next = { ...draft, recordVersion: markup.recordVersion, saved: true };
    setDraft(next);
    setDirty(false);
    setMessage({ text: copy.saved, error: false });
    return next;
  };
  const share = async () => {
    const current = draft && (!draft.saved || dirty) ? await save() : draft;
    if (!current) return;
    setBusy(true);
    const result = await markupApi.share(contractId, shopDrawingId, current.markupId, current.recordVersion);
    setBusy(false);
    if (!result.ok || !result.markup) {
      setConfirm(null);
      failure(result.ok ? "failed" : result.reason);
      return;
    }
    const markup = result.markup;
    setMarkups((existing) => withMarkup(existing ?? [], markup));
    endEditing();
    setNotice(copy.sharedDone);
  };
  const discard = async () => {
    if (!draft) return;
    if (draft.saved) {
      setBusy(true);
      const result = await markupApi.discard(contractId, shopDrawingId, draft.markupId, draft.recordVersion);
      setBusy(false);
      if (!result.ok) {
        setConfirm(null);
        failure(result.reason);
        return;
      }
      const gone = draft.markupId;
      setMarkups((existing) => (existing ?? []).filter((markup) => markup.markupId !== gone));
    }
    endEditing();
    setNotice(copy.discarded);
  };

  // One finger draws with the chosen tool; a second finger cancels the stroke and zooms instead.
  const pagePoint = (event: ReactPointerEvent): Point | null => {
    const rect = sheet.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    return toPage([event.clientX - rect.left, event.clientY - rect.top], rect.width, rect.height) as Point;
  };
  const cancelStroke = () => {
    strokePointer.current = null;
    tap.current = null;
    setStroke(null);
  };
  const onDrawStart = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (busy || confirm || textAt || tool === "move" || (scalePanel && !scalePanel.calibrating)) return;
    if (tool === "measure" && (!scale || !pageSize) && !scalePanel?.calibrating) {
      setScalePanel({ calibrating: false, line: null });
      return;
    }
    if (pointers.current.size > 0) {
      cancelStroke();
      return;
    }
    const point = pagePoint(event);
    if (!point) return;
    if (tool === "pin" || tool === "text") {
      tap.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture only keeps the stroke when a finger slides off the sheet; drawing works without it.
    }
    strokePointer.current = event.pointerId;
    setStroke({ tool, points: [point] });
  };
  const onDrawMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pointers.current.size > 1) {
      if (strokePointer.current !== null || tap.current) cancelStroke();
      return;
    }
    if (strokePointer.current !== event.pointerId || !stroke) return;
    const point = pagePoint(event);
    if (!point) return;
    setStroke({
      tool: stroke.tool,
      points: stroke.tool === "pen" ? [...stroke.points, point] : [stroke.points[0], point],
    });
  };
  const onDrawEnd = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = pagePoint(event);
    if (tap.current?.id === event.pointerId) {
      const moved = Math.hypot(event.clientX - tap.current.x, event.clientY - tap.current.y) > 10;
      tap.current = null;
      if (!moved && point) {
        if (tool === "pin")
          addShape({
            type: "pin",
            points: [point],
            number: nextPinNumber(markups ?? [], fileVersionId, page, shapes),
            color,
          });
        else setTextAt(point);
      }
      return;
    }
    if (strokePointer.current !== event.pointerId || !stroke) return;
    const points = point && stroke.tool !== "pen" ? [stroke.points[0], point] : stroke.points;
    strokePointer.current = null;
    setStroke(null);
    const [from, to] = [points[0], points[points.length - 1]];
    if (stroke.tool === "measure") {
      if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.008) return;
      if (scalePanel?.calibrating) setScalePanel({ calibrating: true, line: [from, to] });
      else if (scale && pageSize)
        addShape({
          type: "measure",
          points: [from, to],
          color,
          width: 2,
          text: formatMetres(measureMetres(from, to, pageSize.width, pageSize.height, scale.metresPerPoint)),
        });
      return;
    }
    if (stroke.tool === "pen") addShape(penShape(points, color));
    else if (stroke.tool === "arrow" || stroke.tool === "rect" || stroke.tool === "cloud")
      addShape(shapeFromDrag(stroke.tool, points[0], points[points.length - 1], color));
  };
  const liveLength = (from: Point, to: Point) =>
    !scalePanel?.calibrating && scale && pageSize
      ? formatMetres(measureMetres(from, to, pageSize.width, pageSize.height, scale.metresPerPoint))
      : undefined;
  let strokeShape: MarkupShape | null = null;
  if (stroke && stroke.points.length >= 2) {
    if (stroke.tool === "pen") strokeShape = { type: "pen", points: stroke.points, color, width: 3 };
    else if (stroke.tool === "measure")
      strokeShape = {
        type: "measure",
        points: stroke.points,
        color,
        width: 2,
        text: liveLength(stroke.points[0], stroke.points[1]),
      };
    else strokeShape = { type: stroke.tool as "arrow" | "rect" | "cloud", points: stroke.points, color, width: 3 };
  }
  const calibrationShape: MarkupShape | null = scalePanel?.line
    ? { type: "line", points: scalePanel.line, color: "black", width: 2 }
    : null;
  const applyScale = (next: Scale) => {
    setScale(next);
    try {
      window.localStorage.setItem(scaleKey(fileVersionId, page), JSON.stringify(next));
    } catch {
      // Private browsing: the scale lasts for this visit only.
    }
    setScalePanel(null);
    setTool("measure");
  };
  const scaleLabel = scale
    ? fill(copy.scaleIs, {
        scale: scale.denominator ? `${format(1)}:${format(scale.denominator)}` : copy.scaleFromKnown,
      })
    : null;

  // --- Pin → NCR / RFI (phase 5) ------------------------------------------------------------------------------
  const loadRaiseOptions = async () => {
    if (raiseOptions && raiseOptions.status !== "failed") return;
    setRaiseOptions({ status: "loading" });
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/raise-options`,
        { cache: "no-store", credentials: "same-origin" },
      );
      const body = response.ok ? await response.json().catch(() => null) : null;
      const options = body?.options;
      if (options && typeof options.ncr === "boolean" && typeof options.rfi === "boolean") {
        setRaiseOptions({
          status: "ready",
          ncr: options.ncr,
          rfi: options.rfi,
          discipline: typeof options.discipline === "string" ? options.discipline : "",
        });
      } else if (response.status === 401 || response.status === 403 || response.status === 404) {
        setRaiseOptions({ status: "ready", ncr: false, rfi: false, discipline: "" });
      } else setRaiseOptions({ status: "failed" });
    } catch {
      setRaiseOptions({ status: "failed" });
    }
  };
  const openPin = (markup: FieldDrawingMarkup, shape: MarkupShape) => {
    setPinCard({ markup, shape });
    if (markup.state === "shared") void loadRaiseOptions();
  };
  // The marked area drawn again from the file at up to 1200 px, sharp whatever the phone's zoom.
  const sharpArea = async (box: { x: number; y: number; width: number; height: number }) => {
    if (documentState.status !== "ready" || !size) return null;
    try {
      const pdfPage = await documentState.pdf.getPage(page);
      const natural = pdfPage.getViewport({ scale: 1 });
      const k = Math.min(16, 1200 / Math.max(box.width, box.height));
      const viewport = pdfPage.getViewport({ scale: (size.width / natural.width) * k });
      const area = document.createElement("canvas");
      area.width = Math.max(1, Math.round(box.width * k));
      area.height = Math.max(1, Math.round(box.height * k));
      const task = pdfPage.render({
        canvas: area,
        viewport,
        transform: [1, 0, 0, 1, -box.x * k, -box.y * k],
      }) as unknown as RenderTask;
      await task.promise;
      return area;
    } catch {
      return null;
    }
  };
  const raise = async (kind: "ncr" | "rfi") => {
    if (!pinCard || !size || !canvas.current || raiseOptions?.status !== "ready") return;
    setRaising(true);
    const { markup, shape } = pinCard;
    const pin = shape.points[0] as Point;
    const box = pictureBox(markup.shapes, pin, size.width, size.height);
    const area = (await sharpArea(box)) ?? screenArea(canvas.current, size, box);
    const blob = area ? await markedAreaPicture(area, size, box, markup.shapes) : null;
    const picture = blob ? await blobToDataUrl(blob) : null;
    saveMarkupHandoff({
      kind,
      contractId,
      shopDrawingId,
      fileVersionId,
      markupId: markup.markupId,
      drawingLabel: label,
      page,
      pinNumber: shape.number ?? 1,
      pinText: shape.text ?? null,
      discipline: raiseOptions.discipline,
      picture,
      createdAt: Date.now(),
    });
    const target = new URL("/dashboard/site", window.location.origin);
    const projectId = new URLSearchParams(window.location.search).get("projectId");
    if (projectId) target.searchParams.set("projectId", projectId);
    target.searchParams.set("contractId", contractId);
    target.searchParams.set("section", kind === "ncr" ? "review" : "submit");
    target.hash = kind === "ncr" ? "site-ncr-workflow" : "site-rfi-form";
    if (target.pathname + target.search === window.location.pathname + window.location.search) {
      window.location.hash = target.hash;
      window.location.reload();
    } else window.location.assign(target.toString());
  };

  const pages = documentState.status === "ready" ? documentState.pdf.numPages : 0;
  const hidden = new Set([draft?.markupId, draft?.replacesMarkupId].filter(Boolean));
  const pageMarkups = markups
    ? visibleMarkups(markups, fileVersionId, page).filter((markup) => !editing || !hidden.has(markup.markupId))
    : [];
  const replaceable = markups && !editing ? replaceableShared(markups, fileVersionId, page) : null;
  const canMarkUp = documentState.status === "ready" && markups !== null && !editing;
  const allMarkups = markups
    ? markups.filter((markup) => markup.fileVersionId === fileVersionId && !markup.replacedByMarkupId)
    : [];
  const sharedCount = allMarkups.filter((markup) => markup.state === "shared").length;
  const draftCount = allMarkups.length - sharedCount;

  return (
    <div
      className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Button
          ref={closeButton}
          type="button"
          size="icon"
          variant="ghost"
          onClick={() => requestLeave("close")}
          aria-label={copy.close}
        >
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
              disabled={page <= 1 || editing}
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
              disabled={page >= pages || editing}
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
            disabled={editing}
            onClick={() => setShowMarks(!showMarks)}
            aria-pressed={showMarks}
            aria-label={showMarks ? copy.hideMarks : copy.showMarks}
          >
            {showMarks ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={editing || documentState.status !== "ready"}
            onClick={() => setComparing(true)}
          >
            <Columns2 aria-hidden="true" />
            {copy.compare}
          </Button>
        </div>
      </div>
      {editing ? (
        <MarkupToolRow
          copy={copy}
          tool={tool}
          color={color}
          onTool={(next) => {
            setTool(next);
            setTextAt(null);
            if (next === "measure" && !scale) setScalePanel({ calibrating: false, line: null });
            else if (next !== "measure") setScalePanel(null);
          }}
          onColor={setColor}
        />
      ) : null}
      {editing && tool === "measure" && !scalePanel ? (
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-1 text-xs">
          {scaleLabel ? <span className="font-medium">{scaleLabel}</span> : null}
          <span className="text-muted-foreground">{copy.measureHint}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ms-auto"
            onClick={() => setScalePanel({ calibrating: false, line: null })}
          >
            {copy.setScale}
          </Button>
        </div>
      ) : null}
      <div
        className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1 text-xs"
        role="status"
      >
        {editing ? (
          <span>
            {draft?.replacesMarkupId ? copy.editingReplacement : fill(copy.editingDraft, { page: format(page) })}
          </span>
        ) : null}
        {notice && !editing ? <span className="text-foreground">{notice}</span> : null}
        {canMarkUp ? (
          <span className="flex gap-2">
            <Button type="button" size="sm" onClick={() => startEditing(null)}>
              <PenLine aria-hidden="true" />
              {copy.markUp}
            </Button>
            {replaceable && !ownDraft(markups ?? [], fileVersionId, page) ? (
              <Button type="button" size="sm" variant="outline" onClick={() => startEditing(replaceable)}>
                <CopyPlus aria-hidden="true" />
                {copy.newVersion}
              </Button>
            ) : null}
          </span>
        ) : null}
        {documentState.status === "ready" && documentState.fromPhone ? <span>{copy.fromPhone}</span> : null}
        {markups ? (
          <span>{fill(copy.marksCount, { shared: format(sharedCount), drafts: format(draftCount) })}</span>
        ) : null}
        {marksFailed ? <span>{copy.marksUnavailable}</span> : null}
        {editing ? null : <span className="hidden sm:inline">{copy.hint}</span>}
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
                className="pointer-events-none absolute inset-0 overflow-visible"
                width={size.width}
                height={size.height}
                viewBox={`0 0 ${size.width} ${size.height}`}
                aria-hidden="true"
              >
                {pageMarkups.map((markup) => (
                  <g key={markup.markupId} opacity={markup.state === "shared" ? 1 : 0.75} data-state={markup.state}>
                    <ShapeList shapes={markup.shapes} width={size.width} height={size.height} />
                  </g>
                ))}
              </svg>
            ) : null}
            {size && showMarks && !editing
              ? pagePins(pageMarkups).map(({ markup, shape }) => (
                  <button
                    key={`${markup.markupId}-${shape.number}`}
                    type="button"
                    data-testid="markup-pin"
                    aria-label={fill(copy.pinButton, { pin: format(shape.number ?? 1) })}
                    className="focus-visible:ring-ring absolute size-11 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2"
                    style={{ left: shape.points[0][0] * size.width, top: shape.points[0][1] * size.height }}
                    onClick={() => openPin(markup, shape)}
                  />
                ))
              : null}
            {size && editing ? (
              <svg
                className="absolute inset-0 overflow-visible"
                width={size.width}
                height={size.height}
                viewBox={`0 0 ${size.width} ${size.height}`}
                aria-hidden="true"
                data-testid="markup-canvas"
                style={{
                  touchAction: tool === "move" ? "pan-x pan-y" : "none",
                  pointerEvents: tool === "move" ? "none" : "auto",
                  cursor: tool === "move" ? "grab" : "crosshair",
                }}
                onPointerDown={onDrawStart}
                onPointerMove={onDrawMove}
                onPointerUp={onDrawEnd}
                onPointerCancel={cancelStroke}
              >
                <ShapeList
                  shapes={[
                    ...shapes,
                    ...(strokeShape ? [strokeShape] : []),
                    ...(calibrationShape ? [calibrationShape] : []),
                  ]}
                  width={size.width}
                  height={size.height}
                />
              </svg>
            ) : null}
          </div>
        </div>
      </div>
      {comparing && documentState.status === "ready" ? (
        <MarkupCompare
          locale={locale}
          contractId={contractId}
          shopDrawingId={shopDrawingId}
          fileVersionId={fileVersionId}
          label={label}
          currentPdf={documentState.pdf}
          currentMarkups={markups ?? []}
          initialPage={page}
          onClose={() => setComparing(false)}
        />
      ) : null}
      {pinCard && !editing ? (
        <MarkupPinCard
          copy={copy}
          pinLabel={fill(copy.pinTitle, { pin: format(pinCard.shape.number ?? 1) })}
          text={pinCard.shape.text ?? null}
          shared={pinCard.markup.state === "shared"}
          options={raiseOptions ?? { status: "loading" }}
          busy={raising}
          onRaise={(kind) => void raise(kind)}
          onClose={() => setPinCard(null)}
        />
      ) : confirm?.kind === "share" ? (
        <MarkupConfirm
          title={copy.shareTitle}
          body={copy.shareBody}
          confirmLabel={copy.shareConfirm}
          cancelLabel={copy.cancel}
          busy={busy}
          onConfirm={() => void share()}
          onCancel={() => setConfirm(null)}
        />
      ) : confirm?.kind === "discard" ? (
        <MarkupConfirm
          title={copy.discardTitle}
          body={copy.discardBody}
          confirmLabel={copy.discardConfirm}
          cancelLabel={copy.cancel}
          destructive
          busy={busy}
          onConfirm={() => void discard()}
          onCancel={() => setConfirm(null)}
        />
      ) : confirm?.kind === "leave" ? (
        <MarkupConfirm
          title={copy.leaveTitle}
          body={copy.leaveBody}
          confirmLabel={copy.leave}
          cancelLabel={copy.cancel}
          destructive
          busy={busy}
          onConfirm={() => {
            const then = confirm.then;
            endEditing();
            if (then === "close") onClose();
          }}
          onCancel={() => setConfirm(null)}
        />
      ) : scalePanel ? (
        <MarkupScalePanel
          copy={copy}
          formatNumber={format}
          calibrating={scalePanel.calibrating}
          knownLineDrawn={Boolean(scalePanel.line)}
          onSheetScale={(denominator) => {
            const metresPerPoint = metresPerPointFromSheetScale(denominator);
            if (metresPerPoint) applyScale({ metresPerPoint, denominator });
          }}
          onStartKnown={() => {
            setTool("measure");
            setScalePanel({ calibrating: true, line: null });
          }}
          onKnownLength={(metres) => {
            const line = scalePanel.line;
            const metresPerPoint =
              line && pageSize
                ? metresPerPointFromKnownLength(line[0], line[1], pageSize.width, pageSize.height, metres)
                : null;
            if (metresPerPoint) applyScale({ metresPerPoint, denominator: null });
          }}
          onCancel={() => setScalePanel(null)}
        />
      ) : textAt ? (
        <MarkupTextForm
          copy={copy}
          onAdd={(text) => {
            addShape({ type: "text", points: [textAt], text, color });
            setTextAt(null);
          }}
          onCancel={() => setTextAt(null)}
        />
      ) : editing ? (
        <MarkupActionBar
          copy={copy}
          busy={busy}
          dirty={dirty}
          hasShapes={shapes.length > 0}
          canUndo={history.length > 0}
          onUndo={undo}
          saved={Boolean(draft?.saved)}
          message={message}
          onSave={() => void save()}
          onShare={() => setConfirm({ kind: "share" })}
          onDiscard={() => setConfirm({ kind: "discard" })}
          onFinish={() => requestLeave("finish")}
        />
      ) : null}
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
