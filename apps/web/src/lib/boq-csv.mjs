/**
 * Parses a pasted or uploaded bill of quantities (CSV) into the lines the contract draft API accepts.
 * Header row required: item_code, description, discipline, unit, quantity, unit_rate (major units, up to two decimals),
 * and optionally location. Quoted fields may contain commas and doubled quotes.
 */
const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];

/** @returns {string[][]} */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field);
      field = "";
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

/** Whole minor units from a decimal money string with at most two decimals, or null. */
export function toMinorUnits(value) {
  const match = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(String(value).trim().replace(/,/g, ""));
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}

/**
 * @param {string} text
 * @returns {{ ok: true, items: Array<{item_code:string,description:string,discipline:string,unit:string|null,quantity:string,unit_rate_minor:number,location:string|null}> } | { ok: false, line: number, reason: string }}
 */
export function parseBoqCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, line: 1, reason: "empty" };
  const header = rows[0].map((value) => value.trim().toLowerCase());
  const column = (name) => header.indexOf(name);
  const required = ["item_code", "description", "discipline", "unit", "quantity", "unit_rate"];
  if (required.some((name) => column(name) === -1)) return { ok: false, line: 1, reason: "header" };
  const items = [];
  const seen = new Set();
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    const cell = (name) => (row[column(name)] ?? "").trim();
    const line = index + 1;
    const code = cell("item_code");
    const discipline = cell("discipline").toLowerCase();
    const quantity = cell("quantity").replace(/,/g, "");
    const rate = toMinorUnits(cell("unit_rate"));
    if (!/^[A-Za-z0-9._\-/ ]{1,128}$/.test(code) || seen.has(code)) return { ok: false, line, reason: "item_code" };
    if (cell("description") === "" || cell("description").length > 500) return { ok: false, line, reason: "description" };
    if (!DISCIPLINES.includes(discipline)) return { ok: false, line, reason: "discipline" };
    if (!/^\d{1,21}(\.\d{1,9})?$/.test(quantity) || !/[1-9]/.test(quantity)) return { ok: false, line, reason: "quantity" };
    if (rate === null) return { ok: false, line, reason: "unit_rate" };
    seen.add(code);
    const location = column("location") === -1 ? "" : cell("location");
    items.push({
      item_code: code,
      description: cell("description"),
      discipline,
      unit: cell("unit") === "" ? null : cell("unit").slice(0, 32),
      quantity,
      unit_rate_minor: rate,
      location: location === "" ? null : location.slice(0, 255),
    });
  }
  return { ok: true, items };
}
