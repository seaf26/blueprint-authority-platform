"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function submitButtonLabel(isBusy: boolean, isSubmitted: boolean, isRetry: boolean): string {
  if (isBusy) return "Submitting drawing…";
  if (isSubmitted) return "Drawing submitted";
  if (isRetry) return "Retry submission";
  return "Submit drawing";
}

export function SiteContractorDrawingForm() {
  const search = useSearchParams();
  const contractId = search.get("contractId");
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
  const [message, setMessage] = useState("");
  const selected = sources.find((source) => sourceKey(source) === selectedKey) ?? null;
  const availableParents = resubmissionOptions.filter((option) => option.discipline === selected?.discipline);
  const selectedParent =
    availableParents.find((option) => option.parentReviewRef.recordId === selectedParentReviewId) ?? null;
  const submitLabel = submitButtonLabel(busy, submitted, Boolean(drawingId));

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
    setSelectedKey(nextKey);
    setSelectedParentReviewId("");
    setDrawingId("");
    setUploadCommandId("");
    setSubmitCommandId("");
    setFileVersionId("");
    setSubmitted(false);
    setMessage("");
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
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contractId || !selected || !file || !drawingNumber.trim() || !title.trim()) return;
    const csrf = csrfToken();
    if (!csrf) {
      setMessage("Refresh the page to restore the secure session.");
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
          setMessage("The PDF was not confirmed. Keep this form open and retry with the same file.");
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
      if (response.ok) {
        setSubmitted(true);
        setMessage("Drawing submitted for Consultant review.");
      } else if (response.status === 409) {
        setMessage("The Design source is stale or the drawing changed. Reload current sources before retrying.");
      } else if (response.status === 403 || response.status === 404) {
        setMessage("Your current access no longer permits this submission. Reload the page.");
      } else {
        setMessage("The submission was not confirmed. Retry with the same request to keep it safe.");
      }
    } catch {
      setMessage("The connection was interrupted. Retry with the same request to keep it safe.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") {
    return <DrawingCard title="Contractor drawings" description="Loading current approved Design sources…" />;
  }
  if (state === "inaccessible") {
    return (
      <DrawingCard
        title="Contractor drawings"
        description="Current drawing sources are not available for this Contract."
      />
    );
  }
  if (state === "unavailable") {
    return (
      <DrawingCard
        title="Contractor drawings"
        description="Drawing sources are temporarily unavailable. Refresh to try again."
      />
    );
  }
  if (sources.length === 0) {
    return (
      <DrawingCard
        title="Contractor drawings"
        description="No current approved Design source is available to submit against."
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Submit a Contractor drawing</CardTitle>
        <CardDescription>Upload one PDF against a current approved Design revision for this Contract.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <Label>
            Current Design source
            <NativeSelect
              disabled={busy || Boolean(drawingId)}
              value={selectedKey}
              onChange={(event) => resetStagedUpload(event.target.value)}
            >
              {sources.map((source) => (
                <option key={sourceKey(source)} value={sourceKey(source)}>
                  {source.discipline} · Design revision {source.designRevisionRef.businessVersion}
                </option>
              ))}
            </NativeSelect>
          </Label>
          <Label>
            Drawing number
            <Input
              disabled={busy || submitted || Boolean(selectedParent)}
              value={drawingNumber}
              maxLength={128}
              onChange={(event) => setDrawingNumber(event.target.value)}
              required
            />
          </Label>
          {availableParents.length > 0 ? (
            <Label>
              Submission type
              <NativeSelect
                disabled={busy || submitted || Boolean(drawingId)}
                value={selectedParentReviewId}
                onChange={(event) => selectParentReview(event.target.value)}
              >
                <option value="">New drawing</option>
                {availableParents.map((option) => (
                  <option key={option.parentReviewRef.recordId} value={option.parentReviewRef.recordId}>
                    Revise {option.drawingNumber} ·{" "}
                    {option.decision === "rejected" ? "Rejected" : "Revise and resubmit"}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          ) : null}
          {selectedParent ? (
            <p className="text-muted-foreground text-sm">
              Resubmission is linked to the exact {selectedParent.decision} review for series revision{" "}
              {selectedParent.seriesRevision}.
            </p>
          ) : null}
          <Label>
            Drawing title
            <Input
              disabled={busy || submitted}
              value={title}
              maxLength={255}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </Label>
          <Label>
            Proposed drawing PDF
            <Input
              disabled={busy || submitted || Boolean(fileVersionId)}
              type="file"
              accept="application/pdf"
              required={!fileVersionId}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Label>
          {fileVersionId ? (
            <p className="text-muted-foreground text-sm">The PDF is securely staged for this submission.</p>
          ) : null}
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
