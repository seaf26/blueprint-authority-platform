"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { markAgentFormSent, useAgentFill } from "@/lib/agent-fill";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { AssistantReviewCard } from "./assistant-review-card";
import { fillHandoff, handoffPictureFile, markupHandoffCopy, takeMarkupHandoff } from "./drawing-markup/markup-handoff";
import { PinPicturePreview } from "./drawing-markup/pin-picture-preview";
import { issueAssistantCopy } from "./site-assistant-copy";
import { type SiteAssistantNotes, SiteInspectionAssistant } from "./site-inspection-assistant";

/** Spec 351: what the RFI assistant fills in. The drawing is always one of this form's own options. */
type RfiDraft = { drawingId: string | null; subject: string | null; question: string | null };

type Drawing = { id: string; businessVersion: number; drawingNumber: string; title: string; discipline: string };
type OptionsResponse = { status: string; items?: Drawing[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SiteRfiForm({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteInspection.rfiCompose;
  const navigation = useUnsavedDashboardNavigation(copy.leaveUnsavedConfirm);
  const disciplineLabels = dashboardMessages[locale].siteContractorDrawings.disciplines;
  const direction = locale === "ar" ? "rtl" : "ltr";
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [drawingId, setDrawingId] = useState("");
  const [subject, setSubject] = useState("");
  const [question, setQuestion] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rfiId, setRfiId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [commandId, setCommandId] = useState("");
  const [attachmentFileVersionId, setAttachmentFileVersionId] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Spec 348 phase 5: filled in from a pin on a drawing.
  const [fromPin, setFromPin] = useState<string | null>(null);
  const [pinFile, setPinFile] = useState<File | null>(null);
  const handoffTried = useRef(false);
  // Spec 351, design C: with the assistant on, the full form sits behind "Fill in by hand".
  const [assistantOn, setAssistantOn] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [assistantNotes, setAssistantNotes] = useState<SiteAssistantNotes | null>(null);
  // The form starts on its first drawing; the assistant only hears about a drawing someone actually chose.
  const [drawingChosen, setDrawingChosen] = useState(false);
  const assistantWords = issueAssistantCopy.rfi[locale];
  const drawing = useMemo(() => drawings.find((item) => item.id === drawingId) ?? null, [drawings, drawingId]);
  const locked = Boolean(rfiId);
  const manualHidden = assistantOn && !manualOpen && !locked && !submitted;
  const showReview = manualHidden && assistantNotes !== null;
  // Spec 357: the agent panel fills this form; the person checks the review card and presses Send.
  useAgentFill("rfi", contractId || null, state === "ready" && assistantOn, (fill) => {
    if (fill.photo) takeAssistantPhoto(fill.photo);
    applyAssistantDraft(fill.draft as RfiDraft, { observations: fill.observations });
    window.setTimeout(
      () => document.querySelector("[data-testid=site-rfi-review]")?.scrollIntoView({ block: "center" }),
      300,
    );
  });
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-rfi-options`, { cache: "no-store" })
      .then(async (response) => ({
        response,
        body: (await response.json().catch(() => null)) as OptionsResponse | null,
      }))
      .then(({ response, body }) => {
        if (!alive) return;
        if (response.status === 401) return setState("hidden");
        if (response.status === 403 || response.status === 404) return setState("hidden");
        if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
        setDrawings(body.items);
        setDrawingId(body.items[0]?.id ?? "");
        setState("ready");
      })
      .catch(() => alive && setState("unavailable"));
    return () => {
      alive = false;
    };
  }, [contractId]);

  useEffect(() => {
    if (state !== "ready" || !contractId || handoffTried.current) return;
    handoffTried.current = true;
    const handoff = takeMarkupHandoff("rfi", contractId);
    if (!handoff) return;
    const words = markupHandoffCopy[locale];
    if (drawings.some((item) => item.id === handoff.shopDrawingId)) {
      setDrawingId(handoff.shopDrawingId);
      setDrawingChosen(true);
    }
    setSubject(fillHandoff(words.subject, handoff, locale).slice(0, 255));
    setQuestion(fillHandoff(words.body, handoff, locale));
    setFromPin(fillHandoff(words.filledFrom, handoff, locale));
    navigation.markDirty("site-rfi-compose");
    void handoffPictureFile(handoff).then((picture) => {
      if (!picture) return;
      setFile(picture);
      setPinFile(picture);
    });
    window.requestAnimationFrame(() => document.getElementById("site-rfi-form")?.scrollIntoView({ block: "start" }));
  }, [state, contractId, drawings, locale, navigation]);

  // Tapping a review line opens the full form at that field.
  function editField(id: string) {
    setManualOpen(true);
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      field?.scrollIntoView({ block: "center" });
      field?.focus();
    });
  }

  // Spec 351: the photo taken in the assistant panel is the RFI's supporting file.
  function takeAssistantPhoto(picture: File) {
    setFile(picture);
    setPinFile(null);
    navigation.markDirty("site-rfi-compose");
    try {
      const transfer = new DataTransfer();
      transfer.items.add(picture);
      if (fileInputRef.current) fileInputRef.current.files = transfer.files;
    } catch {
      // Older browsers cannot set a file input; the photo is still kept in state for sending.
    }
  }

  function applyAssistantDraft(draft: RfiDraft, notes: SiteAssistantNotes) {
    setAssistantNotes(notes);
    // No drawing that fits: the engineer chooses one, rather than keeping the form's first drawing by default.
    const fits = Boolean(draft.drawingId && drawings.some((item) => item.id === draft.drawingId));
    setDrawingId(fits && draft.drawingId ? draft.drawingId : "");
    setDrawingChosen(fits);
    setSubject((draft.subject ?? "").slice(0, 255));
    setQuestion((draft.question ?? "").slice(0, 10000));
    navigation.markDirty("site-rfi-compose");
  }

  function reset() {
    navigation.clearDirty("site-rfi-compose");
    setAssistantNotes(null);
    setManualOpen(false);
    setDrawingChosen(false);
    setSubject("");
    setQuestion("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    setFile(null);
    setRfiId("");
    setUploadCommandId("");
    setCommandId("");
    setAttachmentFileVersionId("");
    setSubmitted(false);
    setMessage("");
    setFromPin(null);
    setPinFile(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contractId || !drawing || !subject.trim() || !question.trim() || submitted) return;
    setBusy(true);
    setMessage("");
    const target = rfiId || crypto.randomUUID();
    const uploadKey = uploadCommandId || crypto.randomUUID();
    const commandKey = commandId || crypto.randomUUID();
    setRfiId(target);
    setUploadCommandId(uploadKey);
    setCommandId(commandKey);

    try {
      let evidenceId = attachmentFileVersionId;
      if (!evidenceId && file) {
        const body = new FormData();
        body.append("file", file, file.name);
        const upload = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site-rfis/${target}/question-attachments`,
          {
            method: "POST",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": uploadKey },
            body,
          },
        );
        const uploaded = await upload.json().catch(() => null);
        if (!upload.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
          setMessage(upload.status === 409 ? copy.messages.attachmentChanged : copy.messages.attachmentUnconfirmed);
          return;
        }
        evidenceId = uploaded.fileVersionId;
        setAttachmentFileVersionId(evidenceId);
      }

      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/site-rfis/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({
          rfiId: target,
          commandId: commandKey,
          subject: subject.trim(),
          question: question.trim(),
          drawingId: drawing.id,
          drawingBusinessVersion: drawing.businessVersion,
          attachmentFileVersionIds: evidenceId ? [evidenceId] : [],
        }),
      });
      if (response.ok) {
        setSubmitted(true);
        markAgentFormSent({ form: "rfi", contractId, label: "" });
        setMessage(copy.messages.submitted);
        navigation.clearDirty("site-rfi-compose");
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

  let submitLabel: string = copy.buttons.submit;
  if (locked) submitLabel = copy.buttons.retry;
  if (submitted) submitLabel = copy.buttons.submitted;
  if (busy) submitLabel = copy.buttons.submitting;

  if (state === "hidden") return null;
  return (
    <Card lang={locale} dir={direction}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent>
        {navigation.hasUnsavedChanges ? (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {copy.unsavedChanges}
          </p>
        ) : null}
        {state === "loading" ? <p role="status">{copy.loading}</p> : null}
        {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
        {state === "ready" && drawings.length === 0 ? <p role="status">{copy.noDrawings}</p> : null}
        {state === "ready" && drawings.length > 0 ? (
          <form
            className="flex flex-col gap-4"
            onChange={() => navigation.markDirty("site-rfi-compose")}
            onSubmit={(event) => void submit(event)}
            onInvalidCapture={() => setManualOpen(true)}
          >
            {fromPin ? (
              <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
                {fromPin}
              </p>
            ) : null}
            {contractId && !locked && !submitted ? (
              <SiteInspectionAssistant<RfiDraft>
                contractId={contractId}
                locale={locale}
                csrf={csrf}
                photo={file?.type.startsWith("image/") ? file : null}
                onPhoto={takeAssistantPhoto}
                onDraft={applyAssistantDraft}
                onAvailability={setAssistantOn}
                onFallback={() => setManualOpen(true)}
                endpoint="site-issue-assistant/rfi"
                words={assistantWords}
                currentForm={() => ({ drawingId: drawingChosen ? drawingId : "", subject, question })}
                testId="site-rfi-assistant"
              />
            ) : null}
            {showReview ? (
              <AssistantReviewCard
                id="site-rfi-review"
                words={assistantWords}
                observations={assistantNotes?.observations ?? []}
                onEdit={editField}
                rows={[
                  {
                    field: "site-rfi-drawing",
                    label: copy.relatedDrawing,
                    value: drawing ? `${drawing.drawingNumber} · ${drawing.title}` : "",
                    missing: assistantWords.chooseDrawing,
                  },
                  { field: "site-rfi-subject", label: copy.subject, value: subject.trim() },
                  { field: "site-rfi-question", label: copy.question, value: question.trim() },
                ]}
              />
            ) : null}
            {manualHidden ? (
              <Button type="button" variant="link" className="self-start px-0" onClick={() => setManualOpen(true)}>
                {showReview ? assistantWords.editAll : assistantWords.byHand}
              </Button>
            ) : null}
            <div hidden={manualHidden} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="site-rfi-drawing">{copy.relatedDrawing}</Label>
                <NativeSelect
                  id="site-rfi-drawing"
                  aria-required="true"
                  value={drawingId}
                  disabled={locked || busy || submitted}
                  onChange={(event) => {
                    setDrawingId(event.target.value);
                    setDrawingChosen(true);
                  }}
                >
                  {drawingId === "" ? (
                    <option value="" disabled>
                      {assistantWords.chooseDrawing}
                    </option>
                  ) : null}
                  {drawings.map((item) => (
                    <option key={item.id} value={item.id} dir="auto">
                      {item.drawingNumber} · {item.title} ·{" "}
                      {disciplineLabels[item.discipline as keyof typeof disciplineLabels] ?? item.discipline} · v
                      {item.businessVersion}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="site-rfi-subject">{copy.subject}</Label>
                <Input
                  id="site-rfi-subject"
                  value={subject}
                  maxLength={255}
                  required
                  disabled={locked || busy || submitted}
                  dir="auto"
                  onChange={(event) => setSubject(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="site-rfi-question">{copy.question}</Label>
                <Textarea
                  id="site-rfi-question"
                  value={question}
                  maxLength={10000}
                  required
                  disabled={locked || busy || submitted}
                  dir="auto"
                  onChange={(event) => setQuestion(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="site-rfi-attachment">{copy.supportingFile}</Label>
                <FileDropInput
                  ref={fileInputRef}
                  id="site-rfi-attachment"
                  type="file"
                  disabled={locked || busy || submitted}
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                {file && pinFile === file ? (
                  <PinPicturePreview
                    file={file}
                    caption={markupHandoffCopy[locale].pictureAttached.replace("{name}", file.name)}
                  />
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2" hidden={manualHidden && !showReview}>
              <Button type="submit" disabled={busy || submitted || state !== "ready" || !drawing}>
                {submitLabel}
              </Button>
              {locked && !busy ? (
                <Button type="button" variant="outline" onClick={reset}>
                  {copy.buttons.newRfi}
                </Button>
              ) : null}
            </div>
            {message ? (
              <p role="status" aria-live="polite">
                {message}
              </p>
            ) : null}
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
