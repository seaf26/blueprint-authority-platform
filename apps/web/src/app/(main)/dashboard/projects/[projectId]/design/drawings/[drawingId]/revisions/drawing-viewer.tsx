"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

// Spec 300: opens one exact CAD revision in the Autodesk viewer. The browser only ever sends the
// project/drawing/revision route tuple to our same-origin route; the Autodesk token it gets back is
// short-lived, read-only and kept in memory only. Phase 2 draws site-attention note pins over the drawing
// and lets the parent capture a clicked point for a new note.

type Copy = {
  open: string;
  close: string;
  loading: string;
  preparing: string;
  preparingSlow: string;
  failed: string;
  retry: string;
  notConfigured: string;
  unsupported: string;
  unavailable: string;
  accessChanged: string;
  loadFailed: string;
  title: string;
  placeHint: string;
  placeFailed: string;
};

export type ViewerPin = {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  withdrawn?: boolean;
  /** "comment": a reviewer's pinned comment (square, labelled C1, C2...); otherwise a site note (round, numbered). */
  kind?: "note" | "comment";
  tone?: "major" | "minor";
};

function pinClass(pin: ViewerPin): string {
  if (pin.withdrawn) return "rounded-full bg-muted text-muted-foreground line-through";
  if (pin.kind !== "comment") return "rounded-full bg-destructive text-white";
  return pin.tone === "major"
    ? "rounded-md bg-destructive px-1 text-white"
    : "rounded-md bg-neutral-900 px-1 text-white";
}
type Point = { x: number; y: number; z: number };

type ViewerPayload = { documentUrn: string; accessToken: string; expiresIn: number; region: "US" | "EMEA" };

type ViewerState =
  | { status: "loading" }
  | { status: "preparing" }
  | { status: "slow" }
  | { status: "failed" }
  | { status: "not-configured" }
  | { status: "unsupported" }
  | { status: "unavailable" }
  | { status: "access-changed" }
  | { status: "load-failed" }
  | { status: "ready"; viewer: ViewerPayload };

type GuiViewer = {
  start(): number | undefined;
  loadDocumentNode(document: unknown, node: unknown): Promise<unknown>;
  finish(): void;
  worldToClient(point: unknown): { x: number; y: number };
  clientToWorld(x: number, y: number, ignoreTransparent?: boolean): { point: Point } | null;
  addEventListener(type: string, callback: () => void): void;
  removeEventListener(type: string, callback: () => void): void;
};

type AutodeskRuntime = {
  Viewing: {
    Initializer(options: Record<string, unknown>, onReady: () => void): void;
    Document: { load(urn: string, onSuccess: (document: ViewerDocument) => void, onError: () => void): void };
    GuiViewer3D: new (container: HTMLElement) => GuiViewer;
    CAMERA_CHANGE_EVENT: string;
    VIEWER_RESIZE_EVENT: string;
    GEOMETRY_LOADED_EVENT: string;
  };
};

type ViewerDocument = { getRoot(): { getDefaultGeometry(): unknown } };

declare global {
  interface Window {
    Autodesk?: AutodeskRuntime;
    THREE?: { Vector3: new (x: number, y: number, z: number) => unknown };
  }
}

const VIEWER_BASE = "https://developer.api.autodesk.com/modelderivative/v2/viewers/7.*";
const POLL_MS = 5000;
const MAX_POLLS = 48;

// The viewer initialises once per page, so its token callback reads from this shared store.
const tokenStore: { accessToken: string; expiresIn: number } = { accessToken: "", expiresIn: 0 };
let runtimePromise: Promise<AutodeskRuntime> | null = null;

