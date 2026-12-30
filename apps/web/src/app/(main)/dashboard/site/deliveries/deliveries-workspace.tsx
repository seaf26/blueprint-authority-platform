"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { OUTBOX_UPDATED, phoneIsOffline } from "@/lib/offline/client";
import {
  type DeliveryBoard,
  type DeliveryOrder,
  deliveriesCopy,
  deliveryError,
  isDeliveryBoard,
} from "@/lib/purchasing/deliveries";
import { quantityText } from "@/lib/purchasing/material-requests";
import { sendPurchasing, sendPurchasingFile } from "@/lib/purchasing/send";

import { useContractAccess } from "../../_components/sidebar/use-contract-access";
import { SiteOutboxList } from "../site-outbox";
import { AttachDelivery } from "./attach-delivery";
import { DeliveryOrderCard } from "./delivery-order-card";

const FILTERS = ["open", "done", "all"] as const;
type Filter = (typeof FILTERS)[number];

const inFilter = (order: DeliveryOrder, filter: Filter) =>
  filter === "all" || (filter === "open") === (order.status === "sent" && !order.complete);

export type Answer = { ok: boolean; problem: string | null; status: number; data: DeliveryBoard | null };
/** One change sent to the server; the answer is the whole page again. */
export type Send = (path: string, body: unknown) => Promise<Answer>;
export type SendPhoto = (deliveryId: string, file: File) => Promise<Answer>;
/** Shows the outcome above the list, where the person can always find it. */
export type Tell = (text: string, bad?: boolean) => void;

export function DeliveriesWorkspace({
  locale,
  projectId,
  contractId,
  initial,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  initial: DeliveryBoard;
}) {
  const copy = deliveriesCopy[locale];
  const [board, setBoard] = useState(initial);
  const [filter, setFilter] = useState<Filter>(
    () => FILTERS.find((key) => initial.orders.some((order) => inFilter(order, key))) ?? "open",
  );
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const base = `/api/contracts/${encodeURIComponent(contractId)}/deliveries`;
  const query = new URLSearchParams({ projectId, contractId }).toString();
  // Only the people who buy open the orders themselves, with their prices.
  const opensOrders = useContractAccess(contractId, "purchase-orders");

  useEffect(() => {
    if (notice) line.current?.scrollIntoView({ block: "center" });
  }, [notice]);

  // A link from an order names it: show it whatever list it is in.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith("order-")) return;
    setFilter("all");
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
  }, []);

  const refresh = useCallback(async () => {
    const response = await fetch(base, { cache: "no-store" }).catch(() => null);
    const fresh = (await response?.json().catch(() => null)) as { data?: unknown } | null;
    if (response?.ok && isDeliveryBoard(fresh?.data)) setBoard(fresh.data);
  }, [base]);

  // A delivery kept on the phone was sent, or refused: show what the server has now.
  useEffect(() => {
    const changed = () => {
      if (phoneIsOffline()) return;
      setNotice((current) => (current?.text === copy.kept ? null : current));
      void refresh();
    };
    window.addEventListener(OUTBOX_UPDATED, changed);
    return () => window.removeEventListener(OUTBOX_UPDATED, changed);
  }, [refresh, copy.kept]);

  async function take(result: Awaited<ReturnType<typeof sendPurchasing<DeliveryBoard>>>): Promise<Answer> {
    if (result.ok) {
      setBoard(result.data);
      return { ok: true, problem: null, status: 200, data: result.data };
    }
    if (result.status === 409) await refresh();
    return { ok: false, problem: deliveryError(result.status, result.code, copy), status: result.status, data: null };
  }
  const send: Send = async (path, body) =>
    take(await sendPurchasing<DeliveryBoard>(path ? `${base}/${path}` : base, "POST", body));
  const sendPhoto: SendPhoto = async (deliveryId, file) =>
    take(await sendPurchasingFile<DeliveryBoard>(`${base}/${deliveryId}/photo`, file));
  const tell: Tell = (text, bad = false) => setNotice({ text, bad });

  const shown = board.orders.filter((order) => inFilter(order, filter));
  return (
    <div className="flex flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <PageHeader
        locale={locale}
        title={copy.pageTitle}
        description={`${copy.intro} ${copy.privateNote}`}
        actions={
          opensOrders || board.store?.youKeepIt ? (
            <div className="flex flex-wrap gap-2">
              {opensOrders ? (
                <Button asChild variant="outline">
                  <Link href={`/dashboard/site/purchase-orders?${query}`}>{copy.orders}</Link>
                </Button>
              ) : null}
              {board.store?.youKeepIt ? (
                <Button asChild variant="outline">
                  <Link href={`/dashboard/company/stock/${board.store.id}`}>{copy.store}</Link>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />
      {notice ? (
        <p
          ref={line}
          role={notice.bad ? "alert" : "status"}
          className={`text-sm font-medium ${notice.bad ? "text-destructive" : "text-success"}`}
        >
          {notice.text}
        </p>
      ) : null}
      <SiteOutboxList locale={locale} timeZone={board.timeZone} />
      <AttachDelivery locale={locale} board={board} send={send} tell={tell} />
      <fieldset className="flex flex-wrap gap-2 border-0 p-0" aria-label={copy.pageTitle}>
        {FILTERS.map((key) => (
          <Button
            key={key}
            type="button"
            size="sm"
            className="max-sm:min-h-11"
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
          <li key={order.id} id={`order-${order.id}`} className="scroll-mt-20">
            <DeliveryOrderCard
              locale={locale}
              board={board}
              order={order}
              contractId={contractId}
              query={query}
              send={send}
              sendPhoto={sendPhoto}
              tell={tell}
              refresh={refresh}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
