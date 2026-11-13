"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { readBoundedPrivateFilePreview } from "@/lib/tenders/private-file-preview.mjs";

type Copy = {
  closePreview: string;
  download: string;
  previewFailed: string;
  previewFile: string;
  previewLoading: string;
  previewTitle: string;
  previewUnsupported: string;
};

type PreviewState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "unsupported" }
  | { status: "ready-pdf"; url: string }
  | { status: "ready-image"; url: string; mediaType: "image/png" | "image/jpeg" | "image/webp" }
  | { status: "ready-text"; text: string };

const PREVIEW_OPEN_EVENT = "ba:tender-private-file-preview-open";

export function TenderPrivateFilePreview({
  fileUrl,
  fileLabel,
  locale,
  copy,
}: {
  /** Same-origin authenticated BFF path for one exact private FileVersion. */
  fileUrl: string;
  fileLabel: string;
  locale: "en" | "ar";
  copy: Copy;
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
      const otherInstanceId = (event as CustomEvent<string>).detail;
      if (otherInstanceId !== previewInstanceId) close();
    }

    window.addEventListener(PREVIEW_OPEN_EVENT, closeWhenAnotherFileOpens);
    return () => {
      window.removeEventListener(PREVIEW_OPEN_EVENT, closeWhenAnotherFileOpens);
      requestNumber.current += 1;
      pendingRequest.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, [close, previewInstanceId]);

  async function openPreview() {
    if (preview) {
      close();
      return;
    }

    close();
    window.dispatchEvent(new CustomEvent(PREVIEW_OPEN_EVENT, { detail: previewInstanceId }));
    const currentRequest = requestNumber.current;
    const controller = new AbortController();
    pendingRequest.current = controller;
    setPreview({ status: "loading" });
    try {
      const privateUrl = new URL(fileUrl, window.location.origin);
      const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
      const approvedRoutes = [
        new RegExp(`^/api/tenders/${uuid}/documents/${uuid}/download$`, "i"),
        new RegExp(`^/api/tenders/${uuid}/prequalification/evidence/${uuid}/download$`, "i"),
        new RegExp(`^/api/tenders/${uuid}/bids/${uuid}/technical-document$`, "i"),
        new RegExp(`^/api/tenders/${uuid}/bids/${uuid}/alternatives/${uuid}/evidence/${uuid}/content$`, "i"),
        new RegExp(`^/api/tenders/${uuid}/bids/my/evidence/${uuid}/download$`, "i"),
        new RegExp(`^/api/projects/${uuid}/documents/${uuid}/versions/[1-9]\\d*/files/${uuid}/content$`, "i"),
      ];
      const permittedPath = approvedRoutes.some((route) => route.test(privateUrl.pathname));
      if (
        privateUrl.origin !== window.location.origin ||
        privateUrl.username !== "" ||
        privateUrl.password !== "" ||
        privateUrl.search !== "" ||
        privateUrl.hash !== "" ||
        !permittedPath
      ) {
        throw new Error("Private-file preview requires an approved same-origin BFF path");
      }
      const safePath = privateUrl.pathname;
      const response = await fetch(safePath, {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (
        !response.ok ||
        response.headers.get("content-type") !== "application/octet-stream" ||
        response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff"
      ) {
        throw new Error("Tender document preview request failed");
      }

      const result = await readBoundedPrivateFilePreview(response);
      if (currentRequest !== requestNumber.current) return;
      if (result.status === "unsupported") {
        setPreview({ status: "unsupported" });
      } else if (result.format === "pdf") {
        const url = URL.createObjectURL(new Blob([result.bytes], { type: "application/pdf" }));
        objectUrl.current = url;
        setPreview({ status: "ready-pdf", url });
      } else if (result.format === "image") {
        const url = URL.createObjectURL(new Blob([result.bytes], { type: result.mediaType }));
        objectUrl.current = url;
        setPreview({ status: "ready-image", url, mediaType: result.mediaType });
      } else {
        setPreview({ status: "ready-text", text: result.text });
      }
    } catch {
      if (currentRequest === requestNumber.current) setPreview({ status: "error" });
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
    }
  }

  const previewId = `tender-file-preview-${previewInstanceId}`;

  return (
    <div className="grid gap-2" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-controls={previewId}
          aria-expanded={preview !== null}
          aria-label={`${preview ? copy.closePreview : copy.previewFile}: ${fileLabel}`}
          onClick={() => void openPreview()}
        >
          {preview ? copy.closePreview : copy.previewFile}
        </Button>
        <Button asChild size="sm" variant="ghost">
          <a href={fileUrl} aria-label={`${copy.download}: ${fileLabel}`}>{copy.download}</a>
        </Button>
      </div>
      {preview ? (
        <div id={previewId} className="grid gap-2">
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
          {preview.status === "unsupported" ? (
            <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
              {copy.previewUnsupported}
            </p>
          ) : null}
          {preview.status === "ready-pdf" ? (
            <iframe
              className="h-[min(75vh,900px)] w-full rounded-lg border bg-white"
              referrerPolicy="no-referrer"
              src={preview.url}
              title={copy.previewTitle.replace("{name}", fileLabel)}
            />
          ) : null}
          {preview.status === "ready-text" ? (
            <pre className="bg-muted/40 max-h-[min(75vh,900px)] overflow-auto rounded-lg border p-4 text-sm break-words whitespace-pre-wrap" dir="auto">
              {preview.text}
            </pre>
          ) : null}
          {preview.status === "ready-image" ? (
            <div className="max-h-[min(75vh,900px)] overflow-auto rounded-lg border bg-muted/20 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="mx-auto h-auto max-w-full object-contain"
                src={preview.url}
                alt={fileLabel}
                onError={() => {
                  const failedUrl = objectUrl.current;
                  if (failedUrl) URL.revokeObjectURL(failedUrl);
                  objectUrl.current = null;
                  setPreview((current) =>
                    current?.status === "ready-image" && current.url === failedUrl ? { status: "unsupported" } : current,
                  );
                }}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function TenderIssuedFilePreview({
  tenderId,
  fileVersionId,
  fileLabel,
  locale,
  copy,
}: {
  tenderId: string;
  fileVersionId: string;
  fileLabel: string;
  locale: "en" | "ar";
  copy: Copy;
}) {
  return (
    <TenderPrivateFilePreview
      copy={copy}
      fileLabel={fileLabel}
      fileUrl={`/api/tenders/${encodeURIComponent(tenderId)}/documents/${encodeURIComponent(fileVersionId)}/download`}
      locale={locale}
    />
  );
}

export function ProjectDocumentFilePreview({
  projectId,
  documentId,
  businessVersion,
  fileVersionId,
  fileLabel,
  locale,
  copy,
}: {
  projectId: string;
  documentId: string;
  businessVersion: number;
  fileVersionId: string;
  fileLabel: string;
  locale: "en" | "ar";
  copy: Copy;
}) {
  return (
    <TenderPrivateFilePreview
      copy={copy}
      fileLabel={fileLabel}
      fileUrl={`/api/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(documentId)}/versions/${businessVersion}/files/${encodeURIComponent(fileVersionId)}/content`}
      locale={locale}
    />
  );
}
