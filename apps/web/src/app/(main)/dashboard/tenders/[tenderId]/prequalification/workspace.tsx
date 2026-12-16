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
      {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status">{copy.unsavedChanges}</p> : null}
      <Card>
        <CardHeader>
          <CardTitle>{copy.requirements}</CardTitle>
          <CardDescription>{copy.requirementsIntro}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="outline">
              {interpolate(copy.initialDeadline, { date: formatProjectDateTime(workspace.deadlines.initial, locale, timeZone) })}
            </Badge>
            <Badge variant="outline">
              {interpolate(copy.resubmissionDeadline, { date: formatProjectDateTime(workspace.deadlines.resubmission, locale, timeZone) })}
            </Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-start">
                  <th className="py-2 pe-3">{copy.documentType}</th>
                  <th className="py-2 pe-3">{copy.acceptedFormats}</th>
                  <th className="py-2">{copy.exactVersion}</th>
                </tr>
              </thead>
              <tbody>
                {workspace.requiredEvidence.map((requirement) => {
                  const versions = workspace.evidenceVersions.filter(
                    (item) => item.evidenceKind === requirement.evidenceKind,
                  );
                  return (
                    <tr className="border-b last:border-0" key={requirement.evidenceKind}>
                      <td className="py-3 pe-3 font-medium">
                        {evidenceLabels[requirement.evidenceKind as keyof typeof evidenceLabels] ??
                          requirement.evidenceKind}
                        <span className="text-muted-foreground ms-2 text-xs">
                          {requirement.expiryRequired ? copy.expiryRequired : copy.expiryOptional}
                        </span>
                      </td>
                      <td className="py-3 pe-3">{requirement.acceptedMediaTypes.join(", ")}</td>
                      <td className="py-3">
                        <select
                          className="bg-background w-full rounded-md border px-3 py-2"
                          aria-label={interpolate(copy.versionFor, {
                            kind:
                              evidenceLabels[requirement.evidenceKind as keyof typeof evidenceLabels] ??
                              requirement.evidenceKind,
                          })}
                          value={selected[requirement.evidenceKind] ?? ""}
                          disabled={isPending}
                          onChange={(event) => {
                            markDirty(dirtyKey);
                            setSelected((current) => ({ ...current, [requirement.evidenceKind]: event.target.value }));
                          }}
                        >
                          <option value="">{copy.chooseVersion}</option>
                          {versions.map((version) => (
                            <option
                              key={version.fileVersionId}
                              value={version.fileVersionId}
                              disabled={
                                !notExpired(version.expiresAt, timeZone) ||
                                (requirement.expiryRequired && version.expiresAt === null) ||
                                !requirement.acceptedMediaTypes.includes(version.mediaType)
                              }
                            >
                              {version.filename} · {version.mediaType}
                              {version.expiresAt ? ` · ${interpolate(copy.expires, { date: formatProjectDate(version.expiresAt, locale, timeZone) })}` : ""}
                              {requirement.expiryRequired && version.expiresAt === null
                                ? ` · ${copy.expiryRequired}`
                                : ""}
                              {!notExpired(version.expiresAt, timeZone) ? ` · ${copy.expired}` : ""}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-xs">
            {interpolate(copy.exactVersionCount, { count: requiredCount })}
          </p>
        </CardContent>
      </Card>

      {canMakeAttempt && (
        <Card>
          <CardHeader>
            <CardTitle>{copy.uploadTitle}</CardTitle>
            <CardDescription>{copy.uploadIntro}</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 md:grid-cols-4" onSubmit={onUpload} ref={uploadFormRef} onChange={() => markDirty(dirtyKey)}>
              <label className="grid gap-2 text-sm">
                {copy.documentType}
                <select
                  className="bg-background rounded-md border px-3 py-2"
                  value={uploadKind}
                  disabled={isPending}
                  onChange={(event) => setUploadKind(event.target.value)}
                >
                  {workspace.requiredEvidence.map((item) => (
                    <option key={item.evidenceKind} value={item.evidenceKind}>
                      {evidenceLabels[item.evidenceKind as keyof typeof evidenceLabels] ?? item.evidenceKind}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-2 text-sm">
                <span>{copy.file}</span>
                <FileDropInput
                  aria-label={copy.file}
                  type="file"
                  name="file"
                  disabled={isPending}
                  accept={workspace.requiredEvidence
                    .find((item) => item.evidenceKind === uploadKind)
                    ?.acceptedMediaTypes.join(",")}
                  required
                />
              </div>
              <label className="grid gap-2 text-sm">
                {uploadRequiresExpiry ? copy.expiryDateRequired : copy.expiryDate}
                <input
                  className="bg-background rounded-md border px-3 py-2"
                  type="date"
                  name="expires_at"
                  disabled={isPending}
                  required={uploadRequiresExpiry}
                />
              </label>
              <div className="flex items-end">
                <Button type="submit" disabled={isPending}>
                  {isPending ? copy.working : copy.upload}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{copy.submissionHistory}</CardTitle>
          <CardDescription>{copy.historyIntro}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {workspace.attempts.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noSubmission}</p>
          ) : (
            workspace.attempts.map((attempt) => (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3" key={attempt.id}>
                <div className="space-y-1">
                  <p className="font-medium">{interpolate(copy.attempt, { number: attempt.attemptNumber })}</p>
                  <p className="text-muted-foreground text-sm">
                    {interpolate(copy.submittedAt, { date: formatProjectDateTime(attempt.submittedAt, locale, timeZone) })}
                  </p>
                  {attempt.reason ? (
                    <p className="text-sm">{interpolate(copy.reviewerNote, { note: attempt.reason })}</p>
                  ) : null}
                </div>
                <Badge variant="secondary">{decisionLabel(attempt.decision, copy)}</Badge>
              </div>
            ))
          )}
          {canMakeAttempt && (
            <Button disabled={isPending || selectedCount !== requiredCount} onClick={submit}>
              {isPending
                ? copy.submitting
                : interpolate(copy.submit, { selected: selectedCount, required: requiredCount })}
            </Button>
          )}
          {message && (
            <p className="text-sm" role="status" aria-live="polite">
              {message}
            </p>
          )}
          <p className="text-muted-foreground text-xs">{copy.resubmissionRule}</p>
        </CardContent>
      </Card>
    </>
  );
}
