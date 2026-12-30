import { parseMoneyToMinor } from "../i18n/money.mjs";

const DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** A typed amount in pounds as whole piastres. Arabic digits are fine. Null when it is not an amount; zero counts. */
export function minorFrom(text) {
  if (typeof text !== "string") return null;
  const western = text
    .replace(/[٠-٩]/g, (digit) => String(DIGITS.indexOf(digit)))
    .replace(/٫/g, ".")
    .trim();
  return /^0+(\.0{0,2})?$/.test(western) ? 0 : parseMoneyToMinor(western, "EGP");
}

/** What a client owes on a certificate: work and VAT, less what was held back. */
export const partsTotal = (parts) =>
  parts.workMinor + parts.vatMinor - parts.retentionMinor - parts.advanceMinor - parts.deductionMinor;

export const billPayable = (lines, vatMinor, deductionMinor) =>
  lines.reduce((sum, line) => sum + line, 0) + vatMinor - deductionMinor;

/** Pounds as a number for a spreadsheet cell. Exact for every amount the app accepts. */
export const pounds = (minor) => Number((minor / 100).toFixed(2));

/**
 * Rows of the monthly file: one row for each line of each entry, in the order they were locked. The same entry number
 * joins the rows of one entry, as most accounting programs expect.
 */
export function fileRows(file, locale, kinds) {
  return file.entries.flatMap((entry, index) =>
    entry.lines.map((line) => [
      `${file.number}-${index + 1}`,
      entry.date,
      kinds[entry.kind] ?? entry.kind,
      line.code ?? "",
      (locale === "ar" ? line.nameAr : line.nameEn) ?? "",
      line.debitMinor ? pounds(line.debitMinor) : null,
      line.creditMinor ? pounds(line.creditMinor) : null,
      entry.place ?? "",
      entry.party ?? "",
      entry.reference ?? "",
    ]),
  );
}
