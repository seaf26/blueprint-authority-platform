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
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate } from "@/lib/i18n/project-date";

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
// An MEP BOQ line is offered once per site trade (Mechanical, Electrical, Plumbing), so a choice is item + trade.
const workItemKey = (item: Pick<WorkItem, "id" | "discipline">) => `${item.id}:${item.discipline}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SiteInspectionRequestForm({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const requiredRfiAnswerId = search.get("rfiAnswerId");
  const requiredRfiAnswerVersion = Number(search.get("rfiAnswerVersion"));
  const requiresExactRfiAnswer =
    Boolean(requiredRfiAnswerId && UUID.test(requiredRfiAnswerId)) &&
    Number.isSafeInteger(requiredRfiAnswerVersion) &&
    requiredRfiAnswerVersion > 0;
  const copy = dashboardMessages[locale].siteInspection.request;
  const navigation = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const disciplineLabels = dashboardMessages[locale].siteContractorDrawings.disciplines;
  const reinspectionCopy = dashboardMessages[locale].siteInspection.reinspection;
  const direction = locale === "ar" ? "rtl" : "ltr";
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
  const [inspectionWindowStart, setInspectionWindowStart] = useState("");
  const [inspectionWindowEnd, setInspectionWindowEnd] = useState("");
  const [inspectionType, setInspectionType] = useState<"standard" | "complex">("standard");
  const [photo, setPhoto] = useState<File | null>(null);
  const [requestId, setRequestId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [submitCommandId, setSubmitCommandId] = useState("");
  const [fileVersionId, setFileVersionId] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const item = useMemo(
    () => items.find((candidate) => workItemKey(candidate) === workItemId) ?? null,
    [items, workItemId],
  );
  const drawings = item?.drawings ?? [];
  const drawing = drawings.find((candidate) => candidate.id === drawingId) ?? null;
  const selectedRfiAnswer = useMemo(
    () => rfiAnswers.find((candidate) => candidate.answerRef.recordId === rfiAnswerId) ?? null,
    [rfiAnswers, rfiAnswerId],
  );
  const staged = Boolean(requestId);
  const inspectionWindowInvalid =
    Boolean(inspectionWindowStart) !== Boolean(inspectionWindowEnd) ||
    Boolean(inspectionWindowStart && inspectionWindowEnd && inspectionWindowEnd < inspectionWindowStart);
  let submitLabel: string = copy.buttons.send;
  if (staged) submitLabel = copy.buttons.retry;
  if (submitted) submitLabel = copy.buttons.sent;
  if (busy) submitLabel = copy.buttons.sending;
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
        setWorkItemId(body.items[0] ? workItemKey(body.items[0]) : "");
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
    if (inspectionWindowInvalid) {
      setMessage(copy.messages.invalidInspectionWindow);
      return;
    }
    const selectedNcr = redoNcrs.find((candidate) => candidate.id === redoNcrId) ?? null;
    if (requiresExactRfiAnswer && !selectedRfiAnswer) {
      setMessage(copy.requiredAnswerUnavailable);
      return;
    }
    setBusy(true);
    setMessage("");
    const targetId = requestId || crypto.randomUUID();
    const uploadId = uploadCommandId || crypto.randomUUID();
    const commandId = submitCommandId || crypto.randomUUID();
    setRequestId(targetId);
    setUploadCommandId(uploadId);
    setSubmitCommandId(commandId);
    try {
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
          setMessage(copy.messages.photoUploadUnconfirmed);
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
            ...(inspectionWindowStart && inspectionWindowEnd
              ? { inspectionWindow: { startDate: inspectionWindowStart, endDate: inspectionWindowEnd } }
              : {}),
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
      if (response.ok) {
        setSubmitted(true);
        navigation.clearDirty("site-inspection-request");
        const result = await response.json().catch(() => null);
        const inspectionNumber = result?.inspectionNumber;
        setMessage(
          Number.isSafeInteger(inspectionNumber) && inspectionNumber > 0
            ? copy.messages.requestedNumber.replace(
                "{number}",
                new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(inspectionNumber),
              )
            : copy.messages.requested,
        );
        return;
      }
      if (response.status === 409) {
        setMessage(copy.messages.sourceChanged);
        return;
      }
      setMessage(copy.messages.notConfirmed);
    } catch {
      setMessage(copy.messages.interrupted);
    } finally {
      setBusy(false);
    }
  }

  if (state === "hidden") return null;
  if (state === "unavailable")
    return (
      <Card lang={locale} dir={direction}>
        <CardHeader>
          <CardTitle>{copy.unavailableTitle}</CardTitle>
          <CardDescription>{copy.unavailable}</CardDescription>
        </CardHeader>
      </Card>
    );
  if (state === "ready" && !items.length)
    return (
      <Card lang={locale} dir={direction}>
        <CardHeader>
          <CardTitle>{copy.emptyTitle}</CardTitle>
          <CardDescription>{copy.emptyDescription}</CardDescription>
        </CardHeader>
      </Card>
    );

  if (state === "loading")
    return (
      <Card lang={locale} dir={direction}>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.loadingDescription}</CardDescription>
        </CardHeader>
        <p className="text-muted-foreground px-6 pb-6 text-sm" role="status" aria-live="polite">
          {copy.loading}
        </p>
      </Card>
    );

  return (
    <Card lang={locale} dir={direction}>
      <CardHeader>
        <CardTitle>{copy.formTitle}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <form
        className="flex flex-col gap-4 px-6 pb-6"
        onChange={() => navigation.markDirty("site-inspection-request")}
        onSubmit={submit}
      >
        {navigation.hasUnsavedChanges ? (
          <p role="status" className="text-sm text-muted-foreground">
            {copy.unsavedChanges}
          </p>
        ) : null}
        {redoNcrs.length ? (
          <Label>
            {copy.reinspectIssue}
            <NativeSelect
              disabled={staged}
              value={redoNcrId}
              onChange={(event) => {
                const selected = redoNcrs.find((candidate) => candidate.id === event.target.value) ?? null;
                setRedoNcrId(selected?.id ?? "");
                if (selected) {
                  const selectedItem = items.find(
                    (candidate) => candidate.id === selected.workItemId && candidate.discipline === selected.discipline,
                  );
                  setWorkItemId(selectedItem ? workItemKey(selectedItem) : "");
                  setDrawingId(selectedItem?.drawings[0]?.id ?? "");
                  setLocationGrid(selected.locationGrid);
                  setActivity(`${copy.reinspectionActivityPrefix}: ${selected.reason}`.slice(0, 255));
                }
              }}
            >
              <option value="">{copy.newInspection}</option>
              {redoNcrs.map((ncr) => (
                <option key={ncr.id} value={ncr.id} dir="auto">
                  {ncr.locationGrid} · {ncr.reason}
                </option>
              ))}
            </NativeSelect>
          </Label>
        ) : null}
        {redoNcrId ? <p className="text-muted-foreground text-sm">{copy.reinspectionDetail}</p> : null}
        {rfiAnswers.length ? (
          <Label>
            {copy.relatedAnswer}
            <NativeSelect
              disabled={staged || requiresExactRfiAnswer}
              value={rfiAnswerId}
              onChange={(event) => setRfiAnswerId(event.target.value)}
            >
              {!requiresExactRfiAnswer ? <option value="">{copy.noRelatedAnswer}</option> : null}
              {rfiAnswers.map((answer) => (
                <option
                  key={`${answer.answerRef.recordId}:${answer.answerRef.businessVersion}`}
                  value={answer.answerRef.recordId}
                  dir="auto"
                >
                  {answer.subject} · {formatProjectDate(answer.issuedAt, locale, timeZone)}
                </option>
              ))}
            </NativeSelect>
          </Label>
        ) : null}
        {rfiAnswerId ? (
          <p className="text-muted-foreground text-sm">
            {selectedRfiAnswer?.requiresReinspection ? reinspectionCopy.requiredDetail : copy.answerContext}
          </p>
        ) : null}
        <Label>
          {copy.workItem}
          <NativeSelect
            disabled={staged}
            value={workItemId}
            onChange={(event) => {
              const next = items.find((candidate) => workItemKey(candidate) === event.target.value);
              setWorkItemId(event.target.value);
              setDrawingId(next?.drawings[0]?.id ?? "");
              setLocationGrid(next?.location ?? "");
            }}
          >
            {items.map((candidate) => (
              <option key={workItemKey(candidate)} value={workItemKey(candidate)} dir="auto">
                {candidate.itemCode} · {candidate.description}
                {items.filter((other) => other.id === candidate.id).length > 1
                  ? ` · ${disciplineLabels[candidate.discipline as keyof typeof disciplineLabels] ?? candidate.discipline}`
                  : ""}
              </option>
            ))}
          </NativeSelect>
        </Label>
        {item ? (
          <p className="text-muted-foreground text-sm">
            {disciplineLabels[item.discipline as keyof typeof disciplineLabels] ?? item.discipline}
            {item.unit ? (
              <>
                {" · "}
                <bdi dir="ltr">{item.unit}</bdi>
              </>
            ) : null}
          </p>
        ) : null}
        <Label>
          {copy.approvedDrawing}
          <NativeSelect disabled={staged} value={drawingId} onChange={(event) => setDrawingId(event.target.value)}>
            {drawings.map((candidate) => (
              <option key={candidate.id} value={candidate.id} dir="auto">
                {candidate.drawingNumber} · {candidate.title} (v{candidate.businessVersion})
              </option>
            ))}
          </NativeSelect>
        </Label>
        <Label>
          {copy.locationGrid}
          <Input
            disabled={staged}
            dir="auto"
            value={locationGrid}
            onChange={(event) => setLocationGrid(event.target.value)}
            maxLength={128}
            required
          />
        </Label>
        <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{copy.proposedWindow}</legend>
          <p className="text-muted-foreground text-sm sm:col-span-2">{copy.proposedWindowHelp}</p>
          <Label>
            {copy.windowStart}
            <Input
              disabled={staged}
              type="date"
              value={inspectionWindowStart}
              onChange={(event) => setInspectionWindowStart(event.target.value)}
            />
          </Label>
          <Label>
            {copy.windowEnd}
            <Input
              disabled={staged}
              type="date"
              min={inspectionWindowStart || undefined}
              value={inspectionWindowEnd}
              onChange={(event) => setInspectionWindowEnd(event.target.value)}
            />
          </Label>
        </fieldset>
        {inspectionWindowInvalid ? (
          <p role="alert" className="text-destructive text-sm">
            {copy.messages.invalidInspectionWindow}
          </p>
        ) : null}
        <Label>
          {copy.activity}
          <Textarea
            disabled={staged}
            dir="auto"
            value={activity}
            onChange={(event) => setActivity(event.target.value)}
            maxLength={255}
            required
          />
        </Label>
        <Label>
          {copy.inspectionType}
          <NativeSelect
            disabled={staged}
            value={inspectionType}
            onChange={(event) => setInspectionType(event.target.value as "standard" | "complex")}
          >
            <option value="standard">{copy.standard}</option>
            <option value="complex">{copy.complex}</option>
          </NativeSelect>
        </Label>
        <Label>
          {copy.completedWorkPhoto}
          <Input
            disabled={staged || Boolean(fileVersionId)}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required={!fileVersionId}
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
          />
        </Label>
        {fileVersionId ? <p className="text-muted-foreground text-sm">{copy.evidenceSaved}</p> : null}
        <Button
          type="submit"
          disabled={
            busy || submitted || !drawing || !activity.trim() || !locationGrid.trim() || (!fileVersionId && !photo) ||
            inspectionWindowInvalid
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
