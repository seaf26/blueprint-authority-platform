"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { CheckCircle2, ExternalLink, FileText } from "lucide-react";

import { BlockerHelp } from "@/components/blocker-help";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, type dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { designBlockerCopy } from "@/lib/i18n/design-blocker-copy";
import { transmittalComposeCopy } from "@/lib/i18n/transmittal-compose-copy";

import { DesignRevisionEvidencePreview } from "./drawings/[drawingId]/revisions/evidence-preview";

import { FileDropInput } from "@/components/file-drop-input";
type RevisionChoice = {
  drawingNumber: string;
  drawingTitle: string;
  discipline: string;
  drawingId: string;
  revisionId: string;
  revisionCode: string;
  status: string;
  businessVersion: number;
  fileVersionId: string;
};

type LoadStatus = "loading" | "ready" | "inaccessible" | "unavailable";
type ActionStatus = "unauthenticated" | "inaccessible" | "conflict" | "invalid" | "unavailable";

type Copy = {
  title: string;
  description: string;
  unsavedChanges: string;
  leaveUnsavedConfirm: string;
  loading: string;
  inaccessible: string;
  unavailable: string;
  emptyTitle: string;
  emptyDescription: string;
  selectRevisions: string;
  selectHelp: string;
  businessVersion: string;
  fileVersion: string;
  fileReference: string;
  createDraft: string;
  creatingDraft: string;
  draftCreated: string;
  draftRestored: string;
  coverLetterTitle: string;
  chooseFile: string;
  coverLetterPreview: string;
  uploadCoverLetter: string;
  uploading: string;
  coverLetterAttached: string;
  coverLetterPending: string;
  retryUpload: string;
  issueTitle: string;
  issueDescription: string;
  issuePackage: string;
  issuing: string;
  issued: string;
  sentStatus: string;
  businessVersionResult: string;
  noSelection: string;
  noFile: string;
  sessionExpired: string;
  csrfMissing: string;
  denied: string;
  conflict: string;
  invalid: string;
  unavailableError: string;
  issueIncomplete: string;
  createConfirm: string;
  issueConfirm: string;
  confirmationTitle: string;
  confirmAction: string;
  cancel: string;
  recordVersion: string;
  backToDrawingRegister: string;
  disciplines: {
    architectural: string;
    structural: string;
    mep: string;
    "low-current": string;
    civil: string;
  };
  revisionStatuses: {
    awaiting_evidence: string;
    draft: string;
    submitted: string;
    "pending-ceo-approval": string;
    approved: string;
    rejected: string;
    frozen: string;
  };
};

type Draft = {
  transmittalId: string;
  revisionIds: string[];
  coverLetterFileVersionId: string | null;
  recordVersion: number;
};

type IssueResult = {
  issueNumber: string;
  businessVersion: number;
  concurrencyVersion: number;
};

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

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await response.json();
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function statusForError(status: number): ActionStatus {
  if (status === 401) return "unauthenticated";
  if (status === 403 || status === 404) return "inaccessible";
  if (status === 409) return "conflict";
  if (status === 422) return "invalid";
  return "unavailable";
}

function messageForStatus(status: ActionStatus, copy: Copy): string {
  if (status === "unauthenticated") return copy.sessionExpired;
  if (status === "inaccessible") return copy.denied;
  if (status === "conflict") return copy.conflict;
  if (status === "invalid") return copy.invalid;
  return copy.unavailableError;
}

