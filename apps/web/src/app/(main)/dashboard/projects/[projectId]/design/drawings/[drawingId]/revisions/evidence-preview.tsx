"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { readBoundedPrivateFilePreview } from "@/lib/tenders/private-file-preview.mjs";

import { DesignSheetViewer, type SheetSource } from "./design-sheet-viewer";

type Copy = {
  preview: string;
  closePreview: string;
  download: string;
  previewFailed: string;
  previewUnavailable: string;
  previewAccessChanged: string;
  previewLoading: string;
  previewTitle: string;
  previewUnsupported: string;
  previewModel?: string;
  status: string;
};

type PreviewState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "unavailable" }
  | { status: "access-changed" }
  | { status: "unsupported" }
  | { status: "model" }
  | { status: "ready-pdf"; url: string; sheet: SheetSource }
  | { status: "ready-image"; url: string; mediaType: "image/png" | "image/jpeg" | "image/webp"; sheet: SheetSource }
  | { status: "ready-text"; text: string };

const PREVIEW_OPEN_EVENT = "ba:design-revision-evidence-preview-open";

export function DesignRevisionEvidencePreview({
  projectId,
  drawingId,
  revisionId,
  revisionCode,
  revisionStatusLabel,
  locale,
  copy,
  previewGroupId,
  hideStatus,
  autoOpen,
  downloadOnly,
}: {
  projectId: string;
  drawingId: string;
  revisionId: string;
  revisionCode: string;
  revisionStatusLabel: string;
  locale: DashboardLocale;
  copy: Copy;
  previewGroupId?: string;
  /** Set where the status is already shown beside the preview. */
  hideStatus?: boolean;
  /** Open the preview as soon as the page shows (the drawing workspace shows the drawing straight away). */
  autoOpen?: boolean;
  /** A DWG or DXF: the drawing viewer shows it, so only the download is offered here (no "cannot be previewed" box). */
  downloadOnly?: boolean;
}) {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const previewInstanceId = useId();
  const objectUrl = useRef<string | null>(null);
  const requestNumber = useRef(0);
  const pendingRequest = useRef<AbortController | null>(null);

  const close = useCallback(() => {
    requestNumber.current += 1;
    pendingRequest.current?.abort();
    pendingRequest.current = null;
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setPreview(null);
  }, []);

  useEffect(() => {
    function closeWhenAnotherFileOpens(event: Event) {
      const detail = (event as CustomEvent<string | { instanceId: string; groupId: string | null }>).detail;
      const instanceId = typeof detail === "string" ? detail : detail?.instanceId;
      const groupId = typeof detail === "string" ? null : detail?.groupId;
      if (instanceId !== previewInstanceId && !(previewGroupId && groupId === previewGroupId)) close();
    }

    window.addEventListener(PREVIEW_OPEN_EVENT, closeWhenAnotherFileOpens);
    return () => {
      window.removeEventListener(PREVIEW_OPEN_EVENT, closeWhenAnotherFileOpens);
      requestNumber.current += 1;
      pendingRequest.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, [close, previewGroupId, previewInstanceId]);

  async function openPreview() {
    if (preview) {
      close();
      return;
    }
    await loadPreview();
  }

  async function loadPreview() {
    close();
    window.dispatchEvent(
      new CustomEvent(PREVIEW_OPEN_EVENT, {
        detail: { instanceId: previewInstanceId, groupId: previewGroupId ?? null },
      }),
    );
    const currentRequest = requestNumber.current;
    const controller = new AbortController();
    pendingRequest.current = controller;
    setPreview({ status: "loading" });
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/evidence`,
        { cache: "no-store", credentials: "same-origin", signal: controller.signal },
      );
      if (currentRequest !== requestNumber.current) return;
      if (response.status === 503) {
        setPreview({ status: "unavailable" });
        return;
      }
      if ([401, 403, 404].includes(response.status)) {
        setPreview({ status: "access-changed" });
        return;
      }
      if (
        !response.ok ||
        response.headers.get("content-type") !== "application/octet-stream" ||
        response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff"
      ) {
        throw new Error("Design revision evidence preview request failed");
      }

      const result = await readBoundedPrivateFilePreview(response);
      if (currentRequest !== requestNumber.current) return;
      if (result.status === "unsupported") {
        setPreview({ status: "unsupported" });
      } else if (result.format === "pdf") {
        const url = URL.createObjectURL(new Blob([result.bytes], { type: "application/pdf" }));
        objectUrl.current = url;
        setPreview({ status: "ready-pdf", url, sheet: { kind: "pdf", bytes: new Uint8Array(result.bytes) } });
      } else if (result.format === "image") {
        const url = URL.createObjectURL(new Blob([result.bytes], { type: result.mediaType }));
        objectUrl.current = url;
        setPreview({ status: "ready-image", url, mediaType: result.mediaType, sheet: { kind: "image", url } });
      } else if (/^\s*(ISO-10303-21|0\s+SECTION)/.test(result.text)) {
        // IFC, STEP and DXF files are text inside, but their source tells a reader nothing.
        setPreview({ status: "model" });
      } else {
        setPreview({ status: "ready-text", text: result.text });
      }
    } catch {
      if (currentRequest === requestNumber.current) setPreview({ status: "error" });
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once when the page shows; loadPreview reads the latest state.
  useEffect(() => {
    // Load on mount. A fresh load each time, so React's development double mount cannot leave it stuck loading.
    if (autoOpen && !downloadOnly) void loadPreview();
  }, [autoOpen]);

  const previewId = `design-evidence-preview-${previewInstanceId}`;
  const downloadUrl = `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/evidence`;

  return (
    <div className="grid gap-2" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-center gap-2">
        {downloadOnly ? null : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-controls={previewId}
            aria-expanded={preview !== null}
            onClick={() => void openPreview()}
          >
            {preview ? copy.closePreview : copy.preview}
          </Button>
        )}
        <Button asChild size="sm" variant="ghost">
          <a href={downloadUrl}>{copy.download}</a>
        </Button>
      </div>
      {preview && !downloadOnly ? (
        <div id={previewId} className="grid gap-2">
          {hideStatus ? null : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground text-sm">{copy.status}</span>
              <Badge variant="secondary">{revisionStatusLabel}</Badge>
            </div>
          )}
          {preview.status === "loading" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewLoading}
            </p>
          ) : null}
          {preview.status === "error" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewFailed}
            </p>
          ) : null}
          {preview.status === "unavailable" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewUnavailable}
            </p>
          ) : null}
          {preview.status === "access-changed" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewAccessChanged}
            </p>
          ) : null}
          {preview.status === "unsupported" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewUnsupported}
            </p>
          ) : null}
          {preview.status === "model" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewModel ?? copy.previewUnsupported}
            </p>
          ) : null}
          {preview.status === "ready-pdf" ? (
            // The in-app viewer (zoom, move, pages, full screen); the browser's own viewer if this device cannot draw it.
            <DesignSheetViewer
              source={preview.sheet}
              title={copy.previewTitle.replace("{name}", revisionCode)}
              locale={locale}
              fallback={
                <iframe
                  className="h-[min(75vh,900px)] w-full rounded-lg border bg-white"
                  referrerPolicy="no-referrer"
                  src={preview.url}
                  title={copy.previewTitle.replace("{name}", revisionCode)}
                />
              }
            />
          ) : null}
          {preview.status === "ready-text" ? (
            <pre
              className="bg-muted/40 max-h-[min(75vh,900px)] overflow-auto rounded-lg border p-4 text-sm break-words whitespace-pre-wrap"
              dir="auto"
            >
              {preview.text}
            </pre>
          ) : null}
          {preview.status === "ready-image" ? (
            <DesignSheetViewer
              source={preview.sheet}
              title={copy.previewTitle.replace("{name}", revisionCode)}
              locale={locale}
              fallback={
                <div className="max-h-[min(75vh,900px)] overflow-auto rounded-lg border bg-muted/20 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className="mx-auto h-auto max-w-full object-contain"
                    src={preview.url}
                    alt={revisionCode}
                    onError={() => setPreview({ status: "unsupported" })}
                  />
                </div>
              }
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
