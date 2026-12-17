/**
 * Spec 359 part 3: the work-items library in Excel, in one layout for download and upload:
 * Code | Description (AR) | Description (EN) | Unit | Default qty | Category (AR) | Category (EN) | Subcategory (AR) |
 * Subcategory (EN) | CSI code | Notes | Key. Headers carry both languages; on upload they are matched loosely, so a
 * company's own sheet (البيان, الوحدة, UOM …) works too. The API checks every row; this file only reads the sheet.
 */
import type { RateItem } from "./rates";
import type { WorkCategory } from "./work-items";

export const IMPORT_FIELDS = [
  "code",
  "descriptionAr",
  "descriptionEn",
  "unit",
  "defaultQuantity",
  "categoryAr",
  "categoryEn",
  "subcategoryAr",
  "subcategoryEn",
  "csiCode",
  "notes",
  "key",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_MAX_ROWS = 2000;

/** The download's header row: Arabic / English, so either reader knows each column. */
export const EXCEL_HEADER: Record<ImportField, string> = {
  code: "الكود / Code",
  descriptionAr: "البيان / Description (AR)",
  descriptionEn: "البيان بالإنجليزية / Description (EN)",
  unit: "الوحدة / Unit",
  defaultQuantity: "الكمية المعتادة / Default qty",
  categoryAr: "الباب / Category (AR)",
  categoryEn: "الباب بالإنجليزية / Category (EN)",
  subcategoryAr: "البند الفرعي / Subcategory (AR)",
  subcategoryEn: "البند الفرعي بالإنجليزية / Subcategory (EN)",
  csiCode: "كود CSI / CSI code",
  notes: "ملاحظات / Notes",
  key: "المفتاح / Key",
};

const ALIASES: Record<ImportField, string[]> = {
  code: ["code", "item code", "item no", "item number", "الكود", "كود", "كود البند", "رقم البند"],
  descriptionAr: [
    "description ar",
    "description arabic",
    "arabic description",
    "البيان",
    "بيان",
    "البيان بالعربية",
    "الوصف",
    "وصف البند",
    "بيان الأعمال",
  ],
  descriptionEn: [
    "description",
    "description en",
    "description english",
    "english description",
    "item description",
    "البيان بالإنجليزية",
    "الوصف بالإنجليزية",
  ],
  unit: ["unit", "uom", "u o m", "units", "الوحدة", "وحدة", "وحدة القياس"],
  defaultQuantity: ["default qty", "default quantity", "qty", "quantity", "الكمية", "الكمية المعتادة"],
  categoryAr: ["category ar", "category arabic", "الباب", "الفئة", "التصنيف", "القسم"],
  categoryEn: ["category", "category en", "category english", "work category", "الباب بالإنجليزية"],
  subcategoryAr: [
    "subcategory ar",
    "sub category ar",
    "subcategory arabic",
    "البند الفرعي",
    "الفئة الفرعية",
    "التصنيف الفرعي",
  ],
  subcategoryEn: [
    "subcategory",
    "sub category",
    "subcategory en",
    "sub category en",
    "subcategory english",
    "البند الفرعي بالإنجليزية",
  ],
  csiCode: ["csi", "csi code", "masterformat", "كود csi"],
  notes: ["notes", "note", "remarks", "ملاحظات", "ملاحظة"],
  key: ["key", "id", "item id", "المفتاح"],
};

/** "Description (AR)" → "description ar"; Arabic letters are kept, other marks dropped. */
const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const LOOKUP = new Map<string, ImportField>(
  IMPORT_FIELDS.flatMap((field) => ALIASES[field].map((alias) => [normalise(alias), field] as const)),
);

/** Which column holds each field. A header like "البيان / Description (AR)" is tried part by part. */
export function matchHeader(cells: unknown[]): Partial<Record<ImportField, number>> {
  const found: Partial<Record<ImportField, number>> = {};
  cells.forEach((cell, index) => {
    if (typeof cell !== "string") return;
    for (const part of cell.split(/[/|\n]/)) {
      const field = LOOKUP.get(normalise(part));
      if (field && found[field] === undefined) {
        found[field] = index;
        return;
      }
    }
  });
  return found;
}

const LANGUAGE_PAIRS = [
  ["descriptionAr", "descriptionEn"],
  ["categoryAr", "categoryEn"],
  ["subcategoryAr", "subcategoryEn"],
] as const;

export type ImportRow = { line: number } & Record<ImportField, string | number | null>;

export type SheetRead =
  | { ok: true; columns: ImportField[]; rows: ImportRow[] }
  | { ok: false; reason: "noCode" | "noDescription" | "empty" | "tooMany" };

const cellText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const text = String(value).trim();
  return text === "" ? null : text;
};

