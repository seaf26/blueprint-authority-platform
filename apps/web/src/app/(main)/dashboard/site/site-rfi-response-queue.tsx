"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";

type ResponseItem = {
  id: string;
  state: "routed";
  businessVersion: number;
  subject: string;
  question: string;
  discipline: string;
  canAnswer: boolean;
  designRevisionRef: { recordId: string; businessVersion: number };
};
type Inbox = { status: string; items?: ResponseItem[] };
type PendingAnswer = {
  commandId: string;
  answerId: string;
  uploadCommandId: string;
  answer: string;
  requiresReinspection: boolean;
  attachmentFileVersionIds: string[];
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function answerButtonLabel(isBusy: boolean, hasPending: boolean) {
  if (isBusy) return "Issuing…";
  if (hasPending) return "Retry answer";
  return "Issue answer";
}

export function SiteRfiResponseQueue({ locale }: { locale: DashboardLocale }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [items, setItems] = useState<ResponseItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reinspectionChoices, setReinspectionChoices] = useState<Record<string, boolean | undefined>>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [pending, setPending] = useState<Record<string, PendingAnswer>>({});
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const reinspectionCopy = dashboardMessages[locale].siteInspection.reinspection;
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

  const refresh = useCallback(async (id: string, alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(id)}/site-rfi-response-options`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as Inbox | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items)) return setState("unavailable");
      setItems(body.items);
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(contractId, () => alive);
    return () => {
      alive = false;
    };
  }, [contractId, refresh]);

  async function answer(item: ResponseItem) {
    if (!contractId || !item.canAnswer) return;
    const pendingAnswer = pending[item.id];
    const requiresReinspection = pendingAnswer?.requiresReinspection ?? reinspectionChoices[item.id];
    if (typeof requiresReinspection !== "boolean") {
      setMessage(reinspectionCopy.consultantChoice);
      return;
    }
    let value = pendingAnswer ?? {
      commandId: crypto.randomUUID(),
      answerId: crypto.randomUUID(),
      uploadCommandId: crypto.randomUUID(),
      answer: drafts[item.id] ?? "",
      requiresReinspection,
      attachmentFileVersionIds: [],
    };
    if (!value.answer.trim()) {
      setMessage("Write an answer before issuing it.");
      return;
    }
    setPending((previous) => ({ ...previous, [item.id]: value }));
    setBusy(item.id);
    setMessage("");
    try {
      const file = files[item.id];
      if (file && value.attachmentFileVersionIds.length === 0) {
        const body = new FormData();
        body.append("file", file, file.name);
        const upload = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/site-rfis/${encodeURIComponent(item.id)}/answers/${encodeURIComponent(value.answerId)}/attachments`,
          {
            method: "POST",
            headers: { "X-CSRF-Token": csrf, "Idempotency-Key": value.uploadCommandId },
            body,
          },
        );
        const uploaded = await upload.json().catch(() => null);
        if (!upload.ok || !UUID.test(uploaded?.fileVersionId ?? "")) {
          setMessage("The answer file was not confirmed. Retry with the same file and keep this answer open.");
          return;
        }
        value = { ...value, attachmentFileVersionIds: [uploaded.fileVersionId] };
        setPending((previous) => ({ ...previous, [item.id]: value }));
      }
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-rfis/${encodeURIComponent(item.id)}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            commandId: value.commandId,
            answerId: value.answerId,
            answer: value.answer,
            requiresReinspection: value.requiresReinspection,
            attachmentFileVersionIds: value.attachmentFileVersionIds,
            businessVersion: item.businessVersion,
          }),
        },
      );
      if (response.ok) {
        setPending((previous) => {
          const next = { ...previous };
          delete next[item.id];
          return next;
        });
        setDrafts((previous) => {
          const next = { ...previous };
          delete next[item.id];
          return next;
        });
        setFiles((previous) => ({ ...previous, [item.id]: null }));
        setMessage("Answer issued against the current Design revision.");
        await refresh(contractId);
      } else if (response.status === 409) {
        setMessage("The question or Design source changed. Refresh the inbox before issuing an answer.");
        await refresh(contractId);
      } else if (response.status === 403 || response.status === 404) {
        setMessage("Your current access does not allow this answer. Refresh the inbox.");
        await refresh(contractId);
      } else {
        setMessage("The answer was not confirmed. Retry with the same text to keep the request safe.");
      }
    } catch {
      setMessage("The connection was interrupted. Retry with the same text to keep the request safe.");
    } finally {
      setBusy("");
    }
  }

  if (state === "hidden") return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Questions for Design review</CardTitle>
        <CardDescription>
          Issue a formal response to a routed Site question using its exact current approved Design revision.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state === "loading" ? <p role="status">Loading routed questions…</p> : null}
        {state === "unavailable" ? (
          <p role="status">The response inbox is temporarily unavailable. Refresh to try again.</p>
        ) : null}
        {state === "ready" && items.length === 0 ? (
          <p role="status">No routed questions are waiting for a Design response.</p>
        ) : null}
        {items.map((item) => (
          <article key={item.id} id={`site-rfi-response-${item.id}`} className="rounded-md border p-4">
            <h3 className="font-medium">{item.subject}</h3>
            <p className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">{item.question}</p>
            <p className="text-muted-foreground mt-2 text-xs">
              {item.discipline} · Design revision {item.designRevisionRef.businessVersion}
            </p>
            {item.canAnswer ? (
              <div className="mt-3 flex flex-col gap-3">
                <label htmlFor={`site-rfi-answer-${item.id}`} className="text-sm font-medium">
                  Formal answer
                </label>
                <Textarea
                  id={`site-rfi-answer-${item.id}`}
                  maxLength={10000}
                  rows={4}
                  disabled={busy === item.id || Boolean(pending[item.id])}
                  value={pending[item.id]?.answer ?? drafts[item.id] ?? ""}
                  onChange={(event) => setDrafts((previous) => ({ ...previous, [item.id]: event.target.value }))}
                />
                <fieldset className="flex flex-col gap-2" disabled={busy === item.id || Boolean(pending[item.id])}>
                  <legend className="text-sm font-medium">{reinspectionCopy.consultantChoice}</legend>
                  <label htmlFor={`site-rfi-reinspection-yes-${item.id}`} className="flex items-center gap-2 text-sm">
                    <Input
                      id={`site-rfi-reinspection-yes-${item.id}`}
                      type="radio"
                      name={`site-rfi-reinspection-${item.id}`}
                      checked={reinspectionChoices[item.id] === true}
                      onChange={() => setReinspectionChoices((previous) => ({ ...previous, [item.id]: true }))}
                    />
                    {reinspectionCopy.yes}
                  </label>
                  <label htmlFor={`site-rfi-reinspection-no-${item.id}`} className="flex items-center gap-2 text-sm">
                    <Input
                      id={`site-rfi-reinspection-no-${item.id}`}
                      type="radio"
                      name={`site-rfi-reinspection-${item.id}`}
                      checked={reinspectionChoices[item.id] === false}
                      onChange={() => setReinspectionChoices((previous) => ({ ...previous, [item.id]: false }))}
                    />
                    {reinspectionCopy.no}
                  </label>
                </fieldset>
                <label htmlFor={`site-rfi-answer-attachment-${item.id}`} className="text-sm font-medium">
                  Supporting file (optional)
                </label>
                <Input
                  id={`site-rfi-answer-attachment-${item.id}`}
                  type="file"
                  disabled={busy === item.id || Boolean(pending[item.id])}
                  onChange={(event) =>
                    setFiles((previous) => ({ ...previous, [item.id]: event.target.files?.[0] ?? null }))
                  }
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    disabled={busy === item.id || !(pending[item.id]?.answer ?? drafts[item.id] ?? "").trim()}
                    onClick={() => void answer(item)}
                  >
                    {answerButtonLabel(busy === item.id, Boolean(pending[item.id]))}
                  </Button>
                  {pending[item.id] ? (
                    <span className="text-muted-foreground text-xs">Retry preserves the same answer request.</span>
                  ) : null}
                </div>
              </div>
            ) : (
              <p role="status" className="mt-3 text-sm text-amber-700">
                The linked Design source is no longer current. This question is read-only until its source is corrected.
              </p>
            )}
          </article>
        ))}
        {message ? (
          <p role="status" aria-live="polite">
            {message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
