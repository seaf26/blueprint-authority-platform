"use client";

import type { FormEvent } from "react";
import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const csrf = () =>
  typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
const withOffset = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return `${local.toISOString().slice(0, 19)}${date.getTimezoneOffset() <= 0 ? "+" : "-"}${String(Math.floor(Math.abs(date.getTimezoneOffset()) / 60)).padStart(2, "0")}:${String(Math.abs(date.getTimezoneOffset()) % 60).padStart(2, "0")}`;
};

export function SiteGradeDNcrResponseForm({
  contractId,
  ncrId,
  businessVersion,
  responseBusinessVersion,
}: {
  contractId: string;
  ncrId: string;
  businessVersion: number;
  responseBusinessVersion: number;
}) {
  const router = useRouter();
  const ids = useRef<{ responseId: string; uploadCommandId: string; commandId: string; completedAt: string } | null>(
    null,
  );
  const [file, setFile] = useState<File | null>(null);
  const [actionTaken, setActionTaken] = useState("");
  const [completedAt, setCompletedAt] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [fileVersionId, setFileVersionId] = useState("");
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !actionTaken.trim() || !completedAt || busy) return;
    if (new Date(completedAt).getTime() > Date.now()) {
      setMessage("Completion time cannot be in the future.");
      return;
    }
    setBusy(true);
    setStarted(true);
    setMessage("");
    ids.current ??= {
      responseId: crypto.randomUUID(),
      uploadCommandId: crypto.randomUUID(),
      commandId: crypto.randomUUID(),
      completedAt: withOffset(new Date(completedAt)),
    };
    try {
      let exactFileVersionId = fileVersionId;
      if (!exactFileVersionId) {
        const form = new FormData();
        form.append("commandId", ids.current.uploadCommandId);
        form.append("file", file, file.name);
        form.append("responseId", ids.current.responseId);
        form.append("responseBusinessVersion", String(responseBusinessVersion));
        const upload = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site-grade-d-ncrs/${encodeURIComponent(ncrId)}/response-evidence`,
          {
            method: "POST",
            headers: { "X-CSRF-Token": csrf() },
            body: form,
          },
        );
        const uploaded = (await upload.json().catch(() => null)) as { fileVersionId?: string } | null;
        if (!upload.ok || !uploaded?.fileVersionId) {
          setMessage("The evidence upload was not confirmed. Keep this draft and retry with the same file.");
          return;
        }
        exactFileVersionId = uploaded.fileVersionId;
        setFileVersionId(exactFileVersionId);
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-grade-d-ncrs/${encodeURIComponent(ncrId)}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
          body: JSON.stringify({
            actionTaken: actionTaken.trim(),
            businessVersion,
            commandId: ids.current.commandId,
            completedAt: ids.current.completedAt,
            evidenceFileVersionIds: [exactFileVersionId],
            responseId: ids.current.responseId,
            responseBusinessVersion,
          }),
        },
      );
      if (!response.ok) {
        if (response.status === 409) {
          setMessage("The NCR changed before the response was saved. Refresh and check its current status.");
        } else if (response.status === 403) {
          setMessage("Your current role cannot respond to this NCR.");
        } else {
          setMessage("The response was not confirmed. Keep this draft and retry with the same details.");
        }
        return;
      }
      setMessage("Contractor response saved. The NCR remains open for the Consultant’s separate review.");
      router.refresh();
    } catch {
      setMessage("The connection was interrupted. Keep this draft and retry with the same details.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 flex flex-col gap-3 rounded-md border p-4" onSubmit={submit}>
      <div>
        <h3 className="font-medium">Contractor response</h3>
        <p className="text-muted-foreground text-sm">
          Describe the correction and attach a photo. The NCR stays open until the Consultant reviews it.
        </p>
      </div>
      <Label htmlFor="grade-d-action">Action taken</Label>
      <Textarea
        id="grade-d-action"
        maxLength={10000}
        required
        value={actionTaken}
        onChange={(event) => setActionTaken(event.target.value)}
        disabled={busy || started}
      />
      <Label htmlFor="grade-d-completed-at">When the correction was completed</Label>
      <Input
        id="grade-d-completed-at"
        type="datetime-local"
        required
        value={completedAt}
        onChange={(event) => setCompletedAt(event.target.value)}
        disabled={busy || started}
      />
      <Label htmlFor="grade-d-evidence">Correction photo</Label>
      <Input
        id="grade-d-evidence"
        type="file"
        accept="image/*"
        required
        disabled={busy || started}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <Button type="submit" disabled={busy || !file || !actionTaken.trim()}>
        {buttonLabel(busy, started)}
      </Button>
      {message ? (
        <p aria-live="polite" className="text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}

function buttonLabel(busy: boolean, started: boolean) {
  if (busy) return "Saving…";
  if (started) return "Retry response";
  return "Submit response";
}
