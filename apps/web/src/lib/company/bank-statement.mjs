/**
 * Spec 384: reads a bank statement (Excel or CSV) in the browser. Banks write very different files, so the columns are
 * found by their titles and the Accountant checks every row before anything is saved. The file never leaves the browser.
 * What cannot be read for certain is marked, never guessed. All money is whole piastres, worked out from the digits.
 */
import { decodeText, plainDigits } from "./machine-file.mjs";

export const STATEMENT_FIELDS = ["on", "description", "reference", "out", "in", "amount", "side", "balance"];
export const STATEMENT_MAX_ROWS = 2000;
export const STATEMENT_MAX_BYTES = 5 * 1024 * 1024;
const MAX_MINOR = 100_000_000_000_000;
const HEADER_ROWS = 40;

/** "Debit (EGP)" → "debit egp"; Arabic letters in one spelling. */
const plain = (value) =>
  typeof value === "string"
    ? value
        .toLowerCase()
        .replace(/[ً-ْـ]/g, "")
        .replace(/[أإآ]/g, "ا")
        .replace(/ة/g, "ه")
        .replace(/ى/g, "ي")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
    : "";

const TITLES = {
  on: [
    "date",
    "transaction date",
    "trans date",
    "txn date",
    "posting date",
    "post date",
    "booking date",
    "entry date",
    "التاريخ",
    "تاريخ",
    "تاريخ العملية",
    "تاريخ الحركة",
    "تاريخ المعاملة",
    "تاريخ القيد",
  ],
  description: [
    "description",
    "details",
    "transaction details",
    "transaction description",
    "narrative",
    "narration",
    "particulars",
    "transaction",
    "remarks",
    "البيان",
    "بيان",
    "الوصف",
    "التفاصيل",
    "تفاصيل العملية",
    "وصف العملية",
    "بيان الحركة",
    "البيانات",
  ],
  reference: [
    "reference",
    "ref",
    "ref no",
    "reference no",
    "reference number",
    "transaction reference",
    "cheque no",
    "cheque number",
    "chq no",
    "check no",
    "check number",
    "المرجع",
    "رقم المرجع",
    "الرقم المرجعي",
    "رقم الشيك",
    "رقم العملية",
    "رقم الحركة",
  ],
  out: [
    "debit",
    "debits",
    "debit amount",
    "withdrawal",
    "withdrawals",
    "money out",
    "paid out",
    "payments",
    "dr",
    "مدين",
    "المدين",
    "سحب",
    "السحب",
    "مسحوبات",
    "المسحوبات",
    "منصرف",
    "المنصرف",
    "خصم",
    "مبلغ الخصم",
  ],
  in: [
    "credit",
    "credits",
    "credit amount",
    "deposit",
    "deposits",
    "money in",
    "paid in",
    "receipts",
    "cr",
    "دائن",
    "الدائن",
    "ايداع",
    "الايداع",
    "ايداعات",
    "الايداعات",
    "وارد",
    "الوارد",
    "اضافه",
    "مبلغ الاضافه",
  ],
  amount: ["amount", "transaction amount", "value", "المبلغ", "مبلغ", "القيمه", "قيمه العمليه", "مبلغ العمليه"],
  side: ["type", "dr cr", "cr dr", "d c", "c d", "debit credit", "sign", "النوع", "نوع الحركه", "مدين دائن"],
  balance: [
    "balance",
    "running balance",
    "account balance",
    "available balance",
    "closing balance",
    "الرصيد",
    "رصيد",
    "الرصيد الجاري",
    "الرصيد بعد العمليه",
  ],
};
const FIELD_OF = new Map(Object.entries(TITLES).flatMap(([field, names]) => names.map((name) => [plain(name), field])));
/** A column with the account number is never offered and never read. */
const ACCOUNT_TITLE =
  /^(?:(?:bank |customer |beneficiary )?account(?: no| number| num| id)?|a c no|acc no|iban|card(?: no| number)?|رقم الحساب.*|الحساب|حساب|ايبان|الايبان|رقم البطاقه)$/;
