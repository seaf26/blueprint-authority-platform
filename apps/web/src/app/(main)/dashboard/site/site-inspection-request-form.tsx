"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { VoiceTextarea } from "@/components/voice-textarea";
import { markAgentFormSent, useAgentFill } from "@/lib/agent-fill";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate, formatProjectDateTime } from "@/lib/i18n/project-date";
import { keepSiteList, phoneIsOffline, queueOutboxItem, readSiteList } from "@/lib/offline/client";

import { AssistantReviewCard } from "./assistant-review-card";
import { inspectionFormCopy, siteAssistantCopy } from "./site-assistant-copy";
import { type SiteAssistantDraft, type SiteAssistantNotes, SiteInspectionAssistant } from "./site-inspection-assistant";
import { inspectionOutboxItem, isOfflineError } from "./site-inspection-offline.mjs";
import { siteOutboxCopy } from "./site-outbox-copy";
import {
  MAX_VOICE_NOTES,
  type PendingVoiceNote,
  SiteVoiceNoteRecorder,
  saveSiteVoiceNotes,
  siteVoiceNoteCopy,
} from "./site-voice-notes";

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
  const photoInput = useRef<HTMLInputElement>(null);
  const [requestId, setRequestId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [submitCommandId, setSubmitCommandId] = useState("");
  const [fileVersionId, setFileVersionId] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [voiceNotes, setVoiceNotes] = useState<PendingVoiceNote[]>([]);
  // Spec 347: the form's choices came from the copy kept on this phone (no signal when the page asked for them).
  const [optionsFromPhone, setOptionsFromPhone] = useState<string | null>(null);
  const outboxCopy = siteOutboxCopy[locale];
  // Design C (owner 8 Dec 2026): with the assistant on, the full form sits behind "Fill in by hand".
  const [assistantOn, setAssistantOn] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [assistantNotes, setAssistantNotes] = useState<SiteAssistantNotes | null>(null);
  const assistantCopy = siteAssistantCopy[locale];
  const formCopy = inspectionFormCopy[locale];
  const [photoPreview, setPhotoPreview] = useState("");
  useEffect(() => {
    if (!photo) return setPhotoPreview("");
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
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
  const manualHidden = assistantOn && !manualOpen && !staged && !submitted;
  const showReview = manualHidden && assistantNotes !== null;
  // Spec 357: the agent panel fills this form; the person checks the review card and presses Send.
  useAgentFill("inspection-request", contractId || null, state === "ready" && assistantOn, (fill) => {
    if (fill.photo) takeAssistantPhoto(fill.photo);
    applyAssistantDraft(fill.draft as SiteAssistantDraft, { observations: fill.observations });
    window.setTimeout(
      () => document.querySelector("[data-testid=site-ir-review]")?.scrollIntoView({ block: "center" }),
      300,
    );
  });
  const shortDate = (value: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  const reviewRows = [
    { field: "site-ir-location", label: assistantCopy.rows.area, value: locationGrid.trim() },
    {
      field: "site-ir-work-item",
      label: assistantCopy.rows.workItem,
      value: item ? `${item.itemCode} · ${item.description}` : "",
    },
    {
      field: "site-ir-drawing",
      label: assistantCopy.rows.drawing,
      value: drawing ? `${drawing.drawingNumber} · ${drawing.title} (v${drawing.businessVersion})` : "",
    },
    { field: "site-ir-activity", label: assistantCopy.rows.activity, value: activity.trim() },
    {
      field: "site-ir-type",
      label: assistantCopy.rows.typeAndWindow,
      value: `${inspectionType === "complex" ? copy.complex : copy.standard} · ${
        inspectionWindowStart && inspectionWindowEnd && !inspectionWindowInvalid
          ? `${shortDate(inspectionWindowStart)} – ${shortDate(inspectionWindowEnd)}`
          : assistantCopy.noWindow
      }`,
    },
  ];

  // Tapping a review line opens the full form at that field.
  function editField(id: string) {
    setManualOpen(true);
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      field?.scrollIntoView({ block: "center" });
      field?.focus();
    });
  }

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    const listKey = `site-inspection-options:${contractId}`;
    const show = (body: OptionsResponse & { items: WorkItem[] }) => {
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
    };
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-inspection-options`, { cache: "no-store" })
      .then(async (response) => ({
        response,
        body: (await response.json().catch(() => null)) as OptionsResponse | null,
      }))
      .then(({ response, body }) => {
        if (!alive) return;
        if (response.status === 404 || response.status === 403) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        // Owner decision 9 Dec 2026: the lists a site engineer needs are kept on the phone for working without signal.
        void keepSiteList(listKey, body);
        setOptionsFromPhone(null);
        show(body as OptionsResponse & { items: WorkItem[] });
      })
      .catch(async () => {
        const kept = await readSiteList<OptionsResponse>(listKey);
        if (!alive) return;
        if (!kept || !Array.isArray(kept.value.items)) return setState("unavailable");
        setOptionsFromPhone(kept.savedAt);
        show(kept.value as OptionsResponse & { items: WorkItem[] });
      });
    return () => {
      alive = false;
    };
  }, [contractId, requiredRfiAnswerId, requiredRfiAnswerVersion]);

  // Spec 301: a photo taken in the assistant panel is also the request's evidence photo.
  function takeAssistantPhoto(file: File) {
    setPhoto(file);
    navigation.markDirty("site-inspection-request");
    try {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      if (photoInput.current) photoInput.current.files = transfer.files;
    } catch {
      // Older browsers cannot set a file input; the photo is still kept in state for sending.
    }
  }

  // Owner 8 Dec 2026: the voice held down on Snap and speak is kept as a voice note; a new hold replaces the last one.
  function takeAssistantRecording(note: PendingVoiceNote, replaces: string | null) {
    setVoiceNotes((current) => {
      const kept = current.filter((candidate) => candidate.id !== replaces);
      for (const old of current) if (old.id === replaces) URL.revokeObjectURL(old.url);
      if (kept.length >= MAX_VOICE_NOTES) {
        URL.revokeObjectURL(note.url);
        return kept;
      }
      return [...kept, note];
    });
    navigation.markDirty("site-inspection-request");
  }

  // Spec 301: the assistant only fills in fields; every choice was already checked against this form's options.
  function applyAssistantDraft(draft: SiteAssistantDraft, notes?: SiteAssistantNotes) {
    setAssistantNotes(notes ?? { observations: [] });
    const nextItem = draft.workItem
      ? items.find(
          (candidate) =>
            candidate.id === draft.workItem?.workItemId && candidate.discipline === draft.workItem?.discipline,
        )
      : undefined;
    if (nextItem) {
      setWorkItemId(workItemKey(nextItem));
      const nextDrawing = draft.drawing
        ? nextItem.drawings.find(
            (candidate) =>
              candidate.id === draft.drawing?.id && candidate.businessVersion === draft.drawing?.businessVersion,
          )
        : undefined;
      setDrawingId((nextDrawing ?? nextItem.drawings[0])?.id ?? "");
      setLocationGrid(draft.locationGrid ?? nextItem.location ?? "");
    } else if (draft.locationGrid) {
      setLocationGrid(draft.locationGrid);
    }
    if (draft.activity) setActivity(draft.activity);
    if (draft.inspectionType) setInspectionType(draft.inspectionType);
    if (draft.inspectionWindow) {
      setInspectionWindowStart(draft.inspectionWindow.startDate);
      setInspectionWindowEnd(draft.inspectionWindow.endDate);
    }
    navigation.markDirty("site-inspection-request");
  }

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
    const commandUrl = requiresExactRfiAnswer
      ? `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/follow-up/${encodeURIComponent(requiredRfiAnswerId ?? "")}`
      : `/api/contracts/${encodeURIComponent(contractId)}/site-inspections/submit`;
    const command = {
      inspectionId: targetId,
      commandId,
      workItemId: item.id,
      drawingId: drawing.id,
      drawingBusinessVersion: drawing.businessVersion,
      locationGrid: locationGrid.trim(),
      activity: activity.trim(),
      discipline: item.discipline,
      inspectionType,
      ...(inspectionWindowStart && inspectionWindowEnd
        ? { inspectionWindow: { startDate: inspectionWindowStart, endDate: inspectionWindowEnd } }
        : {}),
      ...(selectedNcr ? { ncrRef: { id: selectedNcr.id, businessVersion: selectedNcr.businessVersion } } : {}),
      ...(selectedRfiAnswer
        ? {
            rfiAnswerRef: {
              id: selectedRfiAnswer.answerRef.recordId,
              businessVersion: selectedRfiAnswer.answerRef.businessVersion,
            },
          }
        : {}),
    };
    // Spec 347: with no signal the request is kept on the phone, with the same ids, and sent when signal returns.
    const keepOnPhone = async () => {
      const kept = await queueOutboxItem(
        inspectionOutboxItem({
          contractId,
          inspectionId: targetId,
          uploadKey: uploadId,
          photo,
          fileVersionId: fileVersionId || null,
          photoFields: { workItemId: item.id, drawingId: drawing.id, drawingBusinessVersion: drawing.businessVersion },
          voiceNotes,
          commandUrl,
          command,
          label: `${item.itemCode} · ${locationGrid.trim()}`,
          now: new Date(),
        }),
      );
      if (!kept) {
        setMessage(outboxCopy.couldNotKeep);
        return;
      }
      setSubmitted(true);
      navigation.clearDirty("site-inspection-request");
      setMessage(outboxCopy.keptOnPhone);
    };
    // Only a browser that says it is offline skips straight to the phone; "unknown" tries the network first.
    if (navigator.onLine === false) {
      try {
        await keepOnPhone();
      } finally {
        setBusy(false);
      }
      return;
    }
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
      if (voiceNotes.length) {
        const savedNotes = await saveSiteVoiceNotes({
          contractId,
          recordType: "inspection-request",
          recordId: targetId,
          notes: voiceNotes,
          csrf,
        });
        if (!savedNotes) {
          if (phoneIsOffline()) return await keepOnPhone();
          setMessage(siteVoiceNoteCopy[locale].uploadFailed);
          return;
        }
        setVoiceNotes(savedNotes);
      }
      const response = await fetch(commandUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ ...command, evidenceFileVersionIds: [evidenceId] }),
      });
      if (response.ok) {
        setSubmitted(true);
        navigation.clearDirty("site-inspection-request");
        const result = await response.json().catch(() => null);
        const inspectionNumber = result?.inspectionNumber;
        markAgentFormSent({
          form: "inspection-request",
          contractId,
          label: Number.isSafeInteger(inspectionNumber) && inspectionNumber > 0 ? String(inspectionNumber) : "",
        });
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
    } catch (error) {
      if (isOfflineError(error, navigator.onLine)) await keepOnPhone();
      else setMessage(copy.messages.interrupted);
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
        className="flex flex-col gap-4 px-4 pb-6 sm:px-6"
        onChange={() => navigation.markDirty("site-inspection-request")}
        onInvalidCapture={() => setManualOpen(true)}
        onSubmit={submit}
      >
        {optionsFromPhone ? (
          <p role="status" className="text-muted-foreground text-sm">
            {outboxCopy.optionsFromPhone.replace("{when}", formatProjectDateTime(optionsFromPhone, locale, timeZone))}
          </p>
        ) : null}
        {navigation.hasUnsavedChanges ? (
          <p role="status" className="text-muted-foreground text-sm">
            {copy.unsavedChanges}
          </p>
        ) : null}
        {contractId && !staged && !submitted ? (
          <SiteInspectionAssistant
            contractId={contractId}
            locale={locale}
            csrf={csrf}
            photo={photo}
            onPhoto={takeAssistantPhoto}
            onDraft={applyAssistantDraft}
            onAvailability={setAssistantOn}
            onFallback={() => setManualOpen(true)}
            onRecording={takeAssistantRecording}
          />
        ) : null}
        {showReview ? (
          <AssistantReviewCard
            id="site-ir-review"
            words={assistantCopy}
            rows={reviewRows}
            observations={assistantNotes?.observations ?? []}
            onEdit={editField}
          >
            {voiceNotes.length ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-muted-foreground text-xs">{siteVoiceNoteCopy[locale].listTitle}</p>
                {voiceNotes.map((note, index) => (
                  // biome-ignore lint/a11y/useMediaCaption: the engineer's own spoken note, no captions exist
                  <audio
                    key={note.id}
                    controls
                    preload="metadata"
                    src={note.url}
                    aria-label={siteVoiceNoteCopy[locale].note.replace("{number}", String(index + 1))}
                    className="h-9 w-full"
                  />
                ))}
              </div>
            ) : null}
          </AssistantReviewCard>
        ) : null}
        {manualHidden ? (
          <Button type="button" variant="link" className="self-start px-0" onClick={() => setManualOpen(true)}>
            {showReview ? assistantCopy.editAll : assistantCopy.byHand}
          </Button>
        ) : null}
        <div hidden={manualHidden} className="flex flex-col gap-4">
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
                      (candidate) =>
                        candidate.id === selected.workItemId && candidate.discipline === selected.discipline,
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
              id="site-ir-work-item"
              aria-required="true"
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
          {drawings.length === 1 && drawing ? (
            <p className="text-muted-foreground text-sm">
              {formCopy.drawing}:{" "}
              <bdi dir="auto">
                {drawing.drawingNumber} · {drawing.title}
              </bdi>
            </p>
          ) : null}
          <Label hidden={drawings.length === 1}>
            {copy.approvedDrawing}
            <NativeSelect
              id="site-ir-drawing"
              aria-required="true"
              disabled={staged}
              value={drawingId}
              onChange={(event) => setDrawingId(event.target.value)}
            >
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
              id="site-ir-location"
              disabled={staged}
              dir="auto"
              value={locationGrid}
              onChange={(event) => setLocationGrid(event.target.value)}
              maxLength={128}
              required
            />
          </Label>
          <Label>
            {copy.activity}
            <VoiceTextarea
              locale={locale}
              id="site-ir-activity"
              disabled={staged}
              dir="auto"
              value={activity}
              onChange={(event) => setActivity(event.target.value)}
              maxLength={255}
              required
            />
          </Label>
          {photo && photoPreview ? (
            <div className="flex items-center gap-3 rounded-md border p-2">
              {/* biome-ignore lint/performance/noImgElement: a local object URL of the engineer's own photo */}
              <img src={photoPreview} alt="" className="size-14 shrink-0 rounded object-cover" />
              <p className="min-w-0 flex-1 text-sm">{formCopy.photoReady}</p>
              {!fileVersionId ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={staged}
                  onClick={() => photoInput.current?.click()}
                >
                  {assistantCopy.changePhoto}
                </Button>
              ) : null}
            </div>
          ) : null}
          <Label hidden={Boolean(photo)}>
            {copy.completedWorkPhoto}
            <FileDropInput
              disabled={staged || Boolean(fileVersionId)}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              ref={photoInput}
              capture="environment"
              required={!fileVersionId && !photo}
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
          </Label>
          {fileVersionId ? <p className="text-muted-foreground text-sm">{copy.evidenceSaved}</p> : null}
          <details className="rounded-md border px-3 py-2" open={inspectionWindowInvalid || undefined}>
            <summary className="cursor-pointer text-sm font-medium">
              {formCopy.moreDetails}
              <span className="text-muted-foreground block text-xs font-normal">{formCopy.moreDetailsHelp}</span>
            </summary>
            <div className="mt-3 flex flex-col gap-4">
              <Label>
                {copy.inspectionType}
                <NativeSelect
                  id="site-ir-type"
                  disabled={staged}
                  value={inspectionType}
                  onChange={(event) => setInspectionType(event.target.value as "standard" | "complex")}
                >
                  <option value="standard">{copy.standard}</option>
                  <option value="complex">{copy.complex}</option>
                </NativeSelect>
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
              <SiteVoiceNoteRecorder
                locale={locale}
                disabled={staged || busy}
                notes={voiceNotes}
                onChange={(notes) => {
                  setVoiceNotes(notes);
                  navigation.markDirty("site-inspection-request");
                }}
              />
            </div>
          </details>
        </div>
        <Button
          type="submit"
          hidden={manualHidden && !showReview}
          disabled={
            busy ||
            submitted ||
            !drawing ||
            !activity.trim() ||
            !locationGrid.trim() ||
            (!fileVersionId && !photo) ||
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
