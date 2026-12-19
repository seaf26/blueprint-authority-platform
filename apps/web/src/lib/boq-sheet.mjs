/**
 * BOQ sheet (مقايسة) helpers for the tender (spec 358 part 1): reading numbers typed or pasted the Egyptian way,
 * guessing which Excel column is which, turning rows into sections and lines, gentle checks, and writing the sheet
 * as an .xlsx file with empty rates. Pure functions; the Excel writer needs only TextEncoder.
 */

export const LINE_KINDS = ["item", "provisional", "rateOnly"];
export const MAX_LINES = 3000;
export const MAX_SECTIONS = 60;
// Owner request 18 Dec 2026: the unit list shows one language only (the reader's), never both side by side.
export const UNIT_SUGGESTIONS_BY_LOCALE = {
  en: ["m³", "m²", "m.l", "ton", "kg", "no.", "LS", "hour", "day"],
  ar: ["م3", "م2", "م.ط", "طن", "كجم", "عدد", "مقطوعية", "ساعة", "يوم"],
};
export const UNIT_SUGGESTIONS = [...UNIT_SUGGESTIONS_BY_LOCALE.en, ...UNIT_SUGGESTIONS_BY_LOCALE.ar];

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Turns Arabic-Indic digits, Arabic separators and spaces into a plain decimal string candidate. */
function plainNumberText(value) {
  let text = String(value).trim();
  text = text.replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)));
  text = text.replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)));
  text = text.replace(/٫/g, ".").replace(/[٬,\s  ]/g, "");
  return text;
}

/**
 * Reads a quantity or amount. Empty → null. A non-negative number with at most `places` decimals → a tidy string
 * ("1,250.500" → "1250.5"). Anything else → false.
 */
export function readDecimal(value, places) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) return false;
  const text = plainNumberText(typeof value === "number" ? value.toFixed(places) : value);
  if (text === "") return null;
  const match = new RegExp(`^(\\d{1,12})(?:\\.(\\d{1,${places}}))?$`).exec(text);
  if (!match) {
    // Excel often keeps tiny float noise (12.300000000001); round it when it is only noise.
    const loose = /^\d{1,12}\.\d+$/.exec(text);
    if (!loose) return false;
    const rounded = Number(text).toFixed(places);
    if (Math.abs(Number(rounded) - Number(text)) > 1e-9) return false;
    return readDecimal(rounded, places);
  }
  const whole = match[1].replace(/^0+(?=\d)/, "");
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

export function newId() {
  return globalThis.crypto.randomUUID();
}

export function newLine(partial = {}) {
  return { id: newId(), ref: "", description: "", unit: "", quantity: null, kind: "item", amount: null, ...partial };
}

export function newSection(title, lines = []) {
  return { id: newId(), title, lines };
}

export function newSheet(title, currency = "EGP") {
  return { title, currency, sections: [] };
}

/** Item numbers like 2.05 for every line, in order. */
export function autoRef(sectionIndex, lineIndex) {
  return `${sectionIndex + 1}.${String(lineIndex + 1).padStart(2, "0")}`;
}

const HEADER_WORDS = {
  ref: ["م", "رقم", "رقم البند", "البند", "no", "no.", "item", "item no", "item no.", "ref", "code", "s.n", "sn", "#"],
  description: [
    "البيان",
    "بيان",
    "وصف",
    "الوصف",
    "بيان الأعمال",
    "بيان الاعمال",
    "description",
    "item description",
    "works",
    "description of work",
  ],
  unit: ["الوحدة", "وحدة", "الوحده", "unit", "uom", "u.m"],
  quantity: ["الكمية", "الكميه", "كمية", "الكميات", "qty", "qty.", "quantity", "quantities"],
};

