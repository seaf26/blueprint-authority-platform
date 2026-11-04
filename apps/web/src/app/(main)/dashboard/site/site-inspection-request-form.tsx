"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type Drawing = { id: string; businessVersion: number; drawingNumber: string; title: string; discipline: string };
type WorkItem = {
  id: string;
  itemCode: string;
  description: string;
  discipline: string;
  unit: string | null;
  location: string | null;
  drawings: Drawing[];
};
type RedoNcr = {
  id: string;
  businessVersion: number;
  workItemId: string;
  discipline: string;
  locationGrid: string;
  reason: string;
};
type RfiAnswer = {
  answerRef: { recordId: string; businessVersion: number };
  subject: string;
  issuedAt: string;
  requiresReinspection: boolean;
};
type OptionsResponse = { status: string; items?: WorkItem[]; redoNcrs?: RedoNcr[]; rfiAnswers?: RfiAnswer[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SiteInspectionRequestForm({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const requiredRfiAnswerId = search.get("rfiAnswerId");
  const requiredRfiAnswerVersion = Number(search.get("rfiAnswerVersion"));
  const requiresExactRfiAnswer =
    Boolean(requiredRfiAnswerId && UUID.test(requiredRfiAnswerId)) &&
    Number.isSafeInteger(requiredRfiAnswerVersion) &&
    requiredRfiAnswerVersion > 0;
  const reinspectionCopy = dashboardMessages[locale].siteInspection.reinspection;
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [items, setItems] = useState<WorkItem[]>([]);
  const [redoNcrs, setRedoNcrs] = useState<RedoNcr[]>([]);
  const [rfiAnswers, setRfiAnswers] = useState<RfiAnswer[]>([]);
  const [rfiAnswerId, setRfiAnswerId] = useState("");
  const [redoNcrId, setRedoNcrId] = useState("");
  const [workItemId, setWorkItemId] = useState("");
  const [drawingId, setDrawingId] = useState("");
  const [activity, setActivity] = useState("");
  const [locationGrid, setLocationGrid] = useState("");
  const [inspectionType, setInspectionType] = useState<"standard" | "complex">("standard");
  const [photo, setPhoto] = useState<File | null>(null);
  const [requestId, setRequestId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [submitCommandId, setSubmitCommandId] = useState("");
  const [fileVersionId, setFileVersionId] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const item = useMemo(() => items.find((candidate) => candidate.id === workItemId) ?? null, [items, workItemId]);
  const drawings = item?.drawings ?? [];
  const drawing = drawings.find((candidate) => candidate.id === drawingId) ?? null;
  const selectedRfiAnswer = useMemo(
    () => rfiAnswers.find((candidate) => candidate.answerRef.recordId === rfiAnswerId) ?? null,
    [rfiAnswers, rfiAnswerId],
  );
  const staged = Boolean(requestId);
  let submitLabel = "Send inspection request";
  if (staged) submitLabel = "Retry request";
  if (submitted) submitLabel = "Request sent";
  if (busy) submitLabel = "Sending request…";
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-inspection-options`, { cache: "no-store" })
      .then(async (response) => ({
        response,
        body: (await response.json().catch(() => null)) as OptionsResponse | null,
      }))
      .then(({ response, body }) => {
        if (!alive) return;
        if (response.status === 404 || response.status === 403) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setItems(body.items);
        setRedoNcrs(Array.isArray(body.redoNcrs) ? body.redoNcrs : []);
        setRfiAnswers(Array.isArray(body.rfiAnswers) ? body.rfiAnswers : []);
        const requestedAnswer = body.rfiAnswers?.find(
          (answer) =>
            answer.answerRef.recordId === requiredRfiAnswerId &&
            answer.answerRef.businessVersion === requiredRfiAnswerVersion &&
            answer.requiresReinspection,
        );
        setRfiAnswerId(requestedAnswer?.answerRef.recordId ?? "");
        setWorkItemId(body.items[0]?.id ?? "");
        setDrawingId(body.items[0]?.drawings[0]?.id ?? "");
        setLocationGrid(body.items[0]?.location ?? "");
        setState("ready");
      })
      .catch(() => alive && setState("unavailable"));
    return () => {
      alive = false;
    };
  }, [contractId, requiredRfiAnswerId, requiredRfiAnswerVersion]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contractId || !item || !drawing || !activity.trim() || !locationGrid.trim() || (!fileVersionId && !photo))
      return;
    setBusy(true);
    setMessage("");
    const targetId = requestId || crypto.randomUUID();
    const uploadId = uploadCommandId || crypto.randomUUID();
    const commandId = submitCommandId || crypto.randomUUID();
    const selectedNcr = redoNcrs.find((candidate) => candidate.id === redoNcrId) ?? null;
    if (requiresExactRfiAnswer && !selectedRfiAnswer) {
      setMessage("The required RFI answer is no longer available. Refresh and review the current answer history.");
      return;
    }
    setRequestId(targetId);
    setUploadCommandId(uploadId);
    setSubmitCommandId(commandId);
    let evidenceId = fileVersionId;
    if (!evidenceId && photo) {
      const body = new FormData();
      body.append("file", photo, photo.name);
      body.append("workItemId", item.id);
      body.append("drawingId", drawing.id);
      body.append("drawingBusinessVersion", String(drawing.businessVersion));
      const upload = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/${targetId}/evidence`,
        {
          method: "POST",
          headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadId },
          body,
        },
      );
      const uploaded = await upload.json().catch(() => null);
      if (!upload.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
        setBusy(false);
        setMessage("The photo could not be saved. Keep this page open and retry with the same photo.");
        return;
      }
      evidenceId = uploaded.fileVersionId;
      setFileVersionId(evidenceId);
    }
    const response = await fetch(
      requiresExactRfiAnswer
        ? `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/follow-up/${encodeURIComponent(requiredRfiAnswerId ?? "")}`
        : `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/submit`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          inspectionId: targetId,
          commandId,
          workItemId: item.id,
          drawingId: drawing.id,
          drawingBusinessVersion: drawing.businessVersion,
          evidenceFileVersionIds: [evidenceId],
          locationGrid: locationGrid.trim(),
          activity: activity.trim(),
          discipline: item.discipline,
          inspectionType,
          ...(selectedNcr
            ? {
                ncrRef: {
                  id: selectedNcr.id,
                  businessVersion: selectedNcr.businessVersion,
                },
              }
            : {}),
          ...(selectedRfiAnswer
            ? {
                rfiAnswerRef: {
                  id: selectedRfiAnswer.answerRef.recordId,
                  businessVersion: selectedRfiAnswer.answerRef.businessVersion,
                },
              }
            : {}),
        }),
      },
    );
    setBusy(false);
    if (response.ok) {
      setSubmitted(true);
      setMessage("Inspection requested. It is now available for an eligible Consultant engineer to claim.");
      return;
    }
    if (response.status === 409) {
      setMessage(
        "The source changed while you were preparing this request. Refresh the page and check the current approved drawing.",
      );
      return;
    }
    setMessage("The request was not confirmed. Keep this page open and retry; the same request ID will be used.");
  }

  if (state === "hidden") return null;
  if (state === "loading") return null;
  if (state === "unavailable")
    return (
      <Card>
        <CardHeader>
          <CardTitle>Inspection request</CardTitle>
          <CardDescription>Current Contract sources could not be loaded.</CardDescription>
        </CardHeader>
      </Card>
    );
  if (!items.length)
    return (
      <Card>
        <CardHeader>
          <CardTitle>No work ready for inspection</CardTitle>
          <CardDescription>
            There are no current signed-Contract items with an approved field drawing available to your account.
          </CardDescription>
        </CardHeader>
      </Card>
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Request an inspection</CardTitle>
        <CardDescription>
          Choose completed work from this signed Contract. An eligible Consultant engineer will claim the open visit.
        </CardDescription>
      </CardHeader>
      <form className="flex flex-col gap-4 px-6 pb-6" onSubmit={submit}>
        {redoNcrs.length ? (
          <Label>
            Reinspect a Grade D issue (optional)
            <NativeSelect
              disabled={staged}
              value={redoNcrId}
              onChange={(event) => {
                const selected = redoNcrs.find((candidate) => candidate.id === event.target.value) ?? null;
                setRedoNcrId(selected?.id ?? "");
                if (selected) {
                  const selectedItem = items.find((candidate) => candidate.id === selected.workItemId);
                  setWorkItemId(selected.workItemId);
                  setDrawingId(selectedItem?.drawings[0]?.id ?? "");
                  setLocationGrid(selected.locationGrid);
                  setActivity(`Reinspection after repair: ${selected.reason}`.slice(0, 255));
                }
              }}
            >
              <option value="">New inspection</option>
              {redoNcrs.map((ncr) => (
                <option key={ncr.id} value={ncr.id}>
                  {ncr.locationGrid} · {ncr.reason}
                </option>
              ))}
            </NativeSelect>
          </Label>
        ) : null}
        {redoNcrId ? (
          <p className="text-muted-foreground text-sm">
            This request will stay linked to the issue. A Grade A result makes it eligible for Consultant closure.
          </p>
        ) : null}
        {rfiAnswers.length ? (
          <Label>
            Official answer related to this work (optional)
            <NativeSelect
              disabled={staged || requiresExactRfiAnswer}
              value={rfiAnswerId}
              onChange={(event) => setRfiAnswerId(event.target.value)}
            >
              {!requiresExactRfiAnswer ? <option value="">No related answer</option> : null}
              {rfiAnswers.map((answer) => (
                <option
                  key={`${answer.answerRef.recordId}:${answer.answerRef.businessVersion}`}
                  value={answer.answerRef.recordId}
                >
                  {answer.subject} · {new Date(answer.issuedAt).toLocaleDateString()}
                </option>
              ))}
            </NativeSelect>
          </Label>
        ) : null}
        {rfiAnswerId ? (
          <p className="text-muted-foreground text-sm">
            {selectedRfiAnswer?.requiresReinspection
              ? reinspectionCopy.requiredDetail
              : "This records which official answer guided the work. It does not approve the inspection or authorize payment."}
          </p>
        ) : null}
        <Label>
          Contract work item
          <NativeSelect
            disabled={staged}
            value={workItemId}
            onChange={(event) => {
              const next = items.find((candidate) => candidate.id === event.target.value);
              setWorkItemId(event.target.value);
              setDrawingId(next?.drawings[0]?.id ?? "");
              setLocationGrid(next?.location ?? "");
            }}
          >
            {items.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.itemCode} · {candidate.description}
              </option>
            ))}
          </NativeSelect>
        </Label>
        {item ? (
          <p className="text-muted-foreground text-sm">
            {item.discipline}
            {item.unit ? ` · ${item.unit}` : ""}
          </p>
        ) : null}
        <Label>
          Approved field drawing
          <NativeSelect disabled={staged} value={drawingId} onChange={(event) => setDrawingId(event.target.value)}>
            {drawings.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.drawingNumber} · {candidate.title} (version {candidate.businessVersion})
              </option>
            ))}
          </NativeSelect>
        </Label>
        <Label>
          Location / grid
          <Input
            disabled={staged}
            value={locationGrid}
            onChange={(event) => setLocationGrid(event.target.value)}
            maxLength={128}
            required
          />
        </Label>
        <Label>
          What work is ready?
          <Textarea
            disabled={staged}
            value={activity}
            onChange={(event) => setActivity(event.target.value)}
            maxLength={255}
            required
          />
        </Label>
        <Label>
          Inspection type
          <NativeSelect
            disabled={staged}
            value={inspectionType}
            onChange={(event) => setInspectionType(event.target.value as "standard" | "complex")}
          >
            <option value="standard">Standard</option>
            <option value="complex">Complex</option>
          </NativeSelect>
        </Label>
        <Label>
          Photo of completed work
          <Input
            disabled={staged || Boolean(fileVersionId)}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required={!fileVersionId}
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
          />
        </Label>
        {fileVersionId ? (
          <p className="text-muted-foreground text-sm">Evidence photo saved securely for this request.</p>
        ) : null}
        <Button
          type="submit"
          disabled={
            busy || submitted || !drawing || !activity.trim() || !locationGrid.trim() || (!fileVersionId && !photo)
          }
        >
          {submitLabel}
        </Button>
        {message ? (
          <p role="status" className="text-sm">
            {message}
          </p>
        ) : null}
      </form>
    </Card>
  );
}
