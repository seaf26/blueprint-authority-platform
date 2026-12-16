"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { projectDateTimeInputToIso } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";

import { FileDropInput } from "@/components/file-drop-input";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILE_SIZE = 20 * 1024 * 1024;

type PendingOutage = {
  outageId: string;
  uploadCommandId: string;
  verifyCommandId: string;
  startAt: string;
  endAt: string;
  fileVersionId?: string;
};

type ResultMessage = { text: string; tone: "neutral" | "error" | "success" } | null;

function csrfToken(): string | null {
  const value = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

async function responseBody(response: Response): Promise<{ status?: string; fileVersionId?: string } | null> {
  try {
    const value: unknown = await response.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    return {
      status: typeof record.status === "string" ? record.status : undefined,
      fileVersionId: typeof record.fileVersionId === "string" ? record.fileVersionId : undefined,
    };
  } catch {
    return null;
  }
}

export function SiteSystemOutageForm({ contractId, locale, timeZone }: { contractId: string; locale: DashboardLocale; timeZone: string }) {
  const copy = dashboardMessages[locale].siteOutageEvidence;
  const [file, setFile] = useState<File | null>(null);
  const [startValue, setStartValue] = useState("");
  const [endValue, setEndValue] = useState("");
  const [pending, setPending] = useState<PendingOutage | null>(null);
  const [canAdjustInterval, setCanAdjustInterval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState<ResultMessage>(null);
  const [fileInputVersion, setFileInputVersion] = useState(0);
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const draftKey = "site-system-outage";

  if (!UUID.test(contractId)) return null;

  const updateDraft = (nextFile: File | null, nextStart: string, nextEnd: string) => {
    setFile(nextFile);
    setStartValue(nextStart);
    setEndValue(nextEnd);
    setMessage(null);
    if (pending === null && nextFile === null && nextStart === "" && nextEnd === "") clearDirty(draftKey);
    else markDirty(draftKey);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || complete) return;
    const startAt = projectDateTimeInputToIso(startValue, timeZone);
    const endAt = projectDateTimeInputToIso(endValue, timeZone);
    if (!startAt || !endAt) {
      setMessage({ text: dashboardMessages[locale].projectTimeInputInvalid, tone: "error" });
      return;
    }
    if (Date.parse(endAt) <= Date.parse(startAt)) {
      setMessage({ text: copy.invalid, tone: "error" });
      return;
    }
    if (!pending?.fileVersionId && (!file || file.size === 0 || file.size > MAX_FILE_SIZE)) {
      setMessage({ text: copy.invalidFile, tone: "error" });
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage({ text: copy.csrf, tone: "error" });
      return;
    }

    const interval = { startAt, endAt };
    let attempt: PendingOutage = pending ?? {
      outageId: crypto.randomUUID(),
      uploadCommandId: crypto.randomUUID(),
      verifyCommandId: crypto.randomUUID(),
      ...interval,
    };
    if (
      pending?.fileVersionId &&
      canAdjustInterval &&
      (pending.startAt !== interval.startAt || pending.endAt !== interval.endAt)
    ) {
      attempt = { ...pending, ...interval, verifyCommandId: crypto.randomUUID() };
    }
    setPending(attempt);
    setMessage(null);
    setBusy(true);

    try {
      let fileVersionId = attempt.fileVersionId;
      if (!fileVersionId) {
        setMessage({ text: copy.uploading, tone: "neutral" });
        const form = new FormData();
        form.append("file", file as File, (file as File).name);
        const uploaded = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site/outages/${encodeURIComponent(attempt.outageId)}/evidence`,
          {
            method: "POST",
            cache: "no-store",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": attempt.uploadCommandId },
            body: form,
          },
        );
        const uploadResult = await responseBody(uploaded);
        if (!uploaded.ok || uploadResult?.status !== "uploaded" || !UUID.test(uploadResult.fileVersionId ?? "")) {
          const status = uploadResult?.status;
          setMessage({
            text: status ? (copy[status as keyof typeof copy] ?? copy.unavailable) : copy.unavailable,
            tone: "error",
          });
          return;
        }
        fileVersionId = uploadResult.fileVersionId;
        attempt = { ...attempt, fileVersionId };
        setPending(attempt);
      }

      setCanAdjustInterval(false);
      setMessage({ text: copy.verifying, tone: "neutral" });
      const verified = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site/outages/${encodeURIComponent(attempt.outageId)}/verify`,
        {
          method: "POST",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": attempt.verifyCommandId,
          },
          body: JSON.stringify({ ...interval, evidenceFileVersionId: fileVersionId }),
        },
      );
      const verifyResult = await responseBody(verified);
      if (verified.ok && verifyResult?.status === "verified") {
        setComplete(true);
        clearDirty(draftKey);
        setMessage({ text: copy.verified, tone: "success" });
        return;
      }
      if (verifyResult?.status === "invalid") setCanAdjustInterval(true);
      const status = verifyResult?.status;
      setMessage({
        text: status ? (copy[status as keyof typeof copy] ?? copy.unavailable) : copy.unavailable,
        tone: "error",
      });
    } catch {
      setMessage({ text: copy.unavailable, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    if (!complete && hasUnsavedChanges && !window.confirm(copy.leaveUnsavedConfirm)) return;
    clearDirty(draftKey);
    setFile(null);
    setStartValue("");
    setEndValue("");
    setFileInputVersion((version) => version + 1);
    setPending(null);
    setCanAdjustInterval(false);
    setComplete(false);
    setMessage(null);
  };

  const uploadAttemptLocked = Boolean(pending && !pending.fileVersionId);
  const intervalLocked = uploadAttemptLocked || Boolean(pending?.fileVersionId && !canAdjustInterval);
  let submitLabel: string = copy.submit;
  if (busy) submitLabel = pending?.fileVersionId ? copy.verifying : copy.uploading;

  return (
    <Card id="site-system-outage-evidence">
      <CardHeader>
        <CardTitle className="text-base">{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        <ProjectTimeZoneNote locale={locale} timeZone={timeZone} />
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="grid gap-2">
            <label htmlFor="site-outage-start" className="text-sm font-medium">
              {copy.startAt}
            </label>
            <Input
              id="site-outage-start"
              type="datetime-local"
              dir="ltr"
              value={startValue}
              onChange={(event) => updateDraft(file, event.target.value, endValue)}
              disabled={busy || complete || intervalLocked}
              required
            />
          </div>
          <div className="grid gap-2">
            <label htmlFor="site-outage-end" className="text-sm font-medium">
              {copy.endAt}
            </label>
            <Input
              id="site-outage-end"
              type="datetime-local"
              dir="ltr"
              value={endValue}
              onChange={(event) => updateDraft(file, startValue, event.target.value)}
              disabled={busy || complete || intervalLocked}
              required
            />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <label htmlFor="site-outage-evidence-file" className="text-sm font-medium">
              {copy.evidenceFile}
            </label>
            <FileDropInput
              key={fileInputVersion}
              id="site-outage-evidence-file"
              type="file"
              onChange={(event) => updateDraft(event.target.files?.[0] ?? null, startValue, endValue)}
              disabled={busy || complete || uploadAttemptLocked || Boolean(pending?.fileVersionId)}
              aria-describedby="site-outage-file-help"
            />
            <p id="site-outage-file-help" className="text-muted-foreground text-xs">
              {copy.chooseFile}
              {file ? ` · ${file.name}` : ""}
            </p>
          </div>
          {pending?.fileVersionId && !complete ? (
            <p className="text-muted-foreground text-sm sm:col-span-2" role="status">
              {copy.evidencePending}
            </p>
          ) : null}
          {hasUnsavedChanges ? <p className="text-muted-foreground text-sm sm:col-span-2" role="status" aria-live="polite">{copy.unsavedChanges}</p> : null}
          {message ? (
            <p
              role={message.tone === "error" ? "alert" : "status"}
              aria-live={message.tone === "error" ? "assertive" : "polite"}
              className={`text-sm sm:col-span-2 ${message.tone === "success" ? "text-primary" : "text-muted-foreground"}`}
            >
              {message.text}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy || complete}>
              {submitLabel}
            </Button>
            {pending && !busy && !complete ? (
              <Button type="button" variant="outline" onClick={restart}>
                {copy.restart}
              </Button>
            ) : null}
            {complete ? (
              <Button type="button" variant="outline" onClick={restart}>
                {copy.restart}
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
