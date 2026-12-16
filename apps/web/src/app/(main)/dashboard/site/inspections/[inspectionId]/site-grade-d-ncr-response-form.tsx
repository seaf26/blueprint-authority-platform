"use client";

import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dashboardMessages, type DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectDateTimeInputToIso, projectDateTimeIsoToInput } from "@/lib/i18n/project-date-time.mjs";
import { ProjectTimeZoneNote } from "@/lib/i18n/project-time-zone-note";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { apiDateTime } from "../../api-date-time.mjs";

import { FileDropInput } from "@/components/file-drop-input";
type GradeDNcrResponseCopy = (typeof dashboardMessages)[DashboardLocale]["siteInspection"]["gradeDNcrResponse"];

const csrf = () =>
  typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");
export function SiteGradeDNcrResponseForm({
  contractId,
  ncrId,
  businessVersion,
  responseBusinessVersion,
  serverTime,
  copy,
  locale,
  timeZone,
}: {
  contractId: string;
  ncrId: string;
  businessVersion: number;
  responseBusinessVersion: number;
  serverTime?: string;
  copy: GradeDNcrResponseCopy;
  locale: DashboardLocale;
  timeZone: string;
}) {
  const router = useRouter();
  const draftKey = `site-grade-d-response:${ncrId}`;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const ids = useRef<{ responseId: string; uploadCommandId: string; commandId: string; completedAt: string } | null>(
    null,
  );
  const [file, setFile] = useState<File | null>(null);
  const [actionTaken, setActionTaken] = useState("");
  const [completedAt, setCompletedAt] = useState(() => {
    return projectDateTimeIsoToInput(serverTime ?? new Date().toISOString(), timeZone);
  });
  const [fileVersionId, setFileVersionId] = useState("");
  const [started, setStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [serverClock, setServerClock] = useState(() => ({ serverTime, epochMilliseconds: Date.parse(serverTime ?? "") }));

  useEffect(() => {
    const epochMilliseconds = Date.parse(serverTime ?? "");
    if (!Number.isFinite(epochMilliseconds)) {
      setServerClock({ serverTime, epochMilliseconds: Number.NaN });
      return;
    }
    const startedAt = performance.now();
    const update = () => setServerClock({
      serverTime,
      epochMilliseconds: epochMilliseconds + performance.now() - startedAt,
    });
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [serverTime]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !actionTaken.trim() || !completedAt || busy) return;
    const completedAtIso = apiDateTime(projectDateTimeInputToIso(completedAt, timeZone));
    if (!completedAtIso) {
      setMessage(dashboardMessages[locale].projectTimeInputInvalid);
      return;
    }
    const serverNow = serverClock.serverTime === serverTime && Number.isFinite(serverClock.epochMilliseconds)
      ? serverClock.epochMilliseconds
      : null;
    if (serverNow !== null && Date.parse(completedAtIso) > serverNow) {
      setMessage(copy.messages.futureCompletion);
      return;
    }
    setBusy(true);
    setStarted(true);
    setMessage("");
    ids.current ??= {
      responseId: crypto.randomUUID(),
      uploadCommandId: crypto.randomUUID(),
      commandId: crypto.randomUUID(),
      completedAt: completedAtIso,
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
          setMessage(copy.messages.uploadUnconfirmed);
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
          setMessage(copy.messages.stale);
        } else if (response.status === 403) {
          setMessage(copy.messages.accessDenied);
        } else {
          setMessage(copy.messages.notConfirmed);
        }
        return;
      }
      setMessage(copy.messages.saved);
      clearDirty(draftKey);
      router.refresh();
    } catch {
      setMessage(copy.messages.interrupted);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-4 flex flex-col gap-3 rounded-md border p-4"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      onSubmit={submit}
      onChange={() => markDirty(draftKey)}
    >
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedStatus}</p> : null}
      <div>
        <h3 className="font-medium">{copy.title}</h3>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      <ProjectTimeZoneNote locale={locale} timeZone={timeZone} className="text-muted-foreground text-xs" />
      <Label htmlFor="grade-d-action">{copy.actionTaken}</Label>
      <Textarea
        id="grade-d-action"
        maxLength={10000}
        required
        value={actionTaken}
        onChange={(event) => setActionTaken(event.target.value)}
        disabled={busy || started}
      />
      <Label htmlFor="grade-d-completed-at">{copy.completedAt}</Label>
      <Input
        id="grade-d-completed-at"
        type="datetime-local"
        required
        value={completedAt}
        onChange={(event) => setCompletedAt(event.target.value)}
        disabled={busy || started}
      />
      <Label htmlFor="grade-d-evidence">{copy.correctionPhoto}</Label>
      <FileDropInput
        id="grade-d-evidence"
        type="file"
        accept="image/*"
        capture="environment"
        required
        disabled={busy || started}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <Button type="submit" disabled={busy || !file || !actionTaken.trim()}>
        {buttonLabel(copy, busy, started)}
      </Button>
      {message ? (
        <p aria-live="polite" className="text-sm">
          {message}
        </p>
      ) : null}
    </form>
  );
}

function buttonLabel(copy: GradeDNcrResponseCopy, busy: boolean, started: boolean) {
  if (busy) return copy.buttons.saving;
  if (started) return copy.buttons.retry;
  return copy.buttons.submit;
}