const OPENING =
  /^(?:opening|beginning|previous|brought forward|balance brought forward|balance b f|b f|رصيد افتتاحي|الرصيد الافتتاحي|رصيد اول|رصيد سابق|الرصيد السابق|رصيد مرحل|رصيد ما قبله)/;
const CLOSING =
  /^(?:closing|ending|carried forward|balance carried forward|balance c f|c f|رصيد ختامي|الرصيد الختامي|رصيد اخر|الرصيد النهائي)/;
const TOTAL = /^(?:sub ?total|grand total|total|totals|page total|اجمالي|الاجمالي|المجموع|مجموع)/;
const CURRENCY = /\b(?:egp|le|l\.e\.?)\b|ج\s?\.?\s?م\.?|جنيه(?: مصري)?/gi;

const isEmpty = (cell) => cell === null || cell === undefined || (typeof cell === "string" && cell.trim() === "");

/**
 * Money in a cell: { minor, side } in whole piastres, null for an empty cell, false when it cannot be read for certain.
 * `side` is "out" or "in" when the cell itself says so with DR or CR.
 */
export function readMoney(cell) {
  if (isEmpty(cell)) return null;
  if (typeof cell === "number") {
    const minor = Math.round(cell * 100);
    // Excel keeps 0.1 + 0.2; a real third decimal is not an amount of money.
    if (!Number.isFinite(cell) || Math.abs(cell * 100 - minor) > 0.001 || Math.abs(minor) > MAX_MINOR) return false;
    return { minor: minor === 0 ? 0 : minor, side: null };
  }
  if (typeof cell !== "string") return false;
  let text = plainDigits(cell)
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[−–]/g, "-")
    .replace(CURRENCY, " ")
    .trim();
  if (/^[-–—.]*$/.test(text)) return null;
  let side = null;
  const word = /^(.*?)\s*(dr|cr|d|c|مدين|دائن)\.?$/i.exec(text);
  if (word) {
    side = /^(?:d|مدين)/i.test(word[2]) ? "out" : "in";
    text = word[1];
  }
  let minus = false;
  if (/^\(.*\)$/.test(text)) {
    minus = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[\s\u00a0]/g, "");
  if (/^[+-]/.test(text)) {
    minus = minus || text[0] === "-";
    text = text.slice(1);
  } else if (text.endsWith("-")) {
    minus = true;
    text = text.slice(0, -1);
  }
  const found = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!found) return false;
  const minor = Number(`${found[1].replace(/,/g, "")}${(found[2] ?? "").padEnd(2, "0")}`);
  if (!Number.isSafeInteger(minor) || minor > MAX_MINOR) return false;
  return { minor: minus && minor !== 0 ? -minor : minor, side };
}

const MONTHS = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
  يناير: 1,
  فبراير: 2,
  مارس: 3,
  ابريل: 4,
  مايو: 5,
  يونيو: 6,
  يوليو: 7,
  اغسطس: 8,
  سبتمبر: 9,
  اكتوبر: 10,
  نوفمبر: 11,
  ديسمبر: 12,
};

function realDay(year, month, day) {
  const full = Number(year) < 100 ? 2000 + Number(year) : Number(year);
  const text = `${full}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${text}T00:00:00Z`);
  return full >= 2000 && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}

/** The parts of a date like 05/11/2026, which can be read both ways. Null for any other text. */
function bothWays(cell) {
  if (typeof cell !== "string") return null;
  const found = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4}|\d{2})(?=$|[^\d])/.exec(plainDigits(cell).trim());
  return found ? { first: Number(found[1]), second: Number(found[2]), year: found[3] } : null;
}

