"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { interpolate, type DashboardLocale, type DashboardLocaleCopy, type dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { drawingWorkspaceCopy } from "@/lib/i18n/drawing-workspace-copy";

import { FileDropInput } from "@/components/file-drop-input";
/** CAD files open in the drawing viewer with layers; a PDF is a flat print. */
function drawingFileKind(name: string): "cad" | "pdf" | null {
  if (/\.(dwg|dxf)$/i.test(name)) return "cad";
  if (/\.pdf$/i.test(name)) return "pdf";
  return null;
}

type Props = {
  projectId: string;
  drawingId: string;
  revisionId: string;
  locale: DashboardLocale;
  copy: DashboardLocaleCopy<typeof dashboardMessages.en.workspace.design.revisionEvidenceUpload>;
};

type PartialUpload = {
  fileVersionId: string;
  attachCommandId: string;
};

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;

  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

function messageFor(status: string, copy: Props["copy"]): string {
  if (status === "unauthenticated") return copy.sessionExpired;
  if (status === "inaccessible") return copy.inaccessible;
  if (status === "conflict") return copy.conflict;
  if (status === "invalid") return copy.invalid;
  if (status === "uploaded") return copy.uploaded;
  return copy.failed;
}

export function EvidenceUploadForm({ projectId, drawingId, revisionId, locale, copy }: Props) {
  const router = useRouter();
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const uploadCopy = drawingWorkspaceCopy[locale].upload;
  const [chosenKind, setChosenKind] = useState<"cad" | "pdf" | null>(null);
  const dirtyKey = `design-revision-evidence-${revisionId}`;
  const formRef = useRef<HTMLFormElement>(null);
  const commandIds = useRef<{ upload: string; attach: string } | null>(null);
  const [partialUpload, setPartialUpload] = useState<PartialUpload | null>(null);
  const [message, setMessage] = useState("");
  const [attached, setAttached] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const endpoint = `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/evidence`;

  async function submitUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    const file = formRef.current?.elements.namedItem("file");
    if (!csrf || !(file instanceof HTMLInputElement) || !file.files?.[0]) {
      setMessage(!csrf ? copy.refreshSession : copy.chooseFile);
      return;
    }

    commandIds.current ??= { upload: crypto.randomUUID(), attach: crypto.randomUUID() };
    const body = new FormData(event.currentTarget);
    body.set("upload_command_id", commandIds.current.upload);
    body.set("attach_command_id", commandIds.current.attach);
    setSubmitting(true);
    setMessage("");
    setAttached(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf },
        body,
      });
      const result = await response.json();
      if (result?.status === "attached") {
        setPartialUpload(null);
        commandIds.current = null;
        setMessage(copy.attached);
        setAttached(true);
        formRef.current?.reset();
        clearDirty(dirtyKey);
        router.refresh();
      } else if (result?.status === "uploaded" && typeof result.fileVersionId === "string") {
        setPartialUpload({ fileVersionId: result.fileVersionId, attachCommandId: commandIds.current.attach });
        setMessage(copy.partial);
      } else {
        if (result?.status === "conflict") commandIds.current = null;
        setMessage(messageFor(typeof result?.status === "string" ? result.status : "unavailable", copy));
      }
    } catch {
      setMessage(copy.networkUpload);
    } finally {
      setSubmitting(false);
    }
  }

  async function retryAttach() {
    const csrf = csrfToken();
    if (!csrf || !partialUpload) {
      setMessage(copy.refreshSession);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf, "Content-Type": "application/json" },
        body: JSON.stringify({
          attach_command_id: partialUpload.attachCommandId,
          file_version_id: partialUpload.fileVersionId,
        }),
      });
      const result = await response.json();
      if (result?.status === "attached") {
        setPartialUpload(null);
        commandIds.current = null;
        setMessage(copy.attached);
        setAttached(true);
        formRef.current?.reset();
        clearDirty(dirtyKey);
        router.refresh();
      } else {
        setMessage(messageFor(typeof result?.status === "string" ? result.status : "unavailable", copy));
      }
    } catch {
      setMessage(copy.networkAttach);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="flex min-w-64 flex-col gap-2">
      <form className="flex flex-wrap items-end gap-2" onSubmit={submitUpload} ref={formRef}>
        <label className="flex min-w-52 flex-col gap-1 text-xs font-medium" htmlFor={`evidence-file-${revisionId}`}>
          {uploadCopy.fileLabel}
          <FileDropInput
            id={`evidence-file-${revisionId}`}
            name="file"
            type="file"
            accept=".dwg,.dxf,.pdf,application/pdf"
            disabled={submitting || partialUpload !== null}
            aria-describedby={`evidence-file-hint-${revisionId}`}
            onChange={(event) => {
              const name = event.currentTarget.files?.[0]?.name ?? "";
              setChosenKind(drawingFileKind(name));
              if (event.currentTarget.files?.length) markDirty(dirtyKey);
              else if (!partialUpload) clearDirty(dirtyKey);
            }}
          />
        </label>
        <Button type="submit" size="sm" disabled={submitting || partialUpload !== null}>
          {submitting ? copy.uploading : copy.uploadAndAttach}
        </Button>
      </form>
      {/* Owner, 10 Dec 2026: ask designers for the CAD file, which the drawing viewer can open with layers and
          measurements. Asked, not required: a PDF can still be sent. */}
      <p id={`evidence-file-hint-${revisionId}`} className="text-muted-foreground text-xs" role="status">
        {chosenKind ? uploadCopy[chosenKind === "pdf" ? "pdfChosen" : "cadChosen"] : uploadCopy.askCad}
      </p>
      {hasUnsavedChanges ? <p className="text-muted-foreground text-xs" role="status">{copy.unsavedChanges}</p> : null}
      {partialUpload ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-muted-foreground text-xs" role="status">
            <span>{copy.uploaded}</span>
            <details className="mt-1">
              <summary className="cursor-pointer">{copy.fileReference}</summary>
              <code className="mt-1 block break-all" dir="ltr">{interpolate(copy.uploadedVersion, { id: partialUpload.fileVersionId })}</code>
            </details>
          </div>
          <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={retryAttach}>
            {copy.retryAttachment}
          </Button>
        </div>
      ) : null}
      {message ? (
        <p className="text-muted-foreground text-xs" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}
      {attached ? (
        <Link
          className="text-primary text-xs underline underline-offset-4"
          href={`/dashboard/projects/${encodeURIComponent(projectId)}/design/comments?drawingId=${encodeURIComponent(drawingId)}`}
        >
          {copy.reviewComments}
        </Link>
      ) : null}
    </div>
  );
}