function loadViewerRuntime(): Promise<AutodeskRuntime> {
  if (window.Autodesk?.Viewing) return Promise.resolve(window.Autodesk);
  runtimePromise ??= new Promise<AutodeskRuntime>((resolve, reject) => {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = `${VIEWER_BASE}/style.min.css`;
    document.head.appendChild(style);

    const script = document.createElement("script");
    script.src = `${VIEWER_BASE}/viewer3D.min.js`;
    script.async = true;
    script.onload = () => (window.Autodesk?.Viewing ? resolve(window.Autodesk) : reject(new Error("viewer missing")));
    script.onerror = () => {
      runtimePromise = null;
      reject(new Error("viewer script failed"));
    };
    document.head.appendChild(script);
  });
  return runtimePromise;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export function DesignRevisionDrawingViewer({
  projectId,
  drawingId,
  revisionId,
  revisionCode,
  locale,
  copy,
  pins = [],
  pendingPin = null,
  placing = false,
  selectedPinId = null,
  onPlace,
  onPinSelect,
  onReadyChange,
  viewerUrl,
  hideToggle = false,
}: {
  projectId: string;
  drawingId: string;
  revisionId: string;
  revisionCode: string;
  locale: DashboardLocale;
  copy: Copy;
  pins?: ViewerPin[];
  pendingPin?: Point | null;
  placing?: boolean;
  selectedPinId?: string | null;
  onPlace?: (point: Point) => void;
  onPinSelect?: (id: string) => void;
  onReadyChange?: (ready: boolean) => void;
  /** Set where the drawing is reached another way than the design pages (an issued tender drawing). */
  viewerUrl?: string;
  /** Where an outer preview already has its own open/close button. */
  hideToggle?: boolean;
}) {
  const [state, setState] = useState<ViewerState | null>(null);
  const [placeError, setPlaceError] = useState(false);
  const [positions, setPositions] = useState<Record<string, { left: number; top: number }>>({});
  const panelId = `design-drawing-viewer-${useId()}`;
  const container = useRef<HTMLElement | null>(null);
  const guiViewer = useRef<GuiViewer | null>(null);
  const requestNumber = useRef(0);
  const pendingRequest = useRef<AbortController | null>(null);
  const animationFrame = useRef<number | null>(null);
  const markers = useRef<{ pins: ViewerPin[]; pendingPin: Point | null }>({ pins, pendingPin });
  markers.current = { pins, pendingPin };

  const stop = useCallback(() => {
    requestNumber.current += 1;
    pendingRequest.current?.abort();
    pendingRequest.current = null;
  }, []);

  const close = useCallback(() => {
    stop();
    setState(null);
  }, [stop]);

  useEffect(() => stop, [stop]);

  const ready = state?.status === "ready";
  useEffect(() => {
    onReadyChange?.(ready);
  }, [onReadyChange, ready]);

  const reproject = useCallback(() => {
    const viewer = guiViewer.current;
    const three = window.THREE;
    if (!viewer || !three) return;
    const next: Record<string, { left: number; top: number }> = {};
    for (const pin of markers.current.pins) {
      const client = viewer.worldToClient(new three.Vector3(pin.x, pin.y, pin.z));
      next[pin.id] = { left: client.x, top: client.y };
    }
    const pending = markers.current.pendingPin;
    if (pending) {
      const client = viewer.worldToClient(new three.Vector3(pending.x, pending.y, pending.z));
      next.__pending = { left: client.x, top: client.y };
    }
    setPositions(next);
  }, []);

  const scheduleReproject = useCallback(() => {
    if (animationFrame.current !== null) return;
    animationFrame.current = requestAnimationFrame(() => {
      animationFrame.current = null;
      reproject();
    });
  }, [reproject]);

  // Pins are recomputed whenever the notes or the pending pin change, and on every camera move.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pins/pendingPin are read through a ref by reproject.
  useEffect(() => {
    scheduleReproject();
  }, [pins, pendingPin, scheduleReproject]);

  const load = useCallback(
    async (retry: boolean) => {
      stop();
      const run = requestNumber.current;
      const controller = new AbortController();
      pendingRequest.current = controller;
      setState({ status: "loading" });

      const url =
        viewerUrl ??
        `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/viewer`;
      try {
        for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
          const response = await fetch(attempt === 0 && retry ? `${url}?retry=1` : url, {
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
          });
          if (run !== requestNumber.current) return;
          if ([401, 403, 404].includes(response.status)) {
            setState({ status: "access-changed" });
            return;
          }
          if (!response.ok) {
            setState({ status: "unavailable" });
            return;
          }

          const body = (await response.json()) as { status?: string; viewer?: ViewerPayload };
          if (run !== requestNumber.current) return;
          if (body.status === "ready" && body.viewer) {
            tokenStore.accessToken = body.viewer.accessToken;
            tokenStore.expiresIn = body.viewer.expiresIn;
            setState({ status: "ready", viewer: body.viewer });
            return;
          }
          if (body.status === "preparing") {
            setState({ status: "preparing" });
            await wait(POLL_MS, controller.signal);
            if (run !== requestNumber.current) return;
            continue;
          }
          if (body.status === "failed" || body.status === "not-configured" || body.status === "unsupported") {
            setState({ status: body.status });
            return;
          }
          setState({ status: "unavailable" });
          return;
        }
        setState({ status: "slow" });
      } catch {
        if (run === requestNumber.current) setState({ status: "unavailable" });
      } finally {
        if (pendingRequest.current === controller) pendingRequest.current = null;
      }
    },
    [drawingId, projectId, revisionId, stop, viewerUrl],
  );

  // UX plan step 4 (owner request 11 Dec 2026, "show, don't hide"): the viewer opens by itself the first time it
  // scrolls into view, so pinning a comment needs no "Open" click. Closing it keeps it closed.
  const root = useRef<HTMLDivElement | null>(null);
  const autoOpened = useRef(false);
  useEffect(() => {
    const element = root.current;
    if (!element || autoOpened.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (autoOpened.current || !entries.some((entry) => entry.isIntersecting)) return;
      autoOpened.current = true;
      observer.disconnect();
      void load(false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [load]);

  const viewerPayload = state?.status === "ready" ? state.viewer : null;
  useEffect(() => {
    if (!viewerPayload || !container.current) return;
    const mount = container.current;
    let cancelled = false;
    let viewer: GuiViewer | null = null;
    let detach: (() => void) | null = null;

    loadViewerRuntime()
      .then((autodesk) => {
        if (cancelled) return;
        autodesk.Viewing.Initializer(
          {
            env: "AutodeskProduction2",
            api: viewerPayload.region === "EMEA" ? "streamingV2_EU" : "streamingV2",
            getAccessToken: (onToken: (token: string, expiresIn: number) => void) =>
              onToken(tokenStore.accessToken, tokenStore.expiresIn),
          },
          () => {
            if (cancelled) return;
            const gui = new autodesk.Viewing.GuiViewer3D(mount);
            gui.start();
            viewer = gui;
            guiViewer.current = gui;
            const events = [
              autodesk.Viewing.CAMERA_CHANGE_EVENT,
              autodesk.Viewing.VIEWER_RESIZE_EVENT,
              autodesk.Viewing.GEOMETRY_LOADED_EVENT,
            ];
            for (const event of events) gui.addEventListener(event, scheduleReproject);
            detach = () => {
              for (const event of events) gui.removeEventListener(event, scheduleReproject);
            };
            autodesk.Viewing.Document.load(
              `urn:${viewerPayload.documentUrn}`,
              (document) => {
                if (cancelled) return;
                void gui.loadDocumentNode(document, document.getRoot().getDefaultGeometry());
              },
              () => {
                if (!cancelled) setState({ status: "load-failed" });
              },
            );
          },
        );
      })
      .catch(() => {
        if (!cancelled) setState({ status: "load-failed" });
      });

    return () => {
      cancelled = true;
      detach?.();
      viewer?.finish();
      guiViewer.current = null;
      setPositions({});
    };
  }, [viewerPayload, scheduleReproject]);

  useEffect(
    () => () => {
      if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
      // Clear the handle too: a cancelled frame left here would make scheduleReproject skip every later redraw
      // (React's development double-mount runs this cleanup and then reuses the same refs).
      animationFrame.current = null;
    },
    [],
  );

  function capturePoint(event: React.MouseEvent<HTMLButtonElement>) {
    const viewer = guiViewer.current;
    if (!viewer || !container.current) return;
    const rect = container.current.getBoundingClientRect();
    const hit = viewer.clientToWorld(event.clientX - rect.left, event.clientY - rect.top, true);
    if (!hit) {
      setPlaceError(true);
      return;
    }
    setPlaceError(false);
    onPlace?.({ x: hit.point.x, y: hit.point.y, z: hit.point.z });
  }

  const messageFor = (current: ViewerState): string | null => {
    switch (current.status) {
      case "loading":
        return copy.loading;
      case "preparing":
        return copy.preparing;
      case "slow":
        return copy.preparingSlow;
      case "failed":
        return copy.failed;
      case "not-configured":
        return copy.notConfigured;
      case "unsupported":
        return copy.unsupported;
      case "unavailable":
        return copy.unavailable;
      case "access-changed":
        return copy.accessChanged;
      case "load-failed":
        return copy.loadFailed;
      default:
        return null;
    }
  };

  return (
    <div ref={root} className="grid gap-2" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <div
        className={`flex flex-wrap items-center gap-2 ${hideToggle && state?.status !== "failed" && state?.status !== "slow" ? "hidden" : ""}`}
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={hideToggle ? "hidden" : undefined}
          aria-controls={panelId}
          aria-expanded={state !== null}
          onClick={() => {
            autoOpened.current = true;
            if (state) close();
            else void load(false);
          }}
        >
          {state ? copy.close : copy.open}
        </Button>
        {state?.status === "failed" || state?.status === "slow" ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => void load(true)}>
            {copy.retry}
          </Button>
        ) : null}
      </div>
      {state ? (
        <div id={panelId} className="grid gap-2">
          {state.status === "ready" ? (
            <div className="relative h-[min(75vh,900px)] w-full overflow-hidden rounded-lg border bg-white" dir="ltr">
              <section
                ref={container}
                aria-label={copy.title.replace("{name}", revisionCode)}
                className="absolute inset-0"
              />
              {/* Autodesk's stylesheet puts its viewer at z-index 1; pins and the pin-capture layer must sit above it. */}
              <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
                {pins.map((pin) => {
                  const position = positions[pin.id];
                  if (!position) return null;
                  const selected = pin.id === selectedPinId;
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      aria-label={pin.label}
                      aria-pressed={selected}
                      onClick={() => onPinSelect?.(pin.id)}
                      className={`pointer-events-auto absolute flex h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center border-2 border-white text-xs font-semibold shadow ${pinClass(pin)} ${selected ? "ring-primary ring-2 ring-offset-1" : ""}`}
                      style={{ left: position.left, top: position.top }}
                    >
                      {pin.label}
                    </button>
                  );
                })}
                {pendingPin && positions.__pending ? (
                  <span
                    aria-hidden="true"
                    className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-neutral-900 bg-white/70 shadow"
                    style={{ left: positions.__pending.left, top: positions.__pending.top }}
                  />
                ) : null}
              </div>
              {placing ? (
                <button
                  type="button"
                  aria-label={copy.placeHint}
                  onClick={capturePoint}
                  className="absolute inset-0 z-20 cursor-crosshair bg-primary/5 outline-2 -outline-offset-2 outline-primary"
                />
              ) : null}
            </div>
          ) : (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {messageFor(state)}
            </p>
          )}
          {state.status === "ready" && placing ? (
            <p role="status" className="text-muted-foreground text-sm">
              {placeError ? copy.placeFailed : copy.placeHint}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