/** The day in a cell as 2026-11-05, or null. */
export function readStatementDay(cell, monthFirst = false) {
  if (cell instanceof Date) {
    return Number.isFinite(cell.getTime()) && cell.getUTCFullYear() >= 2000 ? cell.toISOString().slice(0, 10) : null;
  }
  if (typeof cell !== "string") return null;
  const text = plainDigits(cell)
    .replace(/[\u200e\u200f]/g, "")
    .trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[^\d])/.exec(text) ?? /^(20\d{2})(\d{2})(\d{2})$/.exec(text);
  if (iso) return realDay(iso[1], iso[2], iso[3]);
  const parts = bothWays(text);
  if (parts)
    return monthFirst ? realDay(parts.year, parts.first, parts.second) : realDay(parts.year, parts.second, parts.first);
  const named = /^(\d{1,2})[\s\-/.]*(\p{L}+)[\s\-/.,]*(\d{4}|\d{2})(?=$|[^\d])/u.exec(text);
  if (!named) return null;
  const word = plain(named[2]);
  const month = MONTHS[word] ?? (/^[a-z]{3,9}$/.test(word) ? MONTHS[word.slice(0, 3)] : undefined);
  return month ? realDay(named[3], month, named[1]) : null;
}

/** Whether the file writes the month first, and whether that is certain. */
export function dateOrder(cells) {
  let day = false;
  let month = false;
  let open = false;
  for (const cell of cells) {
    const parts = bothWays(cell);
    if (!parts) continue;
    if (parts.first > 12) day = true;
    else if (parts.second > 12) month = true;
    else if (parts.first !== parts.second) open = true;
  }
  return { monthFirst: month && !day, sure: !open || day !== month };
}

/** The rows of a CSV text. A quoted cell may hold the separator and line breaks. */
export function parseCsv(input) {
  let text = input.replace(/^\uFEFF/, "");
  const told = /^sep=(.)\r?\n/i.exec(text);
  if (told) text = text.slice(told[0].length);
  const sample = text.split(/\r\n|\n|\r/, 40).map((line) => line.replace(/"[^"]*"/g, ""));
  const count = (mark) => sample.reduce((sum, line) => sum + Math.min(line.split(mark).length - 1, 20), 0);
  const mark = told?.[1] ?? ["\t", ";", "|", ","].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = "";
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === mark) endCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      endCell();
      rows.push(row);
      row = [];
    } else cell += char;
  }
  endCell();
  rows.push(row);
  return rows;
}

export const readCsv = (bytes) => parseCsv(decodeText(bytes));

const titleField = (cell) => {
  const whole = plain(cell);
  if (FIELD_OF.has(whole)) return FIELD_OF.get(whole);
  // "البيان / Description" and "Debit (EGP)" are tried part by part.
  const parts = String(cell)
    .replace(/\([^)]*\)/g, "")
    .split(/[/|\n]/)
    .map((part) => plain(part.replace(CURRENCY, " ")));
  return parts.map((part) => FIELD_OF.get(part)).find(Boolean);
};
const isAccountTitle = (cell) =>
  typeof cell === "string" &&
  (ACCOUNT_TITLE.test(plain(cell)) || cell.split(/[/|\n]/).some((part) => ACCOUNT_TITLE.test(plain(part))));

const usable = (columns) =>
  columns.on !== undefined && (columns.amount !== undefined || columns.out !== undefined || columns.in !== undefined);

/** Finds the row with the column titles. `columns` is field → column number; empty when no row looks like titles. */
export function findColumns(rows) {
  let best = { headerRow: -1, columns: {} };
  rows.slice(0, HEADER_ROWS).forEach((row, headerRow) => {
    const columns = {};
    row.forEach((cell, index) => {
      if (typeof cell !== "string" || isAccountTitle(cell)) return;
      const field = titleField(cell);
      if (field && columns[field] === undefined) columns[field] = index;
    });
    if (usable(columns) && Object.keys(columns).length > Object.keys(best.columns).length)
      best = { headerRow, columns };
  });
  // Debit and credit say more than one amount column; reading both would count a row twice.
  if (best.columns.out !== undefined && best.columns.in !== undefined) {
    delete best.columns.amount;
    delete best.columns.side;
  }
  return best;
}

