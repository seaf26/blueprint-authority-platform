/** How many decimal places a currency uses (EGP 2, JPY 0, KWD 3). Unknown codes default to 2. */
export function currencyDecimals(currency: string | null | undefined): number;
/** Money for display in the screen's language: 14250000, "EGP" -> "EGP 142,500.00". Returns "—" for a missing amount. */
export function formatMoneyMinor(minor: number | null | undefined, currency: string | null | undefined, locale: "en" | "ar"): string;
/** A value to prefill an amount box with: 14250000 EGP -> "142500". */
export function minorToInput(minor: number, currency: string | null | undefined): string;
/** Typed main-unit text as whole minor units, or null when it is not a valid positive amount for the currency. */
export function parseMoneyToMinor(text: string, currency: string | null | undefined): number | null;
