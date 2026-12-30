"use client";

import { type ReactNode, useState } from "react";

import Link from "next/link";

import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { quantityText, requestLabel } from "@/lib/purchasing/material-requests";
import { type OrderStage, orderStage } from "@/lib/purchasing/order-math.mjs";
import { asName, priceRequestLabel } from "@/lib/purchasing/price-requests";
import {
  type OrderVersion,
  orderLabel,
  type PurchaseOrder,
  type PurchaseOrderBoard,
  purchaseOrdersCopy,
} from "@/lib/purchasing/purchase-orders";

import { dayText } from "../price-requests/day-text";
import type { SaveStep } from "../price-requests/price-requests-workspace";
import { ChangeStep } from "./change-step";
import { OrderSheet } from "./order-sheet";
import { NoteStep, type NoteStepKind, SendStep } from "./order-steps";

const TONES: Record<OrderStage, StatusKey> = {
  "to-send": "pending",
  "waiting-director": "in-review",
  "sent-back": "at-risk",
  sent: "in-review",
  part: "in-review",
  late: "overdue",
  complete: "approved",
  closed: "approved",
  cancelled: "rejected",
};

type Step = "send" | "change" | NoteStepKind;

export function OrderCard({
  locale,
  board,
  order,
  base,
  query,
  save,
}: {
  locale: DashboardLocale;
  board: PurchaseOrderBoard;
  order: PurchaseOrder;
  base: string;
  query: string;
  save: SaveStep;
}) {
  const copy = purchaseOrdersCopy[locale];
  const [step, setStep] = useState<Step | null>(null);
  const stage = orderStage(order, board.today);
  const shown = order.open ?? order.sent;
  const time = (value: string) => formatProjectDateTime(value, locale, board.timeZone);
  const rulesHref = board.canSetVatRates ? "/dashboard/company/purchasing" : null;
  const both = order.open !== null && order.sent !== null;
  const close = () => setStep(null);
  if (!shown) return null;

  return (
    <article className="grid gap-4 rounded-lg border p-4 sm:p-5" aria-labelledby={`order-${order.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1 text-sm">
          <h2 id={`order-${order.id}`} className="text-base font-semibold">
            <bdi dir="ltr">{orderLabel(order.number)}</bdi>
            {" · "}
            <bdi dir="auto">{order.supplierName}</bdi>
          </h2>
          <p>
            <bdi dir="ltr">{order.itemCode}</bdi>{" "}
            <bdi dir="auto">{oneLanguage(order.itemDescription ?? "", locale)}</bdi>
          </p>
          <p className="text-muted-foreground">
            {interpolate(copy.forRequest, {
              material: `\u2066${requestLabel(order.materialRequestNumber)}\u2069`,
              prices: `\u2066${priceRequestLabel(order.priceRequestNumber)}\u2069`,
            })}
            {" · "}
            {interpolate(copy.neededBy, { date: dayText(order.neededBy, locale) })}
          </p>
        </div>
        <StatusBadge status={TONES[stage]}>{copy.stage[stage]}</StatusBadge>
      </div>

      {order.open ? <OpenVersionNote locale={locale} board={board} order={order} open={order.open} /> : null}

      <section className="grid gap-3" aria-labelledby={`order-${order.id}-sheet`}>
        <h3 id={`order-${order.id}-sheet`} className="text-sm font-semibold">
          {shown.version === 1 && !both
            ? copy.versionOne
            : interpolate(order.open ? copy.versionOpen : copy.versionNow, {
                n: quantityText(String(shown.version), locale),
              })}
        </h3>
        <OrderSheet
          locale={locale}
          order={order}
          version={shown}
          before={both ? order.sent : null}
          rulesHref={rulesHref}
        />
        {both && order.sent ? (
          <details className="text-sm">
            <summary className="text-muted-foreground w-fit cursor-pointer">
              {interpolate(copy.seeSent, { n: quantityText(String(order.sent.version), locale) })}
            </summary>
            <div className="mt-3">
              <OrderSheet locale={locale} order={order} version={order.sent} />
            </div>
          </details>
        ) : null}
      </section>

      <OrderProof locale={locale} order={order} time={time} />

      {step === "send" ? (
        <SendStep
          {...{ locale, board, order, base, save }}
          printHref={printHref(query, order, "open")}
          onClose={close}
        />
      ) : null}
      {step === "change" ? <ChangeStep {...{ locale, order, base, save }} onClose={close} /> : null}
      {step && step !== "send" && step !== "change" ? (
        <NoteStep key={step} {...{ locale, order, base, save }} kind={step} onClose={close} />
      ) : null}
      {step ? null : <CardButtons locale={locale} order={order} query={query} open={setStep} />}

      <details className="text-sm">
        <summary className="text-muted-foreground w-fit cursor-pointer">{copy.history}</summary>
        <ol className="mt-2 grid gap-2">
          {order.history.map((event, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: history only grows at its end.
            <li key={index}>
              {copy.actions[event.action]}
              {event.version && event.version > 1
                ? ` (${interpolate(copy.version, { n: quantityText(String(event.version), locale) })})`
                : null}
              {" · "}
              <bdi dir="auto">{event.by}</bdi> · {time(event.at)}
              {event.totalMinor === null ? null : (
                <span className="text-muted-foreground block">
                  {copy.total}: <bdi>{formatMoneyMinor(event.totalMinor, order.currency, locale)}</bdi>
                </span>
              )}
              {event.note ? (
                <span className="text-muted-foreground block">
                  <bdi dir="auto">{event.note}</bdi>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}

const printHref = (query: string, order: PurchaseOrder, version: "open" | "sent") =>
  `/dashboard/site/purchase-orders/print?${query}&orderId=${order.id}&version=${version}`;

/** Why the version that is not sent yet differs, and who must act on it. */
function OpenVersionNote({
  locale,
  board,
  order,
  open,
}: {
  locale: DashboardLocale;
  board: PurchaseOrderBoard;
  order: PurchaseOrder;
  open: OrderVersion;
}) {
  const copy = purchaseOrdersCopy[locale];
  const money = (minor: number) => formatMoneyMinor(minor, order.currency, locale);
  const above = open.totalMinor - order.approvedTotalMinor;
  const back = open.state === "sent-back" && open.decision;
  if (open.state === "ready" && !open.reason) return null;
  return (
    <div
      className={`grid gap-1 rounded-lg p-4 text-sm ${back ? "border-warning bg-warning-bg border" : "bg-muted/50"}`}
      role="note"
    >
      {back ? (
        <>
          <p className="font-semibold">
            {interpolate(copy.sentBackBy, {
              name: asName(back.by),
              date: formatProjectDateTime(back.at, locale, board.timeZone),
            })}
          </p>
          {back.note ? (
            <p>
              <bdi dir="auto">{back.note}</bdi>
            </p>
          ) : null}
        </>
      ) : null}
      {open.reason ? (
        <p>
          <span className="font-medium">{copy.why}: </span>
          <bdi dir="auto">{open.reason}</bdi>
        </p>
      ) : null}
      {open.state === "waiting-director" ? (
        <>
          <p>{interpolate(copy.aboveApproved, { amount: money(above), approved: money(order.approvedTotalMinor) })}</p>
          <Waiting locale={locale} order={order} />
        </>
      ) : null}
    </div>
  );
}

function Waiting({ locale, order }: { locale: DashboardLocale; order: PurchaseOrder }) {
  const copy = purchaseOrdersCopy[locale];
  if (order.canDecide) return <p className="font-semibold">{copy.forYou}</p>;
  if (order.approvers.length === 0) return <p className="text-destructive">{copy.nobody}</p>;
  return (
    <p className="font-medium">
      {interpolate(copy.waitingFor, { names: order.approvers.map(asName).join(locale === "ar" ? "، " : ", ") })}
    </p>
  );
}

/** Who chose it, who approved it, and how it reached the supplier. */
function OrderProof({
  locale,
  order,
  time,
}: {
  locale: DashboardLocale;
  order: PurchaseOrder;
  time: (value: string) => string;
}) {
  const copy = purchaseOrdersCopy[locale].steps;
  const { choice, sent, open } = order;
  const approval = [open, sent].find((version) => version?.decision?.result === "approved")?.decision;
  const steps: { key: string; text: string; bad?: boolean }[] = [
    { key: "chosen", text: interpolate(copy.chosen, { name: asName(choice.by), date: time(choice.at) }) },
    choice.approvedBy && choice.approvedAt
      ? {
          key: "approved",
          text: interpolate(copy.approved, { name: asName(choice.approvedBy), date: time(choice.approvedAt) }),
        }
      : { key: "within", text: copy.within },
  ];
  if (approval)
    steps.push({
      key: "change",
      text: interpolate(copy.changeApproved, { name: asName(approval.by), date: time(approval.at) }),
    });
  if (sent?.sentAt && sent.sentHow === "paper")
    steps.push({
      key: "paper",
      text: interpolate(copy.paper, { name: asName(sent.sentBy ?? ""), date: time(sent.sentAt) }),
    });
  if (sent?.email && sent.lastEmailedAt)
    steps.push(
      sent.emailFailed
        ? { key: "failed", text: copy.emailFailed, bad: true }
        : {
            key: "emailed",
            text: interpolate(copy.emailed, { email: `\u2066${sent.email}\u2069`, date: time(sent.lastEmailedAt) }),
          },
    );
  return (
    <ul className="grid gap-1 text-sm">
      {steps.map((entry) => (
        <li key={entry.key} className={entry.bad ? "text-destructive font-medium" : ""}>
          <span aria-hidden="true">{entry.bad ? "! " : "✓ "}</span>
          {entry.text}
        </li>
      ))}
    </ul>
  );
}

function CardButtons({
  locale,
  order,
  query,
  open,
}: {
  locale: DashboardLocale;
  order: PurchaseOrder;
  query: string;
  open: (step: Step) => void;
}) {
  const copy = purchaseOrdersCopy[locale].buttons;
  const step = (kind: Step, text: string, variant?: "outline" | "ghost") => (
    <Button type="button" variant={variant} onClick={() => open(kind)}>
      {text}
    </Button>
  );
  const link = (href: string, text: ReactNode) => (
    <Button asChild variant="outline">
      <Link href={href}>{text}</Link>
    </Button>
  );
  const printed = order.open ?? order.sent;
  return (
    <div className="flex flex-wrap gap-2 border-t pt-4">
      {order.canDecide ? (
        <>
          {step("approve", copy.approve)}
          {step("send-back", copy.sendBack, "outline")}
        </>
      ) : null}
      {order.canSend ? step("send", copy.send) : null}
      {order.status !== "cancelled" && printed
        ? link(printHref(query, order, order.open ? "open" : "sent"), copy.print)
        : null}
      {order.sent ? link(`/dashboard/site/deliveries?${query}#order-${order.id}`, copy.seeDeliveries) : null}
      {order.canChange ? step("change", copy.change, "outline") : null}
      {order.canEmailAgain ? step("email-again", copy.emailAgain, "ghost") : null}
      {order.canDrop ? step("drop-change", copy.drop, "ghost") : null}
      {order.canClose ? step("close", copy.close, "ghost") : null}
      {order.canCancel ? step("cancel", copy.cancel, "ghost") : null}
    </div>
  );
}
