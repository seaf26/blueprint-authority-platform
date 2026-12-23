"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { readBoundedPrivateFilePreview } from "@/lib/tenders/private-file-preview.mjs";

import { programmeCopy } from "./programme-copy";

type Locale = "en" | "ar";
type Preview =
  | null
  | { status: "loading" | "failed" | "denied" | "unavailable" | "unsupported" }
  | { status: "pdf" | "image"; url: string; mediaType?: string }
  | { status: "text"; text: string }
  | { status: "activities" };

export function ProgrammeSourcePreview({
  contractId,
  programmeId,
  version,
  fileVersionId,
  locale,
  activitiesView,
}: {
  contractId: string;
  programmeId: string;
  version: number;
  fileVersionId: string;
  locale: Locale;
  /** Owner request 19 Dec 2026: a P6 (.xer/.xml) or CSV file has no viewer, so show the activities read from it. */
  activitiesView?: ReactNode;
}) {
  const copy = programmeCopy[locale];
  const [preview, setPreview] = useState<Preview>(null);
  const objectUrl = useRef<string | null>(null);

  useEffect(() => () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  async function togglePreview() {
    if (preview) {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
      setPreview(null);
      return;
    }
    setPreview({ status: "loading" });
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/programme/${encodeURIComponent(programmeId)}/versions/${version}/source-file/${encodeURIComponent(fileVersionId)}`,
        { cache: "no-store", credentials: "same-origin" },
      );
      if ([401, 403].includes(response.status)) { setPreview({ status: "denied" }); return; }
      if (response.status === 404) { setPreview({ status: "unavailable" }); return; }
      if (response.status === 503) { setPreview({ status: "unavailable" }); return; }
      if (!response.ok || response.headers.get("content-type") !== "application/octet-stream" || response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff") throw new Error("Programme source preview failed");
      const file = await readBoundedPrivateFilePreview(response);
      if (activitiesView && (file.status !== "ready" || (file.format !== "pdf" && file.format !== "image"))) { setPreview({ status: "activities" }); return; }
      if (file.status !== "ready") { setPreview({ status: "unsupported" }); return; }
      if (file.format === "pdf") {
        const url = URL.createObjectURL(new Blob([file.bytes], { type: "application/pdf" }));
        objectUrl.current = url;
        setPreview({ status: "pdf", url });
      } else if (file.format === "image") {
        const url = URL.createObjectURL(new Blob([file.bytes], { type: file.mediaType }));
        objectUrl.current = url;
        setPreview({ status: "image", url, mediaType: file.mediaType });
      } else setPreview({ status: "text", text: file.text });
    } catch {
      setPreview({ status: "failed" });
    }
  }

  return (
    <div className="mt-2 grid gap-2">
      <Button type="button" variant="outline" size="sm" className="w-fit" aria-expanded={preview !== null} onClick={() => void togglePreview()}>
        {preview ? copy.closePreview : copy.preview}
      </Button>
      {preview ? <div className="grid gap-2">
        {preview.status === "loading" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.previewLoading}</p> : null}
        {preview.status === "failed" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.previewFailed}</p> : null}
        {preview.status === "denied" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.previewDenied}</p> : null}
        {preview.status === "unavailable" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.previewUnavailable}</p> : null}
        {preview.status === "unsupported" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.previewUnsupported}</p> : null}
        {preview.status === "pdf" ? <iframe className="h-[min(70vh,800px)] w-full rounded-lg border bg-white" referrerPolicy="no-referrer" src={preview.url} title={copy.previewTitle} /> : null}
        {preview.status === "image" ? <div className="max-h-[min(70vh,800px)] overflow-auto rounded-lg border bg-muted/20 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mx-auto h-auto max-w-full object-contain" src={preview.url} alt={copy.previewTitle} onError={() => setPreview({ status: "unsupported" })} />
        </div> : null}
        {preview.status === "activities" ? <div className="grid gap-2"><p className="text-sm text-muted-foreground">{copy.previewActivities}</p>{activitiesView}</div> : null}
        {preview.status === "text" ? <pre dir="auto" className="max-h-[min(70vh,800px)] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-4 text-sm">{preview.text}</pre> : null}
      </div> : null}
    </div>
  );
}
