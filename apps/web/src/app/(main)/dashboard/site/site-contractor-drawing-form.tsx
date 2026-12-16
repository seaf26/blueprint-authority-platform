"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";

import { FileDropInput } from "@/components/file-drop-input";
type Discipline = "Architectural" | "Structural" | "Mechanical" | "Electrical" | "Plumbing";
type Source = {
  discipline: Discipline;
  designRevisionRef: { recordType: "design-drawing-revision"; recordId: string; businessVersion: number };
};
type ResubmissionOption = {
  parentReviewRef: { recordType: "site-contractor-drawing-review"; recordId: string; businessVersion: 1 };
  decision: "rejected" | "revise-and-resubmit";
  reason: string;
  discipline: Discipline;
  drawingNumber: string;
  title: string;
  seriesRevision: number;
};
type OptionsResponse = { status: string; items?: Source[]; resubmissionOptions?: ResubmissionOption[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csrfToken(): string {
  const part = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("blueprint-csrf="));
  if (!part) return "";
  try {
    return decodeURIComponent(part.slice("blueprint-csrf=".length));
  } catch {
    return "";
  }
}

function sourceKey(source: Source): string {
  return `${source.designRevisionRef.recordId}:${source.designRevisionRef.businessVersion}`;
}

function submitButtonLabel(
  isBusy: boolean,
  isSubmitted: boolean,
  isRetry: boolean,
  copy: { submitting: string; submitted: string; retry: string; submit: string },
): string {
  if (isBusy) return copy.submitting;
  if (isSubmitted) return copy.submitted;
  if (isRetry) return copy.retry;
  return copy.submit;
}

export function SiteContractorDrawingForm({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteContractorDrawings;
  const { hasUnsavedChanges, markDirty, clearDirty } = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const draftKey = "site-contractor-drawing";
  const [state, setState] = useState<"loading" | "ready" | "inaccessible" | "unavailable">("loading");
  const [sources, setSources] = useState<Source[]>([]);
  const [resubmissionOptions, setResubmissionOptions] = useState<ResubmissionOption[]>([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [selectedParentReviewId, setSelectedParentReviewId] = useState("");
  const [drawingNumber, setDrawingNumber] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [drawingId, setDrawingId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [submitCommandId, setSubmitCommandId] = useState("");
  const [fileVersionId, setFileVersionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sourceRecoveryRequired, setSourceRecoveryRequired] = useState(false);
  const [message, setMessage] = useState("");
  const selected = sources.find((source) => sourceKey(source) === selectedKey) ?? null;
  const availableParents = resubmissionOptions.filter((option) => option.discipline === selected?.discipline);
  const selectedParent =
    availableParents.find((option) => option.parentReviewRef.recordId === selectedParentReviewId) ?? null;
  const submitLabel = submitButtonLabel(busy, submitted, Boolean(drawingId), copy);

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("inaccessible");
      return;
    }
    setState("loading");
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawing-options`, {
      cache: "no-store",
    })
      .then(async (response) => ({
        response,
        body: (await response.json().catch(() => null)) as OptionsResponse | null,
      }))
      .then(({ response, body }) => {
        if (!alive) return;
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          setState("inaccessible");
          return;
        }
        if (!response.ok || !Array.isArray(body?.items) || !Array.isArray(body?.resubmissionOptions)) {
          setState("unavailable");
          return;
        }
        setSources(body.items);
        setResubmissionOptions(body.resubmissionOptions);
        setSelectedKey(body.items[0] ? sourceKey(body.items[0]) : "");
        setState("ready");
      })
      .catch(() => alive && setState("unavailable"));
    return () => {
      alive = false;
    };
  }, [contractId]);

  function resetStagedUpload(nextKey: string) {
    if (nextKey === selectedKey) return;
    setSelectedKey(nextKey);
    setSelectedParentReviewId("");
    setDrawingId("");
    setUploadCommandId("");
    setSubmitCommandId("");
    setFileVersionId("");
    setSubmitted(false);
    setSourceRecoveryRequired(false);
    setMessage("");
    markDirty(draftKey);
  }

  async function refreshSourcesAfterConflict() {
    if (!contractId) return;
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawing-options`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as OptionsResponse | null;
      if (!response.ok || !Array.isArray(body?.items) || !Array.isArray(body.resubmissionOptions)) return;
      setSources(body.items);
      setResubmissionOptions(body.resubmissionOptions);
      if (!body.items.some((source) => sourceKey(source) === selectedKey)) setSelectedKey("");
    } catch {
      // Keep the guarded draft and let the user retry by refreshing the page.
    }
  }

  function selectParentReview(nextId: string) {
    setSelectedParentReviewId(nextId);
    const parent = availableParents.find((option) => option.parentReviewRef.recordId === nextId);
    if (parent) {
      setDrawingNumber(parent.drawingNumber);
      setTitle(parent.title);
    }
    setSubmitCommandId("");
    setMessage("");
    markDirty(draftKey);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contractId || !selected || !file || !drawingNumber.trim() || !title.trim()) return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage(copy.refreshSession);
      return;
    }
    const targetId = drawingId || crypto.randomUUID();
    const uploadId = uploadCommandId || crypto.randomUUID();
    const commandId = submitCommandId || crypto.randomUUID();
    setDrawingId(targetId);
    setUploadCommandId(uploadId);
    setSubmitCommandId(commandId);
    setBusy(true);
    setMessage("");
    try {
      let uploadedFileVersionId = fileVersionId;
      if (!uploadedFileVersionId) {
        const body = new FormData();
        body.append("file", file, file.name);
        body.append("designRevisionId", selected.designRevisionRef.recordId);
        body.append("designRevisionBusinessVersion", String(selected.designRevisionRef.businessVersion));
        body.append("discipline", selected.discipline);
        const upload = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawings/${encodeURIComponent(targetId)}/evidence`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadId },
            body,
          },
        );
        const uploaded = await upload.json().catch(() => null);
        if (!upload.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
          setMessage(copy.pdfNotConfirmed);
          return;
        }
        uploadedFileVersionId = uploaded.fileVersionId;
        setFileVersionId(uploadedFileVersionId);
      }
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-contractor-drawings/submit`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          commandId,
          drawingId: targetId,
          designRevisionId: selected.designRevisionRef.recordId,
          designRevisionBusinessVersion: selected.designRevisionRef.businessVersion,
          fileVersionId: uploadedFileVersionId,
          discipline: selected.discipline,
          drawingNumber: drawingNumber.trim(),
          title: title.trim(),
          ...(selectedParent ? { parentReviewRef: selectedParent.parentReviewRef } : {}),
        }),
      });
      const result = (await response.json().catch(() => null)) as
        | { status?: string; conflictReason?: string }
        | null;
      if (response.ok) {
        setSubmitted(true);
        clearDirty(draftKey);
        setMessage(copy.submittedForReview);
      } else if (response.status === 409 && result?.status === "source-changed") {
        setSourceRecoveryRequired(true);
        setMessage(copy.sourceChanged);
        await refreshSourcesAfterConflict();
      } else if (response.status === 409) {
        setMessage(
          result?.conflictReason === "idempotency-key-reused"
            ? copy.idempotencyConflict
            : result?.conflictReason === "target-already-exists"
              ? copy.targetExists
              : result?.conflictReason === "contract-or-handover-changed"
                ? copy.contractChanged
                : result?.conflictReason === "target-series-changed"
                  ? copy.targetSeriesChanged
                  : copy.submissionConflict,
        );
      } else if (response.status === 403 || response.status === 404) {
        setMessage(copy.accessChanged);
      } else {
        setMessage(copy.submissionNotConfirmed);
      }
    } catch {
      setMessage(copy.connectionInterrupted);
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") {
    return <DrawingCard title={copy.title} description={copy.loading} />;
  }
  if (state === "inaccessible") {
    return <DrawingCard title={copy.title} description={copy.inaccessible} />;
  }
  if (state === "unavailable") {
    return <DrawingCard title={copy.title} description={copy.unavailable} />;
  }
  if (sources.length === 0 && !sourceRecoveryRequired) {
    return <DrawingCard title={copy.title} description={copy.noSources} />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.submitTitle}</CardTitle>
        <CardDescription>{copy.submitDescription}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <Label>
            {copy.currentSource}
            <NativeSelect
              disabled={busy || (Boolean(drawingId) && !sourceRecoveryRequired)}
              value={selectedKey}
              onChange={(event) => resetStagedUpload(event.target.value)}
            >
              {sources.length === 0 ? <option value="">{copy.noSources}</option> : null}
              {sources.map((source) => (
                <option key={sourceKey(source)} value={sourceKey(source)}>
                  {copy.disciplines[source.discipline]} · {copy.designRevision}{" "}
                  <bdi dir="ltr">{source.designRevisionRef.businessVersion}</bdi>
                </option>
              ))}
            </NativeSelect>
          </Label>
          <Label>
            {copy.drawingNumber}
            <Input
              disabled={busy || submitted || Boolean(selectedParent)}
              value={drawingNumber}
              maxLength={128}
              onChange={(event) => {
                setDrawingNumber(event.target.value);
                markDirty(draftKey);
              }}
              required
            />
          </Label>
          {availableParents.length > 0 ? (
            <Label>
              {copy.submissionType}
              <NativeSelect
                disabled={busy || submitted || Boolean(drawingId)}
                value={selectedParentReviewId}
                onChange={(event) => selectParentReview(event.target.value)}
              >
                <option value="">{copy.newDrawing}</option>
                {availableParents.map((option) => (
                  <option key={option.parentReviewRef.recordId} value={option.parentReviewRef.recordId}>
                    {interpolate(copy.reviseDrawing, { drawingNumber: option.drawingNumber })} ·{" "}
                    {option.decision === "rejected" ? copy.rejected : copy.reviseAndResubmit}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          ) : null}
          {selectedParent ? (
            <p className="text-muted-foreground text-sm">
              {interpolate(copy.resubmissionLinked, {
                decision: selectedParent.decision === "rejected" ? copy.rejected : copy.reviseAndResubmit,
                revision: String(selectedParent.seriesRevision),
              })}
            </p>
          ) : null}
          <Label>
            {copy.drawingTitle}
            <Input
              disabled={busy || submitted}
              value={title}
              maxLength={255}
              onChange={(event) => {
                setTitle(event.target.value);
                markDirty(draftKey);
              }}
              required
            />
          </Label>
          <Label>
            {copy.proposedPdf}
            <FileDropInput
              disabled={busy || submitted || Boolean(fileVersionId)}
              type="file"
              accept="application/pdf"
              required={!fileVersionId}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                markDirty(draftKey);
              }}
            />
          </Label>
          {fileVersionId ? <p className="text-muted-foreground text-sm">{copy.stagedPdf}</p> : null}
          {hasUnsavedChanges ? <p className="text-muted-foreground text-sm" role="status" aria-live="polite">{copy.unsavedChanges}</p> : null}
          <Button
            type="submit"
            disabled={busy || submitted || !selected || !file || !drawingNumber.trim() || !title.trim()}
          >
            {submitLabel}
          </Button>
          {message ? (
            <p role="status" aria-live="polite" className="text-sm">
              {message}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function DrawingCard({ title, description }: { title: string; description: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  );
}
