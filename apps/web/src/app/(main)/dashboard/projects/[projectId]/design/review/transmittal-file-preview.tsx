"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;
const OPEN_EVENT = "ba:design-transmittal-preview-open";

type Copy = {
  preview: string;
  closePreview: string;
  download: string;
  previewLoading: string;
  previewFailed: string;
  previewAccessChanged: string;
  previewUnsupported: string;
  previewTitle: string;
};

type Preview = { status: "loading" | "error" | "access-changed" | "unsupported" } | { status: "ready"; url: string; mediaType: string };

async function readSupportedFile(response: Response): Promise<{ bytes: ArrayBuffer; mediaType: string } | null> {
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isSafeInteger(declaredSize) && declaredSize > MAX_PREVIEW_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!response.body) return null;

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_PREVIEW_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(part.value);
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
  const startsWith = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  let mediaType: string | null = null;
  if (bytes.byteLength >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") mediaType = "application/pdf";
  else if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) mediaType = "image/png";
  else if (startsWith(0xff, 0xd8, 0xff)) mediaType = "image/jpeg";
  else if (bytes.byteLength >= 12 && new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP") mediaType = "image/webp";
  if (!mediaType) return null;

  return { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), mediaType };
}

export function TransmittalFilePreview({
  projectId,
  transmittalId,
  fileVersionId,
  label,
  locale,
  copy,
}: {
  projectId: string;
  transmittalId: string;
  fileVersionId: string;
  label: string;
  locale: "en" | "ar";
  copy: Copy;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const instanceId = useId();
  const objectUrl = useRef<string | null>(null);
  const requestId = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const url = `/api/design/projects/${encodeURIComponent(projectId)}/transmittals/${encodeURIComponent(transmittalId)}/files/${encodeURIComponent(fileVersionId)}/content`;

  const close = useCallback(() => {
    requestId.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setPreview(null);
  }, []);

  useEffect(() => {
    const closeOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== instanceId) close();
    };
    window.addEventListener(OPEN_EVENT, closeOther);
    return () => {
      window.removeEventListener(OPEN_EVENT, closeOther);
      requestId.current += 1;
      controllerRef.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, [close, instanceId]);

  async function togglePreview() {
    if (preview) {
      close();
      return;
    }
    close();
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: instanceId }));
    const currentId = requestId.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    setPreview({ status: "loading" });
    try {
      const response = await fetch(url, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if ([401, 403, 404].includes(response.status)) {
        if (requestId.current === currentId) setPreview({ status: "access-changed" });
        return;
      }
      if (!response.ok || response.headers.get("content-type") !== "application/octet-stream" || response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff") {
        throw new Error("Exact transmittal file could not be streamed");
      }
      const file = await readSupportedFile(response);
      if (requestId.current !== currentId) return;
      if (!file) {
        setPreview({ status: "unsupported" });
        return;
      }
      const nextUrl = URL.createObjectURL(new Blob([file.bytes], { type: file.mediaType }));
      objectUrl.current = nextUrl;
      setPreview({ status: "ready", url: nextUrl, mediaType: file.mediaType });
    } catch {
      if (requestId.current === currentId) setPreview({ status: "error" });
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }

  const panelId = `transmittal-preview-${instanceId}`;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" aria-controls={panelId} aria-expanded={preview !== null} onClick={() => void togglePreview()}>
          {preview ? copy.closePreview : copy.preview}
        </Button>
        <Button asChild size="sm" variant="ghost">
          <a href={url}>{copy.download}</a>
        </Button>
      </div>
      {preview ? (
        <div id={panelId} lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
          {preview.status === "loading" ? <p role="status" className="text-muted-foreground rounded-lg border p-3 text-sm">{copy.previewLoading}</p> : null}
          {preview.status === "error" ? <p role="status" className="text-destructive rounded-lg border p-3 text-sm">{copy.previewFailed}</p> : null}
          {preview.status === "access-changed" ? <p role="status" className="text-muted-foreground rounded-lg border p-3 text-sm">{copy.previewAccessChanged}</p> : null}
          {preview.status === "unsupported" ? <p role="status" className="text-muted-foreground rounded-lg border p-3 text-sm">{copy.previewUnsupported}</p> : null}
          {preview.status === "ready" && preview.mediaType === "application/pdf" ? (
            <iframe className="h-[min(72vh,860px)] w-full rounded-lg border bg-white" referrerPolicy="no-referrer" src={preview.url} title={copy.previewTitle.replace("{name}", label)} />
          ) : null}
          {preview.status === "ready" && preview.mediaType.startsWith("image/") ? (
            // The bytes are signature-checked and served from a short-lived object URL.
            <div className="max-h-[min(72vh,860px)] overflow-auto rounded-lg border bg-muted/20 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="mx-auto h-auto max-w-full object-contain"
                src={preview.url}
                alt={label}
                onError={() => setPreview({ status: "unsupported" })}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
