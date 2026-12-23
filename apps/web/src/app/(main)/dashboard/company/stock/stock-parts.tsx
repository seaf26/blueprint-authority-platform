"use client";

import { type ReactNode, useCallback, useState } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { materialName, type Sent, type StockMaterial, sendStock } from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { type StockCopy, stockCopy, stockError } from "@/lib/i18n/stock-copy";
import { queueOutboxItem } from "@/lib/offline/client";
import { createItem, type OutboxStepInput } from "@/lib/offline/outbox.mjs";

export const box =
  "min-h-11 w-full min-w-0 rounded-md border bg-background px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 md:text-sm";
/** Site staff use these with one thumb, so every button is at least 44 px high. */
export const tall = "min-h-11 px-4";

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as the child.
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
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
  disabled,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm has-disabled:cursor-default has-disabled:opacity-60">
      <input
        type="checkbox"
        className="accent-primary mt-0.5 size-5 shrink-0"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0">
        <span className="font-medium">{label}</span>
        {help ? <span className="text-muted-foreground block text-xs">{help}</span> : null}
      </span>
    </label>
  );
}

export function QuantityInput({
  value,
  unit,
  required = true,
  onChange,
}: {
  value: string;
  unit?: string;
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
      {unit ? (
        <bdi className="text-muted-foreground shrink-0 text-sm" dir="auto">
          {unit}
        </bdi>
      ) : null}
    </span>
  );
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

type Kept = { kind: string; contractId: string | null; label: string; steps: OutboxStepInput[] };

/**
 * One command at a time. With no signal, work done on site is kept on the phone (`keep`) and sent later; steps that
 * only make sense online say they need a connection.
 */
export function useStockSend(locale: DashboardLocale) {
  const copy: StockCopy = stockCopy[locale];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const send = useCallback(
    async <T,>(
      path: string,
      method: "POST" | "PUT",
      body: Record<string, unknown> | FormData,
      keep?: () => Kept,
    ): Promise<Sent<T> | { status: "kept" }> => {
      setBusy(true);
      setNote(null);
      try {
        const sent = await sendStock<T>(path, method, body);
        if (sent.status === "saved") {
          setNote({ tone: "good", text: copy.saved });
          router.refresh();
          return sent;
        }
        if (sent.status === "refused") {
          setNote({ tone: "bad", text: stockError(copy, sent.code) });
          if (["VERSION_CONFLICT", "WRONG_STATE", "NOT_FOUND"].includes(sent.code ?? "")) router.refresh();
          return sent;
        }
        if (!keep) {
          setNote({ tone: "bad", text: copy.needsSignal });
          return sent;
        }
        const kept = await queueOutboxItem(createItem({ ...keep(), id: crypto.randomUUID(), now: new Date() }));
        setNote(kept ? { tone: "good", text: copy.keptOnPhone } : { tone: "bad", text: copy.couldNotKeep });
        return kept ? { status: "kept" } : sent;
      } finally {
        setBusy(false);
      }
    },
    [copy, router],
  );
  return { copy, busy, note, setNote, send, refresh: router.refresh };
}

/** Adds a material, or changes one. The unit is locked by the server once the material was used. */
export function MaterialForm({
  locale,
  material,
  onDone,
}: {
  locale: DashboardLocale;
  material: StockMaterial | null;
  onDone: (id: string | null) => void;
}) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [nameAr, setNameAr] = useState(material?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(material?.nameEn ?? "");
  const [unit, setUnit] = useState(material?.unit ?? "");
  const [active, setActive] = useState(material?.active ?? true);

  async function submit() {
    if (!nameAr.trim() && !nameEn.trim()) {
      setNote({ tone: "bad", text: copy.oneName });
      return;
    }
    const body = { nameAr: nameAr.trim() || null, nameEn: nameEn.trim() || null, unit: unit.trim(), active };
    const sent = material
      ? await send<{ id: string }>(`/materials/${material.id}`, "PUT", {
          ...body,
          recordVersion: material.recordVersion,
        })
      : await send<{ id: string }>("/materials", "POST", body);
    if (sent.status === "saved") onDone(sent.data.id);
  }

  const names = [
    <Field key="ar" label={copy.nameAr}>
      <input
        className={box}
        dir="rtl"
        lang="ar"
        maxLength={160}
        value={nameAr}
        onChange={(e) => setNameAr(e.target.value)}
      />
    </Field>,
    <Field key="en" label={copy.nameEn}>
      <input
        className={box}
        dir="ltr"
        lang="en"
        maxLength={160}
        value={nameEn}
        onChange={(e) => setNameEn(e.target.value)}
      />
    </Field>,
  ];
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3 className="font-semibold">{material ? materialName(material, locale) : copy.addMaterial}</h3>
      <div className="grid gap-3 md:grid-cols-3">
        {locale === "ar" ? names : names.toReversed()}
        <Field label={copy.unit} help={copy.unitHint}>
          <input
            className={box}
            dir="auto"
            required
            maxLength={20}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          />
        </Field>
      </div>
      {material ? <Check label={copy.materialActive} checked={active} onChange={setActive} /> : null}
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={tall} disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" className={tall} disabled={busy} onClick={() => onDone(null)}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}