/**
 * The library rows of one sheet. The header is the first of the top ten rows that has a code column; empty rows are
 * skipped; `line` is the row number Excel shows.
 */
export function readSheetRows(rows: unknown[][]): SheetRead {
  let headerAt = -1;
  let columns: Partial<Record<ImportField, number>> = {};
  for (let index = 0; index < Math.min(rows.length, 10); index += 1) {
    const match = matchHeader(rows[index] ?? []);
    if (match.code !== undefined) {
      headerAt = index;
      columns = match;
      break;
    }
  }
  if (headerAt < 0) return { ok: false, reason: "noCode" };
  if (columns.descriptionAr === undefined && columns.descriptionEn === undefined)
    return { ok: false, reason: "noDescription" };
  // A pair with one column ("Description", "Category" …) takes the language most of its cells are written in.
  for (const [arabic, english] of LANGUAGE_PAIRS) {
    const only = columns[arabic] ?? columns[english];
    if (only === undefined || (columns[arabic] !== undefined && columns[english] !== undefined)) continue;
    let arabicCells = 0;
    let filled = 0;
    for (const cells of rows.slice(headerAt + 1)) {
      const text = cellText(cells?.[only]);
      if (text === null) continue;
      filled += 1;
      if (/\p{Script=Arabic}/u.test(text)) arabicCells += 1;
    }
    delete columns[arabic];
    delete columns[english];
    columns[filled > 0 && arabicCells * 2 >= filled ? arabic : english] = only;
  }
  const present = IMPORT_FIELDS.filter((field) => columns[field] !== undefined);
  const out: ImportRow[] = [];
  for (let index = headerAt + 1; index < rows.length; index += 1) {
    const cells = rows[index] ?? [];
    const row = { line: index + 1 } as ImportRow;
    let any = false;
    for (const field of IMPORT_FIELDS) {
      const at = columns[field];
      const raw = at === undefined ? null : cells[at];
      // A quantity stays a number when Excel holds one; everything else is text.
      const value =
        field === "defaultQuantity" && typeof raw === "number" && Number.isFinite(raw) ? raw : cellText(raw);
      row[field] = value;
      if (value !== null) any = true;
    }
    if (any) out.push(row);
  }
  if (out.length === 0) return { ok: false, reason: "empty" };
  if (out.length > IMPORT_MAX_ROWS) return { ok: false, reason: "tooMany" };
  return { ok: true, columns: present, rows: out };
}

/** The whole library in the download layout, ordered like the tree (not grouped items last). */
export function libraryTable(items: RateItem[], tree: WorkCategory[]): (string | number | null)[][] {
  const place = new Map<
    string,
    { category: WorkCategory; sub: WorkCategory["subcategories"][number]; order: number }
  >();
  let order = 0;
  for (const category of tree) {
    for (const sub of category.subcategories) {
      place.set(sub.id, { category, sub, order });
      order += 1;
    }
  }
  const rank = (item: RateItem) => (item.subcategoryId ? (place.get(item.subcategoryId)?.order ?? order) : order + 1);
  return [...items]
    .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code))
    .map((item) => {
      const at = item.subcategoryId ? place.get(item.subcategoryId) : undefined;
      return [
        item.code,
        item.descriptionAr,
        item.descriptionEn,
        item.unit,
        item.defaultQuantity,
        at?.category.nameAr ?? null,
        at?.category.nameEn ?? null,
        at?.sub.nameAr ?? null,
        at?.sub.nameEn ?? null,
        at?.sub.csiCode ?? null,
        item.notes,
        item.id,
      ];
    });
}

/** Reads every sheet of an .xlsx file (in the browser) and returns the first that has a code column. */
export async function readLibraryWorkbook(bytes: Uint8Array): Promise<SheetRead | { ok: false; reason: "notExcel" }> {
  const { detectSpreadsheetBytes, shapeSheets } = await import("@/lib/files/spreadsheet-preview.mjs");
  if (detectSpreadsheetBytes(bytes) !== "xlsx") return { ok: false, reason: "notExcel" };
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    const { default: readExcelFile } = await import("read-excel-file/browser");
    sheets = (await readExcelFile(bytes)) as unknown as { sheet: string; data: unknown[][] }[];
  } catch {
    return { ok: false, reason: "notExcel" };
  }
  const shaped = shapeSheets(sheets as Parameters<typeof shapeSheets>[0], {
    maxRows: IMPORT_MAX_ROWS + 11,
    maxColumns: 60,
  });
  let first: SheetRead | null = null;
  for (const sheet of shaped) {
    const read = sheet.cutRows ? ({ ok: false, reason: "tooMany" } as const) : readSheetRows(sheet.rows);
    if (read.ok || read.reason !== "noCode") return read;
    first ??= read;
  }
  return first ?? { ok: false, reason: "empty" };
}