/** The columns a person may choose from, without the one that holds the account number. */
export function columnChoices(rows, headerRow) {
  const width = Math.max(0, ...rows.slice(0, 200).map((row) => row.length));
  const accountColumns = new Set();
  for (const row of rows.slice(0, HEADER_ROWS)) {
    // One "Account number" line above the table is not a column; a title row has more titles beside it.
    if (row.filter((cell) => typeof cell === "string" && cell.trim() !== "").length < 3) continue;
    row.forEach((cell, index) => {
      if (isAccountTitle(cell)) accountColumns.add(index);
    });
  }
  return Array.from({ length: width }, (_, index) => ({
    index,
    title: headerRow >= 0 && !isEmpty(rows[headerRow]?.[index]) ? String(rows[headerRow][index]).trim() : null,
  })).filter(({ index }) => !accountColumns.has(index) && rows.some((row) => !isEmpty(row[index])));
}

const words = (cell) => {
  if (isEmpty(cell)) return null;
  const text = (cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell)).replace(/\s+/g, " ").trim();
  return text === "" ? null : text;
};

/** The amount beside a title such as "Opening balance", in the same cell or in the next filled one. */
function besideTitle(row, title) {
  for (let index = 0; index < row.length; index += 1) {
    const cell = row[index];
    if (typeof cell !== "string" || !title.test(plain(cell))) continue;
    const inside = /[:：]\s*(.+)$/.exec(cell);
    const own = inside ? readMoney(inside[1]) : null;
    if (own) return signed(own);
    for (const next of row.slice(index + 1)) {
      if (isEmpty(next)) continue;
      const read = next instanceof Date ? false : readMoney(next);
      if (read) return signed(read);
    }
  }
  return null;
}
/** A balance "500 DR" is money the company owes the bank. */
const signed = (read) => (read.side === "out" ? -Math.abs(read.minor) : read.minor);

function rowAmount(row, columns) {
  const cell = (field) => (columns[field] === undefined ? null : readMoney(row[columns[field]]));
  if (columns.out !== undefined || columns.in !== undefined) {
    const out = cell("out");
    const into = cell("in");
    if (out === false || into === false) return { problem: "amount" };
    const paid = Math.abs(out?.minor ?? 0);
    const got = Math.abs(into?.minor ?? 0);
    if (paid > 0 && got > 0) return { problem: "both" };
    // A minus inside a debit or credit column is a correction by the bank: a person has to look at it.
    if ((out?.minor ?? 0) < 0 && columns.in !== undefined && got === 0) return { problem: "minus" };
    if ((into?.minor ?? 0) < 0) return { problem: "minus" };
    return paid + got === 0 ? { minor: null } : { minor: got - paid };
  }
  const read = cell("amount");
  if (read === false) return { problem: "amount" };
  if (read === null || read.minor === 0) return { minor: null };
  let side = read.side;
  if (columns.side !== undefined) {
    const said = plain(String(row[columns.side] ?? ""));
    if (/^(?:d|dr|debit|withdrawal|مدين|سحب|خصم)$/.test(said)) side = "out";
    else if (/^(?:c|cr|credit|deposit|دائن|ايداع|اضافه)$/.test(said)) side = "in";
    else if (side === null && read.minor > 0) return { problem: "side" };
  }
  if (side === null) return { minor: read.minor };
  return { minor: side === "out" ? -Math.abs(read.minor) : Math.abs(read.minor) };
}

/**
 * Reads the statement rows, oldest first.
 *
 * Each row: { line, on, description, reference, amountMinor, balanceMinor, problems }. `line` is the row in the file.
 * `problems` is empty for a row that was read for certain.
 */
