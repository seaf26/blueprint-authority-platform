"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { FileDropInput } from "@/components/file-drop-input";
type Props = {
  businessVersion: number;
  contractId: string;
  copy: (typeof dashboardMessages)[DashboardLocale]["siteInspection"];
  inspectionId: string;
  locale: DashboardLocale;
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

export function SiteCorrectionResubmissionForm({ contractId, inspectionId, businessVersion, copy, locale }: Props) {
  const router = useRouter();
  const commandId = useRef("");
  const uploadCommandIds = useRef<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const csrf = csrfToken();
    if (!csrf) return setMessage(copy.resubmissionMissingCsrf);
    if (files.length === 0) return setMessage(copy.resubmissionMissingEvidence);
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
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadCommandIds.current[index] },
            body: form,
          },
        );
        const body: unknown = await response.json().catch(() => null);
        const fileVersionId =
          body && typeof body === "object" && "fileVersionId" in body && typeof body.fileVersionId === "string"
            ? body.fileVersionId
            : null;
        if (!response.ok || !fileVersionId) {
          if ([403, 404, 409, 422].includes(response.status)) uploadCommandIds.current[index] = "";
          setMessage(response.status === 403 ? copy.resubmissionUploadDenied : copy.resubmissionUploadFailed);
          return;
        }
        evidenceFileVersionIds.push(fileVersionId);
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${encodeURIComponent(inspectionId)}/correction-resubmission`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({ commandId: commandId.current, businessVersion, evidenceFileVersionIds }),
        },
      );
      const body: unknown = await response.json().catch(() => null);
      const status =
        body && typeof body === "object" && "status" in body && typeof body.status === "string" ? body.status : "";
      if (!response.ok || status !== "committed") {
        if ([403, 404, 409, 422].includes(response.status)) commandId.current = "";
        if (response.status === 409) setMessage(copy.resubmissionStale);
        else if (response.status === 401 || response.status === 403) setMessage(copy.resubmissionAccessExpired);
        else setMessage(copy.resubmissionFailed);
        return;
      }
      commandId.current = "";
      uploadCommandIds.current = [];
      setMessage(copy.resubmissionSucceeded);
      router.refresh();
    } catch {
      setMessage(copy.resubmissionUnconfirmed);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-3" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} onSubmit={submit}>
      <label className="grid gap-2 text-sm">
        {copy.resubmissionEvidenceLabel}
        <FileDropInput
          disabled={pending}
          multiple
          type="file"
          onChange={(event) => {
            commandId.current = "";
            uploadCommandIds.current = [];
            setFiles(Array.from(event.currentTarget.files ?? []));
          }}
        />
      </label>
      <Button disabled={pending} type="submit">
        {pending ? copy.resubmitting : copy.resubmissionAction}
      </Button>
      {message ? (
        <p className="text-muted-foreground text-sm" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
