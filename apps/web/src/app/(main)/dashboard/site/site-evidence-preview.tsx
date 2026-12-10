"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useOpenOnView } from "@/hooks/use-open-on-view";

import {
  detectSiteEvidenceFormat,
  SITE_EVIDENCE_PREVIEW_MAX_BYTES,
  siteEvidenceMimeType,
} from "./site-evidence-preview-model.mjs";

type Props = {
  href?: string;
  file?: File;
  label: string;
  previewLabel: string;
  closeLabel: string;
  downloadLabel: string;
  loadingLabel: string;
  unsupportedLabel: string;
  failedLabel: string;
  /** Open by itself when scrolled into view (default). Set false for a list where the reader picks one. */
  openOnView?: boolean;
};

type PreviewState =
  | { status: "closed" }
  | { status: "loading" }
  | { status: "unsupported" }
  | { status: "failed" }
  | { status: "ready"; url: string; format: "pdf" | "jpeg" | "png" | "webp" };

async function readBoundedBody(response: Response) {
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > SITE_EVIDENCE_PREVIEW_MAX_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  let done = false;
  try {
    while (!done) {
      const result = await reader.read();
      done = result.done;
      const value = result.value;
      if (done || !value) continue;
      size += value.byteLength;
      if (size > SITE_EVIDENCE_PREVIEW_MAX_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export function SiteEvidencePreview({
  href,
  file,
  label,
  previewLabel,
  closeLabel,
  downloadLabel,
  loadingLabel,
  unsupportedLabel,
  failedLabel,
  openOnView = true,
}: Props) {
  const previewId = useId();
  const requestId = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ status: "closed" });
  const shown = useRef(false);
  const viewRef = useOpenOnView<HTMLDivElement>(openOnView, () => void open());

  function close() {
    requestId.current += 1;
    requestController.current?.abort();
    requestController.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setPreview({ status: "closed" });
  }

  useEffect(
    () => () => {
      requestId.current += 1;
      requestController.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    },
    [],
  );

  // A newly picked file replaces the one on screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the picked file changes.
  useEffect(() => {
    if (file && shown.current) void open();
  }, [file]);

  async function open() {
    close();
    shown.current = true;
    const currentRequest = requestId.current;
    const controller = new AbortController();
    requestController.current = controller;
    setPreview({ status: "loading" });
    try {
      let bytes: Uint8Array | null;
      if (file) {
        if (file.size > SITE_EVIDENCE_PREVIEW_MAX_BYTES) {
          requestController.current = null;
          setPreview({ status: "unsupported" });
          return;
        }
        bytes = new Uint8Array(await file.arrayBuffer());
      } else {
        if (!href) throw new Error("Evidence preview source is missing");
        const previewUrl = new URL(href, window.location.origin);
        if (previewUrl.origin !== window.location.origin || !previewUrl.pathname.startsWith("/api/contracts/")) {
          throw new Error("Evidence preview must use a protected same-origin route");
        }
        const response = await fetch(previewUrl, {
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
          signal: controller.signal,
        });
        if (
          !response.ok ||
          response.headers.get("content-type") !== "application/octet-stream" ||
          response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff" ||
          !response.headers.get("cache-control")?.includes("no-store")
        )
          throw new Error("Protected evidence response was rejected");
        bytes = await readBoundedBody(response);
      }
      if (currentRequest !== requestId.current) return;
      requestController.current = null;
      if (!bytes) {
        setPreview({ status: "unsupported" });
        return;
      }
      const format = detectSiteEvidenceFormat(bytes);
      const mimeType = siteEvidenceMimeType(format);
      if (!format || !mimeType) {
        setPreview({ status: "unsupported" });
        return;
      }
      const blobBuffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(blobBuffer).set(bytes);
      const url = URL.createObjectURL(new Blob([blobBuffer], { type: mimeType }));
      if (currentRequest !== requestId.current) {
        URL.revokeObjectURL(url);
        return;
      }
      objectUrl.current = url;
      setPreview({ status: "ready", url, format });
    } catch {
      if (currentRequest === requestId.current) {
        requestController.current = null;
        setPreview({ status: "failed" });
      }
    }
  }

  return (
    <div className="grid gap-2" ref={viewRef}>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          aria-controls={previewId}
          aria-expanded={preview.status !== "closed"}
          onClick={() => {
            if (preview.status === "closed") void open();
            else {
              shown.current = false;
              close();
            }
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          {preview.status === "closed" ? previewLabel : closeLabel}
        </Button>
        {href ? (
          <a className="text-primary text-sm underline underline-offset-4" href={href}>
            {downloadLabel}
          </a>
        ) : null}
      </div>
      {preview.status !== "closed" ? (
        <div className="grid gap-2" id={previewId}>
          {preview.status === "loading" ? (
            <p className="text-muted-foreground p-3 text-sm" role="status">
              {loadingLabel}
            </p>
          ) : null}
          {preview.status === "unsupported" ? (
            <p className="text-muted-foreground p-3 text-sm" role="status">
              {unsupportedLabel}
            </p>
          ) : null}
          {preview.status === "failed" ? (
            <p className="text-muted-foreground p-3 text-sm" role="status">
              {failedLabel}
            </p>
          ) : null}
          {preview.status === "ready" && preview.format === "pdf" ? (
            <iframe
              className="bg-background h-[min(75vh,900px)] w-full rounded-md border"
              referrerPolicy="no-referrer"
              src={preview.url}
              title={label}
            />
          ) : null}
          {preview.status === "ready" && preview.format !== "pdf" ? (
            // Blob URLs cannot use Next's remote image optimization pipeline.
            // biome-ignore lint/performance/noImgElement: the authenticated response is a locally verified blob URL.
            <img
              alt={label}
              className="max-h-[75vh] w-auto max-w-full rounded-md border object-contain"
              src={preview.url}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
