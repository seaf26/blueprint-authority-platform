"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { quantityText, requestLabel } from "@/lib/purchasing/material-requests";
import {
  isPriceRequestBoard,
  type PriceRequest,
  type PriceRequestBoard,
  priceRequestError,
  priceRequestLabel,
  priceRequestsCopy,
  type RequestToAsk,
} from "@/lib/purchasing/price-requests";
import { sendPurchasing, sendPurchasingFile } from "@/lib/purchasing/send";

import { AskForm } from "./ask-form";
import { dayText } from "./day-text";
import { PriceRequestCard } from "./price-request-card";

const FILTERS = ["asking", "waiting-director", "chosen", "cancelled", "all"] as const;
type Filter = (typeof FILTERS)[number];

/** Sends one change. Null when saved, else the sentence that says what went wrong. */
export type SaveStep = (url: string, method: "POST" | "PUT", body: unknown) => Promise<string | null>;
export type SaveFile = (url: string, file: File) => Promise<string | null>;

const inFilter = (request: PriceRequest, filter: Filter) => filter === "all" || request.status === filter;

/** Open on what this person can act on: a choice to approve, then prices being asked for, then the rest. */
function firstFilter(requests: readonly PriceRequest[]): Filter {
  if (requests.some((request) => request.canDecide)) return "waiting-director";
  return FILTERS.find((filter) => requests.some((request) => inFilter(request, filter))) ?? "asking";
}

export function PriceRequestsWorkspace({
  locale,
  projectId,
  contractId,
  initial,
}: {
  locale: DashboardLocale;
  projectId: string;
  contractId: string;
  initial: PriceRequestBoard;
}) {
  const copy = priceRequestsCopy[locale];
  const [board, setBoard] = useState(initial);
  const [filter, setFilter] = useState<Filter>(() => firstFilter(initial.priceRequests));
  const [asking, setAsking] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const base = `/api/contracts/${encodeURIComponent(contractId)}/price-requests`;
  const query = new URLSearchParams({ projectId, contractId }).toString();

  // The answer shows above the lists: bring it into view when the button pressed was far below it.
  useEffect(() => {
    if (done) notice.current?.scrollIntoView({ block: "center" });
  }, [done]);

  async function take(result: Awaited<ReturnType<typeof sendPurchasing<PriceRequestBoard>>>) {
    setDone(null);
    if (result.ok) {
      setBoard(result.data);
      // A step can move a request to another list: follow it, so it never seems to vanish.
      const moved = result.data.priceRequests.find((next) =>
        board.priceRequests.some((old) => old.id === next.id && old.status !== next.status),
      );
      if (moved && filter !== "all") setFilter(moved.status);
      return null;
    }
    if (result.status === 409) {
      const response = await fetch(base, { cache: "no-store" }).catch(() => null);
      const fresh = (await response?.json().catch(() => null)) as { data?: unknown } | null;
      if (response?.ok && isPriceRequestBoard(fresh?.data)) setBoard(fresh.data);
    }
    return priceRequestError(result.status, result.code, copy);
  }
  const save: SaveStep = async (url, method, body) => take(await sendPurchasing<PriceRequestBoard>(url, method, body));
  const saveFile: SaveFile = async (url, file) => take(await sendPurchasingFile<PriceRequestBoard>(url, file));

  function sent(number: number | undefined) {
    setAsking(null);
    setFilter("asking");
    setDone(interpolate(copy.sent, { number: number === undefined ? "" : priceRequestLabel(number) }));
  }

  // What waits for this person comes first; the rest keep the server's order.
  const shown = board.priceRequests
    .filter((request) => inFilter(request, filter))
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
              <Link href={`/dashboard/site/material-requests?${query}`}>{copy.materialRequests}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard/company/purchasing">{copy.openPurchasing}</Link>
            </Button>
          </div>
        }
      />
      {done ? (
        <p ref={notice} role="status" className="text-success text-sm font-medium">
          {done}
        </p>
      ) : null}

      <section className="grid gap-3" aria-labelledby="prices-to-ask">
        <h2 id="prices-to-ask" className="text-lg font-semibold">
          {copy.toAsk.title}
        </h2>
        {board.toAsk.length === 0 ? <p className="text-muted-foreground text-sm">{copy.toAsk.none}</p> : null}
        {board.toAsk.length > 0 && board.suppliers.length === 0 ? (
          <p className="text-sm">
            <Link className="underline underline-offset-4" href="/dashboard/company/purchasing">
              {copy.toAsk.noSuppliers}
            </Link>
          </p>
        ) : null}
        <ul className="divide-y border-y empty:hidden">
          {board.toAsk.map((request) => (
            <li key={request.id} className="py-4">
              {asking === request.id ? (
                <AskForm
                  locale={locale}
                  board={board}
                  request={request}
                  onSend={async (content) => {
                    const result = await sendPurchasing<PriceRequestBoard & { priceRequestId?: string }>(
                      base,
                      "POST",
                      content,
                    );
                    const problem = await take(result);
                    if (result.ok)
                      sent(result.data.priceRequests.find((entry) => entry.id === result.data.priceRequestId)?.number);
                    return problem;
                  }}
                  onClose={() => setAsking(null)}
                />
              ) : (
                <ToAskRow
                  locale={locale}
                  request={request}
                  canAsk={board.suppliers.length > 0}
                  onAsk={() => {
                    setAsking(request.id);
                    setDone(null);
                  }}
                />
              )}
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
            {`${copy.filter[key]} · ${quantityText(String(board.priceRequests.filter((request) => inFilter(request, key)).length), locale)}`}
          </Button>
        ))}
      </fieldset>
      {shown.length === 0 ? <p className="text-muted-foreground text-sm">{copy.empty[filter]}</p> : null}
      <ul className="flex flex-col gap-4 empty:hidden">
        {shown.map((request) => (
          <li key={request.id}>
            <PriceRequestCard
              locale={locale}
              board={board}
              request={request}
              base={`${base}/${request.id}`}
              printHref={`/dashboard/site/price-requests/print?${query}&priceRequestId=${request.id}`}
              ordersHref={`/dashboard/site/purchase-orders?${query}`}
              save={save}
              saveFile={saveFile}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ToAskRow({
  locale,
  request,
  canAsk,
  onAsk,
}: {
  locale: DashboardLocale;
  request: RequestToAsk;
  canAsk: boolean;
  onAsk: () => void;
}) {
  const copy = priceRequestsCopy[locale];
  const number = requestLabel(request.number);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <p className="font-medium">
          <bdi dir="ltr">{number}</bdi>
          {" · "}
          <bdi dir="ltr">{request.itemCode}</bdi>{" "}
          <bdi dir="auto">{oneLanguage(request.itemDescription ?? "", locale)}</bdi>
        </p>
        <ul>
          {request.lines.map((line) => (
            <li key={line.id}>
              <bdi dir="auto">{line.material}</bdi>
              {line.detail ? (
                <>
                  {" · "}
                  <bdi dir="auto">{line.detail}</bdi>
                </>
              ) : null}
              {": "}
              {quantityText(line.quantity, locale)} <bdi dir="auto">{line.unit}</bdi>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">
          {interpolate(copy.neededOn, { date: dayText(request.neededBy, locale) })}
          {" · "}
          <bdi dir="auto">{request.place}</bdi>
        </p>
      </div>
      <Button type="button" size="sm" disabled={!canAsk} onClick={onAsk} aria-label={`${copy.toAsk.ask}: ${number}`}>
        {copy.toAsk.ask}
      </Button>
    </div>
  );
}
