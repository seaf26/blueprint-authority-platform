// Spec 364 part 5: the same sums the API makes on suppliers' offers, so the page can show a total while prices are
// typed and ask for a reason before sending. The API always decides. Money is whole piastres, before tax.
import { thousandths } from "./material-need.mjs";

/** Quantity × unit price, rounded half up to the piastre, with whole numbers only. */
export function lineAmount(quantity, unitPriceMinor) {
  return Number((BigInt(thousandths(quantity)) * BigInt(unitPriceMinor) * 2n + 1000n) / 2000n);
}

/** The total with delivery, or null while a material has no price. */
export function offerTotal(lines, prices, deliveryMinor) {
  let total = deliveryMinor ?? 0;
  for (const line of lines) {
    const price = prices[line.id];
    if (!price) return null;
    total += lineAmount(line.quantity, price);
  }
  return Number.isSafeInteger(total) ? total : null;
}

/** What choosing this offer asks for: who decides, and which reasons must be written. */
export function choiceNeeds(priceRequest, offer, rules) {
  const above =
    rules.buyerLimitMinor === null || priceRequest.chosenBeforeMinor + offer.totalMinor > rules.buyerLimitMinor;
  return {
    toDirector: above,
    notLowest: offer.totalMinor > priceRequest.lowestTotalMinor,
    fewSuppliers: above && priceRequest.offers.length < rules.suppliersToAsk,
  };
}

const RANK = { priced: 0, asked: 1, declined: 2 };

/** Cheapest complete offer first, then the incomplete ones, then who has not answered, then who will not offer. */
export function inPriceOrder(offers) {
  return [...offers].sort(
    (a, b) =>
      RANK[a.state] - RANK[b.state] ||
      (a.totalMinor ?? Infinity) - (b.totalMinor ?? Infinity) ||
      a.supplierName.localeCompare(b.supplierName),
  );
}

/** Digits typed on an Arabic keyboard count too. */
export const plainDigits = (text) =>
  text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf)).replace(/٫/g, ".");
