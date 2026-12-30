"use client";

import { useId, useState } from "react";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatMoneyMinor } from "@/lib/i18n/money.mjs";
import { quantityText } from "@/lib/purchasing/material-requests";
import { choiceNeeds } from "@/lib/purchasing/offer-math.mjs";
import {
  asName,
  type Offer,
  type PriceRequest,
  type PriceRules,
  priceRequestsCopy,
} from "@/lib/purchasing/price-requests";

import type { SaveStep } from "./price-requests-workspace";
import { StepPanel } from "./step-panel";

/** Choosing one offer (spec 364, part 5): what it means in money, who decides, and the reasons it needs. */
export function ChooseStep({
  locale,
  request,
  offer,
  totalMinor,
  rules,
  base,
  save,
  onClose,
}: {
  locale: DashboardLocale;
  request: PriceRequest;
  offer: Offer;
  totalMinor: number;
  rules: PriceRules;
  base: string;
  save: SaveStep;
  onClose: () => void;
}) {
  const all = priceRequestsCopy[locale];
  const copy = all.choice;
  const id = useId();
  const [notLowest, setNotLowest] = useState("");
  const [few, setFew] = useState("");
  const needs = choiceNeeds(request, { totalMinor }, rules);
  const money = (minor: number) => formatMoneyMinor(minor, request.currency, locale);
  const count = (value: number) => quantityText(String(value), locale);
  const lowest = request.lowestTotalMinor ?? totalMinor;
  const complete = request.offers.filter((entry) => entry.totalMinor !== null).length;
  const silent = request.offers.filter((entry) => entry.state === "asked").length;
  let price = interpolate(copy.aboveLowest, { amount: money(totalMinor - lowest) });
  if (!needs.notLowest) price = complete === 1 ? copy.onlyOne : copy.isLowest;
  let approval = copy.noLimit;
  if (rules.buyerLimitMinor !== null)
    approval = interpolate(needs.toDirector ? copy.above : copy.within, { limit: money(rules.buyerLimitMinor) });

  return (
    <StepPanel
      title={interpolate(copy.title, { name: asName(offer.supplierName) })}
      confirm={needs.toDirector ? copy.confirmDirector : copy.confirm}
      saving={all.saving}
      close={all.close}
      disabled={(needs.notLowest && !notLowest.trim()) || (needs.fewSuppliers && !few.trim())}
      onConfirm={() =>
        save(`${base}/choose`, "POST", {
          offerId: offer.id,
          notLowestReason: needs.notLowest ? notLowest.trim() : null,
          fewSuppliersReason: needs.fewSuppliers ? few.trim() : null,
          recordVersion: request.recordVersion,
        })
      }
      onClose={onClose}
    >
      <div className="grid gap-1 text-sm">
        <p className="text-base font-semibold tabular-nums">
          {interpolate(copy.amount, { amount: money(totalMinor) })}
        </p>
        <p>{price}</p>
        <PlanLine locale={locale} request={request} offer={offer} totalMinor={totalMinor} />
        {silent > 0 ? <p>{interpolate(copy.waitingFor, { n: count(silent) })}</p> : null}
        {request.chosenBeforeMinor > 0 ? (
          <p>{interpolate(copy.before, { amount: money(request.chosenBeforeMinor) })}</p>
        ) : null}
        <p className="font-medium">{approval}</p>
      </div>
      {needs.notLowest ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-lowest`}>{copy.notLowest}</Label>
          <Textarea
            id={`${id}-lowest`}
            dir="auto"
            maxLength={1000}
            value={notLowest}
            onChange={(event) => setNotLowest(event.target.value)}
          />
        </div>
      ) : null}
      {needs.fewSuppliers ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-few`}>
            {interpolate(copy.few, { n: count(request.offers.length), rule: count(rules.suppliersToAsk) })}
          </Label>
          <Textarea
            id={`${id}-few`}
            dir="auto"
            maxLength={1000}
            value={few}
            onChange={(event) => setFew(event.target.value)}
          />
        </div>
      ) : null}
    </StepPanel>
  );
}

/** The offer beside what the company's own library planned. Nothing when a material is not listed there. */
export function PlanLine({
  locale,
  request,
  offer,
  totalMinor,
}: {
  locale: DashboardLocale;
  request: PriceRequest;
  offer: Offer;
  totalMinor: number;
}) {
  if (request.plannedTotalMinor === null) return null;
  const copy = priceRequestsCopy[locale].choice;
  const money = (minor: number) => formatMoneyMinor(minor, request.currency, locale);
  const difference = totalMinor - (offer.deliveryMinor ?? 0) - request.plannedTotalMinor;
  let text = copy.onPlan;
  if (difference !== 0)
    text = interpolate(difference > 0 ? copy.overPlan : copy.underPlan, { amount: money(Math.abs(difference)) });
  return <p>{`${interpolate(copy.planned, { amount: money(request.plannedTotalMinor) })} ${text}`}</p>;
}
