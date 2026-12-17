export type SpreadsheetCell = string | number | boolean | Date | null;

export type SpreadsheetPreviewSheet = {
  name: string;
  rows: SpreadsheetCell[][];
  rowCount: number;
  columnCount: number;
  cutRows: boolean;
  cutColumns: boolean;
};

export type SpreadsheetPreviewResult =
  | { status: "ready"; sheets: SpreadsheetPreviewSheet[] }
  | { status: "unsupported"; reason: "xls" | "not-a-workbook" | "empty" };

export const SPREADSHEET_PREVIEW_MAX_ROWS: number;
export const SPREADSHEET_PREVIEW_MAX_COLUMNS: number;
export const SPREADSHEET_PREVIEW_MAX_SHEETS: number;

export function detectSpreadsheetBytes(bytes: Uint8Array): "xlsx" | "xls" | null;
export function columnLetter(index: number): string;
export function shapeSheets(
  sheets: { sheet: string; data: SpreadsheetCell[][] }[],
  limits?: { maxRows?: number; maxColumns?: number; maxSheets?: number },
): SpreadsheetPreviewSheet[];
export function formatSpreadsheetCell(
  value: SpreadsheetCell | undefined,
  locale: "en" | "ar",
): { text: string; numeric: boolean };
export function readSpreadsheetPreview(bytes: ArrayBuffer | Uint8Array): Promise<SpreadsheetPreviewResult>;
