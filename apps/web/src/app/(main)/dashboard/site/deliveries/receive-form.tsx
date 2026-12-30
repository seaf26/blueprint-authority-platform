"use client";

import { type FormEvent, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { phoneIsOffline, queueOutboxItem } from "@/lib/offline/client";
import {
  type DeliveryBoard,
  type DeliveryOrder,
  type DeliveryOrderLine,
  deliveriesCopy,
  type ReceiveLine,
  storeMaterialName,
} from "@/lib/purchasing/deliveries";
import { deliveryLine, isOnTruck, sameUnit } from "@/lib/purchasing/delivery-math.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { orderLabel } from "@/lib/purchasing/purchase-orders";

import { MaterialForm } from "../../company/stock/stock-parts";
import { purchaseDeliveryOutboxItem } from "../site-offline-items.mjs";
import type { Send, SendPhoto, Tell } from "./deliveries-workspace";
import { Choice, TextField } from "./delivery-fields";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_BYTES = 10 * 1024 * 1024;
const STRAIGHT = "straight";

type Typed = {
  note: string;
  counted: string;
  refused: string;
  reason: string;
  inspection: boolean;
  /** "" not chosen, "straight" for the work itself, or a store material. */
  where: string;
  same: boolean;
};

const nameOf = (line: DeliveryOrderLine) => [line.material, line.detail].filter(Boolean).join(" · ");

/** What the gate counted on one truck: every material of the order, the note's photo, and what is missing. */
export function ReceiveForm({
  locale,
  board,
  order,
  contractId,
  send,
  sendPhoto,
  tell,
  refresh,
  onClose,
}: {
  locale: DashboardLocale;
  board: DeliveryBoard;
  order: DeliveryOrder;
  contractId: string;
  send: Send;
  sendPhoto: SendPhoto;
  tell: Tell;
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const all = deliveriesCopy[locale];
  const copy = all.form;
  const id = useId();
  // One id per form: a lost answer never files the same truck twice.
  const deliveryId = useRef(crypto.randomUUID());
  const keeps = board.store?.youKeepIt === true;
  const lines = order.lines.filter((line) => Number(line.open) > 0);
  const [typed, setTyped] = useState<Record<string, Typed>>(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.id,
        {
          note: "",
          counted: "",
          refused: "",
          reason: "",
          inspection: false,
          where: keeps ? (line.storeMaterialId ?? "") : STRAIGHT,
          same: false,
        },
      ]),
    ),
  );
  const [noteNumber, setNoteNumber] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (lineId: string, change: Partial<Typed>) =>
    setTyped((current) => ({ ...current, [lineId]: { ...current[lineId], ...change } }));

  /** The lines to send, or what to fix first. */
  function read(): ReceiveLine[] | string {
    const ready: ReceiveLine[] = [];
    for (const line of lines) {
      const entry = typed[line.id];
      if (!isOnTruck(entry)) continue;
      const sum = deliveryLine(entry, line.open);
      const material = `\u2068${nameOf(line)}\u2069`;
      if (!sum.ready || sum.note === null || sum.counted === null || sum.refused === null)
        return interpolate(copy.fill, { material });
      if (sum.tooMuchRefused) return copy.tooMuchRefused;
      if (Number(sum.extra) > 0)
        return interpolate(copy.extra, { quantity: quantityText(sum.extra, locale), unit: line.unit });
      const refused = Number(sum.refused) > 0;
      if (refused && !entry.reason.trim()) return interpolate(copy.reasonNeeded, { material });
      const good = Number(sum.good) > 0;
      if (good && entry.where === "") return interpolate(copy.chooseWhere, { material });
      const store = board.storeMaterials.find((one) => one.id === entry.where);
      const differs = store !== undefined && !sameUnit(store.unit, line.unit);
      if (good && differs && !entry.same) return interpolate(copy.unitNeeded, { material });
      ready.push({
        lineId: line.id,
        noteQuantity: sum.note,
        countedQuantity: sum.counted,
        refusedQuantity: sum.refused,
        refusedReason: refused ? entry.reason.trim() : null,
        needsInspection: good && entry.inspection,
        storeMaterialId: good && store ? store.id : null,
        sameUnit: good && differs && entry.same,
      });
    }
    return ready.length === 0 ? copy.empty : ready;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ready = read();
    if (typeof ready === "string") return setError(ready);
    if (photo && (photo.size > MAX_BYTES || !PHOTO_TYPES.includes(photo.type))) return setError(copy.photoBad);
    const command = {
      deliveryId: deliveryId.current,
      orderId: order.id,
      noteNumber: noteNumber.trim() || null,
      lines: ready,
    };
    const keep = async () => {
      const kept = await queueOutboxItem(
        purchaseDeliveryOutboxItem({
          contractId,
          command,
          photo,
          label: `${orderLabel(order.number)} · ${lines
            .filter((line) => ready.some((one) => one.lineId === line.id))
            .map(nameOf)
            .join("، ")}`.slice(0, 160),
          now: new Date(),
        }),
      );
      if (!kept) return setError(all.couldNotKeep);
      tell(all.kept);
      onClose();
    };
    setBusy(true);
    setError(null);
    try {
      if (phoneIsOffline()) return await keep();
      const answer = await send("", { ...command, savedOnSiteAt: null });
      if (!answer.ok) return answer.status === 0 ? await keep() : setError(answer.problem);
      const short = lines.some((line) => {
        const sum = deliveryLine(typed[line.id], line.open);
        return Number(sum.missing) > 0 || Number(sum.refused ?? 0) > 0;
      });
      const added = photo ? await sendPhoto(deliveryId.current, photo) : null;
      if (added && !added.ok) tell(all.savedNoPhoto, true);
      else tell(short ? all.savedShort : all.saved);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  if (adding)
    return (
      <MaterialForm
        locale={locale}
        material={null}
        onDone={async (materialId) => {
          if (materialId) {
            await refresh();
            set(adding, { where: materialId });
          }
          setAdding(null);
        }}
      />
    );

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-muted/40 grid gap-5 rounded-lg border p-4"
      aria-label={interpolate(copy.title, { number: orderLabel(order.number) })}
    >
      <div className="grid gap-1">
        <h3 className="font-semibold">
          {interpolate(copy.title, { number: `\u2066${orderLabel(order.number)}\u2069` })}
        </h3>
        <p className="text-muted-foreground text-sm">{copy.intro}</p>
        {board.store && !keeps ? (
          <p className="text-warning text-sm font-medium">
            {interpolate(copy.storeKeeper, { store: `\u2068${board.store.name}\u2069` })}
          </p>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`${id}-number`}
          label={copy.noteNumber}
          maxLength={60}
          value={noteNumber}
          onChange={setNoteNumber}
        />
        <div className="grid content-start gap-2">
          <Label htmlFor={`${id}-photo`} className="leading-5">
            {copy.photo}
          </Label>
          <Input
            id={`${id}-photo`}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            className="max-sm:h-11"
            aria-describedby={`${id}-photo-hint`}
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
          />
          <p id={`${id}-photo-hint`} className="text-muted-foreground text-sm">
            {photo ? copy.photoHint : `${copy.photoHint} ${copy.noPhoto}`}
          </p>
        </div>
      </div>
      {lines.map((line) => (
        <LineFields
          key={line.id}
          locale={locale}
          board={board}
          line={line}
          typed={typed[line.id]}
          keeps={keeps}
          set={(change) => set(line.id, change)}
          onAdd={() => setAdding(line.id)}
        />
      ))}
      {error ? (
        <p role="alert" className="text-destructive text-sm font-medium">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} className="max-sm:min-h-11">
          {busy ? all.saving : copy.save}
        </Button>
        <Button type="button" variant="outline" disabled={busy} className="max-sm:min-h-11" onClick={onClose}>
          {all.close}
        </Button>
      </div>
    </form>
  );
}

/** One material: on the note, counted, refused; then what that means before anything is saved. */
function LineFields({
  locale,
  board,
  line,
  typed,
  keeps,
  set,
  onAdd,
}: {
  locale: DashboardLocale;
  board: DeliveryBoard;
  line: DeliveryOrderLine;
  typed: Typed;
  keeps: boolean;
  set: (change: Partial<Typed>) => void;
  onAdd: () => void;
}) {
  const copy = deliveriesCopy[locale].form;
  const id = useId();
  const { unit } = line;
  const sum = deliveryLine(typed, line.open);
  const words = (text: string, quantity: string) =>
    interpolate(text, { quantity: quantityText(quantity, locale), unit });
  const refuses = typed.refused.trim() !== "" && Number(sum.refused ?? 1) > 0;
  const store = board.storeMaterials.find((one) => one.id === typed.where);
  return (
    <fieldset className="grid gap-4 border-t pt-4">
      <legend className="float-start w-full text-sm font-semibold">
        <bdi dir="auto">{nameOf(line)}</bdi>
        <span className="text-muted-foreground block font-normal">
          {interpolate(copy.stillOpen, { quantity: quantityText(line.open, locale), unit })}
        </span>
      </legend>
      <div className="clear-both grid gap-4 sm:grid-cols-3">
        <TextField
          id={`${id}-note`}
          label={interpolate(copy.onNote, { unit })}
          inputMode="decimal"
          value={typed.note}
          onChange={(note) => set({ note })}
        />
        <TextField
          id={`${id}-counted`}
          label={interpolate(copy.counted, { unit })}
          inputMode="decimal"
          bad={Number(sum.extra) > 0}
          value={typed.counted}
          onChange={(counted) => set({ counted })}
        />
        <TextField
          id={`${id}-refused`}
          label={interpolate(copy.refused, { unit })}
          hint={copy.refusedHint}
          inputMode="decimal"
          bad={sum.tooMuchRefused}
          value={typed.refused}
          onChange={(refused) => set({ refused })}
        />
      </div>
      <div role="status" className="grid gap-1 text-sm font-medium empty:hidden">
        {Number(sum.missing) > 0 ? <p className="text-warning">{words(copy.missing, sum.missing)}</p> : null}
        {sum.ready && refuses && !sum.tooMuchRefused ? (
          <p className="text-warning">{words(copy.goesBack, sum.refused ?? "0")}</p>
        ) : null}
        {sum.tooMuchRefused ? <p className="text-destructive">{copy.tooMuchRefused}</p> : null}
        {Number(sum.extra) > 0 ? <p className="text-destructive">{words(copy.extra, sum.extra)}</p> : null}
      </div>
      {refuses ? (
        <TextField
          id={`${id}-reason`}
          label={copy.reason}
          maxLength={300}
          value={typed.reason}
          onChange={(reason) => set({ reason })}
        />
      ) : null}
      {keeps ? (
        <div className="grid gap-2">
          <Choice
            id={`${id}-where`}
            label={copy.storeMaterial}
            pick={copy.chooseStore}
            value={typed.where}
            onChange={(where) => set({ where, same: false })}
            options={[
              ...board.storeMaterials.map((one) => ({
                value: one.id,
                text: interpolate(copy.intoStore, { name: storeMaterialName(one, locale), unit: one.unit }),
              })),
              { value: STRAIGHT, text: copy.straight },
            ]}
          />
          <Button type="button" variant="link" className="h-auto w-fit px-0 max-sm:min-h-11" onClick={onAdd}>
            {copy.addMaterial}
          </Button>
          {store && !sameUnit(store.unit, unit) ? (
            <Label htmlFor={`${id}-same`} className="flex min-h-11 w-fit items-center gap-3 leading-5">
              <Checkbox id={`${id}-same`} checked={typed.same} onCheckedChange={(on) => set({ same: on === true })} />
              {interpolate(copy.sameUnit, { unit, storeUnit: store.unit })}
            </Label>
          ) : null}
        </div>
      ) : null}
      <Label htmlFor={`${id}-inspection`} className="flex min-h-11 w-fit items-center gap-3 leading-5">
        <Checkbox
          id={`${id}-inspection`}
          checked={typed.inspection}
          onCheckedChange={(on) => set({ inspection: on === true })}
        />
        {copy.inspection}
      </Label>
    </fieldset>
  );
}