function normaliseHeader(value) {
  return String(value ?? "")
    .replace(/[ً-ٟـ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function headerField(value) {
  const text = normaliseHeader(value);
  if (!text) return null;
  for (const [field, words] of Object.entries(HEADER_WORDS)) {
    if (words.some((word) => text === word || (word.length > 2 && text.startsWith(word)))) return field;
  }
  return null;
}

/**
 * Guesses the heading row and which column holds each field, from the first 25 rows.
 * Returns { headerRow: index or -1, columns: { ref, description, unit, quantity } } with column indexes or -1.
 */
export function guessColumns(rows) {
  let best = { headerRow: -1, score: 0, columns: { ref: -1, description: -1, unit: -1, quantity: -1 } };
  rows.slice(0, 25).forEach((row, rowIndex) => {
    const columns = { ref: -1, description: -1, unit: -1, quantity: -1 };
    let score = 0;
    (row ?? []).forEach((cell, columnIndex) => {
      const field = headerField(cell);
      if (field && columns[field] === -1) {
        columns[field] = columnIndex;
        score += 1;
      }
    });
    if (score > best.score) best = { headerRow: rowIndex, score, columns };
  });
  if (best.score >= 2) return { headerRow: best.headerRow, columns: best.columns };
  return { headerRow: -1, columns: guessByContent(rows) };
}

/** No headings: the widest text column is the description, a short text column the unit, the first number column after it the quantity. */
function guessByContent(rows) {
  const width = Math.max(0, ...rows.map((row) => (row ?? []).length));
  const stats = Array.from({ length: width }, () => ({ text: 0, length: 0, numbers: 0 }));
  for (const row of rows.slice(0, 200)) {
    (row ?? []).forEach((cell, index) => {
      if (cell === null || cell === undefined || String(cell).trim() === "") return;
      if (readDecimal(cell, 6) !== false && readDecimal(cell, 6) !== null) stats[index].numbers += 1;
      else {
        stats[index].text += 1;
        stats[index].length += String(cell).length;
      }
    });
  }
  const average = (stat) => (stat.text ? stat.length / stat.text : 0);
  let description = -1;
  stats.forEach((stat, index) => {
    if (stat.text > 0 && (description === -1 || average(stat) > average(stats[description]))) description = index;
  });
  let unit = -1;
  stats.forEach((stat, index) => {
    if (index !== description && stat.text > 0 && average(stat) <= 12 && unit === -1 && index > description)
      unit = index;
  });
  let quantity = -1;
  stats.forEach((stat, index) => {
    if (quantity === -1 && index > Math.max(description, unit) && stat.numbers > 0) quantity = index;
  });
  const ref = description > 0 ? 0 : -1;
  return { ref, description, unit, quantity };
}

const TOTAL_WORDS = [
  "الإجمالي",
  "الاجمالي",
  "اجمالي",
  "إجمالي",
  "المجموع",
  "مجموع",
  "جملة",
  "total",
  "sub total",
  "subtotal",
  "grand total",
  "carried forward",
  "brought forward",
  "نقل",
  "ما قبله",
];

const LEAD_IN_START = /^(بال|توريد|تركيب|عمل |اعمال توريد|أعمال توريد|per |supply|provide|furnish)/i;

const NOTE_START = /^(\d{1,2}\s*[-–.)]\s|[§•▪●◦*]|-\s|ملاحظ|notes?\b|n\.?b\.?\b)/i;

function isNote(description) {
  return NOTE_START.test(description.trim());
}

const CLOSES_ITEM = /^\s*(\*|مما جميعه|وحدة القياس|والمحاسبة|the whole|all as)/i;

function isLeadIn(description) {
  return description.length > 60 || LEAD_IN_START.test(normaliseHeader(description));
}

function isTotalRow(description) {
  const text = normaliseHeader(description);
  return TOTAL_WORDS.some((word) => text === word || text.startsWith(`${word} `) || text.startsWith(word));
}

/**
 * Turns spreadsheet rows into sections and lines. Rows after `startRow` with a description and a quantity or unit
 * become lines; a row with a description but no unit and no quantity starts a new section; total rows are skipped.
 * Returns { sections, lineCount, skipped: [{ row, reason }] }.
 */
export function rowsToSections(rows, columns, startRow, fallbackSectionTitle) {
  const cell = (row, index) => (index >= 0 && row ? row[index] : null);
  const text = (value) => (value === null || value === undefined ? "" : String(value).replace(/\s+/g, " ").trim());
  const sections = [];
  const skipped = [];
  let current = null;
  let lineCount = 0;
  let leadIn = "";
  rows.forEach((row, rowIndex) => {
    if (rowIndex < startRow) return;
    const description = text(cell(row, columns.description));
    const unit = text(cell(row, columns.unit));
    const rawQuantity = cell(row, columns.quantity);
    const ref = text(cell(row, columns.ref));
    if (!description && !unit && (rawQuantity === null || text(rawQuantity) === "")) return;
    if (description && isTotalRow(description)) return;
    const quantity = readDecimal(rawQuantity, 3);
    if (description && !unit && (quantity === null || quantity === false)) {
      // Egyptian BOQs often write the item text on one row and "مما جميعه بالمتر ..." with the quantity below it,
      // or one lead-in ("بالمتر الطولي توريد مواسير") for several lines. Long or "بالمتر/توريد" rows are lead-ins.
      // Numbered notes and "ملاحظات" under an item are specification remarks, not sections or item text.
      if (isNote(description)) {
        skipped.push({ row: rowIndex + 1, reason: "note" });
        return;
      }
      if (isLeadIn(description)) {
        leadIn = description;
        return;
      }
      current = newSection(description.slice(0, 200));
      sections.push(current);
      leadIn = "";
      return;
    }
    if (!description) {
      skipped.push({ row: rowIndex + 1, reason: "no-description" });
      return;
    }
    if (lineCount >= MAX_LINES) {
      skipped.push({ row: rowIndex + 1, reason: "too-many" });
      return;
    }
    if (!current) {
      current = newSection(fallbackSectionTitle);
      sections.push(current);
    }
    current.lines.push(
      newLine({
        ref: ref.slice(0, 20),
        description: (leadIn ? `${leadIn} ${description}` : description).slice(0, 2000),
        unit: unit.slice(0, 20),
        quantity: quantity === false ? null : quantity,
      }),
    );
    if (quantity === false) skipped.push({ row: rowIndex + 1, reason: "quantity-unreadable" });
    lineCount += 1;
    // "مما جميعه بالمتر المسطح" closes its item; a shared lead-in ("قطر 2 بوصة", "قطر 4 بوصة") stays for the next lines.
    if (CLOSES_ITEM.test(description)) leadIn = "";
  });
  return {
    sections: sections.filter((section) => section.lines.length > 0).slice(0, MAX_SECTIONS),
    lineCount,
    skipped,
  };
}

/** Rows copied from Excel arrive as tab-separated text. */
export function pastedRows(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t"));
}

/** Gentle checks that never block: empty description, no quantity, repeated description in a section. */
export function sheetWarnings(sheet) {
  const warnings = [];
  sheet.sections.forEach((section) => {
    const seen = new Set();
    section.lines.forEach((line) => {
      if (!line.description.trim()) warnings.push({ lineId: line.id, kind: "no-description" });
      else {
        const key = line.description.trim().toLowerCase();
        if (seen.has(key)) warnings.push({ lineId: line.id, kind: "repeated" });
        seen.add(key);
      }
      if (line.kind === "item" && (line.quantity === null || Number(line.quantity) === 0))
        warnings.push({ lineId: line.id, kind: "no-quantity" });
      if (line.kind === "provisional" && (line.amount === null || Number(line.amount) === 0))
        warnings.push({ lineId: line.id, kind: "no-amount" });
    });
  });
  return warnings;
}

/** Counts for the summary bar. */
export function sheetCounts(sheet) {
  let lines = 0;
  let provisionalMinor = 0n;
  for (const section of sheet.sections) {
    for (const line of section.lines) {
      lines += 1;
      if (line.kind === "provisional" && line.amount) {
        const [whole, fraction = ""] = line.amount.split(".");
        provisionalMinor += BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
      }
    }
  }
  return { sections: sheet.sections.length, lines, provisionalMinor };
}

/** What the API accepts: drop anything the page keeps for itself. */
export function sheetForApi(sheet) {
  return {
    title: sheet.title.trim().slice(0, 200) || "BOQ",
    currency: sheet.currency,
    sections: sheet.sections.map((section) => ({
      id: section.id,
      title: section.title.trim().slice(0, 200) || "—",
      lines: section.lines.map((line) => ({
        id: line.id,
        ref: line.ref.trim().slice(0, 20),
        description: line.description.trim().slice(0, 2000),
        unit: line.unit.trim().slice(0, 20),
        quantity: line.kind === "rateOnly" ? null : line.quantity,
        kind: line.kind,
        amount: line.kind === "provisional" ? line.amount : null,
      })),
    })),
  };
}

// ---------------------------------------------------------------- .xlsx writer (stored zip, no compression)

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of all) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

const xml = (value) =>
  String(value)
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are not allowed in Excel's XML
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function columnName(index) {
  let name = "";
  let n = index + 1;
  while (n > 0) {
    const rest = (n - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/**
 * The sheet as an .xlsx workbook with empty rates: No., Description, Unit, Quantity, Rate, Amount (= Quantity × Rate),
 * section subtotals and a grand total. Column G holds each line's id (hidden) so a priced copy can be matched later.
 * `labels` gives the heading words in the reader's language; `rtl` turns the sheet right-to-left.
 */
export function sheetToXlsx(sheet, labels, rtl, rates = null) {
  const rows = [];
  const cellXml = (column, rowNumber, value, style = 0) => {
    const ref = `${columnName(column)}${rowNumber}`;
    const s = style ? ` s="${style}"` : "";
    if (value === null || value === undefined || value === "") return style ? `<c r="${ref}"${s}/>` : "";
    if (typeof value === "object" && value.formula) return `<c r="${ref}"${s}><f>${xml(value.formula)}</f></c>`;
    if (typeof value === "object" && value.number !== undefined) return `<c r="${ref}"${s}><v>${value.number}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const addRow = (cells, height) => {
    const number = rows.length + 1;
    const body = cells
      .map((value, index) =>
        Array.isArray(value) ? cellXml(index, number, value[0], value[1]) : cellXml(index, number, value),
      )
      .join("");
    rows.push(`<row r="${number}"${height ? ` ht="${height}" customHeight="1"` : ""}>${body}</row>`);
    return number;
  };
  // Styles: 1 bold title, 2 header, 3 section, 4 wrap text, 5 quantity, 6 money, 7 bold money, 8 rate input
  addRow([[sheet.title, 1]], 24);
  addRow([[`${labels.currency}: ${sheet.currency}`, 0]]);
  addRow([
    [labels.no, 2],
    [labels.description, 2],
    [labels.unit, 2],
    [labels.quantity, 2],
    [labels.rate, 2],
    [labels.amount, 2],
    [labels.lineId, 2],
  ]);
  const subtotalRows = [];
  sheet.sections.forEach((section) => {
    addRow([
      ["", 3],
      [section.title, 3],
      ["", 3],
      ["", 3],
      ["", 3],
      ["", 3],
    ]);
    const first = rows.length + 1;
    section.lines.forEach((line) => {
      const n = rows.length + 1;
      const quantity = line.kind === "rateOnly" || line.quantity === null ? "" : { number: line.quantity };
      const amount =
        line.kind === "provisional"
          ? line.amount === null
            ? ""
            : { number: line.amount }
          : line.kind === "rateOnly"
            ? ""
            : { formula: `IF(E${n}="","",D${n}*E${n})` };
      const description =
        line.kind === "provisional"
          ? `${line.description} (${labels.provisional})`
          : line.kind === "rateOnly"
            ? `${line.description} (${labels.rateOnly})`
            : line.description;
      addRow([
        line.ref,
        [description, 4],
        line.unit,
        [quantity, 5],
        line.kind === "provisional" ? "" : [rates?.[line.id] ? { number: rates[line.id] } : "", 8],
        [amount, 6],
        line.id,
      ]);
    });
    const last = rows.length;
    const total = addRow([
      "",
      [`${labels.subtotal} — ${section.title}`, 3],
      "",
      "",
      "",
      [{ formula: last >= first ? `SUM(F${first}:F${last})` : "0" }, 7],
    ]);
    subtotalRows.push(total);
  });
  addRow([
    "",
    [labels.grandTotal, 3],
    "",
    "",
    "",
    [{ formula: subtotalRows.length ? subtotalRows.map((row) => `F${row}`).join("+") : "0" }, 7],
  ]);

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ""}><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols><col min="1" max="1" width="9" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/><col min="3" max="3" width="10" customWidth="1"/>` +
    `<col min="4" max="4" width="13" customWidth="1"/><col min="5" max="5" width="14" customWidth="1"/><col min="6" max="6" width="18" customWidth="1"/>` +
    `<col min="7" max="7" width="38" hidden="1" customWidth="1"/></cols>` +
    `<sheetData>${rows.join("")}</sheetData></worksheet>`;
  const styles =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.###"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>` +
    `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>` +
    `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFEFEFEA"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFBE6"/></patternFill></fill></fills>` +
    `<borders count="2"><border/><border><left style="thin"><color rgb="FFD0D0CC"/></left><right style="thin"><color rgb="FFD0D0CC"/></right><top style="thin"><color rgb="FFD0D0CC"/></top><bottom style="thin"><color rgb="FFD0D0CC"/></bottom></border></borders>` +
    `<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9">` +
    `<xf/>` +
    `<xf fontId="2" applyFont="1"/>` +
    `<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` +
    `<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>` +
    `<xf borderId="1" applyBorder="1"><alignment wrapText="1" vertical="top"/></xf>` +
    `<xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/>` +
    `<xf numFmtId="165" borderId="1" applyNumberFormat="1" applyBorder="1"/>` +
    `<xf numFmtId="165" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` +
    `<xf numFmtId="165" fillId="3" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1"/>` +
    `</cellXfs></styleSheet>`;
  return workbook(labels.sheetName, sheetXml, styles);
}

/**
 * Spec 359 part 3: a plain one-sheet table as .xlsx: a bold header row (frozen), then text or number cells.
 * `widths` are column widths in characters; `hidden` lists column indexes to hide (for ids).
 */
export function tableToXlsx(sheetName, header, rows, { rtl = false, widths = [], hidden = [] } = {}) {
  const cell = (column, rowNumber, value, style) => {
    const ref = `${columnName(column)}${rowNumber}`;
    const s = style ? ` s="${style}"` : "";
    if (value === null || value === undefined || value === "") return "";
    if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"${s}><v>${value}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const line = (values, rowNumber, style) =>
    `<row r="${rowNumber}">${values.map((value, index) => cell(index, rowNumber, value, style)).join("")}</row>`;
  const body = [line(header, 1, 1), ...rows.map((values, index) => line(values, index + 2, 2))].join("");
  const cols = header
    .map(
      (_, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${widths[index] ?? 16}" customWidth="1"${hidden.includes(index) ? ' hidden="1"' : ""}/>`,
    )
    .join("");
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
  const styles =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
    `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFEFEFEA"/></patternFill></fill></fills>` +
    `<borders count="2"><border/><border><left style="thin"><color rgb="FFD0D0CC"/></left><right style="thin"><color rgb="FFD0D0CC"/></right><top style="thin"><color rgb="FFD0D0CC"/></top><bottom style="thin"><color rgb="FFD0D0CC"/></bottom></border></borders>` +
    `<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/>` +
    `<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>` +
    `<xf borderId="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>` +
    `</cellXfs></styleSheet>`;
  return workbook(sheetName, sheetXml, styles);
}

/** A one-sheet .xlsx file from the sheet's XML and its styles. */
function workbook(sheetName, sheetXml, styles, second) {
  const safeName = (value) =>
    xml(
      String(value)
        .slice(0, 31)
        .replace(/[\\/?*[\]:]/g, " "),
    );
  const name = safeName(sheetName);
  return zip([
    {
      name: "[Content_Types].xml",
      text:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        (second
          ? `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
          : "") +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/>${second ? `<sheet name="${safeName(second.name)}" sheetId="2" r:id="rId3"/>` : ""}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${second ? `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` : ""}</Relationships>`,
    },
    { name: "xl/worksheets/sheet1.xml", text: sheetXml },
    ...(second ? [{ name: "xl/worksheets/sheet2.xml", text: second.sheetXml }] : []),
    { name: "xl/styles.xml", text: styles },
  ]);
}

// ---- Spec 358 part 2: a bidder's prices ----

/** "1,234.5" style decimal text → BigInt scaled by 10^places (the text is already a clean decimal). */
function scaled(decimal, places) {
  const [whole, fraction = ""] = String(decimal).split(".");
  return BigInt(whole) * 10n ** BigInt(places) + BigInt((fraction + "0".repeat(places)).slice(0, places) || "0");
}

function centsText(cents) {
  const negative = cents < 0n;
  const value = negative ? -cents : cents;
  const text = `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/** quantity × rate, rounded half up to 2 places — the same sum the server seals. */
export function lineAmount(quantity, rate) {
  const product = scaled(quantity, 3) * scaled(rate, 2); // scale 10^5
  return centsText((product + 500n) / 1000n);
}

/**
 * Every amount, section subtotal and the total for a bidder's rates. Provisional sums use the owner's amount;
 * "rate only" lines (and items with no quantity) are not added. `missing` lists item lines that still need a rate.
 */
export function pricedTotals(sheet, rates) {
  const amounts = {};
  const sections = {};
  const missing = [];
  let total = 0n;
  for (const section of sheet.sections) {
    let subtotal = 0n;
    for (const line of section.lines) {
      let amount = null;
      if (line.kind === "provisional") amount = centsText(scaled(line.amount ?? "0", 2));
      else if (line.kind === "item" && line.quantity !== null) {
        const rate = rates[line.id];
        if (rate === undefined || rate === null || rate === "") missing.push(line.id);
        else amount = lineAmount(line.quantity, rate);
      }
      if (amount !== null) {
        amounts[line.id] = amount;
        subtotal += scaled(amount, 2);
      }
    }
    sections[section.id] = centsText(subtotal);
    total += subtotal;
  }
  return { amounts, sections, total: centsText(total), missing };
}

const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATE_HEADER = /^(rate|unit rate|unit price|price|الفئة|فئة|سعر الوحدة|السعر|الفئه)/i;
const AMOUNT_HEADER = /^(amount|total|الإجمالي|الاجمالي|القيمة|القيمه|جملة|جمله)/i;
const QUANTITY_HEADER = /^(qty|quantity|الكمية|الكميه|كمية)/i;

function headerText(value) {
  return String(value ?? "")
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Reads a priced copy of the app's own Excel back: rows are matched to lines by the hidden line id (column G).
 * Nothing is applied here; the page shows the result and the bidder confirms. The rate always wins when the amount
 * in the file is not quantity × rate (owner decision 17 Dec).
 */
export function readPricedRows(rows, sheet) {
  const lines = new Map();
  for (const section of sheet.sections) for (const line of section.lines) lines.set(line.id, line);
  // The id column: whichever column holds the most known line ids.
  const hits = new Map();
  for (const row of rows)
    row.forEach((cell, index) => {
      if (typeof cell === "string" && lines.has(cell.trim())) hits.set(index, (hits.get(index) ?? 0) + 1);
    });
  if (hits.size === 0) return { ok: false, reason: "no-line-ids" };
  const idColumn = [...hits.entries()].sort((a, b) => b[1] - a[1])[0][0];
  let rateColumn = 4;
  let amountColumn = 5;
  let quantityColumn = 3;
  // Headings are looked for only above the first priced line, so line text never counts as a heading.
  const firstLine = rows.findIndex((row) => typeof row[idColumn] === "string" && lines.has(row[idColumn].trim()));
  const header = rows
    .slice(0, Math.max(firstLine, 0))
    .find((row) => row.some((cell) => headerText(cell).some((part) => RATE_HEADER.test(part))));
  if (header) {
    header.forEach((cell, index) => {
      const parts = headerText(cell);
      if (parts.some((part) => RATE_HEADER.test(part))) rateColumn = index;
      else if (parts.some((part) => AMOUNT_HEADER.test(part))) amountColumn = index;
      else if (parts.some((part) => QUANTITY_HEADER.test(part))) quantityColumn = index;
    });
  }
  const rates = {};
  const seen = new Set();
  const report = [];
  let unknownRows = 0;
  rows.forEach((row, index) => {
    const id = typeof row[idColumn] === "string" ? row[idColumn].trim() : "";
    if (!UUID_TEXT.test(id)) return;
    const line = lines.get(id);
    const rowNumber = index + 1;
    if (!line) {
      unknownRows += 1;
      return;
    }
    if (seen.has(id)) {
      report.push({ lineId: id, row: rowNumber, kind: "repeated" });
      return;
    }
    seen.add(id);
    if (line.kind === "provisional") return;
    if (line.kind === "item" && line.quantity !== null) {
      const quantity = readDecimal(row[quantityColumn], 3);
      if (quantity !== null && quantity !== false && scaled(quantity, 3) !== scaled(line.quantity, 3))
        report.push({ lineId: id, row: rowNumber, kind: "quantity-changed", value: quantity });
    }
    let rate = readDecimal(row[rateColumn], 2);
    if (rate === false) {
      const fine = readDecimal(row[rateColumn], 8);
      if (fine === false || fine === null) {
        report.push({ lineId: id, row: rowNumber, kind: "unreadable", value: String(row[rateColumn] ?? "") });
        return;
      }
      rate = readDecimal(centsText((scaled(fine, 8) + 500000n) / 1000000n), 2);
      report.push({ lineId: id, row: rowNumber, kind: "rounded", value: fine });
    }
    if (rate === null) {
      if (line.kind === "item" && line.quantity !== null) report.push({ lineId: id, row: rowNumber, kind: "no-rate" });
      return;
    }
    rates[id] = rate;
    if (line.kind === "item" && line.quantity !== null) {
      const written = readDecimal(row[amountColumn], 2);
      if (written && scaled(written, 2) !== scaled(lineAmount(line.quantity, rate), 2))
        report.push({ lineId: id, row: rowNumber, kind: "amount-differs", value: written });
    }
  });
  const missingLines = [...lines.keys()].filter((id) => !seen.has(id));
  for (const id of missingLines) report.push({ lineId: id, row: null, kind: "line-missing" });
  return { ok: true, rates, report, unknownRows, read: Object.keys(rates).length };
}

// ---- Spec 358 part 3: comparing bids at opening ----

/**
 * For each line, which bids gave the lowest rate and which rates are more than 30% above or below the middle rate
 * (the median of the bids that priced the line). Only bids read from the app's sheet count; a line needs two rates.
 * Returns { [lineId]: { lowest: string[], outliers: string[], median: string } }.
 */
export function comparisonMarks(data) {
  const priced = data.bids.filter((bid) => bid.status === "priced" && bid.lines);
  const marks = {};
  for (const section of data.sheet?.sections ?? []) {
    for (const line of section.lines) {
      if (line.kind === "provisional") continue;
      const rates = [];
      for (const bid of priced) {
        const rate = bid.lines[line.id]?.rate;
        if (rate !== null && rate !== undefined) rates.push({ bidId: bid.bidId, value: scaled(rate, 2) });
      }
      if (rates.length < 2) continue;
      const sorted = rates.map((rate) => rate.value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const middle = sorted.length >> 1;
      // Twice the median keeps it a whole number of cents when there is an even count.
      const twiceMedian = sorted.length % 2 ? sorted[middle] * 2n : sorted[middle - 1] + sorted[middle];
      const lowest = sorted[0];
      const outliers =
        twiceMedian === 0n
          ? []
          : rates
              .filter((rate) => {
                const gap = rate.value * 2n - twiceMedian;
                return (gap < 0n ? -gap : gap) * 100n > twiceMedian * 30n;
              })
              .map((rate) => rate.bidId);
      marks[line.id] = {
        lowest: rates.filter((rate) => rate.value === lowest).map((rate) => rate.bidId),
        outliers,
        median: centsText((twiceMedian + 1n) / 2n),
      };
    }
  }
  return marks;
}

/**
 * Spec 361 follow-up: one row per BOQ category with each priced bid's category total. The cheapest cell is `lowest`;
 * when that bid left lines empty in the category, the cheapest bid that priced all of them is `lowestComplete`.
 */
export function categoryRows(data) {
  const bids = data.bids.filter((bid) => bid.status === "priced" && bid.sections);
  return (data.sheet?.sections ?? []).map((section) => {
    const cells = bids.map((bid) => ({
      bidId: bid.bidId,
      subtotal: bid.sections[section.id] ?? "0.00",
      empty: bid.emptyBySection?.[section.id] ?? 0,
      lowest: false,
      lowestComplete: false,
    }));
    const cheapest = (list) => (list.length > 0 ? Math.min(...list.map((cell) => Number(cell.subtotal))) : null);
    const priced = cells.filter((cell) => Number(cell.subtotal) > 0);
    const low = cheapest(priced);
    for (const cell of priced) cell.lowest = cells.length > 1 && Number(cell.subtotal) === low;
    if (priced.some((cell) => cell.lowest && cell.empty > 0)) {
      const full = priced.filter((cell) => cell.empty === 0);
      const fullLow = cheapest(full);
      for (const cell of full) cell.lowestComplete = Number(cell.subtotal) === fullLow;
    }
    return { id: section.id, title: section.title, cells };
  });
}

/**
 * The warning on the lowest bid when it left lines empty: its total with those lines priced at the others' average, and
 * the bid that would then be cheaper, if any. Null when the lowest bid priced everything or the viewer sees totals only.
 */
export function lowBidWarning(data) {
  const bids = data.bids.filter((bid) => bid.status === "priced" && bid.adjustedTotal !== undefined);
  if (bids.length < 2) return null;
  const lowest = [...bids].sort((a, b) => a.totalMinor - b.totalMinor)[0];
  if (!lowest.emptyLines) return null;
  const [cheaper] = bids
    .filter((bid) => bid !== lowest && Number(bid.adjustedTotal) < Number(lowest.adjustedTotal))
    .sort((a, b) => Number(a.adjustedTotal) - Number(b.adjustedTotal));
  return {
    bidId: lowest.bidId,
    company: lowest.companyLabel,
    emptyLines: lowest.emptyLines,
    notAddedLines: lowest.notAddedLines ?? 0,
    adjustedTotal: lowest.adjustedTotal,
    cheaper: cheaper ? { company: cheaper.companyLabel, adjustedTotal: cheaper.adjustedTotal } : null,
  };
}

/** The "cheapest by category" sheet of the comparison download, when the labels for it are given. */
function categorySheet(data, labels, rtl) {
  const words = labels.categories;
  const rows = categoryRows(data);
  if (!words || rows.length === 0) return undefined;
  const bids = data.bids.filter((bid) => bid.status === "priced" && bid.sections);
  const text = (ref, value, style) =>
    `<c r="${ref}"${style ? ` s="${style}"` : ""} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  const number = (ref, value, style) => `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  const lines = [];
  const add = (cells) => {
    const row = lines.length + 1;
    lines.push(`<row r="${row}">${cells.map((make, index) => make(`${columnName(index)}${row}`)).join("")}</row>`);
  };
  add([(ref) => text(ref, words.category, 2), ...bids.map((bid) => (ref) => text(ref, bid.companyLabel, 2))]);
  for (const row of rows) {
    add([
      (ref) => text(ref, row.title, 4),
      ...row.cells.map((cell) => (ref) => {
        let style = 6;
        if (cell.empty > 0) style = 9;
        else if (cell.lowest || cell.lowestComplete) style = 8;
        return number(ref, cell.subtotal, style);
      }),
    ]);
  }
  add([(ref) => text(ref, words.totalAsPriced, 3), ...bids.map((bid) => (ref) => number(ref, bid.total, 7))]);
  add([(ref) => text(ref, words.emptyLinesRow, 4), ...bids.map((bid) => (ref) => number(ref, bid.emptyLines ?? 0, 5))]);
  add([
    (ref) => text(ref, words.totalFilled, 4),
    ...bids.map((bid) => (ref) => number(ref, bid.adjustedTotal ?? bid.total, 6)),
  ]);
  add([(ref) => text(ref, words.totalFilledHelp, 0)]);
  const cols = `<cols><col min="1" max="1" width="44" customWidth="1"/><col min="2" max="${bids.length + 1}" width="22" customWidth="1"/></cols>`;
  return {
    name: words.categorySheet,
    sheetXml:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ""}/></sheetViews>${cols}<sheetData>${lines.join("")}</sheetData></worksheet>`,
  };
}

/**
 * The comparison as an .xlsx file: No., Description, Unit, Quantity, then a Rate and Amount column per bid, section
 * subtotals and grand totals as the server worked them out. Lowest rates are green, rates far from the middle amber.
 */
export function comparisonToXlsx(data, labels, rtl) {
  const marks = comparisonMarks(data);
  const bids = data.bids.filter((bid) => bid.status === "priced" && bid.lines);
  const rows = [];
  const cell = (column, rowNumber, value, style) => {
    const ref = `${columnName(column)}${rowNumber}`;
    const s = style ? ` s="${style}"` : "";
    if (value === null || value === undefined || value === "") return style ? `<c r="${ref}"${s}/>` : "";
    if (typeof value === "object") return `<c r="${ref}"${s}><v>${value.number}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const addRow = (cells, height) => {
    const number = rows.length + 1;
    const body = cells.map(([value, style], index) => cell(index, number, value, style)).join("");
    rows.push(`<row r="${number}"${height ? ` ht="${height}" customHeight="1"` : ""}>${body}</row>`);
  };
  const money = (value) => (value === null || value === undefined ? "" : { number: value });
  // Styles: 1 title, 2 header, 3 section, 4 wrap, 5 quantity, 6 money, 7 bold money, 8 lowest, 9 far from middle
  addRow([[data.sheet?.title ?? "", 1]], 24);
  addRow([[`${labels.currency}: ${data.currency}`, 0]]);
  addRow([
    ["", 0],
    ["", 0],
    ["", 0],
    ["", 0],
    ...bids.flatMap((bid) => [
      [bid.companyLabel, 2],
      ["", 2],
    ]),
  ]);
  addRow([
    [labels.no, 2],
    [labels.description, 2],
    [labels.unit, 2],
    [labels.quantity, 2],
    ...bids.flatMap(() => [
      [labels.rate, 2],
      [labels.amount, 2],
    ]),
  ]);
  for (const section of data.sheet?.sections ?? []) {
    addRow([
      ["", 3],
      [section.title, 3],
      ["", 3],
      ["", 3],
      ...bids.flatMap(() => [
        ["", 3],
        ["", 3],
      ]),
    ]);
    for (const line of section.lines) {
      const mark = marks[line.id];
      let description = line.description;
      if (line.kind === "provisional") description = `${line.description} (${labels.provisional})`;
      else if (line.kind === "rateOnly") description = `${line.description} (${labels.rateOnly})`;
      addRow([
        [line.ref, 0],
        [description, 4],
        [line.unit, 0],
        [line.quantity === null || line.kind === "rateOnly" ? "" : { number: line.quantity }, 5],
        ...bids.flatMap((bid) => {
          const priced = bid.lines[line.id] ?? { rate: null, amount: null };
          let style = 6;
          if (mark?.lowest.includes(bid.bidId)) style = 8;
          else if (mark?.outliers.includes(bid.bidId)) style = 9;
          return [
            [money(priced.rate), style],
            [money(priced.amount), 6],
          ];
        }),
      ]);
    }
    addRow([
      ["", 0],
      [`${labels.subtotal} — ${section.title}`, 3],
      ["", 0],
      ["", 0],
      ...bids.flatMap((bid) => [
        ["", 0],
        [money(bid.sections?.[section.id]), 7],
      ]),
    ]);
  }
  addRow([
    ["", 0],
    [labels.grandTotal, 3],
    ["", 0],
    ["", 0],
    ...bids.flatMap((bid) => [
      ["", 0],
      [money(bid.total), 7],
    ]),
  ]);
  addRow([["", 0]]);
  addRow([
    ["", 0],
    [labels.lowestKey, 8],
  ]);
  addRow([
    ["", 0],
    [labels.outlierKey, 9],
  ]);
  const bidColumns = bids
    .map((_, index) => {
      const first = 5 + index * 2;
      return `<col min="${first}" max="${first}" width="14" customWidth="1"/><col min="${first + 1}" max="${first + 1}" width="18" customWidth="1"/>`;
    })
    .join("");
  const merges = bids
    .map((_, index) => `<mergeCell ref="${columnName(4 + index * 2)}3:${columnName(5 + index * 2)}3"/>`)
    .join("");
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ""}><pane xSplit="4" ySplit="4" topLeftCell="E5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` +
    `<cols><col min="1" max="1" width="9" customWidth="1"/><col min="2" max="2" width="50" customWidth="1"/><col min="3" max="3" width="10" customWidth="1"/>` +
    `<col min="4" max="4" width="13" customWidth="1"/>${bidColumns}</cols>` +
    `<sheetData>${rows.join("")}</sheetData>${merges ? `<mergeCells count="${bids.length}">${merges}</mergeCells>` : ""}</worksheet>`;
  const styles =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.###"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>` +
    `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>` +
    `<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFEFEFEA"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFDDF3E1"/></patternFill></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFFCE7C3"/></patternFill></fill></fills>` +
    `<borders count="2"><border/><border><left style="thin"><color rgb="FFD0D0CC"/></left><right style="thin"><color rgb="FFD0D0CC"/></right><top style="thin"><color rgb="FFD0D0CC"/></top><bottom style="thin"><color rgb="FFD0D0CC"/></bottom></border></borders>` +
    `<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="10">` +
    `<xf/>` +
    `<xf fontId="2" applyFont="1"/>` +
    `<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` +
    `<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>` +
    `<xf borderId="1" applyBorder="1"><alignment wrapText="1" vertical="top"/></xf>` +
    `<xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/>` +
    `<xf numFmtId="165" borderId="1" applyNumberFormat="1" applyBorder="1"/>` +
    `<xf numFmtId="165" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` +
    `<xf numFmtId="165" fillId="3" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1"/>` +
    `<xf numFmtId="165" fillId="4" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1"/>` +
    `</cellXfs></styleSheet>`;
  return workbook(labels.sheetName, sheetXml, styles, categorySheet(data, labels, rtl));
}
