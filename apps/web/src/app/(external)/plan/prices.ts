/**
 * Per-person prices in Egyptian pounds, before VAT, approved by the owner on 19 Dec 2026.
 * Each company pays for its own people; a company that is only bidding pays nothing.
 * Paying yearly costs 10 months for 12.
 */
export const PLAN_PRICES = [
  { id: "starter", month: 600, maxPeople: 10 },
  { id: "professional", month: 1100, maxPeople: null },
  { id: "enterprise", month: 1800, maxPeople: null },
] as const;

export type PlanId = (typeof PLAN_PRICES)[number]["id"];

/** The plan shown as the suggested one. */
export const SUGGESTED_PLAN: PlanId = "professional";

/** A year costs this many months. */
export const YEAR_PAYS_MONTHS = 10;

/** The bill calculator starts at this many people and stays within these limits. */
export const PEOPLE = { start: 8, min: 1, max: 500 } as const;

export type Period = "month" | "year";

/** One person's price for the period. */
export function pricePerPerson(month: number, period: Period) {
  return period === "year" ? month * YEAR_PAYS_MONTHS : month;
}
