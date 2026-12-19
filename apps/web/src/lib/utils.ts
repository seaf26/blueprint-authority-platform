// At most two letters: first and last word of the name, ignoring any "(job title)" or "- note" part.
export const getInitials = (str: string): string => {
  if (typeof str !== "string" || !str.trim()) return "?";
  const name = str.replace(/\([^)]*\)?/g, " ").split(/\s[-\u2013\u2014|]\s/)[0] ?? "";
  const words = name
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter((word) => word && !/^(jr|sr|ii|iii|iv)\.?$/i.test(word));
  if (words.length === 0) return "?";
  const picked = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return picked
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
};

export function formatCurrency(
  amount: number,
  opts?: {
    currency?: string;
    locale?: string;
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
    noDecimals?: boolean;
  },
) {
  const { currency = "USD", locale = "en-US", minimumFractionDigits, maximumFractionDigits, noDecimals } = opts ?? {};

  const formatOptions: Intl.NumberFormatOptions = {
    style: "currency",
    currency,
    minimumFractionDigits: noDecimals ? 0 : minimumFractionDigits,
    maximumFractionDigits: noDecimals ? 0 : maximumFractionDigits,
  };

  return new Intl.NumberFormat(locale, formatOptions).format(amount);
}