export function TransmittalComposer({
  projectId,
  locale,
  revisions,
  loadStatus,
  copy,
  previewCopy,
}: {
  projectId: string;
  locale: DashboardLocale;
  revisions: RevisionChoice[];
  loadStatus: LoadStatus;
  copy: Copy;
  previewCopy: (typeof dashboardMessages)[DashboardLocale]["workspace"]["design"]["revisionHistory"];
}) {
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const guardKey = "design-transmittal-composer";
  const [selectedRevisionIds, setSelectedRevisionIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftCommandId, setDraftCommandId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const steps = transmittalComposeCopy[locale];
  const [uploadCommandId, setUploadCommandId] = useState<string | null>(null);
  const [uploadPending, setUploadPending] = useState(false);
  const [uploadRetryRequired, setUploadRetryRequired] = useState(false);
  const [issueCommandId, setIssueCommandId] = useState<string | null>(null);
  const [issueBlocked, setIssueBlocked] = useState(false);
  const [busy, setBusy] = useState<"draft" | "upload" | "issue" | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
    /** Owner rule 17 Dec 2026: a concept-gate refusal shows why, who can fix it, and tells them. */
    blocker?: "design.concept-gate-unconfigured" | "design.concept-approval-required";
  } | null>(null);
  const [issued, setIssued] = useState<IssueResult | null>(null);
  const [confirmationAction, setConfirmationAction] = useState<"create" | "issue" | null>(null);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const revisionById = useMemo(
    () => new Map(revisions.map((revision) => [revision.revisionId, revision])),
    [revisions],
  );
  const selectedRevisions = (draft?.revisionIds ?? selectedRevisionIds)
    .map((revisionId) => revisionById.get(revisionId))
    .filter((revision): revision is RevisionChoice => revision !== undefined);

  useEffect(() => {
    if (!file || file.type !== "application/pdf") {
      return;
    }
    const url = URL.createObjectURL(file);
    if (previewFrame.current) previewFrame.current.src = url;
    setPreviewUrl(url);
    return () => {
      setPreviewUrl(null);
      if (previewFrame.current?.src === url) previewFrame.current.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function toggleRevision(revisionId: string, checked: boolean) {
    if (draft || busy) return;
    const next = checked
      ? selectedRevisionIds.includes(revisionId)
        ? selectedRevisionIds
        : [...selectedRevisionIds, revisionId]
      : selectedRevisionIds.filter((id) => id !== revisionId);
    setSelectedRevisionIds(next);
    if (next.length > 0) markDirty(guardKey);
    else clearDirty(guardKey);
    setDraftCommandId(null);
    setMessage(null);
  }

  // UX plan step 4 (owner request 11 Dec 2026): a draft goes to no one, so it is created without an extra "are you
  // sure" step; issuing, which sends the package to the owner, still asks first.
  async function createDraft(confirmed = false) {
    if (selectedRevisionIds.length === 0) {
      setMessage({ text: copy.noSelection, error: true });
      return;
    }
    if (!confirmed) {
      setMessage(null);
      setConfirmationAction("create");
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage({ text: copy.csrfMissing, error: true });
      return;
    }
    const commandId = draftCommandId ?? crypto.randomUUID();
    setDraftCommandId(commandId);
    setBusy("draft");
    setMessage(null);
    try {
      const response = await fetch(`/api/design/projects/${encodeURIComponent(projectId)}/transmittals`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ command_id: commandId, included_revision_ids: selectedRevisionIds }),
      });
      const body = await readJson(response);
      const result = body?.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : body;
      if (
        response.ok &&
        (result?.status === "created" || result?.status === "replayed") &&
        typeof result.transmittalId === "string" &&
        Array.isArray(result.revisionIds) &&
        result.revisionIds.length === selectedRevisionIds.length &&
        result.revisionIds.every((id, index) => id === selectedRevisionIds[index]) &&
        Number.isSafeInteger(result.recordVersion) &&
        (result.coverLetterFileVersionId === null || typeof result.coverLetterFileVersionId === "string")
      ) {
        setDraft({
          transmittalId: result.transmittalId,
          revisionIds: result.revisionIds as string[],
          coverLetterFileVersionId: result.coverLetterFileVersionId as string | null,
          recordVersion: result.recordVersion as number,
        });
        clearDirty(guardKey);
        setDraftCommandId(null);
        setMessage({ text: result.status === "replayed" ? copy.draftRestored : copy.draftCreated, error: false });
        return;
      }
      if (response.ok) {
        setMessage({ text: copy.unavailableError, error: true });
        return;
      }
      const status = statusForError(response.status);
      setMessage({ text: messageForStatus(status, copy), error: true });
      if (status !== "unavailable") setDraftCommandId(null);
      if (status === "unauthenticated") window.location.assign("/auth/v2/login");
    } catch {
      setMessage({ text: copy.unavailableError, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function uploadCoverLetter() {
    if (!draft) return;
    if (!file) {
      setMessage({ text: copy.noFile, error: true });
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage({ text: copy.csrfMissing, error: true });
      return;
    }
    const commandId = uploadCommandId ?? crypto.randomUUID();
    setUploadCommandId(commandId);
    const form = new FormData();
    form.set("command_id", commandId);
    form.set("file", file);
    setBusy("upload");
    setMessage(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/transmittals/${encodeURIComponent(draft.transmittalId)}/cover-letter`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": csrf },
          body: form,
        },
      );
      const body = await readJson(response);
      if (response.status === 202 && typeof body?.fileVersionId === "string") {
        setDraft((current) => (current ? { ...current, coverLetterFileVersionId: null } : current));
        setUploadPending(true);
        setUploadRetryRequired(true);
        setMessage({ text: copy.coverLetterPending, error: false });
        return;
      }
      if (response.ok && body?.status === "attached" && typeof body.fileVersionId === "string") {
        setDraft((current) =>
          current
            ? {
                ...current,
                coverLetterFileVersionId: body.fileVersionId as string,
                recordVersion: current.recordVersion + 1,
              }
            : current,
        );
        setUploadPending(false);
        setUploadRetryRequired(false);
        setUploadCommandId(null);
        clearDirty(guardKey);
        setMessage({ text: copy.coverLetterAttached, error: false });
        return;
      }
      const status = statusForError(response.status);
      setMessage({ text: messageForStatus(status, copy), error: true });
      setUploadRetryRequired(status === "unavailable");
      if (status !== "unavailable") {
        setUploadCommandId(null);
        setUploadPending(false);
      }
      if (status === "unauthenticated") window.location.assign("/auth/v2/login");
    } catch {
      setUploadRetryRequired(true);
      setMessage({ text: copy.unavailableError, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function issueTransmittal(confirmed = false) {
    if (!draft || !draft.coverLetterFileVersionId) {
      setMessage({ text: copy.issueIncomplete, error: true });
      return;
    }
    const exactRevisions = draft.revisionIds.map((revisionId) => revisionById.get(revisionId));
    if (exactRevisions.some((revision) => !revision?.fileVersionId)) {
      setMessage({ text: copy.issueIncomplete, error: true });
      return;
    }
    if (!confirmed) {
      setMessage(null);
      setConfirmationAction("issue");
      return;
    }
    const csrf = csrfToken();
    if (!csrf) {
      setMessage({ text: copy.csrfMissing, error: true });
      return;
    }
    const commandId = issueCommandId ?? crypto.randomUUID();
    setIssueCommandId(commandId);
    setBusy("issue");
    setMessage(null);
    try {
      const response = await fetch(
        `/api/design/projects/${encodeURIComponent(projectId)}/transmittals/${encodeURIComponent(draft.transmittalId)}/issue`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            command_id: commandId,
            expected_concurrency_version: draft.recordVersion,
            file_version_ids: exactRevisions.map((revision) => revision?.fileVersionId as string),
          }),
        },
      );
      const body = await readJson(response);
      if (
        response.ok &&
        body?.status === "issued" &&
        typeof body.issueNumber === "string" &&
        Number.isSafeInteger(body.businessVersion) &&
        Number.isSafeInteger(body.concurrencyVersion)
      ) {
        setIssued({
          issueNumber: body.issueNumber,
          businessVersion: body.businessVersion as number,
          concurrencyVersion: body.concurrencyVersion as number,
        });
        clearDirty(guardKey);
        setIssueCommandId(null);
        setMessage({ text: interpolate(copy.issued, { number: body.issueNumber }), error: false });
        return;
      }
      if (response.ok) {
        setMessage({ text: copy.unavailableError, error: true });
        return;
      }
      const status = statusForError(response.status);
      const reason = status === "conflict" && typeof body?.reason === "string" ? body.reason : null;
      const steps = transmittalComposeCopy[locale];
      setMessage({
        text:
          reason === "concept-gate-unconfigured"
            ? steps.gateUnconfigured
            : reason === "concept-approval-required"
              ? steps.conceptRequired
              : status === "conflict"
                ? steps.issueDraftChanged
                : status === "invalid"
                  ? copy.issueIncomplete
                  : messageForStatus(status, copy),
        error: true,
        blocker:
          reason === "concept-gate-unconfigured"
            ? "design.concept-gate-unconfigured"
            : reason === "concept-approval-required"
              ? "design.concept-approval-required"
              : undefined,
      });
      // A project rule that someone else must set does not spoil the draft: Issue stays available to retry.
      if (status === "conflict" && reason === null) setIssueBlocked(true);
      if (status !== "unavailable") setIssueCommandId(null);
      if (status === "unauthenticated") window.location.assign("/auth/v2/login");
    } catch {
      setMessage({ text: copy.unavailableError, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card id="compose-transmittal" className="scroll-mt-16">
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {hasUnsavedChanges ? (
          <p className="text-sm text-muted-foreground" role="status">
            {copy.unsavedChanges}
          </p>
        ) : null}
        {loadStatus === "loading" ? (
          <p className="text-muted-foreground text-sm" role="status">
            {copy.loading}
          </p>
        ) : null}
        {loadStatus === "inaccessible" ? (
          <p className="text-muted-foreground text-sm" role="status">
            {copy.inaccessible}
          </p>
        ) : null}
        {loadStatus === "unavailable" ? (
          <p className="text-muted-foreground text-sm" role="status">
            {copy.unavailable}
          </p>
        ) : null}
        {loadStatus === "ready" && revisions.length === 0 && !draft ? (
          <div className="rounded-lg border border-dashed p-6">
            <p className="font-medium">{copy.emptyTitle}</p>
            <p className="text-muted-foreground mt-1 text-sm">{copy.emptyDescription}</p>
          </div>
        ) : null}

        {loadStatus === "ready" && revisions.length > 0 && !draft ? (
          <fieldset className="space-y-3" disabled={busy !== null}>
            <legend className="font-medium">{copy.selectRevisions}</legend>
            <p className="text-muted-foreground text-sm">{copy.selectHelp}</p>
            <ul className="divide-y rounded-lg border">
              {revisions.map((revision) => (
                <li className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm" key={revision.revisionId}>
                  <input
                    aria-label={`${revision.drawingNumber} · ${revision.revisionCode}`}
                    checked={selectedRevisionIds.includes(revision.revisionId)}
                    className="size-4 shrink-0 accent-primary"
                    id={`transmittal-revision-${revision.revisionId}`}
                    onChange={(event) => toggleRevision(revision.revisionId, event.currentTarget.checked)}
                    type="checkbox"
                  />
                  <label
                    className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1"
                    htmlFor={`transmittal-revision-${revision.revisionId}`}
                  >
                    <span className="font-medium" dir="auto">
                      {revision.drawingNumber}
                    </span>
                    <span className="min-w-0 text-muted-foreground" dir="auto">
                      {revision.drawingTitle}
                    </span>
                    <Badge variant="outline">
                      <bdi dir="ltr">{revision.revisionCode}</bdi>
                    </Badge>
                    <span className="text-muted-foreground text-xs">
                      {copy.disciplines[revision.discipline as keyof typeof copy.disciplines] ?? revision.discipline} ·{" "}
                      {copy.revisionStatuses[revision.status as keyof typeof copy.revisionStatuses] ?? revision.status}
                    </span>
                  </label>
                  <DesignRevisionEvidencePreview
                    projectId={projectId}
                    drawingId={revision.drawingId}
                    revisionId={revision.revisionId}
                    revisionCode={revision.revisionCode}
                    revisionStatusLabel={
                      copy.revisionStatuses[revision.status as keyof typeof copy.revisionStatuses] ?? revision.status
                    }
                    locale={locale}
                    copy={previewCopy}
                  />
                </li>
              ))}
            </ul>
            <Button
              disabled={busy !== null || selectedRevisionIds.length === 0}
              onClick={() => void createDraft(true)}
              type="button"
            >
              {busy === "draft" ? copy.creatingDraft : copy.createDraft}
            </Button>
          </fieldset>
        ) : null}

        {draft ? (
          <ol className="space-y-4">
            <ComposeStep number={1} title={steps.stepDrawings} done>
              <ul className="divide-y rounded-lg border">
                {selectedRevisions.map((revision) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm"
                    key={revision.revisionId}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      <span className="font-medium" dir="auto">
                        {revision.drawingNumber}
                      </span>
                      <span className="truncate text-muted-foreground" dir="auto">
                        {revision.drawingTitle}
                      </span>
                      <Badge variant="secondary">
                        <bdi dir="ltr">{revision.revisionCode}</bdi>
                      </Badge>
                    </span>
                    <DesignRevisionEvidencePreview
                      projectId={projectId}
                      drawingId={revision.drawingId}
                      revisionId={revision.revisionId}
                      revisionCode={revision.revisionCode}
                      revisionStatusLabel={
                        copy.revisionStatuses[revision.status as keyof typeof copy.revisionStatuses] ?? revision.status
                      }
                      locale={locale}
                      copy={previewCopy}
                    />
                  </li>
                ))}
              </ul>
            </ComposeStep>

            <ComposeStep number={2} title={steps.stepCoverLetter} done={draft.coverLetterFileVersionId !== null}>
              {draft.coverLetterFileVersionId ? (
                <p
                  className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                  role="status"
                >
                  <CheckCircle2 aria-hidden className="size-4 shrink-0" />
                  <span className="font-medium">{steps.coverLetterDone}</span>
                  {file ? (
                    <span className="truncate opacity-80" dir="auto">
                      · {file.name}
                    </span>
                  ) : null}
                </p>
              ) : issued ? null : (
                <div className="space-y-3">
                  <p className="text-muted-foreground text-sm">{steps.coverLetterHint}</p>
                  <FileDropInput
                      aria-label={copy.chooseFile}
                      accept=".pdf,application/pdf"
                      disabled={busy !== null || uploadRetryRequired}
                      onChange={(event) => {
                        const selected = event.currentTarget.files?.[0] ?? null;
                        setFile(selected);
                        if (selected) markDirty(guardKey);
                        else clearDirty(guardKey);
                        setUploadCommandId(null);
                        setUploadPending(false);
                        setUploadRetryRequired(false);
                      }}
                      type="file"
                    />
                  {/* Owner request 17 Dec 2026: the button sits under the drop box, with the full PDF viewer beside it. */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button disabled={busy !== null || !file} onClick={() => void uploadCoverLetter()} type="button">
                      {busy === "upload"
                        ? copy.uploading
                        : uploadRetryRequired
                          ? copy.retryUpload
                          : copy.uploadCoverLetter}
                    </Button>
                    {previewUrl && file?.type === "application/pdf" ? (
                      <Button asChild type="button" variant="outline">
                        <a href={previewUrl} rel="noreferrer" target="_blank">
                          <ExternalLink aria-hidden />
                          {steps.openFullViewer}
                        </a>
                      </Button>
                    ) : null}
                  </div>
                  {file?.type === "application/pdf" ? (
                    <iframe
                      className="h-72 w-full rounded-md border bg-muted"
                      ref={previewFrame}
                      title={`${copy.coverLetterPreview}: ${file.name}`}
                    />
                  ) : null}
                  {uploadPending ? (
                    <p className="text-sm" role="status">
                      {copy.coverLetterPending}
                    </p>
                  ) : null}
                </div>
              )}
            </ComposeStep>

            <ComposeStep number={3} title={steps.stepIssue} done={issued !== null}>
              {issued ? (
                <div className="space-y-1" role="status">
                  <p className="font-semibold">
                    {copy.sentStatus} · <bdi dir="ltr">{issued.issueNumber}</bdi>
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {interpolate(copy.businessVersionResult, { version: issued.businessVersion })}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-muted-foreground text-sm">
                    {draft.coverLetterFileVersionId ? steps.issueReady : steps.issueWaiting}
                  </p>
                  <Button
                    disabled={
                      busy !== null ||
                      issueBlocked ||
                      !draft.coverLetterFileVersionId ||
                      selectedRevisions.length !== draft.revisionIds.length
                    }
                    onClick={() => void issueTransmittal()}
                    type="button"
                  >
                    {busy === "issue" ? copy.issuing : copy.issuePackage}
                  </Button>
                </div>
              )}
            </ComposeStep>
          </ol>
        ) : null}

        {message?.blocker ? (
          <BlockerHelp
            projectId={projectId}
            notify
            title={designBlockerCopy[locale].issueTitle}
            blockers={[
              {
                kind: message.blocker,
                reason: message.text,
                fixHref: `/dashboard/projects/${encodeURIComponent(projectId)}/design#${
                  message.blocker === "design.concept-gate-unconfigured" ? "concept-gate" : "design-concept-approvals"
                }`,
              },
            ]}
          />
        ) : null}
        {message && !message.blocker ? (
          <div
            aria-live="polite"
            className={
              message.error
                ? "space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-destructive text-sm"
                : "text-sm"
            }
            role={message.error ? "alert" : "status"}
          >
            <p>{message.text}</p>
          </div>
        ) : null}
      </CardContent>
      <Dialog
        open={confirmationAction !== null}
        onOpenChange={(open) => !open && busy === null && setConfirmationAction(null)}
      >
        <DialogContent lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.confirmationTitle}</DialogTitle>
            <DialogDescription>
              {confirmationAction === "issue" ? copy.issueConfirm : copy.createConfirm}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => setConfirmationAction(null)}
            >
              {copy.cancel}
            </Button>
            <Button
              type="button"
              disabled={busy !== null || confirmationAction === null}
              onClick={() => {
                const action = confirmationAction;
                setConfirmationAction(null);
                if (action === "create") void createDraft(true);
                if (action === "issue") void issueTransmittal(true);
              }}
            >
              {copy.confirmAction}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** One numbered step of the compose card (owner request 16 Dec 2026: a plainer three-step layout). */
function ComposeStep({
  number,
  title,
  done,
  children,
}: {
  number: number;
  title: string;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-emerald-600 text-white" : "bg-muted text-foreground"}`}
      >
        {done ? <CheckCircle2 className="size-4" /> : number}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="font-medium">{title}</h3>
        {children}
      </div>
    </li>
  );
}
