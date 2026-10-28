"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type Drawing = { id: string; businessVersion: number; drawingNumber: string; title: string; discipline: string };
type OptionsResponse = { status: string; items?: Drawing[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SiteRfiForm() {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [drawingId, setDrawingId] = useState("");
  const [subject, setSubject] = useState("");
  const [question, setQuestion] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rfiId, setRfiId] = useState("");
  const [uploadCommandId, setUploadCommandId] = useState("");
  const [commandId, setCommandId] = useState("");
  const [attachmentFileVersionId, setAttachmentFileVersionId] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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

  function reset() {
    setSubject("");
    setQuestion("");
    setFile(null);
    setRfiId("");
    setUploadCommandId("");
    setCommandId("");
    setAttachmentFileVersionId("");
    setSubmitted(false);
    setMessage("");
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
          setMessage(
            upload.status === 409
              ? "The attachment source changed. Start a new RFI and upload it again."
              : "The attachment was not confirmed. Keep this draft open and retry with the same file.",
          );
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
        setMessage(
          "RFI submitted. It is waiting for Document Controller routing. This answer does not approve work or payment.",
        );
        return;
      }
      if (response.status === 409) {
        setMessage("The drawing or request version changed. Start a new RFI and check the current approved drawing.");
        return;
      }
      setMessage("The RFI was not confirmed. Keep this draft unchanged and retry with the same details.");
    } catch {
      setMessage("The connection was interrupted. Keep this draft unchanged and retry with the same details.");
    } finally {
      setBusy(false);
    }
  }

  let submitLabel = "Submit RFI";
  if (locked) submitLabel = "Retry same RFI";
  if (submitted) submitLabel = "Submitted";
  if (busy) submitLabel = "Submitting…";

  if (state === "hidden") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ask a Site question</CardTitle>
        <CardDescription>Send a formal question about a current approved Contractor drawing.</CardDescription>
      </CardHeader>
      <CardContent>
        {state === "loading" ? <p role="status">Loading current drawing sources…</p> : null}
        {state === "unavailable" ? (
          <p role="status">Current RFI sources are temporarily unavailable. Refresh to try again.</p>
        ) : null}
        {state === "ready" && drawings.length === 0 ? (
          <p role="status">No current approved drawings are available for an RFI on this Contract.</p>
        ) : null}
        {state === "ready" && drawings.length > 0 ? (
          <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="site-rfi-drawing">Related drawing</Label>
              <NativeSelect
                id="site-rfi-drawing"
                value={drawingId}
                disabled={locked || busy || submitted}
                onChange={(event) => setDrawingId(event.target.value)}
              >
                {drawings.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.drawingNumber} · {item.title} · {item.discipline} · v{item.businessVersion}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="site-rfi-subject">Subject</Label>
              <Input
                id="site-rfi-subject"
                value={subject}
                maxLength={255}
                required
                disabled={locked || busy || submitted}
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="site-rfi-question">Question</Label>
              <Textarea
                id="site-rfi-question"
                value={question}
                maxLength={10000}
                required
                disabled={locked || busy || submitted}
                onChange={(event) => setQuestion(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="site-rfi-attachment">Supporting file (optional)</Label>
              <Input
                id="site-rfi-attachment"
                type="file"
                disabled={locked || busy || submitted}
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || submitted || state !== "ready" || !drawing}>
                {submitLabel}
              </Button>
              {locked && !busy ? (
                <Button type="button" variant="outline" onClick={reset}>
                  Start a new RFI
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
