"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  type Label,
  type OwnerQuestions,
  type PrequalQuestionsCopy,
  prequalQuestionsCopy,
  QUESTION_TYPES,
  type Question,
  type QuestionType,
} from "@/lib/tender/prequal-questions";

function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

const ERRORS: Record<string, keyof PrequalQuestionsCopy> = {
  VERSION_CONFLICT: "conflict",
  LOCKED: "lockedError",
  VALIDATION_FAILED: "invalid",
};

const input = "h-9 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-70";

/** Only the fields the API accepts, with empty hints and unused lists left out. */
function cleaned(question: Question): Question {
  const one: Question = { en: question.en, ar: question.ar, type: question.type, required: question.required };
  if (question.key) one.key = question.key;
  if (question.hintEn?.trim()) one.hintEn = question.hintEn.trim();
  if (question.hintAr?.trim()) one.hintAr = question.hintAr.trim();
  if (question.type === "choice") one.options = (question.options ?? []).map(({ en, ar }) => ({ en, ar }));
  if (question.type === "table") one.columns = (question.columns ?? []).map(({ en, ar }) => ({ en, ar }));
  return one;
}

function LabelList({
  labels,
  disabled,
  addText,
  copy,
  onChange,
}: {
  labels: Label[];
  disabled: boolean;
  addText: string;
  copy: PrequalQuestionsCopy;
  onChange: (labels: Label[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {labels.map((label, index) => (
        <div key={`${index}-${label.key ?? ""}`} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input
            className={input}
            aria-label={copy.english}
            dir="ltr"
            maxLength={120}
            disabled={disabled}
            value={label.en}
            onChange={(e) => onChange(labels.map((one, at) => (at === index ? { ...one, en: e.target.value } : one)))}
          />
          <input
            className={input}
            aria-label={copy.arabic}
            dir="rtl"
            maxLength={120}
            disabled={disabled}
            value={label.ar}
            onChange={(e) => onChange(labels.map((one, at) => (at === index ? { ...one, ar: e.target.value } : one)))}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(labels.filter((_, at) => at !== index))}
          >
            {copy.remove}
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        disabled={disabled}
        onClick={() => onChange([...labels, { en: "", ar: "" }])}
      >
        {addText}
      </Button>
    </div>
  );
}

export function QuestionsEditor({ locale, initial }: { locale: DashboardLocale; initial: OwnerQuestions }) {
  const copy = prequalQuestionsCopy[locale];
  const [state, setState] = useState(initial);
  const [questions, setQuestions] = useState<Question[]>(initial.questions);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const locked = state.locked;

  const update = (index: number, patch: Partial<Question>) =>
    setQuestions((list) => list.map((one, at) => (at === index ? { ...one, ...patch } : one)));
  const move = (index: number, by: number) =>
    setQuestions((list) => {
      const next = [...list];
      const [one] = next.splice(index, 1);
      next.splice(index + by, 0, one);
      return next;
    });

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/tenders/${state.tenderId}/prequalification-questions`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify({ questions: questions.map(cleaned), recordVersion: state.recordVersion }),
      });
      const payload = (await response.json().catch(() => null)) as { code?: string; data?: OwnerQuestions } | null;
      if (response.ok && payload?.data) {
        setState(payload.data);
        setQuestions(payload.data.questions);
        setMessage({ tone: "ok", text: copy.saved });
      } else {
        setMessage({ tone: "error", text: copy[ERRORS[payload?.code ?? ""] ?? "failed"] as string });
      }
    } catch {
      setMessage({ tone: "error", text: copy.failed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {locked ? <p className="rounded-md border border-dashed p-3 text-sm">{copy.locked}</p> : null}
      {questions.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-6">
            <p className="text-muted-foreground text-sm">{copy.none}</p>
            {locked ? null : (
              <Button type="button" className="w-fit" onClick={() => setQuestions(state.starter)}>
                {copy.useStarter}
              </Button>
            )}
          </CardContent>
        </Card>
      ) : null}
      {questions.map((question, index) => (
        <Card key={question.key ?? `new-${index}`}>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              {copy.question} {index + 1}
            </CardTitle>
            {locked ? null : (
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="sm" disabled={index === 0} onClick={() => move(index, -1)}>
                  {copy.up}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={index === questions.length - 1}
                  onClick={() => move(index, 1)}
                >
                  {copy.down}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setQuestions((list) => list.filter((_, at) => at !== index))}
                >
                  {copy.remove}
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              {copy.english}
              <input
                className={input}
                dir="ltr"
                maxLength={300}
                disabled={locked}
                value={question.en}
                onChange={(e) => update(index, { en: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {copy.arabic}
              <input
                className={input}
                dir="rtl"
                maxLength={300}
                disabled={locked}
                value={question.ar}
                onChange={(e) => update(index, { ar: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {copy.type}
              <select
                className={input}
                disabled={locked}
                value={question.type}
                onChange={(e) => {
                  const type = e.target.value as QuestionType;
                  update(index, {
                    type,
                    options:
                      type === "choice"
                        ? (question.options ?? [
                            { en: "", ar: "" },
                            { en: "", ar: "" },
                          ])
                        : null,
                    columns: type === "table" ? (question.columns ?? [{ en: "", ar: "" }]) : null,
                  });
                }}
              >
                {QUESTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {copy.types[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={question.required}
                onChange={(e) => update(index, { required: e.target.checked })}
              />
              {copy.required}
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {copy.hintEn}
              <input
                className={input}
                dir="ltr"
                maxLength={300}
                disabled={locked}
                value={question.hintEn ?? ""}
                onChange={(e) => update(index, { hintEn: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {copy.hintAr}
              <input
                className={input}
                dir="rtl"
                maxLength={300}
                disabled={locked}
                value={question.hintAr ?? ""}
                onChange={(e) => update(index, { hintAr: e.target.value })}
              />
            </label>
            {question.type === "choice" ? (
              <div className="flex flex-col gap-2 md:col-span-2">
                <span className="text-sm">{copy.options}</span>
                <LabelList
                  labels={question.options ?? []}
                  disabled={locked}
                  addText={copy.addOption}
                  copy={copy}
                  onChange={(options) => update(index, { options })}
                />
              </div>
            ) : null}
            {question.type === "table" ? (
              <div className="flex flex-col gap-2 md:col-span-2">
                <span className="text-sm">{copy.columns}</span>
                <LabelList
                  labels={question.columns ?? []}
                  disabled={locked}
                  addText={copy.addColumn}
                  copy={copy}
                  onChange={(columns) => update(index, { columns })}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ))}
      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-destructive text-sm" : "text-sm"}
        >
          {message.text}
        </p>
      ) : null}
      {locked ? null : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || questions.length >= 40}
            onClick={() => setQuestions((list) => [...list, { en: "", ar: "", type: "text", required: false }])}
          >
            {copy.addQuestion}
          </Button>
          <Button type="button" disabled={busy} onClick={save}>
            {busy ? copy.saving : copy.save}
          </Button>
        </div>
      )}
    </div>
  );
}
