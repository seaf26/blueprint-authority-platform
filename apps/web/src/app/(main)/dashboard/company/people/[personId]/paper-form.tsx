"use client";

import { useState } from "react";

import {
  PAPER_FILE_MAX,
  PAPER_FILE_TYPES,
  PAPER_KINDS,
  type PersonPaper,
  type PersonRecord,
  paperKindName,
  paperName,
  type SendResult,
  sendPeople,
} from "@/lib/company/people";
import { companyPeopleCopy, peopleError } from "@/lib/i18n/company-people-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { FormDialog, FormField, fieldClass } from "../form-parts";

export type PaperTask = { do: "add" } | { do: "renew"; paper: PersonPaper } | { do: "edit"; paper: PersonPaper };

/** Add a paper, add the new one in place of an old one, or correct the details of one. The HR Officer only. */
export function PaperForm({
  locale,
  personId,
  task,
  onClose,
  onSaved,
  onConflict,
}: {
  readonly locale: DashboardLocale;
  readonly personId: string;
  readonly task: PaperTask;
  readonly onClose: () => void;
  readonly onSaved: (record: PersonRecord) => void;
  readonly onConflict: (text: string) => void;
}) {
  const copy = companyPeopleCopy[locale];
  const paper = task.do === "add" ? null : task.paper;
  const editing = task.do === "edit";
  const [kind, setKind] = useState<string>(paper?.kind ?? "national-id");
  const [title, setTitle] = useState(paper?.title ?? "");
  const [number, setNumber] = useState("");
  const [validUntil, setValidUntil] = useState(editing ? (paper?.validUntil ?? "") : "");
  const [isSafety, setIsSafety] = useState(paper?.isSafety ?? false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (kind === "other" && !title.trim()) return setError(copy.needTitle);
    if (file && (!PAPER_FILE_TYPES.includes(file.type) || file.size > PAPER_FILE_MAX || file.size === 0)) {
      return setError(copy.badFile);
    }
    if (!editing && !file && !number.trim() && !validUntil) return setError(copy.needSomething);
    setPending(true);
    setError(null);
    let result: SendResult<PersonRecord>;
    if (editing && paper) {
      result = await sendPeople<PersonRecord>(`/api/company/people-papers/${paper.id}`, "PUT", {
        paper: {
          title: title.trim() || null,
          number: number.trim() || null,
          validUntil: validUntil || null,
          isSafety,
        },
        recordVersion: paper.recordVersion,
      });
    } else {
      const form = new FormData();
      form.set("kind", kind);
      form.set("title", title.trim());
      form.set("number", number.trim());
      form.set("valid_until", validUntil);
      form.set("is_safety", isSafety ? "1" : "0");
      form.set("replaces_paper_id", paper?.id ?? "");
      if (file) form.set("file", file, file.name);
      result = await sendPeople<PersonRecord>(`/api/company/people/${personId}/papers`, "POST", form);
    }
    setPending(false);
    if (result.ok) return onSaved(result.data);
    const text = peopleError(copy, result.status, result.code);
    if (result.code === "VERSION_CONFLICT") return onConflict(text);
    setError(text);
  }

  const heading = paper ? paperName(paper, locale) : null;
  return (
    <FormDialog
      open
      onClose={onClose}
      locale={locale}
      copy={copy}
      title={
        task.do === "add"
          ? copy.addPaper
          : `${task.do === "renew" ? copy.renewTitle : copy.editPaperTitle}: ${heading ?? ""}`
      }
      hint={task.do === "renew" ? copy.renewHint : editing ? copy.editPaperHint : undefined}
      error={error}
      pending={pending}
      onSubmit={() => void save()}
    >
      {task.do === "add" ? (
        <FormField label={copy.paperKind} wide>
          <select className={fieldClass} value={kind} onChange={(event) => setKind(event.target.value)}>
            {PAPER_KINDS.map((choice) => (
              <option key={choice} value={choice}>
                {paperKindName(choice, locale)}
              </option>
            ))}
          </select>
        </FormField>
      ) : null}
      <FormField label={kind === "other" ? copy.paperTitle : copy.paperTitleOptional} wide>
        <input
          className={fieldClass}
          dir="auto"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </FormField>
      <FormField label={copy.paperNumber} hint={editing && paper?.hasNumber ? copy.paperNumberKeep : undefined}>
        <input
          autoComplete="off"
          className={fieldClass}
          dir="ltr"
          maxLength={60}
          value={number}
          onChange={(event) => setNumber(event.target.value)}
        />
      </FormField>
      <FormField label={copy.paperEnds} hint={copy.paperEndsHint}>
        <input
          className={fieldClass}
          type="date"
          value={validUntil}
          onChange={(event) => setValidUntil(event.target.value)}
        />
      </FormField>
      {kind === "other" ? (
        <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
          <input
            checked={isSafety}
            className="size-5 shrink-0"
            type="checkbox"
            onChange={(event) => setIsSafety(event.target.checked)}
          />
          {copy.isSafety}
        </label>
      ) : null}
      {editing ? null : (
        <FormField label={copy.file} wide>
          <input
            accept={PAPER_FILE_TYPES.join(",")}
            className={fieldClass}
            type="file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </FormField>
      )}
    </FormDialog>
  );
}
