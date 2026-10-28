"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

type Props = { contractId: string; inspectionId: string; businessVersion: number };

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

export function SiteCorrectionResubmissionForm({ contractId, inspectionId, businessVersion }: Props) {
  const router = useRouter();
  const commandId = useRef("");
  const uploadCommandIds = useRef<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) return setMessage("Refresh the page to restore the secure session.");
    if (files.length === 0) return setMessage("Add at least one corrected-evidence file.");
    commandId.current ||= crypto.randomUUID();
    setPending(true);
    setMessage("");
    try {
      const evidenceFileVersionIds: string[] = [];
      for (const [index, file] of files.entries()) {
        uploadCommandIds.current[index] ||= crypto.randomUUID();
        const form = new FormData();
        form.append("file", file, file.name);
        const response = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/correction-evidence`,
          { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadCommandIds.current[index] }, body: form },
        );
        const body: unknown = await response.json().catch(() => null);
        const fileVersionId = body && typeof body === "object" && "fileVersionId" in body && typeof body.fileVersionId === "string" ? body.fileVersionId : null;
        if (!response.ok || !fileVersionId) {
          if ([403, 404, 409, 422].includes(response.status)) uploadCommandIds.current[index] = "";
          setMessage(response.status === 403 ? "Your current access can no longer upload corrected evidence." : "The corrected evidence was not confirmed. Keep this page open and retry.");
          return;
        }
        evidenceFileVersionIds.push(fileVersionId);
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/correction-resubmission`,
        { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ commandId: commandId.current, businessVersion, evidenceFileVersionIds }) },
      );
      const body: unknown = await response.json().catch(() => null);
      const status = body && typeof body === "object" && "status" in body && typeof body.status === "string" ? body.status : "";
      if (!response.ok || status !== "committed") {
        if ([403, 404, 409, 422].includes(response.status)) commandId.current = "";
        if (response.status === 409)
          setMessage("This correction follow-up changed. Refresh and review the current version.");
        else if (response.status === 401 || response.status === 403)
          setMessage("Your secure access is no longer current. Refresh and sign in again.");
        else setMessage("The correction resubmission was not confirmed. Keep this page open and retry.");
        return;
      }
      commandId.current = "";
      uploadCommandIds.current = [];
      setMessage("Correction resubmitted. Refreshing the current inspection.");
      router.refresh();
    } catch {
      setMessage("The result is not confirmed. Keep this page open and retry with the same command.");
    } finally {
      setPending(false);
    }
  }

  return <form className="grid gap-3" onSubmit={submit}>
    <label className="grid gap-2 text-sm">Corrected evidence<input className="rounded-md border px-3 py-2" disabled={pending} multiple type="file" onChange={(event) => { commandId.current = ""; uploadCommandIds.current = []; setFiles(Array.from(event.currentTarget.files ?? [])); }} /></label>
    <Button disabled={pending} type="submit">{pending ? "Resubmitting…" : "Upload and resubmit correction"}</Button>
    {message ? <p className="text-muted-foreground text-sm" role="status">{message}</p> : null}
  </form>;
}
