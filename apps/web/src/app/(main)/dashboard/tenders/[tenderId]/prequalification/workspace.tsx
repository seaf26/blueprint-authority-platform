"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime, projectDateInputValue } from "@/lib/i18n/project-date";
import type { TenderPrequalificationWorkspace as Workspace } from "@/server/auth/dashboard-data.mjs";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";

import { FileDropInput } from "@/components/file-drop-input";
import { prequalDocumentsCopy } from "@/lib/i18n/prequal-documents-copy";
type Props = { workspace: Workspace; locale: DashboardLocale; timeZone: string };
type EvidenceVersion = Workspace["evidenceVersions"][number];

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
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

function notExpired(expiresAt: string | null, timeZone: string): boolean {
  return expiresAt === null || expiresAt >= projectDateInputValue(timeZone);
}

/** "application/pdf, image/jpeg" → "PDF, JPG". */
function fileTypes(mediaTypes: string[]): string {
  const names = mediaTypes.map((type) => {
    const name = (type.split("/")[1] ?? type).toUpperCase();
    return name === "JPEG" ? "JPG" : name;
  });
  return [...new Set(names)].join(", ");
}

function decisionLabel(decision: string | null, copy: { pass: string; fail: string; awaitingReview: string }): string {
  if (decision === "Pass") return copy.pass;
  if (decision === "Fail") return copy.fail;
  return copy.awaitingReview;
}

