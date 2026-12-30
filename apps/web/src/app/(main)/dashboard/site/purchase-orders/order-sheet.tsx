"use client";

import type { ReactNode } from "react";

import Link from "next/link";

import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { vatShape } from "@/lib/purchasing/order-math.mjs";
import { type OrderVersion, type PurchaseOrder, purchaseOrdersCopy } from "@/lib/purchasing/purchase-orders";

import { dayText } from "../price-requests/day-text";
import { totalRows } from "./order-totals";

/** One version of an order: what, when, where, and what it costs. Changes from what the supplier has are marked. */
export function OrderSheet({
  locale,
  order,
  version,
  before,
  rulesHref,
}: {
  locale: DashboardLocale;
  order: PurchaseOrder;
  version: OrderVersion;
  /** The version the supplier has, when this one would change it. */
  before?: OrderVersion | null;
  /** Where the Director types the VAT rates; empty for a Buyer. */
  rulesHref?: string | null;
}) {
  const copy = purchaseOrdersCopy[locale];
  const money = (minor: number) => formatMoneyMinor(minor, order.currency, locale);
  const days = (value: number | null) => (value === null ? copy.noDays : quantityText(String(value), locale));
  const was = (now: string, old: string | undefined) =>
    old !== undefined && old !== now ? (
      <span className="text-warning block text-xs font-medium">{interpolate(copy.before, { value: old })}</span>
    ) : null;
  const facts: { label: string; value: string; old?: string }[] = [
    {
      label: copy.deliverBy,
      value: dayText(version.deliverBy, locale),
      old: before ? dayText(before.deliverBy, locale) : undefined,
    },
    { label: copy.paymentDays, value: days(version.paymentDays), old: before ? days(before.paymentDays) : undefined },
    { label: copy.deliverTo, value: version.deliverTo, old: before?.deliverTo },
  ];
  // Progress belongs to the version the supplier has.
  const progress = version.state === "sent" && order.deliveries > 0;

  return (
    <div className="grid gap-4 text-sm">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
        {facts.map((fact) => (
          <div key={fact.label} className="grid content-start gap-0.5">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="font-medium">
              <bdi dir="auto">{fact.value}</bdi>
              {was(fact.value, fact.old)}
            </dd>
          </div>
        ))}
      </dl>

      <table className="w-full border-y max-sm:block">
        <thead className="max-sm:sr-only">
          <tr className="text-muted-foreground border-b text-start">
            <Head>{copy.columns.material}</Head>
            <Head end>{copy.columns.quantity}</Head>
            <Head end>{copy.columns.unitPrice}</Head>
            <Head end>{copy.columns.amount}</Head>
            {progress ? <Head>{copy.columns.arrived}</Head> : null}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {version.lines.map((line) => {
            const old = before?.lines.find((entry) => entry.id === line.id);
            const came = order.arrived.find((entry) => entry.lineId === line.id);
            const out = Number(line.quantity) === 0;
            // Left out before and still left out: nothing to say about it.
            if (out && (!old || Number(old.quantity) === 0)) return null;
            const quantity = `${quantityText(line.quantity, locale)} ${line.unit}`;
            return (
              <tr key={line.id} className="border-b last:border-b-0 max-sm:grid max-sm:gap-1 max-sm:py-3">
                <td className="py-2 pe-3 font-medium max-sm:p-0">
                  <bdi dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</bdi>
                </td>
                <Cell label={copy.columns.quantity}>
                  <bdi>{out ? copy.leftOut : quantity}</bdi>
                  {was(quantity, old && `${quantityText(old.quantity, locale)} ${old.unit}`)}
                </Cell>
                <Cell label={copy.columns.unitPrice}>
                  <bdi>{money(line.unitPriceMinor)}</bdi>
                  {was(money(line.unitPriceMinor), old && money(old.unitPriceMinor))}
                </Cell>
                <Cell label={copy.columns.amount}>
                  <bdi>{money(line.amountMinor)}</bdi>
                </Cell>
                {progress ? (
                  <td className="py-2 max-sm:p-0">
                    {came && Number(came.open) === 0
                      ? copy.arrivedAll
                      : interpolate(copy.arrivedOf, {
                          arrived: quantityText(came?.arrived ?? "0", locale),
                          open: quantityText(came?.open ?? line.quantity, locale),
                        })}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>

      <dl className="ms-auto grid w-full gap-1 sm:max-w-md">
        {totalRows(version, order.currency, locale).map((row) => (
          <div
            key={row.key}
            className={`flex flex-wrap justify-between gap-x-4 ${row.strong ? "font-semibold" : ""}`}
            data-testid={`order-${row.key}`}
          >
            <dt>{row.label}</dt>
            <dd className="tabular-nums">
              <bdi>{row.value}</bdi>
            </dd>
          </div>
        ))}
        {before && before.totalMinor !== version.totalMinor ? (
          <div className="text-warning text-end text-xs font-medium">
            {interpolate(copy.before, { value: money(before.totalMinor) })}
          </div>
        ) : null}
        {vatShape(version) === "not-set" && version.sentAt === null ? (
          <div className="text-muted-foreground mt-1">
            {copy.vatHelp}{" "}
            {rulesHref ? (
              <Link className="text-foreground underline underline-offset-4" href={rulesHref}>
                {copy.vatSet}
              </Link>
            ) : null}
          </div>
        ) : null}
      </dl>
      {version.note ? (
        <p>
          <span className="text-muted-foreground">{copy.note}: </span>
          <bdi dir="auto" className="whitespace-pre-line">
            {version.note}
          </bdi>
        </p>
      ) : null}
    </div>
  );
}

function Head({ end = false, children }: { end?: boolean; children: ReactNode }) {
  return (
    <th scope="col" className={`py-2 pe-3 font-medium ${end ? "text-end" : "text-start"}`}>
      {children}
    </th>
  );
}

/** A figure: its own column on a computer, a line with its name on a phone. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td className="py-2 pe-3 text-end tabular-nums max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:p-0">
      <span className="text-muted-foreground sm:hidden" aria-hidden="true">
        {label}
      </span>
      <span>{children}</span>
    </td>
  );
}
