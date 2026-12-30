/** Spec 379: the arithmetic of a loan, the same as the server's, so a plan is seen before it is sent. In piastres. */

export const MOST_MONTHS = 120;
/** At most ten million pounds: more is a typing mistake. */
export const MOST_AMOUNT = 1_000_000_000;

/** Every month but the last: rounded up to a piastre, so the last one is never the largest. */
export const instalmentOf = (amount, months) => Math.ceil(amount / months);

/** Whether something is left for the last month. */
export const planFits = (amount, months) =>
  Number.isInteger(months) &&
  months >= 1 &&
  months <= MOST_MONTHS &&
  amount > instalmentOf(amount, months) * (months - 1);

/** "2026-11" and 3 make "2027-02". */
export function monthAfter(month, count = 1) {
  const number = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${Math.floor(number / 12)}-${String((number % 12) + 1).padStart(2, "0")}`;
}

/** One instalment a month until nothing is left. */
export function planLines(amount, months, first) {
  const instalment = instalmentOf(amount, months);
  return Array.from({ length: months }, (_, index) => ({
    month: monthAfter(first, index),
    amountMinor: index === months - 1 ? amount - instalment * (months - 1) : instalment,
  }));
}

/**
 * The most that may be taken from one month's salary, by what the company entered. Null when nothing is entered, or when
 * it is a share and the pay is not known.
 */
export function mostOf({ mostShare, mostAmountMinor }, pay) {
  if (mostShare === null && mostAmountMinor === null) return null;
  if (mostShare !== null && !pay) return null;
  const limits = [
    ...(mostShare === null ? [] : [Math.floor((pay * mostShare) / 10000)]),
    ...(mostAmountMinor === null ? [] : [mostAmountMinor]),
  ];
  return Math.min(...limits);
}

/** The months of a plan that take more than the most, together with the person's other loans. */
export function monthsOver(lines, others, most) {
  const taken = new Map(others.map(({ month, amountMinor }) => [month, amountMinor]));
  return lines
    .map(({ month, amountMinor }) => ({ month, total: amountMinor + (taken.get(month) ?? 0) }))
    .filter(({ total }) => total > most);
}

const latin = (text) =>
  String(text ?? "")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/[%٪\s]/g, "");

/** A typed percentage in hundredths of a percent: "12.5" is 1250. Null when it is not one from 0.01 to 100. */
export function readShare(text) {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(latin(text));
  if (!match) return null;
  const share = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return share >= 1 && share <= 10000 ? share : null;
}

export const writeShare = (share) => (share === null ? "" : String(share / 100));
