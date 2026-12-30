"use client";

import { useId, useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor, minorToInput, parseMoneyToMinor } from "@/lib/i18n/money.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { offerTotal, plainDigits } from "@/lib/purchasing/offer-math.mjs";
import { asName, type Offer, type PriceRequest, priceRequestsCopy } from "@/lib/purchasing/price-requests";

import type { SaveStep } from "./price-requests-workspace";
import { StepPanel } from "./step-panel";

/** Types in what one supplier answered (spec 364, part 4). Before tax: the app never adds or guesses one. */
export function OfferStep({
  locale,
  request,
  offer,
  base,
  save,
  onClose,
}: {
  locale: DashboardLocale;
  request: PriceRequest;
  offer: Offer;
  base: string;
  save: SaveStep;
  onClose: () => void;
}) {
  const all = priceRequestsCopy[locale];
  const copy = all.offer;
  const { currency } = request;
  const id = useId();
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      offer.prices.map((price) => [
        price.lineId,
        price.unitPriceMinor === null ? "" : minorToInput(price.unitPriceMinor, currency),
      ]),
    ),
  );
  const [delivery, setDelivery] = useState(offer.deliveryMinor ? minorToInput(offer.deliveryMinor, currency) : "");
  const [arrivesBy, setArrivesBy] = useState(offer.arrivesBy ?? "");
  const [validUntil, setValidUntil] = useState(offer.validUntil ?? "");
  const [days, setDays] = useState(offer.paymentDays === null ? "" : String(offer.paymentDays));
  const [note, setNote] = useState(offer.note ?? "");
  const [declined, setDeclined] = useState(offer.state === "declined");

  const minor = (text: string) => parseMoneyToMinor(plainDigits(text), currency);
  const typed = Object.fromEntries(request.lines.map((line) => [line.id, minor(prices[line.id] ?? "")]));
  const deliveryText = plainDigits(delivery).trim();
  const deliveryMinor = deliveryText === "" || /^0+([.]0+)?$/.test(deliveryText) ? 0 : minor(delivery);
  const total = deliveryMinor === null ? null : offerTotal(request.lines, typed, deliveryMinor);

  async function confirm() {
    const daysText = plainDigits(days).trim();
    const paymentDays = daysText === "" ? null : Number(daysText);
    const unreadable = request.lines.some((line) => (prices[line.id] ?? "").trim() !== "" && typed[line.id] === null);
    const nothing = request.lines.every((line) => typed[line.id] === null);
    const badDays = paymentDays !== null && (!Number.isInteger(paymentDays) || paymentDays < 0 || paymentDays > 365);
    if (!declined && (unreadable || nothing || badDays || deliveryMinor === null || !arrivesBy)) return copy.invalid;
    return save(`${base}/offers/${offer.id}`, "PUT", {
      offer: {
        declined,
        prices: request.lines.map((line) => ({ lineId: line.id, unitPriceMinor: declined ? null : typed[line.id] })),
        deliveryMinor: declined ? null : deliveryMinor,
        arrivesBy: declined ? null : arrivesBy,
        validUntil: declined ? null : validUntil || null,
        paymentDays: declined ? null : paymentDays,
        note: note.trim() || null,
      },
      recordVersion: request.recordVersion,
    });
  }

  return (
    <StepPanel
      title={interpolate(copy.title, { name: asName(offer.supplierName) })}
      confirm={declined ? copy.saveDeclined : copy.save}
      saving={all.saving}
      close={all.close}
      onConfirm={confirm}
      onClose={onClose}
    >
      <label htmlFor={`${id}-declined`} className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm">
        <Checkbox id={`${id}-declined`} checked={declined} onCheckedChange={(on) => setDeclined(on === true)} />
        {copy.declined}
      </label>
      {declined ? null : (
        <>
          <p className="text-muted-foreground text-sm">
            {request.lines.length > 1 ? `${copy.intro} ${copy.leaveEmpty}` : copy.intro}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {request.lines.map((line) => (
              <div key={line.id} className="grid content-start gap-2">
                <Label htmlFor={`${id}-${line.id}`} className="leading-5">
                  {interpolate(copy.unitPrice, {
                    material: [line.material, line.detail].filter(Boolean).join(" · "),
                    unit: line.unit,
                    currency,
                  })}
                </Label>
                <Input
                  id={`${id}-${line.id}`}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-describedby={`${id}-${line.id}-quantity`}
                  value={prices[line.id] ?? ""}
                  onChange={(event) => setPrices((current) => ({ ...current, [line.id]: event.target.value }))}
                />
                <p id={`${id}-${line.id}-quantity`} className="text-muted-foreground text-sm">
                  {interpolate(copy.quantity, { quantity: quantityText(line.quantity, locale), unit: line.unit })}
                </p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="grid content-start gap-2">
              <Label htmlFor={`${id}-delivery`}>{interpolate(copy.delivery, { currency })}</Label>
              <Input
                id={`${id}-delivery`}
                inputMode="decimal"
                autoComplete="off"
                aria-describedby={`${id}-delivery-hint`}
                value={delivery}
                onChange={(event) => setDelivery(event.target.value)}
              />
              <p id={`${id}-delivery-hint`} className="text-muted-foreground text-sm">
                {copy.deliveryHint}
              </p>
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor={`${id}-arrives`}>{copy.arrivesBy}</Label>
              <Input
                id={`${id}-arrives`}
                type="date"
                value={arrivesBy}
                onChange={(event) => setArrivesBy(event.target.value)}
              />
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor={`${id}-valid`}>{copy.validUntil}</Label>
              <Input
                id={`${id}-valid`}
                type="date"
                value={validUntil}
                onChange={(event) => setValidUntil(event.target.value)}
              />
            </div>
            <div className="grid content-start gap-2">
              <Label htmlFor={`${id}-days`}>{copy.paymentDays}</Label>
              <Input
                id={`${id}-days`}
                inputMode="numeric"
                autoComplete="off"
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </div>
          </div>
          <p role="status" className="text-sm font-semibold tabular-nums">
            {total === null
              ? copy.totalLater
              : interpolate(copy.total, { amount: formatMoneyMinor(total, currency, locale) })}
          </p>
        </>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-note`}>{copy.note}</Label>
        <Textarea
          id={`${id}-note`}
          dir="auto"
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </StepPanel>
  );
}
