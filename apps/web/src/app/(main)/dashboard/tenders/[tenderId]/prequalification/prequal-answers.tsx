"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  type Answers,
  type AnswerValue,
  type ContractorAnswers,
  hintOf,
  prequalQuestionsCopy,
  type Question,
  textOf,
} from "@/lib/tender/prequal-questions";

function csrfToken(): string {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : "";
}

const input = "h-9 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-70";

/** Numbers typed as text are sent as numbers; blank answers are left out. */
function outgoing(questions: Question[], answers: Answers): Answers {
  const out: Answers = {};
  for (const question of questions) {
    const key = question.key ?? "";
    const value = answers[key];
    if (value === undefined || value === "") continue;
    if (question.type === "number") {
      const number = Number(String(value).replace(/,/g, ""));
      out[key] = Number.isFinite(number) ? number : String(value);
    } else if (question.type === "table" && Array.isArray(value)) {
      const rows = value.filter((row) => Object.values(row).some((cell) => cell.trim() !== ""));
      if (rows.length > 0) out[key] = rows;
    } else out[key] = value;
  }
  return out;
}

function Field({
  question,
  value,
  disabled,
  locale,
  onChange,
}: {
  question: Question;
  value: AnswerValue | undefined;
  disabled: boolean;
  locale: DashboardLocale;
  onChange: (value: AnswerValue) => void;
}) {
  const copy = prequalQuestionsCopy[locale];
  if (question.type === "yes-no" || question.type === "choice") {
    const options =
      question.type === "yes-no"
        ? [
            { key: "yes", label: copy.yes },
            { key: "no", label: copy.no },
          ]
        : (question.options ?? []).map((option) => ({ key: option.key ?? "", label: textOf(option, locale) }));
    return (
      <select
        aria-label={textOf(question, locale)}
        className={input}
        disabled={disabled}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{copy.choose}</option>
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  if (question.type === "table") {
    const columns = question.columns ?? [];
    const rows = Array.isArray(value) && value.length > 0 ? value : [{}];
    const setCell = (rowIndex: number, column: string, cell: string) =>
      onChange(rows.map((row, at) => (at === rowIndex ? { ...row, [column]: cell } : row)));
    return (
      <div className="flex flex-col gap-2">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key} className="px-1 pb-1 text-start font-medium">
                    {textOf(column, locale)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                // Rows have no identity of their own; the position is the row.
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
                <tr key={rowIndex}>
                  {columns.map((column) => (
                    <td key={column.key} className="px-1 py-0.5">
                      <input
                        className={input}
                        dir="auto"
                        maxLength={300}
                        disabled={disabled}
                        aria-label={textOf(column, locale)}
                        value={row[column.key ?? ""] ?? ""}
                        onChange={(e) => setCell(rowIndex, column.key ?? "", e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {disabled ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            disabled={rows.length >= 30}
            onClick={() => onChange([...rows, {}])}
          >
            {copy.addRow}
          </Button>
        )}
      </div>
    );
  }
  return (
    <input
      aria-label={textOf(question, locale)}
      className={input}
      dir="auto"
      inputMode={question.type === "number" ? "decimal" : undefined}
      maxLength={question.type === "number" ? 20 : 2000}
      disabled={disabled}
      value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function PrequalAnswers({ locale, initial }: { locale: DashboardLocale; initial: ContractorAnswers }) {
  const copy = prequalQuestionsCopy[locale];
  const [state, setState] = useState(initial);
  const [answers, setAnswers] = useState<Answers>(initial.answers);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const missing = state.questions.filter((question) => state.missingRequired.includes(question.key ?? ""));

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/tenders/${state.tenderId}/prequalification-answers`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
        body: JSON.stringify({ answers: outgoing(state.questions, answers), recordVersion: state.recordVersion }),
      });
      const payload = (await response.json().catch(() => null)) as { code?: string; data?: ContractorAnswers } | null;
      if (response.ok && payload?.data) {
        setState(payload.data);
        setAnswers(payload.data.answers);
        setMessage({ tone: "ok", text: copy.saved });
      } else {
        const key = { VERSION_CONFLICT: "conflict", LOCKED: "contractorLocked", VALIDATION_FAILED: "invalidAnswers" }[
          payload?.code ?? ""
        ];
        setMessage({ tone: "error", text: key ? copy[key as "conflict"] : copy.failed });
      }
    } catch {
      setMessage({ tone: "error", text: copy.failed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.contractorTitle}</CardTitle>
        <CardDescription>{state.editable ? copy.contractorIntro : copy.contractorLocked}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className={missing.length ? "text-sm text-amber-700 dark:text-amber-400" : "text-muted-foreground text-sm"}>
          {missing.length
            ? `${copy.missing} ${missing.map((question) => textOf(question, locale)).join("، ")}`
            : copy.allAnswered}
        </p>
        {state.questions.map((question, index) => {
          const hint = hintOf(question, locale);
          return (
            <div key={question.key} className="flex flex-col gap-1">
              <span className="font-medium text-sm">
                {index + 1}. {textOf(question, locale)}
                {question.required ? <span className="text-destructive"> *</span> : null}
              </span>
              {hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
              <Field
                question={question}
                value={answers[question.key ?? ""]}
                disabled={!state.editable || busy}
                locale={locale}
                onChange={(value) => setAnswers((current) => ({ ...current, [question.key ?? ""]: value }))}
              />
            </div>
          );
        })}
        {message ? (
          <p
            role={message.tone === "error" ? "alert" : "status"}
            className={message.tone === "error" ? "text-destructive text-sm" : "text-sm"}
          >
            {message.text}
          </p>
        ) : null}
        {state.editable ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={busy} onClick={save}>
              {busy ? copy.saving : copy.saveAnswers}
            </Button>
            {state.answeredAt ? (
              <span className="text-muted-foreground text-xs">
                {copy.answeredAt}: <bdi dir="ltr">{state.answeredAt.slice(0, 16).replace("T", " ")} UTC</bdi>
              </span>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
