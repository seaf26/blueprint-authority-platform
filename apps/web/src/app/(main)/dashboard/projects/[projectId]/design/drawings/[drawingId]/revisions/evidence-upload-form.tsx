"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  projectId: string;
  drawingId: string;
  revisionId: string;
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

function messageFor(status: string): string {
  if (status === "unauthenticated") return "Your session has expired. Sign in again before uploading.";
  if (status === "inaccessible") return "This revision is unavailable to your current account.";
  if (status === "conflict")
    return "This upload command was already used with different file content. Choose the file again to start a new upload.";
  if (status === "invalid") return "The request could not be validated. Check the file and try again.";
  if (status === "uploaded") return "The file version is stored, but it is not attached to the revision yet.";
  return "The upload could not be completed. Try again.";
}

export function EvidenceUploadForm({ projectId, drawingId, revisionId }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const commandIds = useRef<{ upload: string; attach: string } | null>(null);
  const [partialUpload, setPartialUpload] = useState<PartialUpload | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const endpoint = `/api/design/projects/${encodeURIComponent(projectId)}/drawings/${encodeURIComponent(drawingId)}/revisions/${encodeURIComponent(revisionId)}/evidence`;

  async function submitUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    const file = formRef.current?.elements.namedItem("file");
    if (!csrf || !(file instanceof HTMLInputElement) || !file.files?.[0]) {
      setMessage(!csrf ? "Refresh the page to restore the secure session." : "Choose a file to upload.");
      return;
    }

    commandIds.current ??= { upload: crypto.randomUUID(), attach: crypto.randomUUID() };
    const body = new FormData(event.currentTarget);
    body.set("upload_command_id", commandIds.current.upload);
    body.set("attach_command_id", commandIds.current.attach);
    setSubmitting(true);
    setMessage("");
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
        setMessage("Evidence attached to this revision.");
        formRef.current?.reset();
        router.refresh();
      } else if (result?.status === "uploaded" && typeof result.fileVersionId === "string") {
        setPartialUpload({ fileVersionId: result.fileVersionId, attachCommandId: commandIds.current.attach });
        setMessage("The file was uploaded, but the revision has not been updated yet.");
      } else {
        if (result?.status === "conflict") commandIds.current = null;
        setMessage(messageFor(typeof result?.status === "string" ? result.status : "unavailable"));
      }
    } catch {
      setMessage("The request could not reach the server. You can retry with the same file.");
    } finally {
      setSubmitting(false);
    }
  }

  async function retryAttach() {
    const csrf = csrfToken();
    if (!csrf || !partialUpload) {
      setMessage("Refresh the page to restore the secure session.");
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
        setMessage("Evidence attached to this revision.");
        formRef.current?.reset();
        router.refresh();
      } else {
        setMessage(messageFor(typeof result?.status === "string" ? result.status : "unavailable"));
      }
    } catch {
      setMessage("The attachment could not reach the server. You can retry it.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-w-64 flex-col gap-2">
      <form className="flex flex-wrap items-end gap-2" onSubmit={submitUpload} ref={formRef}>
        <label className="flex min-w-52 flex-col gap-1 text-xs font-medium" htmlFor={`evidence-file-${revisionId}`}>
          Evidence file
          <Input
            id={`evidence-file-${revisionId}`}
            name="file"
            type="file"
            disabled={submitting || partialUpload !== null}
          />
        </label>
        <Button type="submit" size="sm" disabled={submitting || partialUpload !== null}>
          {submitting ? "Uploading…" : "Upload and attach"}
        </Button>
      </form>
      {partialUpload ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-muted-foreground text-xs break-all" role="status">
            Uploaded version {partialUpload.fileVersionId}; attachment is still pending.
          </p>
          <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={retryAttach}>
            Retry attachment
          </Button>
        </div>
      ) : null}
      {message ? (
        <p className="text-muted-foreground text-xs" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}
    </div>
  );
}
