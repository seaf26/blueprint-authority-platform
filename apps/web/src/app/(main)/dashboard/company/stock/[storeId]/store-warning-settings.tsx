"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  quantityFrom,
  STOCK_TIME_ZONE,
  type StockUseBy,
  type StoreMaterial,
  type StorePage,
} from "@/lib/company/stock";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDate } from "@/lib/i18n/project-date";
import { put } from "@/lib/i18n/stock-copy";

import { box, Field, NoteLine, QuantityInput, tall, useStockSend } from "../stock-parts";

export function CloseDate({
  copy,
  busy,
  row,
  send,
}: Pick<ReturnType<typeof useStockSend>, "copy" | "busy" | "send"> & { row: StockUseBy }) {
  return (
    <Button
      variant="outline"
      className={tall}
      disabled={busy}
      onClick={() => void send(`/records/use-by-dates/${row.id}/close`, "POST", { recordVersion: row.recordVersion })}
    >
      {copy.dateDone}
      <span className="sr-only"> {row.useBy}</span>
    </Button>
  );
}

/** The Storekeeper's own settings of one material: when to warn, and the dates written on it. */
export function WarningSettings({
  locale,
  page,
  material,
}: {
  locale: DashboardLocale;
  page: StorePage;
  material: StoreMaterial;
}) {
  const { copy, busy, note, setNote, send } = useStockSend(locale);
  const [level, setLevel] = useState(() => (material.lowest ? String(material.lowest.quantity) : ""));
  const [useBy, setUseBy] = useState("");
  const [dateId, setDateId] = useState(() => crypto.randomUUID());
  const dates = page.useBy.filter((one) => one.materialId === material.id);

  async function saveLevel() {
    const quantity = level.trim() === "" ? null : quantityFrom(level);
    if (level.trim() !== "" && !quantity) return setNote({ tone: "bad", text: copy.errors.VALIDATION_FAILED });
    if (quantity === null && !material.lowest) return;
    await send(`/stores/${page.store.id}/levels`, "PUT", {
      materialId: material.id,
      quantity,
      recordVersion: material.lowest?.recordVersion ?? 0,
    });
  }

  async function addDate() {
    const sent = await send(`/stores/${page.store.id}/use-by-dates`, "POST", {
      id: dateId,
      materialId: material.id,
      useBy,
    });
    if (sent.status !== "saved") return;
    setUseBy("");
    setDateId(crypto.randomUUID());
  }

  return (
    <div className="bg-muted/40 flex flex-col gap-4 rounded-md p-3">
      <form
        className="flex max-w-md flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void saveLevel();
        }}
      >
        <Field label={copy.lowest} help={copy.lowestHelp}>
          <QuantityInput value={level} unit={material.unit} required={false} onChange={setLevel} />
        </Field>
        <Button type="submit" variant="outline" className={`${tall} self-start`} disabled={busy}>
          {copy.saveLevel}
        </Button>
      </form>
      <form
        className="flex max-w-md flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void addDate();
        }}
      >
        <Field label={copy.useBy} help={copy.useByAddHelp}>
          <input className={box} type="date" required value={useBy} onChange={(e) => setUseBy(e.target.value)} />
        </Field>
        <Button type="submit" variant="outline" className={`${tall} self-start`} disabled={busy}>
          {copy.addDate}
        </Button>
      </form>
      {dates.length > 0 ? (
        <ul className="max-w-md text-sm">
          {dates.map((one) => (
            <li key={one.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
              <span>{put(copy.useByDate, { date: formatProjectDate(one.useBy, locale, STOCK_TIME_ZONE) })}</span>
              {one.can.close ? <CloseDate copy={copy} busy={busy} row={one} send={send} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <NoteLine note={note} />
    </div>
  );
}
