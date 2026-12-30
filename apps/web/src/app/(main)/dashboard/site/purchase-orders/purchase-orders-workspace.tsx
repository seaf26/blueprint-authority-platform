"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { orderGroup } from "@/lib/purchasing/order-math.mjs";
import { priceRequestLabel } from "@/lib/purchasing/price-requests";
import {
  isPurchaseOrderBoard,
  type OfferToOrder,
  orderLabel,
  type PurchaseOrder,
  type PurchaseOrderBoard,
  purchaseOrderError,
  purchaseOrdersCopy,
} from "@/lib/purchasing/purchase-orders";
import { sendPurchasing } from "@/lib/purchasing/send";

import { dayText } from "../price-requests/day-text";
import type { SaveStep } from "../price-requests/price-requests-workspace";
import { OrderCard } from "./order-card";

const FILTERS = ["act", "coming", "done", "cancelled", "all"] as const;
type Filter = (typeof FILTERS)[number];

export function PurchaseOrdersWorkspace({
  locale,
  projectId,
  contractId,
  initial,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  initial: PurchaseOrderBoard;
}) {
  const copy = purchaseOrdersCopy[locale];
  const [board, setBoard] = useState(initial);
  const inFilter = (order: PurchaseOrder, filter: Filter) =>
    filter === "all" || orderGroup(order, board.today) === filter;
  const [filter, setFilter] = useState<Filter>(
    () => FILTERS.find((key) => initial.orders.some((order) => inFilter(order, key))) ?? "act",
  );
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [making, setMaking] = useState<string | null>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const base = `/api/contracts/${encodeURIComponent(contractId)}/purchase-orders`;
  const query = new URLSearchParams({ projectId, contractId }).toString();

  // The answer shows above the lists: bring it into view when the button pressed was far below it.
  useEffect(() => {
    if (done || problem) notice.current?.scrollIntoView({ block: "center" });
  }, [done, problem]);

  async function take(result: Awaited<ReturnType<typeof sendPurchasing<PurchaseOrderBoard>>>) {
    setDone(null);
    setProblem(null);
    if (result.ok) {
      setBoard(result.data);
      return null;
    }
    if (result.status === 409) {
      const response = await fetch(base, { cache: "no-store" }).catch(() => null);
      const fresh = (await response?.json().catch(() => null)) as { data?: unknown } | null;
      if (response?.ok && isPurchaseOrderBoard(fresh?.data)) setBoard(fresh.data);
    }
    return purchaseOrderError(result.status, result.code, copy);
  }

  const saveFor =
    (order: PurchaseOrder): SaveStep =>
    async (url, method, body) => {
      const result = await sendPurchasing<PurchaseOrderBoard>(url, method, body);
      const failed = await take(result);
      const next = result.ok ? result.data.orders.find((entry) => entry.id === order.id) : null;
      if (next) {
        // A step can move an order to another list: follow it, so it never seems to vanish.
        if (filter !== "all") setFilter(orderGroup(next, board.today));
        if (url.endsWith("/send")) setDone(interpolate(copy.sent, { number: orderLabel(order.number) }));
      }
      return failed;
    };

  async function make(offer: OfferToOrder) {
    setMaking(offer.priceRequestId);
    const result = await sendPurchasing<PurchaseOrderBoard>(base, "POST", {
      orderId: crypto.randomUUID(),
      priceRequestId: offer.priceRequestId,
    });
    setProblem(await take(result));
    if (result.ok) {
      const made = result.data.orders.find((order) => order.id === result.data.orderId);
      setFilter("act");
      setDone(interpolate(copy.made, { number: made ? orderLabel(made.number) : "" }));
    }
    setMaking(null);
  }

  // What waits for this person comes first; the rest keep the server's order.
  const shown = board.orders
    .filter((order) => inFilter(order, filter))
    .sort((a, b) => Number(b.canDecide) - Number(a.canDecide));

  return (
    <div className="flex flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <PageHeader
        locale={locale}
        title={copy.pageTitle}
        description={`${copy.intro} ${copy.privateNote}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/dashboard/site/price-requests?${query}`}>{copy.prices}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/site/deliveries?${query}`}>{copy.deliveries}</Link>
            </Button>
          </div>
        }
      />
      {done || problem ? (
        <p
          ref={notice}
          role={problem ? "alert" : "status"}
          className={problem ? "text-destructive text-sm font-medium" : "text-success text-sm font-medium"}
        >
          {problem ?? done}
        </p>
      ) : null}

      <section className="grid gap-3" aria-labelledby="offers-to-order">
        <h2 id="offers-to-order" className="text-lg font-semibold">
          {copy.toOrder.title}
        </h2>
        {board.toOrder.length === 0 ? <p className="text-muted-foreground text-sm">{copy.toOrder.none}</p> : null}
        <ul className="divide-y border-y empty:hidden">
          {board.toOrder.map((offer) => (
            <li key={offer.priceRequestId} className="flex flex-wrap items-start justify-between gap-3 py-4 text-sm">
              <div className="grid min-w-0 flex-1 basis-64 gap-1">
                <p className="font-medium">
                  <bdi dir="auto">{offer.supplierName}</bdi>
                </p>
                <p>
                  {interpolate(copy.toOrder.line, {
                    amount: formatMoneyMinor(offer.totalMinor, offer.currency, locale),
                    date: dayText(offer.arrivesBy, locale),
                  })}
                </p>
                <p className="text-muted-foreground">
                  <bdi dir="ltr">{priceRequestLabel(offer.priceRequestNumber)}</bdi>
                  {" · "}
                  <bdi dir="ltr">{offer.itemCode}</bdi>{" "}
                  <bdi dir="auto">{oneLanguage(offer.itemDescription ?? "", locale)}</bdi>
                </p>
                {offer.priceValidUntil && offer.priceValidUntil < board.today ? (
                  <p className="text-warning font-medium">
                    {interpolate(copy.toOrder.held, { date: dayText(offer.priceValidUntil, locale) })}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                size="sm"
                disabled={making !== null}
                aria-label={`${copy.toOrder.make}: ${offer.supplierName}`}
                onClick={() => make(offer)}
              >
                {making === offer.priceRequestId ? copy.saving : copy.toOrder.make}
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <fieldset className="flex flex-wrap gap-2 border-0 p-0" aria-label={copy.pageTitle}>
        {FILTERS.map((key) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={filter === key ? "default" : "outline"}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {`${copy.filter[key]} · ${quantityText(String(board.orders.filter((order) => inFilter(order, key)).length), locale)}`}
          </Button>
        ))}
      </fieldset>
      {shown.length === 0 ? <p className="text-muted-foreground text-sm">{copy.empty[filter]}</p> : null}
      <ul className="flex flex-col gap-4 empty:hidden">
        {shown.map((order) => (
          <li key={order.id}>
            <OrderCard
              locale={locale}
              board={board}
              order={order}
              base={`${base}/${order.id}`}
              query={query}
              save={saveFor(order)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
