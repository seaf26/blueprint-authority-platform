"use client";

import { useId, useState } from "react";

import Link from "next/link";

import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { vatShape } from "@/lib/purchasing/order-math.mjs";
import { asName } from "@/lib/purchasing/price-requests";
import {
  orderLabel,
  type PurchaseOrder,
  type PurchaseOrderBoard,
  purchaseOrdersCopy,
} from "@/lib/purchasing/purchase-orders";

import { dayText } from "../price-requests/day-text";
import type { SaveStep } from "../price-requests/price-requests-workspace";
import { StepPanel } from "../price-requests/step-panel";

type Shared = {
  locale: DashboardLocale;
  order: PurchaseOrder;
  base: string;
  save: SaveStep;
  onClose: () => void;
};

/** Email or paper. After this the version is locked, so the page says so first. */
export function SendStep({
  locale,
  board,
  order,
  base,
  save,
  onClose,
  printHref,
}: Shared & { board: PurchaseOrderBoard; printHref: string }) {
  const all = purchaseOrdersCopy[locale];
  const copy = all.send;
  const id = useId();
  const [how, setHow] = useState<"email" | "paper">(order.supplierEmail ? "email" : "paper");
  const held = order.priceValidUntil !== null && order.priceValidUntil < board.today;
  return (
    <StepPanel
      title={interpolate(copy.title, {
        number: `\u2066${orderLabel(order.number)}\u2069`,
        name: asName(order.supplierName),
      })}
      confirm={how === "email" ? copy.confirmEmail : copy.confirmPaper}
      saving={all.saving}
      close={all.close}
      onConfirm={() => save(`${base}/send`, "POST", { how, recordVersion: order.recordVersion })}
      onClose={onClose}
    >
      <RadioGroup
        dir={locale === "ar" ? "rtl" : "ltr"}
        aria-label={copy.how}
        value={how}
        onValueChange={(value) => setHow(value === "paper" ? "paper" : "email")}
        className="gap-3"
      >
        <div className="flex items-start gap-3">
          <RadioGroupItem id={`${id}-email`} value="email" disabled={!order.supplierEmail} className="mt-0.5" />
          <div className="grid gap-1 text-sm">
            <Label htmlFor={`${id}-email`} className="leading-5">
              {order.supplierEmail
                ? interpolate(copy.email, { email: `\u2066${order.supplierEmail}\u2069` })
                : copy.noEmail}
            </Label>
            <p className="text-muted-foreground">
              {interpolate(copy.emailHint, { email: `\u2066${board.answersTo}\u2069` })}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <RadioGroupItem id={`${id}-paper`} value="paper" className="mt-0.5" />
          <div className="grid gap-1 text-sm">
            <Label htmlFor={`${id}-paper`} className="leading-5">
              {copy.paper}
            </Label>
            <p className="text-muted-foreground">
              {copy.paperHint}{" "}
              <Link className="text-foreground underline underline-offset-4" href={printHref}>
                {all.buttons.print}
              </Link>
            </p>
          </div>
        </div>
      </RadioGroup>
      {held ? (
        <p className="text-warning text-sm font-medium">
          {interpolate(copy.held, { date: dayText(order.priceValidUntil ?? "", locale) })}
        </p>
      ) : null}
      {order.open && vatShape(order.open) === "not-set" ? <p className="text-sm">{copy.vat}</p> : null}
      <p className="text-sm">{copy.locked}</p>
    </StepPanel>
  );
}

export type NoteStepKind = "approve" | "send-back" | "drop-change" | "email-again" | "cancel" | "close";

/** The steps that need a sentence, or nothing but a yes. */
export function NoteStep({ locale, order, base, save, kind, onClose }: Shared & { kind: NoteStepKind }) {
  const copy = purchaseOrdersCopy[locale];
  const id = useId();
  const [note, setNote] = useState("");
  const { recordVersion } = order;
  const text = note.trim() || null;
  const emailed = Boolean(order.sent?.email);
  const words: Record<
    NoteStepKind,
    { title: string; text?: string; label?: string; needed?: boolean; confirm: string; path: string; body: object }
  > = {
    approve: {
      title: copy.buttons.approve,
      label: copy.approve.note,
      confirm: interpolate(copy.approve.confirm, {
        amount: formatMoneyMinor(order.open?.totalMinor ?? 0, order.currency, locale),
      }),
      path: "decide",
      body: { decision: "approve", note: text, recordVersion },
    },
    "send-back": {
      title: copy.buttons.sendBack,
      label: copy.back.note,
      needed: true,
      confirm: copy.back.confirm,
      path: "decide",
      body: { decision: "send-back", note: text, recordVersion },
    },
    "drop-change": {
      title: copy.buttons.drop,
      text: copy.drop.text,
      confirm: copy.drop.confirm,
      path: "drop-change",
      body: { recordVersion },
    },
    "email-again": {
      title: copy.buttons.emailAgain,
      text: interpolate(copy.again.text, { email: `\u2066${order.supplierEmail ?? ""}\u2069` }),
      confirm: copy.again.confirm,
      path: "email-again",
      body: { recordVersion },
    },
    cancel: {
      title: copy.buttons.cancel,
      text: emailed ? copy.cancel.text : order.sent ? copy.cancel.textPaper : copy.cancel.textDraft,
      label: emailed ? copy.cancel.noteSent : copy.cancel.note,
      needed: true,
      confirm: copy.cancel.confirm,
      path: "cancel",
      body: { note: text, recordVersion },
    },
    close: {
      title: copy.buttons.close,
      text: emailed ? copy.closing.text : copy.closing.textPaper,
      label: emailed ? copy.closing.note : copy.closing.notePaper,
      needed: true,
      confirm: copy.closing.confirm,
      path: "close",
      body: { note: text, recordVersion },
    },
  };
  const step = words[kind];
  return (
    <StepPanel
      title={step.title}
      confirm={step.confirm}
      saving={copy.saving}
      close={copy.close}
      disabled={Boolean(step.needed) && !text}
      onConfirm={() => save(`${base}/${step.path}`, "POST", step.body)}
      onClose={onClose}
    >
      {step.text ? <p className="text-sm">{step.text}</p> : null}
      {step.label ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-note`}>{step.label}</Label>
          <Textarea
            id={`${id}-note`}
            dir="auto"
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      ) : null}
    </StepPanel>
  );
}
