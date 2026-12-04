// The API keeps money as whole minor units (piastres, cents) to stay exact. People read and type money in the
// currency's main unit (EGP 142,500.00). These helpers convert between the two with text arithmetic only.

const CURRENCY = /^[A-Z]{3}$/;

/** How many decimal places a currency uses (EGP 2, JPY 0, KWD 3). Unknown codes default to 2. */
export function currencyDecimals(currency) {
  if (typeof currency !== "string" || !CURRENCY.test(currency)) return 2;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** Minor units -> exact main-unit text without grouping: 14250000 EGP -> "142500.00". */
function minorToDecimalText(minor, decimals) {
  const negative = minor < 0;
  const digits = String(Math.abs(minor)).padStart(decimals + 1, "0");
  const whole = decimals === 0 ? digits : digits.slice(0, -decimals);
  const fraction = decimals === 0 ? "" : digits.slice(-decimals);
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** Money for display in the screen's language: 14250000, "EGP" -> "EGP 142,500.00" (Arabic digits on Arabic screens). */
export function formatMoneyMinor(minor, currency, locale) {
  if (typeof minor !== "number" || !Number.isSafeInteger(minor)) return "—";
  const tag = locale === "ar" ? "ar-EG" : "en-GB";
  const decimals = currencyDecimals(currency);
  const text = minorToDecimalText(minor, decimals);
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const grouped = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(BigInt(whole));
  const digit = new Intl.NumberFormat(tag, { useGrouping: false });
  const separator = new Intl.NumberFormat(tag).formatToParts(1.1).find((part) => part.type === "decimal")?.value ?? ".";
  const localizedFraction = fraction.replace(/\d/g, (d) => digit.format(Number(d)));
  const amount = `${minor < 0 ? "-" : ""}${grouped}${localizedFraction ? `${separator}${localizedFraction}` : ""}`;
  return typeof currency === "string" && CURRENCY.test(currency) ? `${currency} ${amount}` : amount;
}

/** A value to prefill an amount box with: 14250000 EGP -> "142500", 14250050 EGP -> "142500.50". */
export function minorToInput(minor, currency) {
  if (typeof minor !== "number" || !Number.isSafeInteger(minor)) return "";
  const text = minorToDecimalText(minor, currencyDecimals(currency));
  return /\.0+$/.test(text) ? text.replace(/\.0+$/, "") : text;
}

/**
 * What a person typed ("142,500", "142500.5", " 142 500.50 ") as whole minor units for the currency, or null when it is
 * not a positive amount with at most the currency's decimal places.
 */
export function parseMoneyToMinor(text, currency) {
  if (typeof text !== "string") return null;
  const compact = text.trim().replace(/[\s,٬ ]/g, "");
  const decimals = currencyDecimals(currency);
  const match = /^(\d+)(?:\.(\d+))?$/.exec(compact);
  if (!match || (match[2] ?? "").length > decimals) return null;
  const minorText = `${match[1]}${(match[2] ?? "").padEnd(decimals, "0")}`.replace(/^0+(?=\d)/, "");
  const minor = Number(minorText);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}