export function readStatement(rows, { headerRow, columns, monthFirst = false }) {
  if (!usable(columns)) return { status: "columns" };
  const found = [];
  let opening = null;
  let closing = null;
  let leftOut = 0;
  rows.forEach((row, index) => {
    if (index === headerRow || row.every(isEmpty)) return;
    // Balances are often written above or below the table, or as its first and last row.
    const texts = row.map(plain).filter(Boolean);
    const amount = index > headerRow ? rowAmount(row, columns) : { minor: null };
    if (texts.some((text) => OPENING.test(text)) && !amount.minor) {
      opening ??= besideTitle(row, OPENING);
      return;
    }
    if (texts.some((text) => CLOSING.test(text)) && !amount.minor && index !== headerRow) {
      closing = besideTitle(row, CLOSING) ?? closing;
      return;
    }
    if (index < headerRow) return;
    const dateCell = row[columns.on];
    const on = readStatementDay(dateCell, monthFirst);
    if (on === null && (texts.some((text) => TOTAL.test(text)) || (amount.minor === null && !amount.problem))) {
      // Page titles printed again, totals and notes.
      leftOut += 1;
      return;
    }
    if (on === null && titleField(dateCell) === "on") {
      leftOut += 1;
      return;
    }
    const balance = columns.balance === undefined ? null : readMoney(row[columns.balance]);
    const problems = [];
    if (on === null) problems.push("date");
    if (amount.problem) problems.push(amount.problem);
    else if (amount.minor === null) problems.push("none");
    found.push({
      line: index + 1,
      on,
      description: columns.description === undefined ? null : (words(row[columns.description])?.slice(0, 300) ?? null),
      reference: columns.reference === undefined ? null : (words(row[columns.reference])?.slice(0, 80) ?? null),
      amountMinor: amount.minor ?? null,
      balanceMinor: balance ? signed(balance) : null,
      problems,
    });
  });
  if (found.length === 0) return { status: "empty" };
  if (found.length > STATEMENT_MAX_ROWS) return { status: "tooMany" };
  if (newestFirst(found)) found.reverse();
  let before = null;
  for (const row of found) {
    if (
      before !== null &&
      row.balanceMinor !== null &&
      row.amountMinor !== null &&
      before + row.amountMinor !== row.balanceMinor
    )
      row.problems.push("balance");
    before = row.balanceMinor ?? (before === null || row.amountMinor === null ? null : before + row.amountMinor);
  }
  const first = found[0];
  const last = found.at(-1);
  if (opening === null && first.balanceMinor !== null && first.amountMinor !== null)
    opening = first.balanceMinor - first.amountMinor;
  if (closing === null) closing = last.balanceMinor;
  const days = found
    .map((row) => row.on)
    .filter(Boolean)
    .sort();
  return {
    status: "ready",
    rows: found,
    openingMinor: opening,
    closingMinor: closing,
    from: days[0] ?? null,
    to: days.at(-1) ?? null,
    leftOut,
  };
}

/** Many banks print the newest row first. The days say so; within one day the running balance does. */
function newestFirst(rows) {
  const dated = rows.filter((row) => row.on !== null);
  if (dated.length > 1 && dated[0].on !== dated.at(-1).on) return dated[0].on > dated.at(-1).on;
  let down = 0;
  let up = 0;
  for (let index = 1; index < rows.length; index += 1) {
    const [a, b] = [rows[index - 1], rows[index]];
    if ([a.balanceMinor, b.balanceMinor, a.amountMinor, b.amountMinor].includes(null)) continue;
    if (a.balanceMinor + b.amountMinor === b.balanceMinor) down += 1;
    if (b.balanceMinor + a.amountMinor === a.balanceMinor) up += 1;
  }
  return up > down;
}

/** Opening balance + rows − closing balance; 0 when the statement is complete. Null while something is missing. */
export function statementGap(openingMinor, closingMinor, rows) {
  if (openingMinor === null || closingMinor === null || rows.some((row) => row.amountMinor === null)) return null;
  return openingMinor + rows.reduce((sum, row) => sum + row.amountMinor, 0) - closingMinor;
}
