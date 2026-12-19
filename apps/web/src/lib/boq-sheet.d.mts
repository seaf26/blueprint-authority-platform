export type BoqLineKind = "item" | "provisional" | "rateOnly";

export type BoqSheetLine = {
  id: string;
  ref: string;
  description: string;
  unit: string;
  quantity: string | null;
  kind: BoqLineKind;
  amount: string | null;
};

export type BoqSheetSection = { id: string; title: string; lines: BoqSheetLine[] };

export type BoqSheetContent = { title: string; currency: string; sections: BoqSheetSection[] };

export type BoqColumns = { ref: number; description: number; unit: number; quantity: number };

export type BoqSheetWarning = { lineId: string; kind: "no-description" | "repeated" | "no-quantity" | "no-amount" };

export type BoqXlsxLabels = {
  sheetName: string;
  currency: string;
  no: string;
  description: string;
  unit: string;
  quantity: string;
  rate: string;
  amount: string;
  lineId: string;
  subtotal: string;
  grandTotal: string;
  provisional: string;
  rateOnly: string;
};

export const LINE_KINDS: BoqLineKind[];
export const MAX_LINES: number;
export const MAX_SECTIONS: number;
export const UNIT_SUGGESTIONS: string[];
export const UNIT_SUGGESTIONS_BY_LOCALE: { en: string[]; ar: string[] };

export function readDecimal(value: unknown, places: number): string | null | false;
export function newId(): string;
export function newLine(partial?: Partial<BoqSheetLine>): BoqSheetLine;
export function newSection(title: string, lines?: BoqSheetLine[]): BoqSheetSection;
export function newSheet(title: string, currency?: string): BoqSheetContent;
export function autoRef(sectionIndex: number, lineIndex: number): string;
export function guessColumns(rows: unknown[][]): { headerRow: number; columns: BoqColumns };
export function rowsToSections(
  rows: unknown[][],
  columns: BoqColumns,
  startRow: number,
  fallbackSectionTitle: string,
): {
  sections: BoqSheetSection[];
  lineCount: number;
  skipped: { row: number; reason: "no-description" | "too-many" | "quantity-unreadable" | "note" }[];
};
export function pastedRows(text: string): string[][];
export function sheetWarnings(sheet: BoqSheetContent): BoqSheetWarning[];
export function sheetCounts(sheet: BoqSheetContent): { sections: number; lines: number; provisionalMinor: bigint };
export function sheetForApi(sheet: BoqSheetContent): BoqSheetContent;
export function sheetToXlsx(
  sheet: BoqSheetContent,
  labels: BoqXlsxLabels,
  rtl: boolean,
  rates?: Record<string, string> | null,
): Uint8Array;

/** Spec 359 part 3: a plain one-sheet table as .xlsx (bold frozen header row). */
export function tableToXlsx(
  sheetName: string,
  header: string[],
  rows: (string | number | null)[][],
  options?: { rtl?: boolean; widths?: number[]; hidden?: number[] },
): Uint8Array;

export type BoqRates = Record<string, string>;
export type BoqPriceReportKind =
  | "repeated"
  | "quantity-changed"
  | "unreadable"
  | "rounded"
  | "no-rate"
  | "amount-differs"
  | "line-missing";
export type BoqPriceReport = { lineId: string; row: number | null; kind: BoqPriceReportKind; value?: string };

export function lineAmount(quantity: string, rate: string): string;
export function pricedTotals(
  sheet: BoqSheetContent,
  rates: BoqRates,
): { amounts: Record<string, string>; sections: Record<string, string>; total: string; missing: string[] };
export function readPricedRows(
  rows: unknown[][],
  sheet: BoqSheetContent,
):
  | { ok: false; reason: "no-line-ids" }
  | { ok: true; rates: BoqRates; report: BoqPriceReport[]; unknownRows: number; read: number };

export type BoqComparisonFlagKind =
  | "line-missing"
  | "rate-unreadable"
  | "quantity-changed"
  | "amount-differs"
  | "rate-missing";
export type BoqComparisonBid = {
  bidId: string;
  companyLabel: string;
  status: "priced" | "not-from-sheet" | "unreadable";
  total?: string;
  totalMinor?: number;
  flagCount?: number;
  lines?: Record<string, { rate: string | null; amount: string | null }>;
  sections?: Record<string, string>;
  flags?: Array<{ lineId: string; kind: BoqComparisonFlagKind; value?: string }>;
  unknownRows?: number;
  emptyLines?: number;
  notAddedLines?: number;
  adjustedTotal?: string;
  emptyBySection?: Record<string, number>;
};
export type BoqComparison = {
  currency: string;
  viewer: { lineByLine: boolean };
  sheet: { title: string; sections: BoqSheetContent["sections"] } | null;
  bids: BoqComparisonBid[];
};
export type BoqCategoryRow = {
  id: string;
  title: string;
  cells: Array<{ bidId: string; subtotal: string; empty: number; lowest: boolean; lowestComplete: boolean }>;
};
export type BoqLowWarning = {
  bidId: string;
  company: string;
  emptyLines: number;
  notAddedLines: number;
  adjustedTotal: string;
  cheaper: { company: string; adjustedTotal: string } | null;
};
export function categoryRows(data: BoqComparison): BoqCategoryRow[];
export function lowBidWarning(data: BoqComparison): BoqLowWarning | null;
export type BoqComparisonMark = { lowest: string[]; outliers: string[]; median: string };
export function comparisonMarks(data: BoqComparison): Record<string, BoqComparisonMark>;
export function comparisonToXlsx(
  data: BoqComparison,
  labels: BoqXlsxLabels & { lowestKey: string; outlierKey: string; categories?: Record<string, unknown> },
  rtl: boolean,
): Uint8Array;
