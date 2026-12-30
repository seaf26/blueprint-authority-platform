"use client";

import { type ReactNode, useCallback, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  egp,
  type Named,
  nameOf,
  PAPER_TYPES,
  type Paper,
  type Place,
  type Sent,
  sendAccounting,
} from "@/lib/company/accounting";
import { type AccountingCopy, accountingCopy, accountingError } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { queueOutboxItem } from "@/lib/offline/client";
import { createItem, type OutboxStepInput } from "@/lib/offline/outbox.mjs";

export const box =
  "min-h-11 w-full min-w-0 rounded-md border bg-background px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 md:text-sm";
/** Petty cash is kept on site with one thumb, so every button is at least 44 px high. */
export const tall = "min-h-11 px-4";

export function Field({
  label,
  help,
  className,
  children,
}: {
  label: string;
  help?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as the child.
    <label className={`flex min-w-0 flex-col gap-1.5 text-sm ${className ?? ""}`}>
      <span className="font-medium">{label}</span>
      {children}
      {help ? <span className="text-muted-foreground text-xs">{help}</span> : null}
    </label>
  );
}

export function Check({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm">
      <input
        type="checkbox"
        className="accent-primary mt-0.5 size-5 shrink-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0">
        <span className="font-medium">{label}</span>
        {help ? <span className="text-muted-foreground block text-xs">{help}</span> : null}
      </span>
    </label>
  );
}

