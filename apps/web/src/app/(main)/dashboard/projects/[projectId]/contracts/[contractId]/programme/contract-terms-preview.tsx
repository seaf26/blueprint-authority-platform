"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { readBoundedPrivateFilePreview } from "@/lib/tenders/private-file-preview.mjs";

import { programmeCopy } from "./programme-copy";

type Locale = "en" | "ar";
type Preview = null | { status: "loading" | "failed" | "denied" | "unavailable" | "unsupported" } | { status: "pdf" | "image"; url: string } | { status: "text"; text: string };

export function ContractTermsPreview({ contractId, locale }: { contractId: string; locale: Locale }) {
  const copy = programmeCopy[locale];
  const [preview, setPreview] = useState<Preview>(null);
  const objectUrl = useRef<string | null>(null);
  const requestGeneration = useRef(0);
  const requestController = useRef<AbortController | null>(null);

  function closePreview() {
    requestGeneration.current += 1;
    requestController.current?.abort();
    requestController.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setPreview(null);
  }

  useEffect(() => () => {
    requestGeneration.current += 1;
    requestController.current?.abort();
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }, []);

  async function togglePreview() {
    if (preview) {
      closePreview();
      return;
    }
    const generation = ++requestGeneration.current;
    const controller = new AbortController();
    requestController.current = controller;
    setPreview({ status: "loading" });
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/terms/content`, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (generation !== requestGeneration.current) return;
      if ([401, 403].includes(response.status)) { setPreview({ status: "denied" }); return; }
      if ([404, 503].includes(response.status)) { setPreview({ status: "unavailable" }); return; }
      if (!response.ok || response.headers.get("content-type") !== "application/octet-stream" || response.headers.get("x-content-type-options")?.toLowerCase() !== "nosniff") throw new Error("Contract terms preview failed");
      const file = await readBoundedPrivateFilePreview(response);
      if (generation !== requestGeneration.current) return;
      if (file.status !== "ready") { setPreview({ status: "unsupported" }); return; }
      if (file.format === "pdf") {
        const url = URL.createObjectURL(new Blob([file.bytes], { type: "application/pdf" }));
        if (generation !== requestGeneration.current) { URL.revokeObjectURL(url); return; }
        objectUrl.current = url;
        setPreview({ status: "pdf", url });
      } else if (file.format === "image") {
        const url = URL.createObjectURL(new Blob([file.bytes], { type: file.mediaType }));
        if (generation !== requestGeneration.current) { URL.revokeObjectURL(url); return; }
        objectUrl.current = url;
        setPreview({ status: "image", url });
      } else setPreview({ status: "text", text: file.text });
    } catch {
      if (generation === requestGeneration.current) setPreview({ status: "failed" });
    } finally {
      if (requestController.current === controller) requestController.current = null;
    }
  }

  return <section aria-labelledby="contract-terms-heading" className="grid gap-2 rounded-lg border p-4">
    <div><h2 id="contract-terms-heading" className="font-semibold">{copy.termsTitle}</h2><p className="text-sm text-muted-foreground">{copy.termsDescription}</p></div>
    <Button type="button" variant="outline" size="sm" className="w-fit" aria-expanded={preview !== null} onClick={() => void togglePreview()}>{preview ? copy.termsClose : copy.termsPreview}</Button>
    {preview ? <div className="grid gap-2">
      {preview.status === "loading" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.termsLoading}</p> : null}
      {preview.status === "failed" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.termsFailed}</p> : null}
      {preview.status === "denied" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.termsDenied}</p> : null}
      {preview.status === "unavailable" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.termsUnavailable}</p> : null}
      {preview.status === "unsupported" ? <p role="status" className="rounded-lg border p-4 text-sm text-muted-foreground">{copy.termsUnsupported}</p> : null}
      {preview.status === "pdf" ? <iframe className="h-[min(70vh,800px)] w-full rounded-lg border bg-white" referrerPolicy="no-referrer" src={preview.url} title={copy.termsPreviewTitle} /> : null}
      {preview.status === "image" ? <div className="max-h-[min(70vh,800px)] overflow-auto rounded-lg border bg-muted/20 p-2">{/* eslint-disable-next-line @next/next/no-img-element */}<img className="mx-auto h-auto max-w-full object-contain" src={preview.url} alt={copy.termsPreviewTitle} onError={() => setPreview({ status: "unsupported" })} /></div> : null}
      {preview.status === "text" ? <pre dir="auto" className="max-h-[min(70vh,800px)] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-4 text-sm">{preview.text}</pre> : null}
    </div> : null}
  </section>;
}
