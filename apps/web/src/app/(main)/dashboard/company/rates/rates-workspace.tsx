"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  csvToItems,
  DISCIPLINES,
  type Discipline,
  downloadCsv,
  fill,
  libraryToCsv,
  money,
  numberFrom,
  PART_KINDS,
  type PartKind,
  partsCost,
  plain,
  type RateItem,
  type RateItemInput,
  type RateLibrary,
  type RatePart,
  ratesCopy,
  sendRates,
} from "@/lib/company/rates";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const box = "h-9 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-70";

/** Numbers are typed as text so the box can hold "1,250" or a half-typed "0." until saved. */
type PartDraft = Omit<RatePart, "quantity" | "wastePct" | "unitCost"> & {
  quantity: string;
  wastePct: string;
  unitCost: string;
};
type Draft = Omit<RateItemInput, "outputPerDay" | "parts"> & { outputPerDay: string; parts: PartDraft[] };

const blank: Draft = {
  code: "",
  description: "",
  unit: "",
  discipline: null,
  crew: null,
  outputPerDay: "",
  notes: null,
  parts: [],
};

const toDraft = (item: RateItem): Draft => ({
  code: item.code,
  description: item.description,
  unit: item.unit,
  discipline: item.discipline,
  crew: item.crew,
  outputPerDay: item.outputPerDay === null ? "" : String(item.outputPerDay),
  notes: item.notes,
  parts: item.parts.map((part) => ({
    ...part,
    quantity: String(part.quantity),
    wastePct: String(part.wastePct),
    unitCost: String(part.unitCost),
  })),
});

const toParts = (parts: PartDraft[]): RatePart[] =>
  parts.map((part) => ({
    kind: part.kind,
    name: part.name.trim(),
    unit: part.unit.trim(),
    quantity: numberFrom(part.quantity) ?? 0,
    wastePct: numberFrom(part.wastePct) ?? 0,
    unitCost: numberFrom(part.unitCost) ?? 0,
  }));

const toInput = (draft: Draft): RateItemInput => ({
  code: draft.code.trim(),
  description: draft.description.trim(),
  unit: draft.unit.trim(),
  discipline: draft.discipline,
  crew: draft.crew?.trim() || null,
  outputPerDay: numberFrom(draft.outputPerDay),
  notes: draft.notes?.trim() || null,
  parts: toParts(draft.parts),
});

