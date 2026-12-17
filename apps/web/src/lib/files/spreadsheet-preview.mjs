/**
 * View-only Excel preview (owner request 17 Dec 2026).
 * Reads an .xlsx file in the browser into plain sheets of text. Nothing is sent anywhere; nothing can be changed.
 * Old binary .xls files cannot be read: the viewer asks the person to download them instead.
 */

export const SPREADSHEET_PREVIEW_MAX_ROWS = 2000;
export const SPREADSHEET_PREVIEW_MAX_COLUMNS = 50;
export const SPREADSHEET_PREVIEW_MAX_SHEETS = 50;

/** "xlsx" for a zip file (the viewer checks it is really a workbook), "xls" for the old binary format, else null. */
export function detectSpreadsheetBytes(bytes) {
  const startsWith = (...signature) =>
    bytes.byteLength >= signature.length && signature.every((value, index) => bytes[index] === value);
  if (startsWith(0x50, 0x4b, 0x03, 0x04)) return "xlsx";
  if (startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return "xls";
  return null;
}

/** Column letters like Excel: 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(index) {
  let name = "";
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function isEmptyCell(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

/**
 * Trims empty rows and columns at the end of each sheet and caps very large sheets.
 * Input: [{ sheet: "Name", data: [[cell, ...], ...] }]. Cells stay as read.
 */
export function shapeSheets(
  sheets,
  {
    maxRows = SPREADSHEET_PREVIEW_MAX_ROWS,
    maxColumns = SPREADSHEET_PREVIEW_MAX_COLUMNS,
    maxSheets = SPREADSHEET_PREVIEW_MAX_SHEETS,
  } = {},
) {
  return sheets.slice(0, maxSheets).map((sheet) => {
    const data = Array.isArray(sheet.data) ? sheet.data : [];
    let lastRow = -1;
    let lastColumn = -1;
    data.forEach((row, rowIndex) => {
      (row ?? []).forEach((cell, columnIndex) => {
        if (!isEmptyCell(cell)) {
          lastRow = Math.max(lastRow, rowIndex);
          lastColumn = Math.max(lastColumn, columnIndex);
        }
      });
    });
    const rowCount = lastRow + 1;
    const columnCount = lastColumn + 1;
    const shownRows = Math.min(rowCount, maxRows);
    const shownColumns = Math.min(columnCount, maxColumns);
    const rows = [];
    for (let rowIndex = 0; rowIndex < shownRows; rowIndex += 1) {
      const row = data[rowIndex] ?? [];
      const cells = [];
      for (let columnIndex = 0; columnIndex < shownColumns; columnIndex += 1) {
        const cell = row[columnIndex];
        cells.push(isEmptyCell(cell) ? null : cell);
      }
      rows.push(cells);
    }
    return {
      name: String(sheet.sheet ?? ""),
      rows,
      rowCount,
      columnCount,
      cutRows: rowCount > shownRows,
      cutColumns: columnCount > shownColumns,
    };
  });
}

/**
 * Text for one cell. Numbers keep up to 6 decimals and use the reader's digits; dates show the day (and time if any).
 * Returns { text, numeric } so numbers can line up at the end of the cell.
 */
export function formatSpreadsheetCell(value, locale) {
  if (isEmptyCell(value)) return { text: "", numeric: false };
  const tag = locale === "ar" ? "ar-EG" : "en-GB";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { text: String(value), numeric: true };
    return { text: new Intl.NumberFormat(tag, { maximumFractionDigits: 6 }).format(value), numeric: true };
  }
  if (typeof value === "boolean") return { text: value ? "TRUE" : "FALSE", numeric: false };
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return { text: "", numeric: false };
    const hasTime = value.getUTCHours() !== 0 || value.getUTCMinutes() !== 0 || value.getUTCSeconds() !== 0;
    const onlyTime = value.getUTCFullYear() <= 1900;
    const format = new Intl.DateTimeFormat(tag, {
      timeZone: "UTC",
      ...(onlyTime ? {} : { year: "numeric", month: "short", day: "numeric" }),
      ...(hasTime || onlyTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    });
    return { text: format.format(value), numeric: false };
  }
  return { text: String(value), numeric: false };
}

/**
 * Reads workbook bytes into shaped sheets. Browser only (loads the reader on first use).
 * Returns { status: "ready", sheets } or { status: "unsupported", reason: "xls" | "not-a-workbook" | "empty" }.
 */
export async function readSpreadsheetPreview(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const kind = detectSpreadsheetBytes(view);
  if (kind === "xls") return { status: "unsupported", reason: "xls" };
  if (kind !== "xlsx") return { status: "unsupported", reason: "not-a-workbook" };
  let sheets;
  try {
    const { default: readExcelFile } = await import("read-excel-file/browser");
    sheets = await readExcelFile(view);
  } catch (error) {
    if (error && typeof error === "object" && error.code === "XLS_FILE_NOT_SUPPORTED") {
      return { status: "unsupported", reason: "xls" };
    }
    return { status: "unsupported", reason: "not-a-workbook" };
  }
  const shaped = shapeSheets(Array.isArray(sheets) ? sheets : []);
  if (shaped.length === 0) return { status: "unsupported", reason: "empty" };
  return { status: "ready", sheets: shaped };
}