export function TenderPrequalificationWorkspace({ workspace: initialWorkspace, locale, timeZone }: Props) {
  const copy = dashboardMessages[locale].prequalificationWorkspace;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const dirtyKey = `tender-prequalification-${initialWorkspace.tenderId}`;
  const uploadFormRef = useRef<HTMLFormElement>(null);
  const evidenceLabels = dashboardMessages[locale].opportunities.evidenceLabels;
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [estimatedServerNow, setEstimatedServerNow] = useState(() => Date.parse(initialWorkspace.serverTime));
  const [selected, setSelected] = useState<Record<string, string>>(() => {
    const values: Record<string, string> = {};
    for (const requirement of initialWorkspace.requiredEvidence) {
      const version = [...initialWorkspace.evidenceVersions]
        .reverse()
        .find(
          (item) =>
            item.evidenceKind === requirement.evidenceKind &&
            notExpired(item.expiresAt, timeZone) &&
            (!requirement.expiryRequired || item.expiresAt !== null),
        );
      if (version) values[requirement.evidenceKind] = version.fileVersionId;
    }
    return values;
  });
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const [uploadKind, setUploadKind] = useState(initialWorkspace.requiredEvidence[0]?.evidenceKind ?? "");
  const [uploadOpen, setUploadOpen] = useState(false);
  const docs = prequalDocumentsCopy[locale];
  const pendingUpload = useRef<{ fingerprint: string; commandId: string } | null>(null);
  const pendingSubmissionCommand = useRef<string | null>(null);
  const selectedCount = useMemo(
    () => workspace.requiredEvidence.filter((item) => selected[item.evidenceKind]).length,
    [workspace.requiredEvidence, selected],
  );
  const requiredCount = workspace.requiredEvidence.length;
  useEffect(() => {
    const serverTime = Date.parse(workspace.serverTime);
    const startedAt = performance.now();
    const update = () => setEstimatedServerNow(serverTime + performance.now() - startedAt);
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [workspace.serverTime]);

  const resubmissionWindowOpen = Date.parse(workspace.deadlines.resubmission) > estimatedServerNow;
  const canMakeAttempt =
    workspace.attempts.length === 0 ||
    (workspace.resubmissionRule === "after_fail_until_deadline" &&
      resubmissionWindowOpen &&
      workspace.attempts.length === 1 &&
      workspace.attempts[0].decision === "Fail");
  const uploadRequirement = workspace.requiredEvidence.find((item) => item.evidenceKind === uploadKind);
  const uploadRequiresExpiry = uploadRequirement?.expiryRequired ?? false;

  function upload(file: File, expiresAt: string) {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    const body = new FormData();
    body.set("registration_id", workspace.registrationId);
    body.set("evidence_kind", uploadKind);
    if (expiresAt) body.set("expires_at", expiresAt);
    body.set("file", file);
    const fingerprint = `${uploadKind}\u0000${expiresAt}\u0000${file.name}\u0000${file.size}\u0000${file.lastModified}`;
    if (pendingUpload.current?.fingerprint !== fingerprint)
      pendingUpload.current = { fingerprint, commandId: crypto.randomUUID() };
    const commandId = pendingUpload.current.commandId;
    startTransition(async () => {
      setMessage(copy.uploading);
      try {
        const response = await fetch(
          `/api/tenders/${encodeURIComponent(workspace.tenderId)}/prequalification/evidence`,
          {
            method: "POST",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": commandId },
            body,
          },
        );
        const result = await response.json();
        if (!response.ok || !result.evidence?.fileVersionId) {
          if (response.status === 403 || response.status === 404 || response.status === 409 || response.status === 422)
            pendingUpload.current = null;
          if (response.status === 403) setMessage(copy.uploadDenied);
          else if (response.status === 422) setMessage(copy.uploadInvalid);
          else setMessage(copy.uploadFailed);
          return;
        }
        pendingUpload.current = null;
        const evidence: EvidenceVersion = {
          fileVersionId: result.evidence.fileVersionId,
          filename: result.evidence.filename,
          mediaType: result.evidence.mediaType,
          evidenceKind: result.evidence.evidenceKind,
          serverRecordedAt: result.evidence.serverRecordedAt,
          expiresAt: expiresAt || null,
        };
        setWorkspace((current) => ({
          ...current,
          evidenceVersions: [
            ...current.evidenceVersions.filter((item) => item.fileVersionId !== evidence.fileVersionId),
            evidence,
          ],
        }));
        setSelected((current) => ({ ...current, [evidence.evidenceKind]: evidence.fileVersionId }));
        uploadFormRef.current?.reset();
        setUploadOpen(false);
        setMessage(interpolate(copy.uploaded, { filename: evidence.filename }));
      } catch {
        setMessage(copy.uploadNetwork);
      }
    });
  }

  function onUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("file");
    const expiryInput = form.elements.namedItem("expires_at");
    if (!(fileInput instanceof HTMLInputElement) || !fileInput.files?.[0]) {
      setMessage(copy.chooseFile);
      return;
    }
    const expiry = expiryInput instanceof HTMLInputElement ? expiryInput.value : "";
    if (uploadRequiresExpiry && !expiry) {
      setMessage(copy.expiryRequiredMessage);
      return;
    }
    upload(fileInput.files[0], expiry);
  }

  function submit() {
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.restoreSession);
      return;
    }
    const evidenceIds = workspace.requiredEvidence
      .map((item) => selected[item.evidenceKind])
      .filter((id): id is string => Boolean(id));
    if (evidenceIds.length !== requiredCount) {
      setMessage(copy.selectEachVersion);
      return;
    }
    startTransition(async () => {
      setMessage(copy.submitting);
      try {
        pendingSubmissionCommand.current ??= crypto.randomUUID();
        const response = await fetch(`/api/tenders/${encodeURIComponent(workspace.tenderId)}/prequalification/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": pendingSubmissionCommand.current,
          },
          body: JSON.stringify({
            expected_concurrency_version: workspace.registrationRecordVersion,
            business_version: workspace.packageBusinessVersion,
            evidence_file_version_ids: evidenceIds,
          }),
        });
        if (response.status === 202) {
          pendingSubmissionCommand.current = null;
          clearDirty(dirtyKey);
          setMessage(copy.submitted);
          window.location.reload();
          return;
        }
        if (response.status === 403 || response.status === 404 || response.status === 422)
          pendingSubmissionCommand.current = null;
        if (response.status === 403) setMessage(copy.submitDenied);
        else if (response.status === 409) setMessage(copy.submitConflict);
        else if (response.status === 422) setMessage(copy.submitInvalid);
        else setMessage(copy.submitFailed);
      } catch {
        setMessage(copy.submitNetwork);
      }
    });
  }

  return (
    <>
      {hasUnsavedChanges ? (
        <p className="text-muted-foreground text-sm" role="status">
          {copy.unsavedChanges}
        </p>
      ) : null}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>{docs.title}</CardTitle>
              <CardDescription>{docs.intro}</CardDescription>
              <p className="text-muted-foreground text-xs">
                {interpolate(docs.deadlines, {
                  initial: formatProjectDateTime(workspace.deadlines.initial, locale, timeZone),
                  resubmission: formatProjectDateTime(workspace.deadlines.resubmission, locale, timeZone),
                })}
              </p>
            </div>
            <Badge variant={selectedCount === requiredCount ? "default" : "outline"}>
              {interpolate(docs.progress, { ready: selectedCount, required: requiredCount })}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {workspace.requiredEvidence.map((requirement, index) => {
            const label =
              evidenceLabels[requirement.evidenceKind as keyof typeof evidenceLabels] ?? requirement.evidenceKind;
            const versions = workspace.evidenceVersions.filter(
              (item) => item.evidenceKind === requirement.evidenceKind,
            );
            const usable = versions.filter(
              (version) =>
                notExpired(version.expiresAt, timeZone) &&
                !(requirement.expiryRequired && version.expiresAt === null) &&
                requirement.acceptedMediaTypes.includes(version.mediaType),
            );
            const chosen = versions.find((version) => version.fileVersionId === selected[requirement.evidenceKind]);
            const open = canMakeAttempt && uploadKind === requirement.evidenceKind && uploadOpen;
            return (
              <div className="rounded-lg border p-4" key={requirement.evidenceKind}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium ${chosen ? "bg-primary text-primary-foreground border-primary" : ""}`}
                      aria-hidden="true"
                    >
                      {chosen ? "✓" : index + 1}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium">{label}</p>
                      <p className="text-muted-foreground text-xs">
                        {fileTypes(requirement.acceptedMediaTypes)} ·{" "}
                        {requirement.expiryRequired ? copy.expiryRequired : copy.expiryOptional}
                      </p>
                      {chosen ? (
                        <p className="text-sm break-all">
                          {chosen.filename}
                          {chosen.expiresAt ? (
                            <span className="text-muted-foreground">
                              {" · "}
                              {interpolate(docs.expires, {
                                date: formatProjectDate(chosen.expiresAt, locale, timeZone),
                              })}
                            </span>
                          ) : null}
                        </p>
                      ) : (
                        <p className="text-muted-foreground text-sm">{docs.notUploaded}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {chosen ? <Badge variant="secondary">{docs.ready}</Badge> : null}
                    {canMakeAttempt && !open ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={chosen ? "outline" : "default"}
                        disabled={isPending}
                        onClick={() => {
                          setUploadKind(requirement.evidenceKind);
                          setUploadOpen(true);
                        }}
                      >
                        {chosen ? docs.replaceFile : docs.uploadFile}
                      </Button>
                    ) : null}
                  </div>
                </div>
                {canMakeAttempt && usable.length > 1 ? (
                  <label className="text-muted-foreground mt-3 flex flex-wrap items-center gap-2 text-xs">
                    {docs.useEarlier}
                    <select
                      className="bg-background text-foreground rounded-md border px-2 py-1"
                      aria-label={interpolate(copy.versionFor, { kind: label })}
                      value={selected[requirement.evidenceKind] ?? ""}
                      disabled={isPending}
                      onChange={(event) => {
                        markDirty(dirtyKey);
                        setSelected((current) => ({ ...current, [requirement.evidenceKind]: event.target.value }));
                      }}
                    >
                      {[...usable].reverse().map((version) => (
                        <option key={version.fileVersionId} value={version.fileVersionId}>
                          {version.filename} · {formatProjectDate(version.serverRecordedAt, locale, timeZone)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {open ? (
                  <form
                    className="bg-muted/40 mt-4 grid min-w-0 gap-4 rounded-lg p-4"
                    onSubmit={onUpload}
                    ref={uploadFormRef}
                    onChange={() => markDirty(dirtyKey)}
                  >
                    <div className="min-w-0">
                      <FileDropInput
                        aria-label={interpolate(copy.versionFor, { kind: label })}
                        type="file"
                        name="file"
                        disabled={isPending}
                        accept={requirement.acceptedMediaTypes.join(",")}
                        required
                      />
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="grid w-full gap-2 text-sm sm:w-64">
                        {uploadRequiresExpiry ? copy.expiryDateRequired : copy.expiryDate}
                        <input
                          className="bg-background rounded-md border px-3 py-2"
                          type="date"
                          name="expires_at"
                          disabled={isPending}
                          required={uploadRequiresExpiry}
                        />
                      </label>
                      <div className="flex gap-2">
                        <Button type="submit" disabled={isPending}>
                          {isPending ? copy.working : docs.uploadFile}
                        </Button>
                        <Button type="button" variant="ghost" disabled={isPending} onClick={() => setUploadOpen(false)}>
                          {docs.cancel}
                        </Button>
                      </div>
                    </div>
                  </form>
                ) : null}
              </div>
            );
          })}
          {canMakeAttempt ? (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button disabled={isPending || selectedCount !== requiredCount} onClick={submit}>
                {isPending
                  ? copy.submitting
                  : selectedCount === requiredCount
                    ? interpolate(docs.send, { required: requiredCount })
                    : interpolate(docs.sendProgress, { ready: selectedCount, required: requiredCount })}
              </Button>
            </div>
          ) : null}
          {message ? (
            <p className="text-sm" role="status" aria-live="polite">
              {message}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {workspace.attempts.length === 0 ? null : (
        <Card>
          <CardHeader>
            <CardTitle>{docs.history}</CardTitle>
            <CardDescription>{copy.historyIntro}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {workspace.attempts.map((attempt) => (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3" key={attempt.id}>
                <div className="space-y-1">
                  <p className="font-medium">{interpolate(copy.attempt, { number: attempt.attemptNumber })}</p>
                  <p className="text-muted-foreground text-sm">
                    {interpolate(copy.submittedAt, {
                      date: formatProjectDateTime(attempt.submittedAt, locale, timeZone),
                    })}
                  </p>
                  {attempt.reason ? (
                    <p className="text-sm">{interpolate(copy.reviewerNote, { note: attempt.reason })}</p>
                  ) : null}
                </div>
                <Badge variant="secondary">{decisionLabel(attempt.decision, copy)}</Badge>
              </div>
            ))}
            <p className="text-muted-foreground text-xs">{copy.resubmissionRule}</p>
          </CardContent>
        </Card>
      )}
    </>
  );
}
