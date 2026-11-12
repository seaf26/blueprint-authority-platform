export type ProgrammeActivityCandidate = {
  activity_id: string;
  discipline: string;
  planned_start: string;
  planned_end: string;
  duration_days: number | null;
  calendar_ref: string | null;
  predecessors: string[];
  resources: string[];
  milestone_ref: string | null;
  critical_path: boolean;
  cash_flow: Array<{ period: string; amount_minor: number; currency: string }>;
};

export type ProgrammeCsvIssue = { row: number; field: string; message: string };

export class ProgrammeCsvFormatError extends Error {
  constructor(readonly code: "headers" | "columns" | "quote" | "empty" | "limit", readonly row?: number) { super(code); }
}

export const PROGRAMME_CSV_HEADERS = [
  "activity_id", "discipline", "planned_start", "planned_end", "duration_days", "calendar_ref",
  "predecessors", "resources", "milestone_ref", "critical_path", "cash_flow",
] as const;

function parseCsvRows(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') { field += '"'; index++; }
      else if (character === '"') { quoted = false; closedQuote = true; }
      else field += character;
    } else if (character === '"') {
      if (field !== "" || closedQuote) throw new ProgrammeCsvFormatError("quote", rows.length + 1);
      quoted = true;
    } else if (character === ",") {
      row.push(field); field = ""; closedQuote = false;
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && source[index + 1] === "\n") index++;
      row.push(field); rows.push(row); row = []; field = ""; closedQuote = false;
    } else {
      if (closedQuote) throw new ProgrammeCsvFormatError("quote", rows.length + 1);
      field += character;
    }
  }
  if (quoted) throw new ProgrammeCsvFormatError("quote", rows.length + 1);
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((candidate) => candidate.some((value) => value.trim() !== ""));
}

function list(value: string): string[] {
  return value === "" ? [] : value.split("|").map((item) => item.trim());
}

export function parseProgrammeCsv(source: string): { activities: ProgrammeActivityCandidate[]; issues: ProgrammeCsvIssue[] } {
  const rows = parseCsvRows(source);
  if (rows.length === 0) throw new ProgrammeCsvFormatError("empty");
  const headers = rows[0]?.map((header, index) => index === 0 ? header.replace(/^\uFEFF/, "").trim() : header.trim());
  if (!headers || headers.length !== PROGRAMME_CSV_HEADERS.length || PROGRAMME_CSV_HEADERS.some((header, index) => headers[index] !== header)) {
    throw new ProgrammeCsvFormatError("headers");
  }
  const activities: ProgrammeActivityCandidate[] = [];
  const issues: ProgrammeCsvIssue[] = [];
  if (rows.length - 1 > 5000) throw new ProgrammeCsvFormatError("limit", 5002);
  for (const [rowIndex, cells] of rows.slice(1).entries()) {
    const rowNumber = rowIndex + 2;
    if (cells.length !== headers.length) throw new ProgrammeCsvFormatError("columns", rowNumber);
    const values = Object.fromEntries(headers.map((header, index) => [header, cells[index].trim()])) as Record<(typeof PROGRAMME_CSV_HEADERS)[number], string>;
    let duration: number | null = null;
    if (values.duration_days !== "") {
      const parsed = Number(values.duration_days);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 36500) issues.push({ row: rowNumber, field: "duration_days", message: "duration_days must be an integer from 1 to 36500." });
      else duration = parsed;
    }
    let critical = false;
    if (values.critical_path !== "") {
      if (values.critical_path === "true") critical = true;
      else if (values.critical_path !== "false") issues.push({ row: rowNumber, field: "critical_path", message: "critical_path must be true or false." });
    }
    let cashFlow: ProgrammeActivityCandidate["cash_flow"] = [];
    if (values.cash_flow !== "") {
      try {
        const parsed: unknown = JSON.parse(values.cash_flow);
        if (!Array.isArray(parsed) || parsed.some((entry) => !entry || typeof entry !== "object" || Array.isArray(entry)
          || Object.keys(entry).some((key) => !["period", "amount_minor", "currency"].includes(key))
          || typeof entry.period !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.period)
          || Number.isNaN(Date.parse(`${entry.period}T00:00:00Z`)) || new Date(`${entry.period}T00:00:00Z`).toISOString().slice(0, 10) !== entry.period
          || !Number.isSafeInteger(entry.amount_minor) || entry.amount_minor < 0
          || entry.amount_minor > 9_000_000_000_000_000
          || typeof entry.currency !== "string" || !/^[A-Z]{3}$/.test(entry.currency))) throw new Error();
        if (new Set(parsed.map((entry) => entry.period)).size !== parsed.length) throw new Error();
        cashFlow = parsed as ProgrammeActivityCandidate["cash_flow"];
      } catch { issues.push({ row: rowNumber, field: "cash_flow", message: "cash_flow must be a JSON array of period, amount_minor, and currency entries." }); }
    }
    activities.push({
      activity_id: values.activity_id, discipline: values.discipline, planned_start: values.planned_start, planned_end: values.planned_end,
      duration_days: duration, calendar_ref: values.calendar_ref || null, predecessors: list(values.predecessors), resources: list(values.resources),
      milestone_ref: values.milestone_ref || null, critical_path: critical, cash_flow: cashFlow,
    });
  }
  if (activities.length === 0) throw new ProgrammeCsvFormatError("empty");
  return { activities, issues };
}
