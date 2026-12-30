"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import {
  type Delivery,
  type DeliveryBoard,
  type DeliveryLine,
  type DeliveryLineState,
  type DeliveryOrder,
  type DeliveryOrderLine,
  deliveriesCopy,
} from "@/lib/purchasing/deliveries";
import { deliveryLine } from "@/lib/purchasing/delivery-math.mjs";
import { quantityText, requestLabel } from "@/lib/purchasing/material-requests";
import { asName } from "@/lib/purchasing/price-requests";
import { orderLabel } from "@/lib/purchasing/purchase-orders";

import { dayText } from "../price-requests/day-text";
import { StepPanel } from "../price-requests/step-panel";
import type { Send, SendPhoto, Tell } from "./deliveries-workspace";
import { TextField } from "./delivery-fields";
import { ReceiveForm } from "./receive-form";

type Stage = "sent" | "part" | "late" | "complete" | "closed";
const STAGE_TONES: Record<Stage, StatusKey> = {
  sent: "in-review",
  part: "in-review",
  late: "overdue",
  complete: "approved",
  closed: "approved",
};
const LINE_TONES: Record<DeliveryLineState, StatusKey> = {
  accepted: "approved",
  refused: "rejected",
  "inspection-not-sent": "at-risk",
  "inspection-waiting": "in-review",
  "taken-back": "pending",
};

function stageOf(order: DeliveryOrder, today: string): Stage {
  if (order.status === "closed") return "closed";
  if (order.complete) return "complete";
  if (order.deliverBy < today) return "late";
  return order.lines.some((line) => Number(line.arrived) > 0) ? "part" : "sent";
}

type Shared = {
  locale: DashboardLocale;
  board: DeliveryBoard;
  order: DeliveryOrder;
  query: string;
  send: Send;
  sendPhoto: SendPhoto;
  tell: Tell;
};

