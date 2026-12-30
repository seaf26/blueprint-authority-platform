"use client";

import { type ChangeEvent, useId, useRef, useState } from "react";

import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { quantityText } from "@/lib/purchasing/material-requests";
import { inPriceOrder } from "@/lib/purchasing/offer-math.mjs";
import { type Offer, type PriceRequest, priceRequestsCopy } from "@/lib/purchasing/price-requests";

import { dayText } from "./day-text";
import type { SaveFile } from "./price-requests-workspace";

/** Every supplier's answer beside the others, cheapest first (spec 364, part 5). On a phone each one is a small block. */
export function OffersTable({
  locale,
  timeZone,
  today,
  request,
  base,
  saveFile,
  onType,
  onChoose,
}: {
  locale: DashboardLocale;
  timeZone: string;
  today: string;
  request: PriceRequest;
  base: string;
  saveFile: SaveFile;
  onType: (offerId: string) => void;
  onChoose: (offerId: string) => void;
}) {
  const copy = priceRequestsCopy[locale];
  const { columns } = copy;
  const money = (minor: number) => formatMoneyMinor(minor, request.currency, locale);
  const named = (label: string) => <span className="text-muted-foreground sm:hidden">{label}: </span>;
  return (
    <table className="w-full text-sm">
      <thead className="text-muted-foreground max-sm:sr-only">
        <tr className="border-b *:py-2 *:pe-3 *:text-start *:font-medium">
          <th scope="col">{columns.supplier}</th>
          <th scope="col">{columns.unitPrices}</th>
          <th scope="col">{columns.delivery}</th>
          <th scope="col">{columns.total}</th>
          <th scope="col">{columns.arrives}</th>
        </tr>
      </thead>
      <tbody>
        {inPriceOrder(request.offers).map((offer) => {
          const priced = offer.state === "priced";
          const chosen = request.choice?.offerId === offer.id;
          return (
            <tr
              key={offer.id}
              data-testid="offer-row"
              className="border-b last:border-0 max-sm:grid max-sm:gap-2 max-sm:py-4 sm:*:py-3 sm:*:pe-3 sm:*:align-top"
            >
              <th scope="row" className="grid justify-items-start gap-1 text-start font-normal">
                <span className="font-medium">
                  <bdi dir="auto">{offer.supplierName}</bdi>
                </span>
                <OfferState locale={locale} request={request} offer={offer} chosen={chosen} />
                <SentLine locale={locale} timeZone={timeZone} offer={offer} />
                <OfferButtons
                  locale={locale}
                  request={request}
                  offer={offer}
                  url={`${base}/offers/${offer.id}/file`}
                  saveFile={saveFile}
                  onType={() => onType(offer.id)}
                  onChoose={() => onChoose(offer.id)}
                />
              </th>
              {priced ? (
                <>
                  <td className="tabular-nums">
                    {named(columns.unitPrices)}
                    <UnitPrices locale={locale} request={request} offer={offer} />
                  </td>
                  <td className="tabular-nums">
                    {named(columns.delivery)}
                    {offer.deliveryMinor ? money(offer.deliveryMinor) : copy.free}
                  </td>
                  <td className="font-semibold tabular-nums">
                    {named(columns.total)}
                    {offer.totalMinor === null ? "—" : money(offer.totalMinor)}
                  </td>
                  <td>
                    {named(columns.arrives)}
                    {offer.arrivesBy ? dayText(offer.arrivesBy, locale) : "—"}
                    {offer.arrivesBy && offer.arrivesBy > request.neededBy ? (
                      <span className="text-destructive block font-medium">{copy.late}</span>
                    ) : null}
                    <span className="text-muted-foreground block">
                      {offer.paymentDays === null
                        ? null
                        : interpolate(copy.payIn, { n: quantityText(String(offer.paymentDays), locale) })}
                    </span>
                    {offer.validUntil ? (
                      <span
                        className={
                          offer.validUntil < today
                            ? "text-destructive block font-medium"
                            : "text-muted-foreground block"
                        }
                      >
                        {interpolate(offer.validUntil < today ? copy.expired : copy.validUntil, {
                          date: dayText(offer.validUntil, locale),
                        })}
                      </span>
                    ) : null}
                  </td>
                </>
              ) : (
                <td colSpan={4} className="text-muted-foreground max-sm:empty:hidden">
                  {offer.note ? <bdi dir="auto">{offer.note}</bdi> : null}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function OfferState({
  locale,
  request,
  offer,
  chosen,
}: {
  locale: DashboardLocale;
  request: PriceRequest;
  offer: Offer;
  chosen: boolean;
}) {
  const copy = priceRequestsCopy[locale];
  const lowest = offer.totalMinor !== null && offer.totalMinor === request.lowestTotalMinor;
  return (
    <>
      {offer.state === "asked" ? <StatusBadge status="pending">{copy.notAnswered}</StatusBadge> : null}
      {offer.state === "declined" ? <StatusBadge status="rejected">{copy.willNotOffer}</StatusBadge> : null}
      {offer.state === "priced" && offer.totalMinor === null ? (
        <StatusBadge status="at-risk">{copy.incomplete}</StatusBadge>
      ) : null}
      {chosen ? (
        <StatusBadge status={request.status === "chosen" ? "approved" : "in-review"}>{copy.chosenTag}</StatusBadge>
      ) : null}
      {lowest ? <span className="text-xs font-semibold">{copy.lowest}</span> : null}
      {offer.state === "priced" && offer.note ? (
        <span className="text-muted-foreground whitespace-pre-line">
          <bdi dir="auto">{offer.note}</bdi>
        </span>
      ) : null}
    </>
  );
}

function SentLine({ locale, timeZone, offer }: { locale: DashboardLocale; timeZone: string; offer: Offer }) {
  const copy = priceRequestsCopy[locale];
  if (offer.state !== "asked") return null;
  if (offer.emailFailed) return <span className="text-destructive">{copy.emailFailed}</span>;
  if (!offer.lastEmailedAt) return <span className="text-muted-foreground">{copy.form.noEmail}</span>;
  return (
    <span className="text-muted-foreground">
      {interpolate(copy.emailedAt, { date: formatProjectDateTime(offer.lastEmailedAt, locale, timeZone) })}
      {offer.reminders > 0
        ? ` · ${interpolate(copy.reminders, { n: quantityText(String(offer.reminders), locale) })}`
        : ""}
    </span>
  );
}

function UnitPrices({ locale, request, offer }: { locale: DashboardLocale; request: PriceRequest; offer: Offer }) {
  const copy = priceRequestsCopy[locale];
  const text = (minor: number | null | undefined) =>
    minor ? formatMoneyMinor(minor, request.currency, locale) : copy.noPrice;
  if (request.lines.length === 1) return text(offer.prices[0]?.unitPriceMinor);
  return (
    <ul className="grid gap-1">
      {request.lines.map((line) => (
        <li key={line.id}>
          <bdi dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</bdi>
          {": "}
          <span className="whitespace-nowrap">
            {text(offer.prices.find((price) => price.lineId === line.id)?.unitPriceMinor)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function OfferButtons({
  locale,
  request,
  offer,
  url,
  saveFile,
  onType,
  onChoose,
}: {
  locale: DashboardLocale;
  request: PriceRequest;
  offer: Offer;
  url: string;
  saveFile: SaveFile;
  onType: () => void;
  onChoose: () => void;
}) {
  const copy = priceRequestsCopy[locale];
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function attach(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setProblem(copy.errors.file);
      return;
    }
    setBusy(true);
    setProblem(await saveFile(url, file));
    setBusy(false);
  }

  let attachLabel = offer.fileName ? copy.replace : copy.attach;
  if (busy) attachLabel = copy.attaching;
  const about = (label: string) => `${label}: ${offer.supplierName}`;
  return (
    <span className="mt-1 grid justify-items-start gap-2">
      {offer.fileName ? (
        <a className="break-all underline underline-offset-4" href={url} aria-label={about(copy.openFile)}>
          {copy.openFile} (<bdi dir="auto">{offer.fileName}</bdi>)
        </a>
      ) : null}
      {request.canEdit ? (
        <span className="flex flex-wrap gap-2">
          {offer.totalMinor === null ? null : (
            <Button type="button" size="sm" onClick={onChoose} aria-label={about(copy.choose)}>
              {copy.choose}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onType}
            aria-label={about(offer.state === "asked" ? copy.typePrice : copy.changePrice)}
          >
            {offer.state === "asked" ? copy.typePrice : copy.changePrice}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            title={copy.fileHint}
            aria-label={about(attachLabel)}
            onClick={() => input.current?.click()}
          >
            {attachLabel}
          </Button>
          <input
            ref={input}
            id={id}
            type="file"
            className="hidden"
            accept="application/pdf,image/jpeg,image/png"
            aria-label={about(copy.attach)}
            onChange={(event) => void attach(event)}
          />
        </span>
      ) : null}
      {problem ? (
        <span role="alert" className="text-destructive">
          {problem}
        </span>
      ) : null}
    </span>
  );
}
