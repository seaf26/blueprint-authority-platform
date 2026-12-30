import type { Offer, PriceLine, PriceRequest, PriceRules } from "./price-requests";

export function lineAmount(quantity: string, unitPriceMinor: number): number;
export function offerTotal(
  lines: readonly PriceLine[],
  prices: Readonly<Record<string, number | null>>,
  deliveryMinor: number | null,
): number | null;
export function choiceNeeds(
  priceRequest: Pick<PriceRequest, "chosenBeforeMinor" | "lowestTotalMinor" | "offers">,
  offer: { totalMinor: number },
  rules: Pick<PriceRules, "buyerLimitMinor" | "suppliersToAsk">,
): { toDirector: boolean; notLowest: boolean; fewSuppliers: boolean };
export function inPriceOrder(offers: readonly Offer[]): Offer[];
export function plainDigits(text: string): string;
