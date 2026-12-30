"use client";

import { type ReactNode, useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor, minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { plainDigits } from "@/lib/purchasing/offer-math.mjs";
import { orderQuantity, orderTotal } from "@/lib/purchasing/order-math.mjs";
import { orderLabel, type PurchaseOrder, purchaseOrdersCopy } from "@/lib/purchasing/purchase-orders";

import type { SaveStep } from "../price-requests/price-requests-workspace";
import { StepPanel } from "../price-requests/step-panel";

const plainQuantity = (quantity: string) => quantity.replace(/\.?0+$/, "") || "0";

/** Changes an order: every field starts with what it says now, and the total says who has to approve it. */
export function ChangeStep({
  locale,
  order,
  base,
  save,
  onClose,
}: {
  locale: DashboardLocale;
  order: PurchaseOrder;
  base: string;
  save: SaveStep;
  onClose: () => void;
}) {
  const all = purchaseOrdersCopy[locale];
  const copy = all.change;
  const id = useId();
  const start = order.open ?? order.sent;
  const { currency } = order;
  const [lines, setLines] = useState(() =>
    Object.fromEntries(
      (start?.lines ?? []).map((line) => [
        line.id,
        {
          quantity: line.quantity.includes(".") ? plainQuantity(line.quantity) : line.quantity,
          price: minorToInput(line.unitPriceMinor, currency),
        },
      ]),
    ),
  );
  const [delivery, setDelivery] = useState(start?.deliveryMinor ? minorToInput(start.deliveryMinor, currency) : "");
  const [deliverBy, setDeliverBy] = useState(start?.deliverBy ?? "");
  const [deliverTo, setDeliverTo] = useState(start?.deliverTo ?? "");
  const [days, setDays] = useState(start?.paymentDays == null ? "" : String(start.paymentDays));
  const [note, setNote] = useState(start?.note ?? "");
  const [reason, setReason] = useState(order.open?.reason ?? "");
  if (!start) return null;

  const money = (text: string) => parseMoneyToMinor(plainDigits(text), currency);
  const typed = start.lines.map((line) => ({
    lineId: line.id,
    quantity: orderQuantity(lines[line.id]?.quantity ?? ""),
    unitPriceMinor: money(lines[line.id]?.price ?? ""),
  }));
  const noDelivery = /^\s*$|^\s*[0٠۰]+([.٫][0٠۰]+)?\s*$/.test(delivery);
  const deliveryMinor = noDelivery ? 0 : money(delivery);
  const total = orderTotal(typed, deliveryMinor);
  const above = total === null ? 0 : total - order.approvedTotalMinor;
  const setLine = (lineId: string, part: "quantity" | "price", value: string) =>
    setLines((current) => ({ ...current, [lineId]: { ...current[lineId], [part]: value } }));

  async function confirm() {
    const dayCount = plainDigits(days).trim();
    const paymentDays = dayCount === "" ? null : Number(dayCount);
    const badDays = paymentDays !== null && (!Number.isInteger(paymentDays) || paymentDays < 0 || paymentDays > 365);
    if (total === null || badDays || !deliverBy || !deliverTo.trim()) return copy.invalid;
    if ((order.sent !== null || above > 0) && !reason.trim()) return all.errors.reason;
    return save(base, "PUT", {
      order: {
        lines: typed,
        deliveryMinor,
        deliverBy,
        deliverTo: deliverTo.trim(),
        paymentDays,
        note: note.trim() || null,
        reason: reason.trim() || null,
      },
      recordVersion: order.recordVersion,
    });
  }

  return (
    <StepPanel
      title={interpolate(copy.title, { number: `\u2066${orderLabel(order.number)}\u2069` })}
      confirm={above > 0 ? copy.saveDirector : copy.save}
      saving={all.saving}
      close={all.close}
      onConfirm={confirm}
      onClose={onClose}
    >
      <p className="text-muted-foreground text-sm">{copy.intro}</p>
      {start.lines.map((line) => {
        const arrived = order.arrived.find((entry) => entry.lineId === line.id)?.arrived ?? "0";
        return (
          <div key={line.id} className="grid gap-4 sm:grid-cols-2">
            <Field
              id={`${id}-q-${line.id}`}
              label={interpolate(copy.quantity, {
                material: [line.material, line.detail].filter(Boolean).join(" · "),
                unit: line.unit,
              })}
              hint={
                Number(arrived) > 0
                  ? interpolate(copy.arrivedHint, { quantity: quantityText(arrived, locale), unit: line.unit })
                  : start.lines.length > 1
                    ? copy.quantityHint
                    : undefined
              }
              value={lines[line.id]?.quantity ?? ""}
              inputMode="decimal"
              onChange={(value) => setLine(line.id, "quantity", value)}
            />
            <Field
              id={`${id}-p-${line.id}`}
              label={interpolate(copy.price, { unit: line.unit, currency })}
              value={lines[line.id]?.price ?? ""}
              inputMode="decimal"
              onChange={(value) => setLine(line.id, "price", value)}
            />
          </div>
        );
      })}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          id={`${id}-delivery`}
          label={interpolate(copy.delivery, { currency })}
          hint={copy.deliveryHint}
          value={delivery}
          inputMode="decimal"
          onChange={setDelivery}
        />
        <Field id={`${id}-by`} label={all.deliverBy} type="date" value={deliverBy} onChange={setDeliverBy} />
        <Field id={`${id}-days`} label={all.paymentDays} value={days} inputMode="numeric" onChange={setDays} />
      </div>
      <Field id={`${id}-to`} label={all.deliverTo} value={deliverTo} maxLength={300} onChange={setDeliverTo} />
      <Words id={`${id}-note`} label={all.note} value={note} onChange={setNote} />
      <Words
        id={`${id}-reason`}
        label={order.sent ? copy.reason : copy.reasonOptional}
        value={reason}
        onChange={setReason}
      />
      <div role="status" className="grid gap-1 text-sm">
        <p className="font-semibold tabular-nums">
          {total === null
            ? copy.totalLater
            : interpolate(copy.total, { amount: formatMoneyMinor(total, currency, locale) })}
        </p>
        {total === null ? null : (
          <p>
            {above > 0 ? interpolate(copy.above, { amount: formatMoneyMinor(above, currency, locale) }) : copy.within}
          </p>
        )}
      </div>
    </StepPanel>
  );
}

function Field({
  id,
  label,
  hint,
  value,
  onChange,
  ...input
}: {
  id: string;
  label: ReactNode;
  hint?: string;
  value: string;
  type?: string;
  inputMode?: "decimal" | "numeric";
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id} className="leading-5">
        {label}
      </Label>
      <Input
        id={id}
        autoComplete="off"
        dir={input.inputMode || input.type ? undefined : "auto"}
        aria-describedby={hint ? `${id}-hint` : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Words({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} dir="auto" maxLength={1000} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