export function DeliveryOrderCard({
  contractId,
  refresh,
  ...shared
}: Shared & { contractId: string; refresh: () => Promise<void> }) {
  const { locale, board, order, send, sendPhoto, tell } = shared;
  const copy = deliveriesCopy[locale];
  const [receiving, setReceiving] = useState(false);
  const stage = stageOf(order, board.today);
  return (
    <article className="grid gap-4 rounded-lg border p-4 sm:p-5" aria-labelledby={`delivery-order-${order.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1 text-sm">
          <h2 id={`delivery-order-${order.id}`} className="text-base font-semibold">
            <bdi dir="ltr">{orderLabel(order.number)}</bdi>
            {" · "}
            <bdi dir="auto">{order.supplierName}</bdi>
          </h2>
          <p className="font-medium">{interpolate(copy.deliverBy, { date: dayText(order.deliverBy, locale) })}</p>
          <p>{interpolate(copy.deliverTo, { place: asName(order.deliverTo) })}</p>
          <p className="text-muted-foreground">
            <bdi dir="ltr">{order.itemCode}</bdi>{" "}
            <bdi dir="auto">{oneLanguage(order.itemDescription ?? "", locale)}</bdi>
            {" · "}
            {interpolate(copy.forPlace, {
              place: asName(order.place),
              number: `\u2066${requestLabel(order.materialRequestNumber)}\u2069`,
            })}
          </p>
        </div>
        <StatusBadge status={STAGE_TONES[stage]}>{copy.stage[stage]}</StatusBadge>
      </div>
      {order.changeComing ? <p className="text-warning text-sm font-medium">{copy.changeComing}</p> : null}
      {order.note ? (
        <p className="text-sm">
          <span className="text-muted-foreground">{copy.note}: </span>
          <bdi dir="auto" className="whitespace-pre-line">
            {order.note}
          </bdi>
        </p>
      ) : null}
      <OrderedTable locale={locale} order={order} />
      {order.youOrdered && !order.complete ? <p className="text-muted-foreground text-sm">{copy.youOrdered}</p> : null}
      {order.canReceive && !receiving ? (
        <Button type="button" className="w-fit max-sm:min-h-11 max-sm:w-full" onClick={() => setReceiving(true)}>
          {copy.receive}
        </Button>
      ) : null}
      {receiving ? (
        <ReceiveForm
          {...{ locale, board, order, contractId, send, sendPhoto, tell, refresh }}
          onClose={() => setReceiving(false)}
        />
      ) : null}
      {order.deliveries.map((delivery) => (
        <DeliveryRecord key={delivery.id} {...shared} delivery={delivery} />
      ))}
    </article>
  );
}

function OrderedTable({ locale, order }: { locale: DashboardLocale; order: DeliveryOrder }) {
  const copy = deliveriesCopy[locale].columns;
  const figure = (label: string, line: DeliveryOrderLine, quantity: string) => (
    <td className="py-2 pe-3 text-end tabular-nums max-sm:flex max-sm:justify-between max-sm:p-0">
      <span className="text-muted-foreground sm:hidden" aria-hidden="true">
        {label}
      </span>
      <bdi>
        {quantityText(quantity, locale)} {line.unit}
      </bdi>
    </td>
  );
  return (
    <table className="w-full border-y text-sm max-sm:block">
      <thead className="max-sm:sr-only">
        <tr className="text-muted-foreground border-b *:py-2 *:pe-3 *:font-medium">
          <th scope="col" className="text-start">
            {copy.material}
          </th>
          {[copy.ordered, copy.arrived, copy.accepted, copy.open].map((label) => (
            <th key={label} scope="col" className="text-end">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {order.lines.map((line) => (
          <tr key={line.id} className="border-b last:border-b-0 max-sm:grid max-sm:gap-1 max-sm:py-3">
            <td className="py-2 pe-3 font-medium max-sm:p-0">
              <bdi dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</bdi>
            </td>
            {figure(copy.ordered, line, line.ordered)}
            {figure(copy.arrived, line, line.arrived)}
            {figure(copy.accepted, line, line.accepted)}
            {figure(copy.open, line, line.open)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One truck: who counted it, the note, and where each material stands. */
function DeliveryRecord({ delivery, ...shared }: Shared & { delivery: Delivery }) {
  const { locale, board, order, query, sendPhoto, tell } = shared;
  const copy = deliveriesCopy[locale];
  const [busy, setBusy] = useState(false);
  const time = (value: string) => formatProjectDateTime(value, locale, board.timeZone);
  const n = quantityText(String(delivery.number), locale);
  const contractId = new URLSearchParams(query).get("contractId") ?? "";
  const photoId = `photo-${delivery.id}`;

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const answer = await sendPhoto(delivery.id, file);
    setBusy(false);
    if (!answer.ok) tell(answer.problem ?? copy.errors.failed, true);
  }

  return (
    <section className="grid gap-3 border-t pt-4 text-sm" aria-labelledby={`delivery-${delivery.id}`}>
      <div className="grid gap-1">
        <h3 id={`delivery-${delivery.id}`} className="font-semibold">
          {interpolate(copy.delivery, { n })}
          {delivery.noteNumber
            ? ` · ${interpolate(copy.noteNumber, { number: `\u2068${delivery.noteNumber}\u2069` })}`
            : null}
        </h3>
        <p className="text-muted-foreground">
          {interpolate(copy.receivedBy, { name: asName(delivery.receivedBy), date: time(delivery.receivedAt) })}
          {delivery.savedOnSiteAt
            ? ` · ${interpolate(copy.savedOnSite, { date: time(delivery.savedOnSiteAt) })}`
            : null}
        </p>
        {delivery.hasPhoto ? (
          <a
            className="w-fit font-medium underline underline-offset-4"
            href={`/api/contracts/${contractId}/deliveries/${delivery.id}/photo`}
            target="_blank"
            rel="noreferrer"
          >
            {copy.openPhoto}
          </a>
        ) : delivery.canAddPhoto ? (
          <div className="grid w-fit gap-2">
            <label htmlFor={photoId} className="font-medium">
              {copy.addPhoto}
            </label>
            <Input
              id={photoId}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={busy}
              className="max-sm:h-11"
              onChange={(event) => void addPhoto(event.target.files?.[0])}
            />
          </div>
        ) : (
          <p className="text-muted-foreground">{copy.noPhoto}</p>
        )}
      </div>
      <ul className="grid gap-3">
        {delivery.lines.map((line) => {
          const material = order.lines.find((one) => one.id === line.lineId);
          return material ? (
            <LineRecord key={line.id} {...shared} n={n} delivery={delivery} line={line} material={material} />
          ) : null;
        })}
      </ul>
    </section>
  );
}

function LineRecord({
  locale,
  board,
  query,
  send,
  tell,
  n,
  delivery,
  line,
  material,
}: Shared & { n: string; delivery: Delivery; line: DeliveryLine; material: DeliveryOrderLine }) {
  const copy = deliveriesCopy[locale];
  const router = useRouter();
  const [undoing, setUndoing] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { unit } = material;
  const name = [material.material, material.detail].filter(Boolean).join(" · ");
  const words = (text: string, quantity: string) =>
    interpolate(text, { quantity: quantityText(quantity, locale), unit });
  const { missing } = deliveryLine({ note: line.noteQuantity, counted: line.countedQuantity, refused: "" }, "0");
  const undone = line.state === "taken-back";
  const path = `${delivery.id}/lines/${line.id}`;

  async function ask() {
    setBusy(true);
    const answer = await send(`${path}/ask-inspection`, {});
    if (answer.ok && answer.data?.formId) router.push(`/dashboard/site/forms/${answer.data.formId}?${query}`);
    else {
      setBusy(false);
      tell(answer.problem ?? copy.errors.failed, true);
    }
  }

  return (
    <li className="grid gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className={undone ? "text-muted-foreground line-through" : "font-medium"}>
          <bdi dir="auto">{name}</bdi>
        </p>
        <StatusBadge status={LINE_TONES[line.state]}>{copy.state[line.state]}</StatusBadge>
      </div>
      <p>
        {interpolate(copy.came, {
          counted: quantityText(line.countedQuantity, locale),
          note: quantityText(line.noteQuantity, locale),
          unit,
        })}
      </p>
      {!undone && Number(missing) > 0 ? (
        <p className="text-warning font-medium">{words(copy.missing, missing)}</p>
      ) : null}
      {Number(line.refusedQuantity) > 0 ? (
        <p className={undone ? "" : "text-warning font-medium"}>
          {words(copy.refusedAtGate, line.refusedQuantity)}
          {line.refusedReason ? (
            <span className="text-foreground font-normal">
              {": "}
              <bdi dir="auto">{line.refusedReason}</bdi>
            </span>
          ) : null}
        </p>
      ) : null}
      {line.state === "refused" ? <p>{copy.refusedNote}</p> : null}
      {undone ? (
        <p>
          {line.takenBackBy ? interpolate(copy.undone, { name: asName(line.takenBackBy) }) : copy.state["taken-back"]}
          {line.takenBackReason ? (
            <>
              {": "}
              <bdi dir="auto">{line.takenBackReason}</bdi>
            </>
          ) : null}
        </p>
      ) : null}
      {undoing ? (
        <StepPanel
          title={interpolate(copy.undoTitle, { n, material: `\u2068${name}\u2069` })}
          confirm={copy.undoConfirm}
          saving={copy.saving}
          close={copy.close}
          disabled={!reason.trim()}
          onConfirm={async () => (await send(`${path}/take-back`, { reason: reason.trim() })).problem}
          onClose={() => setUndoing(false)}
        >
          <p className="text-sm">{line.storeId ? copy.undoTextStore : copy.undoText}</p>
          <TextField
            id={`undo-${line.id}`}
            label={copy.undoReason}
            maxLength={300}
            value={reason}
            onChange={setReason}
          />
        </StepPanel>
      ) : (
        <div className="flex flex-wrap gap-2 empty:hidden">
          {line.canAskInspection && !line.formId ? (
            <Button type="button" size="sm" className="max-sm:min-h-11" disabled={busy} onClick={ask}>
              {copy.askInspection}
            </Button>
          ) : null}
          {line.formId ? (
            <Button asChild size="sm" variant="outline" className="max-sm:min-h-11">
              <Link href={`/dashboard/site/forms/${line.formId}?${query}`}>{copy.openForm}</Link>
            </Button>
          ) : null}
          {line.toPutInStore && board.store?.youKeepIt && line.storeId ? (
            <Button asChild size="sm" className="max-sm:min-h-11">
              <Link href={`/dashboard/company/stock/${line.storeId}`}>{copy.putInStore}</Link>
            </Button>
          ) : null}
          {line.canTakeBack ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="max-sm:min-h-11"
              onClick={() => setUndoing(true)}
            >
              {copy.undo}
            </Button>
          ) : null}
        </div>
      )}
    </li>
  );
}
