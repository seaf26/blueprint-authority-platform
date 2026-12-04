// Quantities arrive from the API as exact decimal text with nine fraction digits ("50.000000000").
// These helpers only reformat that text; they never round or go through floating point.

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/** "50.000000000" -> "50", "12.500000000" -> "12.5". Other text is returned unchanged. Safe for form inputs. */
export function trimQuantity(value) {
  if (typeof value !== "string") return value;
  const match = DECIMAL.exec(value.trim());
  if (!match) return value;
  const whole = match[2].replace(/^0+(?=\d)/, "");
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  const sign = match[1] === "-" && (whole !== "0" || fraction !== "") ? "-" : "";
  return `${sign}${whole}${fraction ? `.${fraction}` : ""}`;
}

/**
 * What a person typed ("50", "12.5", " 7.25 ") as the exact nine-decimal text the API expects ("50.000000000").
 * Text that is not a plain non-negative decimal with at most nine decimals is returned trimmed but otherwise unchanged,
 * so the caller's own exact-format check still rejects it.
 */
export function canonicalQuantity(value) {
  if (typeof value !== "string") return value;
  const text = value.trim();
  const match = /^(0|[1-9]\d{0,20})(?:\.(\d{1,9}))?$/.exec(text);
  if (!match) return text;
  return `${match[1]}.${(match[2] ?? "").padEnd(9, "0")}`;
}

/** A quantity for display: trailing zeros removed, thousands grouped, and Arabic-Indic digits on Arabic screens. */
export function formatQuantity(value, locale) {
  const trimmed = trimQuantity(value);
  if (typeof trimmed !== "string") return trimmed;
  const match = DECIMAL.exec(trimmed);
  if (!match) return trimmed;
  const tag = locale === "ar" ? "ar-EG" : "en-GB";
  const grouped = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(BigInt(match[2]));
  if (!match[3]) return `${match[1]}${grouped}`;
  const digits = new Intl.NumberFormat(tag, { useGrouping: false, maximumFractionDigits: 0 });
  const separator = new Intl.NumberFormat(tag).formatToParts(1.1).find((part) => part.type === "decimal")?.value ?? ".";
  const fraction = match[3].replace(/\d/g, (digit) => digits.format(Number(digit)));
  return `${match[1]}${grouped}${separator}${fraction}`;
}
