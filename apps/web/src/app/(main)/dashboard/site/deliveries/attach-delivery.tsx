"use client";

import { type FormEvent, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { type DeliveryBoard, deliveriesCopy, storeMaterialName } from "@/lib/purchasing/deliveries";
import { sameUnit } from "@/lib/purchasing/delivery-math.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { orderLabel } from "@/lib/purchasing/purchase-orders";

import type { Send, Tell } from "./deliveries-workspace";
import { Choice } from "./delivery-fields";

/** For the Storekeeper: a delivery typed on the Stock page before this page joins its order, so nothing counts twice. */
export function AttachDelivery({
  locale,
  board,
  send,
  tell,
}: {
  locale: DashboardLocale;
  board: DeliveryBoard;
  send: Send;
  tell: Tell;
}) {
  const all = deliveriesCopy[locale];
  const copy = all.attach;
  const id = useId();
  const [receiptId, setReceiptId] = useState("");
  const [target, setTarget] = useState("");
  const [same, setSame] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targets = board.orders
    .filter((order) => order.canReceive)
    .flatMap((order) =>
      order.lines
        .filter((line) => Number(line.open) > 0)
        .map((line) => ({ order, line, key: `${order.id}/${line.id}` })),
    );
  if (!board.store?.youKeepIt || board.storeDeliveries.length === 0 || targets.length === 0) return null;
  const receipt = board.storeDeliveries.find((one) => one.id === receiptId);
  const chosen = targets.find((one) => one.key === target);
  const unitsDiffer = receipt && chosen ? !sameUnit(receipt.unit, chosen.line.unit) : false;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!receipt || !chosen) return;
    if (unitsDiffer && !same) return setError(all.errors.units);
    setBusy(true);
    setError(null);
    const answer = await send("attach", {
      deliveryId: crypto.randomUUID(),
      orderId: chosen.order.id,
      lineId: chosen.line.id,
      storeDeliveryId: receipt.id,
      sameUnit: unitsDiffer && same,
    });
    setBusy(false);
    if (!answer.ok) return setError(answer.problem);
    setReceiptId("");
    setTarget("");
    setSame(false);
    tell(copy.done);
  }

  return (
    <details className="rounded-lg border p-4 text-sm">
      <summary className="w-fit cursor-pointer font-semibold">
        {copy.title} · {quantityText(String(board.storeDeliveries.length), locale)}
      </summary>
      <form onSubmit={submit} className="mt-3 grid gap-4">
        <p className="text-muted-foreground">{interpolate(copy.intro, { store: `\u2068${board.store.name}\u2069` })}</p>
        <div className="grid gap-4 md:grid-cols-2">
          <Choice
            id={`${id}-receipt`}
            label={copy.choose}
            pick={copy.pick}
            value={receiptId}
            onChange={setReceiptId}
            options={board.storeDeliveries.map((one) => ({
              value: one.id,
              text: interpolate(copy.option, {
                n: quantityText(String(one.number), locale),
                material: storeMaterialName(one, locale),
                quantity: quantityText(one.quantity, locale),
                unit: one.unit,
                date: formatProjectDateTime(one.receivedAt, locale, board.timeZone),
              }),
            }))}
          />
          <Choice
            id={`${id}-line`}
            label={copy.line}
            pick={copy.pick}
            value={target}
            onChange={setTarget}
            options={targets.map(({ order, line, key }) => ({
              value: key,
              text: interpolate(copy.lineOption, {
                number: orderLabel(order.number),
                material: [line.material, line.detail].filter(Boolean).join(" · "),
                open: quantityText(line.open, locale),
                unit: line.unit,
              }),
            }))}
          />
        </div>
        {unitsDiffer && receipt && chosen ? (
          <Label htmlFor={`${id}-same`} className="flex min-h-11 w-fit items-center gap-3">
            <Checkbox id={`${id}-same`} checked={same} onCheckedChange={(on) => setSame(on === true)} />
            {interpolate(all.form.sameUnit, { unit: chosen.line.unit, storeUnit: receipt.unit })}
          </Label>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={busy || !receipt || !chosen} className="w-fit max-sm:min-h-11">
          {busy ? all.saving : copy.save}
        </Button>
      </form>
    </details>
  );
}
