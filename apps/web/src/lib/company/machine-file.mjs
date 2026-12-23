/**
 * Spec 371: reads the file of an office fingerprint machine in the browser. Machines write very different files, so the
 * columns are guessed and the HR Officer checks them on screen before anything is sent. The file never leaves the
 * browser: only number, day, first time and last time do.
 */

const DATE_ISO = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/;
const DATE_SHORT = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/;
const TIME = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.|ص|م)?/i;
/** Days between Excel's day 0 and 1 January 1970. */
const EXCEL_EPOCH = 25569;
const NUMBER_HEADER =
  /^(?:(?:ac|enroll|user|emp|employee|staff|person|badge)[ ._-]*(?:no|number|id|code)?\.?|id|code|كود|الكود|رقم الموظف|رقم البصمة|الرقم الوظيفي)$/i;

/** Arabic digits to 0-9, so ٨:٠٥ reads like 8:05. */
export const plainDigits = (text) =>
  String(text)
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));

const pad = (value) => String(value).padStart(2, "0");

function realDay(year, month, day) {
  const text = `${year}-${pad(month)}-${pad(day)}`;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}

/** Bytes of a text export: UTF-8, UTF-16 with its mark, or the old Arabic Windows page. */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1256").decode(bytes);
  }
}

/** Lines of a text file as cells. The separator is the one most lines share. */
export function parseText(text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim() !== "");
  const sample = lines.slice(0, 20);
  const used = ["\t", ";", ","].map((mark) => ({ mark, lines: sample.filter((line) => line.includes(mark)).length }));
  const best = used.reduce((a, b) => (b.lines > a.lines ? b : a));
  if (best.lines === 0) return lines.map((line) => line.trim().split(/\s{2,}/));
  return lines.map((line) => splitLine(line, best.mark));
}

function splitLine(line, mark) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted && char === '"' && line[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') quoted = !quoted;
    else if (char === mark && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else cell += char;
  }
  cells.push(cell.trim());
  return cells;
}

/** The day in a cell, or null. Excel hands over real dates; text is read in the given order. */
export function readDay(cell, order = "dmy") {
  if (cell instanceof Date) {
    if (!Number.isFinite(cell.getTime()) || cell.getUTCFullYear() < 2000) return null;
    return cell.toISOString().slice(0, 10);
  }
  if (typeof cell === "number") {
    // Excel day numbers of 2000 to 2100; a staff number is not a date.
    if (cell < 36526 || cell > 73415) return null;
    return new Date((Math.floor(cell) - EXCEL_EPOCH) * 86400000).toISOString().slice(0, 10);
  }
  const text = plainDigits(cell ?? "");
  const iso = DATE_ISO.exec(text);
  if (iso) return realDay(iso[1], iso[2], iso[3]);
  const short = DATE_SHORT.exec(text);
  if (!short) return null;
  return order === "mdy" ? realDay(short[3], short[1], short[2]) : realDay(short[3], short[2], short[1]);
}

/** The time in a cell as HH:MM, or null. */
export function readTime(cell) {
  if (cell instanceof Date) {
    if (!Number.isFinite(cell.getTime())) return null;
    const rounded = new Date(Math.floor((cell.getTime() + 500) / 1000) * 1000);
    // Excel hands a cell with only a date over as midnight: that is a day, not a time.
    const text = rounded.toISOString().slice(11, 19);
    return text === "00:00:00" ? null : text.slice(0, 5);
  }
  if (typeof cell === "number") {
    const part = cell - Math.floor(cell);
    if (part === 0) return null;
    const minutes = Math.floor((part * 86400 + 0.5) / 60);
    return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
  }
  const found = TIME.exec(plainDigits(cell ?? ""));
  if (!found) return null;
  let hour = Number(found[1]);
  const half = found[3]?.toLowerCase().replaceAll(".", "");
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === "pm" || half === "م" ? 12 : 0);
  }
  return hour > 23 || Number(found[2]) > 59 ? null : `${pad(hour)}:${found[2]}`;
}