function ItemForm({
  locale,
  initial,
  busy,
  onSave,
  onCancel,
}: {
  locale: DashboardLocale;
  initial: Draft;
  busy: boolean;
  onSave: (input: RateItemInput) => void;
  onCancel: () => void;
}) {
  const copy = ratesCopy[locale];
  const [draft, setDraft] = useState(initial);
  const cost = partsCost(toParts(draft.parts));
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const setPart = (index: number, patch: Partial<PartDraft>) =>
    setDraft((current) => ({
      ...current,
      parts: current.parts.map((part, at) => (at === index ? { ...part, ...patch } : part)),
    }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(toInput(draft));
      }}
    >
      <div className="grid gap-3 md:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm">
          {copy.code}
          <input
            className={box}
            dir="ltr"
            required
            maxLength={40}
            value={draft.code}
            onChange={(e) => set({ code: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm md:col-span-3">
          {copy.description}
          <input
            className={box}
            dir="auto"
            required
            maxLength={300}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {copy.unit}
          <input
            className={box}
            dir="auto"
            required
            maxLength={20}
            value={draft.unit}
            onChange={(e) => set({ unit: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {copy.discipline}
          <select
            className={box}
            value={draft.discipline ?? ""}
            onChange={(e) => set({ discipline: (e.target.value || null) as Discipline | null })}
          >
            <option value="">{copy.none}</option>
            {DISCIPLINES.map((discipline) => (
              <option key={discipline} value={discipline}>
                {copy.disciplines[discipline]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {copy.outputPerDay}
          <input
            className={box}
            dir="ltr"
            inputMode="decimal"
            value={draft.outputPerDay}
            onChange={(e) => set({ outputPerDay: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {copy.crew}
          <input
            className={box}
            dir="auto"
            maxLength={160}
            value={draft.crew ?? ""}
            onChange={(e) => set({ crew: e.target.value })}
          />
        </label>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{copy.parts}</legend>
        {draft.parts.map((part, index) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: parts have no identity of their own; the position is the part.
            key={index}
            className="grid items-end gap-2 rounded-md border p-2 sm:grid-cols-[8rem_minmax(10rem,2fr)_5rem_6rem_5rem_7rem_auto]"
          >
            <label className="flex flex-col gap-1 text-xs">
              {copy.kind}
              <select
                className={box}
                value={part.kind}
                onChange={(e) => setPart(index, { kind: e.target.value as PartKind })}
              >
                {PART_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {copy.kinds[kind]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              {copy.name}
              <input
                className={box}
                dir="auto"
                required
                maxLength={160}
                value={part.name}
                onChange={(e) => setPart(index, { name: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              {copy.unit}
              <input
                className={box}
                dir="auto"
                required
                maxLength={20}
                value={part.unit}
                onChange={(e) => setPart(index, { unit: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              {copy.quantity}
              <input
                className={box}
                dir="ltr"
                inputMode="decimal"
                value={part.quantity}
                onChange={(e) => setPart(index, { quantity: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              {copy.wastePct}
              <input
                className={box}
                dir="ltr"
                inputMode="decimal"
                value={part.wastePct}
                onChange={(e) => setPart(index, { wastePct: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              {copy.unitCost}
              <input
                className={box}
                dir="ltr"
                inputMode="decimal"
                value={part.unitCost}
                onChange={(e) => setPart(index, { unitCost: e.target.value })}
              />
            </label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`${copy.remove} ${index + 1}`}
              onClick={() =>
                setDraft((current) => ({ ...current, parts: current.parts.filter((_, at) => at !== index) }))
              }
            >
              ×
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={draft.parts.length >= 30}
          onClick={() =>
            setDraft((current) => ({
              ...current,
              parts: [
                ...current.parts,
                { kind: "material", name: "", unit: "", quantity: "1", wastePct: "0", unitCost: "" },
              ],
            }))
          }
        >
          {copy.addPart}
        </Button>
      </fieldset>
      <dl className="grid gap-2 text-sm sm:grid-cols-4">
        {(["material", "labour", "equipment"] as const).map((kind) => (
          <div key={kind} className="rounded-md border p-2">
            <dt className="text-muted-foreground">{copy[kind]}</dt>
            <dd className="font-medium">{money(cost[kind], locale)}</dd>
          </div>
        ))}
        <div className="border-foreground rounded-md border p-2">
          <dt className="text-muted-foreground">{copy.directCost}</dt>
          <dd className="font-semibold">{money(cost.total, locale)}</dd>
        </div>
      </dl>
      <label className="flex flex-col gap-1 text-sm">
        {copy.notes}
        <textarea
          className="bg-background min-h-16 w-full rounded-md border px-3 py-2 text-sm"
          dir="auto"
          maxLength={2000}
          value={draft.notes ?? ""}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}

export function RatesWorkspace({ locale, initial }: { locale: DashboardLocale; initial: RateLibrary }) {
  const copy = ratesCopy[locale];
  const [items, setItems] = useState(initial.items);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const editingItem = items.find((item) => item.id === editing) ?? null;

  async function save(input: RateItemInput) {
    setBusy(true);
    setMessage(null);
    const result = editingItem
      ? await sendRates<RateItem>(
          `/api/company/rate-items/${editingItem.id}`,
          "PUT",
          { item: input, recordVersion: editingItem.recordVersion },
          copy,
        )
      : await sendRates<RateItem>("/api/company/rate-items", "POST", { item: input, recordVersion: 0 }, copy);
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setItems((list) =>
      [...list.filter((item) => item.id !== result.data.id), result.data].sort((a, b) => a.code.localeCompare(b.code)),
    );
    setEditing(null);
    setMessage({ tone: "ok", text: copy.saved });
  }

  async function remove(item: RateItem) {
    if (!window.confirm(copy.removeConfirm)) return;
    setBusy(true);
    const result = await sendRates(
      `/api/company/rate-items/${item.id}/remove`,
      "POST",
      { recordVersion: item.recordVersion },
      copy,
    );
    setBusy(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setItems((list) => list.filter((one) => one.id !== item.id));
    setEditing(null);
  }

  async function importCsv(file: File) {
    setMessage(null);
    const parsed = csvToItems(await file.text());
    if (!parsed.ok) {
      setMessage({ tone: "error", text: fill(copy.importFailed, { line: parsed.line }) });
      return;
    }
    setBusy(true);
    let added = 0;
    let skipped = 0;
    const created: RateItem[] = [];
    for (const item of parsed.items) {
      if (items.some((one) => one.code === item.code)) {
        skipped += 1;
        continue;
      }
      const result = await sendRates<RateItem>("/api/company/rate-items", "POST", { item, recordVersion: 0 }, copy);
      if (!result.ok) {
        setBusy(false);
        setItems((list) => [...list, ...created].sort((a, b) => a.code.localeCompare(b.code)));
        setMessage({ tone: "error", text: `${item.code}: ${result.error}` });
        return;
      }
      created.push(result.data);
      added += 1;
    }
    setBusy(false);
    setItems((list) => [...list, ...created].sort((a, b) => a.code.localeCompare(b.code)));
    setMessage({ tone: "ok", text: fill(copy.importDone, { added, skipped }) });
  }

  return (
    <div className="flex flex-col gap-4">
      {initial.canEdit ? null : <p className="rounded-md border border-dashed p-3 text-sm">{copy.readOnly}</p>}
      <div className="flex flex-wrap gap-2">
        {initial.canEdit ? (
          <Button type="button" disabled={busy} onClick={() => setEditing("new")}>
            {copy.newItem}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={items.length === 0}
          onClick={() => downloadCsv("rate-library.csv", libraryToCsv(items))}
        >
          {copy.exportCsv}
        </Button>
        {initial.canEdit ? (
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
              {copy.importCsv}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void importCsv(file);
              }}
            />
          </>
        ) : null}
      </div>
      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={message.tone === "error" ? "text-destructive text-sm" : "text-sm"}
        >
          {message.text}
        </p>
      ) : null}
      {editing ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingItem ? `${copy.edit}: ${editingItem.code}` : copy.newItem}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ItemForm
              key={editing}
              locale={locale}
              initial={editingItem ? toDraft(editingItem) : blank}
              busy={busy}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
          </CardContent>
        </Card>
      ) : null}
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-2 py-2 text-start font-medium">{copy.code}</th>
                <th className="px-2 py-2 text-start font-medium">{copy.description}</th>
                <th className="px-2 py-2 text-start font-medium">{copy.unit}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.outputPerDay}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.material}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.labour}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.equipment}</th>
                <th className="px-2 py-2 text-end font-medium">{copy.directCost}</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t align-top">
                  <td className="px-2 py-2 font-mono text-xs whitespace-nowrap" dir="ltr">
                    {item.code}
                  </td>
                  <td className="px-2 py-2" dir="auto">
                    {item.description}
                    {item.crew ? <div className="text-muted-foreground text-xs">{item.crew}</div> : null}
                  </td>
                  <td className="px-2 py-2" dir="auto">
                    {item.unit}
                  </td>
                  <td className="px-2 py-2 text-end">{plain(item.outputPerDay, locale)}</td>
                  <td className="px-2 py-2 text-end">{money(item.cost.material, locale)}</td>
                  <td className="px-2 py-2 text-end">{money(item.cost.labour, locale)}</td>
                  <td className="px-2 py-2 text-end">{money(item.cost.equipment, locale)}</td>
                  <td className="px-2 py-2 text-end font-semibold">{money(item.cost.total, locale)}</td>
                  <td className="px-2 py-2">
                    {initial.canEdit ? (
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => setEditing(item.id)}
                        >
                          {copy.edit}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => void remove(item)}
                        >
                          {copy.remove}
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
