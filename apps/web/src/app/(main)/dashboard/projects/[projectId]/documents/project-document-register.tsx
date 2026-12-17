"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { dashboardMessages, interpolate, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { FileDropInput } from "@/components/file-drop-input";
import { SpreadsheetPreview } from "@/components/spreadsheet-preview";
import { detectSpreadsheetBytes } from "@/lib/files/spreadsheet-preview.mjs";
type DocumentRecord = {
  id: string;
  kind: "boq" | "conditions" | "specifications" | "penaltyRules";
  title: string;
  version: number;
  isCurrent: boolean;
  fileVersionId: string;
  filename: string;
  mediaType: string;
};
type Preview =
  | { document: DocumentRecord; url: string; mediaType: string }
  | { document: DocumentRecord; url: null; mediaType: "spreadsheet"; bytes: Uint8Array };
const SPREADSHEET_MEDIA_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
];
const PREVIEW_MAX_BYTES = 20 * 1024 * 1024;

function csrf() {
  const part = document.cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("blueprint-csrf="));
  if (!part) return null;
  try {
    return decodeURIComponent(part.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function previewMediaType(document: DocumentRecord) {
  const mediaType = document.mediaType.split(";")[0]?.trim().toLowerCase();
  if (SPREADSHEET_MEDIA_TYPES.includes(mediaType ?? "") || /\.xlsx?$/i.test(document.filename)) return "spreadsheet";
  return ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"].includes(mediaType ?? "")
    ? mediaType!
    : null;
}

async function readPreviewBytes(response: Response) {
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > PREVIEW_MAX_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > PREVIEW_MAX_BYTES) {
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

function detectedPreviewMediaType(bytes: Uint8Array) {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d)
    return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
    && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return "image/gif";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

export function ProjectDocumentRegister({
  projectId,
  documents,
  locale,
}: {
  projectId: string;
  documents: DocumentRecord[];
  locale: DashboardLocale;
}) {
  const router = useRouter();
  const previewPanelId = useId();
  const copy = dashboardMessages[locale].workspace.documents;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const uploadDraftKey = "project-document-register:upload";
  const [busy, setBusy] = useState(false);
  const [uncertainUpload, setUncertainUpload] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [fileMessage, setFileMessage] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const uploadAttempt = useRef<{ fingerprint: string; commandId: string; documentId: string } | null>(null);

  useEffect(() => {
    if (!preview?.url) return;
    const url = preview.url;
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = csrf();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = form.get("file");
    if (!token || !(file instanceof File) || file.size === 0) {
      setMessage(!token ? copy.refreshSession : copy.chooseFile);
      return;
    }
    const kind = String(form.get("kind"));
    const title = String(form.get("title") || "").trim();
    const previous = documents.find((item) => item.kind === kind && item.title === title && item.isCurrent);
    const fingerprint = JSON.stringify([kind, title, file.name, file.size, file.lastModified, previous?.id ?? null, previous?.version ?? 0]);
    if (!uploadAttempt.current || uploadAttempt.current.fingerprint !== fingerprint) {
      uploadAttempt.current = {
        fingerprint,
        commandId: crypto.randomUUID(),
        documentId: previous?.id ?? crypto.randomUUID(),
      };
    }
    const body = new FormData();
    body.set("commandId", uploadAttempt.current.commandId);
    body.set("documentId", uploadAttempt.current.documentId);
    body.set("kind", kind);
    body.set("title", title);
    body.set("expectedVersion", String(previous?.version ?? 0));
    body.set("file", file, file.name);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/documents`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": token },
        body,
      });
      const result = await response.json();
      if (result.status === "uploaded") {
        setMessage(interpolate(copy.savedVersion, { version: result.version }));
        formElement.reset();
        clearDirty(uploadDraftKey);
        uploadAttempt.current = null;
        router.refresh();
      } else {
        if (response.status >= 500 || response.ok) setUncertainUpload(true);
        setMessage(result.status === "denied" ? copy.uploadDenied : copy.uploadFailed);
      }
    } catch {
      setUncertainUpload(true);
      setMessage(copy.uploadUnavailable);
    } finally {
      setBusy(false);
    }
  }

  async function openFile(document: DocumentRecord) {
    setBusyFileId(document.fileVersionId);
    setFileMessage("");
    setPreview(null);
    const expectedMediaType = previewMediaType(document);
    if (!expectedMediaType) {
      setFileMessage(copy.unsupported);
      setBusyFileId(null);
      return;
    }
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(document.id)}/versions/${document.version}/files/${encodeURIComponent(document.fileVersionId)}/content`,
        { method: "GET", credentials: "same-origin", cache: "no-store" },
      );
      if (!response.ok) {
        setFileMessage(response.status === 403 ? copy.denied : copy.previewUnavailable);
        return;
      }
      const bytes = await readPreviewBytes(response);
      if (!bytes) {
        setFileMessage(copy.previewUnavailable);
        return;
      }
      if (expectedMediaType === "spreadsheet") {
        // Read in the browser by SpreadsheetPreview, which checks the bytes are really a workbook.
        if (!detectSpreadsheetBytes(bytes)) {
          setFileMessage(copy.unsupported);
          return;
        }
        setPreview({ document, url: null, mediaType: "spreadsheet", bytes });
        return;
      }
      const actualMediaType = detectedPreviewMediaType(bytes);
      if (actualMediaType !== expectedMediaType) {
        setFileMessage(copy.unsupported);
        return;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: actualMediaType }));
      setPreview({ document, url, mediaType: actualMediaType });
    } catch {
      setFileMessage(copy.previewLoadFailed);
    } finally {
      setBusyFileId(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{copy.addTitle}</CardTitle>
          <CardDescription>{copy.addDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 md:grid-cols-2" onChange={() => markDirty(uploadDraftKey)} onSubmit={submit}>
            {uncertainUpload ? <p role="alert" className="text-destructive text-sm md:col-span-2">{copy.uploadUnavailable}</p> : null}
            <fieldset disabled={busy || uncertainUpload} className="contents">
            <label className="grid gap-2 text-sm" htmlFor="document-kind">
              {copy.kind}
              <select id="document-kind" name="kind" className="bg-background h-10 rounded-md border px-3">
                <option value="boq">{copy.kindBoq}</option>
                <option value="conditions">{copy.kindConditions}</option>
                <option value="specifications">{copy.kindSpecifications}</option>
                <option value="penaltyRules">{copy.kindPenaltyRules}</option>
              </select>
            </label>
            <label className="grid gap-2 text-sm" htmlFor="document-title">
              {copy.documentTitle}
              <Input id="document-title" name="title" required maxLength={255} />
            </label>
            <label className="grid gap-2 text-sm md:col-span-2" htmlFor="document-file">
              {copy.file}
              <FileDropInput id="document-file" name="file" type="file" required onChange={() => { uploadAttempt.current = null; }} />
            </label>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={busy || uncertainUpload}>
                {busy ? copy.saving : copy.save}
              </Button>
              {hasUnsavedChanges ? (
                <p role="status" className="text-muted-foreground text-sm">{copy.unsavedStatus}</p>
              ) : null}
              <p role="status" className="text-muted-foreground text-sm" aria-live="polite">
                {message}
              </p>
            </div>
            </fieldset>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.registerTitle}</CardTitle>
          <CardDescription>{copy.registerDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {documents.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.empty}</p>
          ) : (
            documents.map((document) => (
              <div
                key={`${document.id}:${document.version}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {document.title}{" "}
                    <span className="text-muted-foreground">
                      · v{document.version} · {document.isCurrent ? copy.current : copy.older}
                    </span>
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {document.kind === "boq"
                      ? copy.kindBoq
                      : document.kind === "conditions"
                        ? copy.kindConditions
                      : document.kind === "specifications"
                        ? copy.kindSpecifications
                        : copy.kindPenaltyRules} ·{" "}
                    <bdi dir="ltr" className="break-all">{document.filename}</bdi> · {document.mediaType}
                  </p>
                  <code dir="ltr" className="block break-all text-xs">{document.fileVersionId}</code>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busyFileId !== null}
                  onClick={() => openFile(document)}
                  aria-controls={previewPanelId}
                  aria-expanded={preview?.document.fileVersionId === document.fileVersionId}
                >
                  {busyFileId === document.fileVersionId
                    ? copy.previewLoading
                    : copy.preview}
                </Button>
                <a
                  className="text-primary text-sm underline underline-offset-4"
                  href={`/api/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(document.id)}/versions/${document.version}/files/${encodeURIComponent(document.fileVersionId)}/content`}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {copy.openFile}
                </a>
              </div>
            ))
          )}
          {fileMessage ? (
            <p role="status" className="text-muted-foreground text-sm" aria-live="polite">{fileMessage}</p>
          ) : null}
        </CardContent>
      </Card>

      <div id={previewPanelId}>
        {preview ? (
          <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <CardTitle>{interpolate(copy.previewTitle, { title: preview.document.title, version: preview.document.version })}</CardTitle>
              <CardDescription><bdi dir="ltr">{preview.document.filename}</bdi></CardDescription>
            </div>
            <Button type="button" variant="outline" onClick={() => setPreview(null)}>
              {copy.closePreview}
            </Button>
          </CardHeader>
          <CardContent>
            {"bytes" in preview ? (
              <SpreadsheetPreview bytes={preview.bytes} locale={locale} loadingText={copy.previewLoading} />
            ) : preview.mediaType === "application/pdf" ? (
              <iframe
                src={preview.url}
                referrerPolicy="no-referrer"
                title={copy.previewFrameTitle}
                className="h-[min(75vh,900px)] w-full rounded-md border bg-white"
              />
            ) : (
              // The media type is restricted to a fixed image allowlist before this point.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.url} alt={preview.document.title} className="mx-auto max-h-[75vh] max-w-full object-contain" />
            )}
          </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
