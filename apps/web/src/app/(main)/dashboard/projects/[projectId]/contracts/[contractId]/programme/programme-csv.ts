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

export const PROGRAMME_CSV_MAX_ACTIVITIES = 5000;
export const PROGRAMME_CSV_MAX_BYTES = 20 * 1024 * 1024;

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
      row.push(field);
      if (row.some((value) => value.trim() !== "")) {
        if (rows.length >= PROGRAMME_CSV_MAX_ACTIVITIES + 1) throw new ProgrammeCsvFormatError("limit", rows.length + 1);
        rows.push(row);
      }
      row = []; field = ""; closedQuote = false;
    } else {
      if (closedQuote) throw new ProgrammeCsvFormatError("quote", rows.length + 1);
      field += character;
    }
  }
  if (quoted) throw new ProgrammeCsvFormatError("quote", rows.length + 1);
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.some((value) => value.trim() !== "")) {
      if (rows.length >= PROGRAMME_CSV_MAX_ACTIVITIES + 1) throw new ProgrammeCsvFormatError("limit", rows.length + 1);
      rows.push(row);
    }
  }
  return rows;
}

function list(value: string): string[] {
  return value === "" ? [] : value.split("|").map((item) => item.trim());
}

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value.slice(0, 4) !== "0000" && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function validText(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maximum;
}

export function validateProgrammeActivities(activities: ProgrammeActivityCandidate[]): ProgrammeCsvIssue[] {
  const issues: ProgrammeCsvIssue[] = [];
  const add = (index: number, field: string, message: string) => issues.push({ row: index + 2, field, message });
  if (activities.length > PROGRAMME_CSV_MAX_ACTIVITIES) {
    issues.push({ row: 1, field: "activities", message: "A programme version can contain at most 5000 activities." });
  }
  const ids = activities.map((activity) => activity.activity_id.trim());
  const idCounts = new Map<string, number>();
  for (const id of ids) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  const idSet = new Set(ids);

  activities.forEach((activity, index) => {
    const id = activity.activity_id.trim();
    if (!validText(activity.activity_id, 120)) add(index, "activity_id", "activity_id must contain 1 to 120 characters.");
    else if ((idCounts.get(id) ?? 0) > 1) add(index, "activity_id", "activity_id values must be unique.");
    if (!validText(activity.discipline, 120)) add(index, "discipline", "discipline must contain 1 to 120 characters.");
    const startValid = validDate(activity.planned_start);
    const endValid = validDate(activity.planned_end);
    if (!startValid) add(index, "planned_start", "planned_start must be a real YYYY-MM-DD date.");
    if (!endValid) add(index, "planned_end", "planned_end must be a real YYYY-MM-DD date.");
    if (startValid && endValid && activity.planned_end < activity.planned_start) add(index, "planned_end", "planned_end must be on or after planned_start.");
    if (activity.duration_days !== null && (!Number.isSafeInteger(activity.duration_days) || activity.duration_days < 1 || activity.duration_days > 36500)) add(index, "duration_days", "duration_days must be an integer from 1 to 36500.");
    if (activity.calendar_ref !== null && !validText(activity.calendar_ref, 120)) add(index, "calendar_ref", "calendar_ref must contain 1 to 120 characters when supplied.");
    if (!Array.isArray(activity.predecessors) || activity.predecessors.length > 5000) add(index, "predecessors", "predecessors must contain at most 5000 references.");
    else {
      if (activity.predecessors.some((value) => !validText(value, 200)) || new Set(activity.predecessors).size !== activity.predecessors.length) add(index, "predecessors", "predecessors must be unique non-empty references up to 200 characters.");
      if (activity.predecessors.some((predecessor) => !idSet.has(predecessor.trim()) || predecessor.trim() === id)) add(index, "predecessors", "Each predecessor must reference a different activity in this programme version.");
    }
    if (!Array.isArray(activity.resources) || activity.resources.length > 100) add(index, "resources", "resources must contain at most 100 entries.");
    else if (activity.resources.some((value) => !validText(value, 200)) || new Set(activity.resources).size !== activity.resources.length) add(index, "resources", "Resource labels must be unique non-empty text up to 200 characters.");
    if (activity.milestone_ref !== null && !validText(activity.milestone_ref, 200)) add(index, "milestone_ref", "milestone_ref must contain 1 to 200 characters when supplied.");
    if (typeof activity.critical_path !== "boolean") add(index, "critical_path", "critical_path must be true or false.");
    if (!Array.isArray(activity.cash_flow) || activity.cash_flow.length > 1200 || activity.cash_flow.some((entry) => !entry || !validDate(entry.period)
      || !Number.isSafeInteger(entry.amount_minor) || entry.amount_minor < 0 || entry.amount_minor > 9_000_000_000_000_000
      || !/^[A-Z]{3}$/.test(entry.currency)) || new Set(activity.cash_flow.map((entry) => entry.period)).size !== activity.cash_flow.length) {
      add(index, "cash_flow", "cash_flow must contain up to 1200 valid entries with unique periods.");
    }
  });

  const predecessorsById = new Map<string, string[]>();
  for (const activity of activities) {
    const id = activity.activity_id.trim();
    if (!id || (idCounts.get(id) ?? 0) !== 1) continue;
    predecessorsById.set(id, activity.predecessors.map((predecessor) => predecessor.trim()).filter((ref) => idSet.has(ref) && ref !== id));
  }
  const state = new Map<string, 0 | 1 | 2>();
  const activeIndex = new Map<string, number>();
  const cyclicIds = new Set<string>();
  for (const start of predecessorsById.keys()) {
    if (state.get(start)) continue;
    const stack: Array<{ id: string; next: number }> = [{ id: start, next: 0 }];
    state.set(start, 1);
    activeIndex.set(start, 0);
    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      const predecessors = predecessorsById.get(current.id) ?? [];
      if (current.next >= predecessors.length) {
        state.set(current.id, 2);
        activeIndex.delete(current.id);
        stack.pop();
        continue;
      }
      const predecessor = predecessors[current.next++];
      if (state.get(predecessor) === 1) {
        const cycleStart = activeIndex.get(predecessor) ?? 0;
        for (const member of stack.slice(cycleStart)) cyclicIds.add(member.id);
      } else if (!state.has(predecessor)) {
        state.set(predecessor, 1);
        activeIndex.set(predecessor, stack.length);
        stack.push({ id: predecessor, next: 0 });
      }
    }
  }
  activities.forEach((activity, index) => { if (cyclicIds.has(activity.activity_id.trim())) add(index, "predecessors", "Predecessor references cannot form a cycle."); });
  return issues;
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
  return { activities, issues: [...issues, ...validateProgrammeActivities(activities)] };
}