export function TextInput({
  value,
  max,
  required,
  dir = "auto",
  onChange,
}: {
  value: string;
  max: number;
  required?: boolean;
  dir?: "auto" | "ltr" | "rtl";
  onChange: (value: string) => void;
}) {
  return (
    <input
      className={box}
      dir={dir}
      autoComplete="off"
      required={required}
      maxLength={max}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function DateInput({
  value,
  min,
  max,
  required = true,
  onChange,
}: {
  value: string;
  min?: string;
  max?: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="date"
      className={box}
      required={required}
      min={min}
      max={max}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function MoneyInput({
  copy,
  value,
  required,
  onChange,
}: {
  copy: AccountingCopy;
  value: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <span className="flex items-center gap-2">
      <input
        className={`${box} tabular-nums`}
        dir="ltr"
        inputMode="decimal"
        autoComplete="off"
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="text-muted-foreground shrink-0 text-sm">{copy.amountUnit}</span>
    </span>
  );
}

export function PaperInput({ onChange }: { onChange: (file: File | null) => void }) {
  return (
    <input
      type="file"
      accept={PAPER_TYPES}
      className={`${box} py-2 file:me-3 file:border-0 file:bg-transparent file:font-medium`}
      onChange={(event) => onChange(event.target.files?.[0] ?? null)}
    />
  );
}

/** An amount in the language of the screen. The digits keep their own direction inside Arabic text. */
export function Money({
  minor,
  locale,
  className,
}: {
  minor: number | null;
  locale: DashboardLocale;
  className?: string;
}) {
  return (
    <bdi dir="ltr" className={`tabular-nums ${className ?? ""}`}>
      {egp(minor, locale)}
    </bdi>
  );
}

export function Facts({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-4">{children}</dl>;
}

export function Fact({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 font-medium break-words">{children}</dd>
      {help ? <dd className="text-muted-foreground text-xs">{help}</dd> : null}
    </div>
  );
}

export function PaperLinks({ copy, files }: { copy: AccountingCopy; files: Paper[] }) {
  return files.map((file, index) => (
    <a
      key={file.id}
      className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
      href={`/api/company/accounting/papers/${file.id}`}
      target="_blank"
      rel="noreferrer"
    >
      {copy.openPaper}
      {files.length > 1 ? ` ${index + 1}` : ""}
    </a>
  ));
}

export type Note = { tone: "good" | "bad"; text: string } | null;

export function NoteLine({ note }: { note: Note }) {
  return (
    <p
      aria-live="polite"
      role={note?.tone === "bad" ? "alert" : "status"}
      className={note ? `text-sm font-medium ${note.tone === "bad" ? "text-destructive" : "text-success"}` : "sr-only"}
    >
      {note ? `${note.tone === "bad" ? "!" : "\u2713"} ${note.text}` : ""}
    </p>
  );
}

export function FormButtons({
  copy,
  busy,
  label,
  onCancel,
}: {
  copy: AccountingCopy;
  busy: boolean;
  label?: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="submit" className={tall} disabled={busy}>
        {busy ? copy.saving : (label ?? copy.save)}
      </Button>
      <Button type="button" variant="outline" className={tall} disabled={busy} onClick={onCancel}>
        {copy.cancel}
      </Button>
    </div>
  );
}

export const placeLabel = (
  places: Pick<Place, "id" | "label">[],
  id: string | null,
  locale: DashboardLocale,
  copy: AccountingCopy,
) => (id === null ? copy.office : (oneLanguage(places.find((place) => place.id === id)?.label ?? "", locale) ?? ""));

export function AccountOptions({
  accounts,
  locale,
}: {
  accounts: ({ id: string } & Named)[];
  locale: DashboardLocale;
}) {
  return accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {nameOf(account, locale)}
    </option>
  ));
}

type Kept = { kind: string; contractId: string | null; label: string; steps: OutboxStepInput[] };

/**
 * One command at a time. With no signal, only what is written on site is kept on the phone (`keep`) and sent later;
 * everything else says it needs a connection.
 */
export function useAccountingSend(locale: DashboardLocale) {
  const copy = accountingCopy[locale];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const send = useCallback(
    async <T = { id: string; recordVersion: number }>(
      path: string,
      method: "POST" | "PUT",
      body: Record<string, unknown> | FormData,
      options: { keep?: () => Kept; more?: boolean } = {},
    ): Promise<Sent<T> | { status: "kept" }> => {
      setBusy(true);
      setNote(null);
      try {
        const sent = await sendAccounting<T>(path, method, body);
        if (sent.status === "saved") {
          // `more`: another command follows at once, so nothing is announced yet.
          if (!options.more) {
            setNote({ tone: "good", text: copy.saved });
            router.refresh();
          }
          return sent;
        }
        if (sent.status === "refused") {
          setNote({ tone: "bad", text: accountingError(copy, sent.code) });
          if (["VERSION_CONFLICT", "WRONG_STATE", "NOT_FOUND"].includes(sent.code ?? "")) router.refresh();
          return sent;
        }
        if (!options.keep) {
          setNote({ tone: "bad", text: copy.needsSignal });
          return sent;
        }
        const kept = await queueOutboxItem(createItem({ ...options.keep(), id: crypto.randomUUID(), now: new Date() }));
        setNote(kept ? { tone: "good", text: copy.keptOnPhone } : { tone: "bad", text: copy.couldNotKeep });
        return kept ? { status: "kept" } : sent;
      } finally {
        setBusy(false);
      }
    },
    [copy, router],
  );

  /** Adds a photo or PDF to a bill, a payment or a receipt. */
  const addPaper = useCallback(
    async (kind: "bill" | "payment" | "petty", ownerId: string, file: File, options: { more?: boolean } = {}) => {
      const form = new FormData();
      form.set("file", file, file.name);
      return (await send<{ id: string }>(`/papers/${kind}/${ownerId}`, "POST", form, options)).status === "saved";
    },
    [send],
  );
  return { copy, busy, note, setNote, send, addPaper, refresh: router.refresh };
}

/** A decision with a reason, such as "send back" or "cancel": the reason box opens under the button. */
export function ReasonStep({
  copy,
  busy,
  label,
  help,
  field,
  onSend,
}: {
  copy: AccountingCopy;
  busy: boolean;
  label: string;
  help?: string;
  field?: string;
  onSend: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) {
    return (
      <Button type="button" variant="outline" className={tall} disabled={busy} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <form
      className="flex w-full flex-col gap-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSend(reason.trim());
      }}
    >
      <Field label={field ?? copy.reason} help={help}>
        <TextInput value={reason} max={300} required onChange={setReason} />
      </Field>
      <FormButtons copy={copy} busy={busy} label={label} onCancel={() => setOpen(false)} />
    </form>
  );
}

/** The rules the entries follow until the accountant confirms them: said before starting, and beside the file. */
export function AccountantChecks({ locale }: { locale: DashboardLocale }) {
  const words = accountingCopy[locale].checks;
  return (
    <div className="bg-muted/40 rounded-lg border p-4 text-sm">
      <p className="font-medium">{words.title}</p>
      <p className="text-muted-foreground mt-1">{words.help}</p>
      <ul className="mt-3 list-disc space-y-1.5 ps-5">
        {words.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
