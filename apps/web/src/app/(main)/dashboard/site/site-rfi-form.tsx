"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedDashboardNavigation } from "@/lib/hooks/use-unsaved-dashboard-navigation";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { fillHandoff, handoffPictureFile, markupHandoffCopy, takeMarkupHandoff } from "./drawing-markup/markup-handoff";
import { PinPicturePreview } from "./drawing-markup/pin-picture-preview";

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
  const drawing = useMemo(() => drawings.find((item) => item.id === drawingId) ?? null, [drawings, drawingId]);
  const locked = Boolean(rfiId);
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
    if (drawings.some((item) => item.id === handoff.shopDrawingId)) setDrawingId(handoff.shopDrawingId);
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

  function reset() {
    navigation.clearDirty("site-rfi-compose");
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
          >
            {fromPin ? (
              <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
                {fromPin}
              </p>
            ) : null}
            <div className="flex flex-col gap-2">
              <Label htmlFor="site-rfi-drawing">{copy.relatedDrawing}</Label>
              <NativeSelect
                id="site-rfi-drawing"
                value={drawingId}
                disabled={locked || busy || submitted}
                onChange={(event) => setDrawingId(event.target.value)}
              >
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
              <Input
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
            <div className="flex flex-wrap gap-2">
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