/** The machine's number for a person, kept exactly as written: 0012 and 12 may be two people. */
export function readCode(cell) {
  if (cell === null || cell === undefined || cell instanceof Date) return null;
  const text = plainDigits(cell).trim();
  return /^[\p{L}\p{N}._/-]{1,40}$/u.test(text) ? text : null;
}

/** Day first, unless some date can only be month first. `sure` is false when the file could be read both ways. */
export function dayOrder(rows, column) {
  let sure = false;
  for (const row of rows) {
    const cell = row[column];
    if (typeof cell !== "string" || DATE_ISO.test(plainDigits(cell))) {
      if (readDay(cell) !== null) sure = true;
      continue;
    }
    const short = DATE_SHORT.exec(plainDigits(cell));
    if (!short) continue;
    if (Number(short[2]) > 12) return { order: "mdy", sure: true };
    if (Number(short[1]) > 12) sure = true;
  }
  return { order: "dmy", sure };
}

/** A first guess at the columns: { code, day, time, secondTime, name }. -1 when none looks right. */
export function guessColumns(rows) {
  const sample = rows.slice(0, 60);
  const width = Math.max(0, ...sample.map((row) => row.length));
  const columns = Array.from({ length: width }, (_, index) => {
    const cells = sample.map((row) => row[index]).filter((cell) => cell !== null && cell !== undefined && cell !== "");
    const share = (test) => (cells.length === 0 ? 0 : cells.filter(test).length / cells.length);
    const days = share((cell) => readDay(cell) !== null);
    return {
      index,
      days,
      times: share((cell) => readTime(cell) !== null),
      codes: days >= 0.5 ? 0 : share((cell) => /^\d{1,12}$/.test(plainDigits(cell).trim())),
      names: share((cell) => typeof cell === "string" && /\p{L}{2,}/u.test(cell) && readTime(cell) === null),
      titled: cells.slice(0, 3).some((cell) => typeof cell === "string" && NUMBER_HEADER.test(cell.trim())),
    };
  });
  const first = (test) => columns.find(test)?.index ?? -1;
  const day = first((column) => column.days >= 0.5);
  const inDay = day >= 0 && columns[day].times >= 0.5;
  const times = inDay
    ? [day]
    : columns.filter((column) => column.times > 0.3 && column.index !== day).map((column) => column.index);
  const titled = first((column) => column.titled && column.index !== day);
  const code = titled >= 0 ? titled : first((column) => column.codes >= 0.5 && !times.includes(column.index));
  return {
    code,
    day,
    time: times[0] ?? -1,
    secondTime: inDay ? -1 : (times[1] ?? -1),
    name: first(
      (column) => column.names >= 0.5 && column.index !== code && column.index !== day && !times.includes(column.index),
    ),
  };
}

/** First and last time of each person on each day. Lines that cannot be read are counted, never guessed. */
export function readDays(rows, columns, order = "dmy") {
  const days = new Map();
  const people = new Map();
  let unread = 0;
  for (const row of rows) {
    const code = readCode(row[columns.code]);
    const day = readDay(row[columns.day], order);
    const times = [columns.time, columns.secondTime]
      .filter((index) => index >= 0)
      .map((index) => readTime(row[index]))
      .filter(Boolean);
    if (!code || !day || times.length === 0) {
      unread += 1;
      continue;
    }
    const key = `${code}\n${day}`;
    const known = days.get(key) ?? { code, day, times: [] };
    known.times.push(...times);
    days.set(key, known);
    const person = people.get(code) ?? { code, name: null, days: 0 };
    const name = columns.name >= 0 ? row[columns.name] : null;
    if (!person.name && typeof name === "string" && name.trim()) person.name = name.trim().slice(0, 160);
    people.set(code, person);
  }
  const result = [...days.values()].map(({ code, day, times }) => {
    times.sort();
    const [cameAt, leftAt] = [times[0], times[times.length - 1]];
    people.get(code).days += 1;
    return { code, day, cameAt, leftAt: leftAt === cameAt ? null : leftAt };
  });
  result.sort((a, b) => a.day.localeCompare(b.day) || a.code.localeCompare(b.code));
  return { days: result, people: [...people.values()], unread };
}
