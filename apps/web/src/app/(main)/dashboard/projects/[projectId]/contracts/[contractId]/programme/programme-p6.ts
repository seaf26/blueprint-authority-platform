// Reads Primavera P6 exports (.xer text and P6 XML) into programme activity candidates.
// Runs in the browser before upload, like the CSV import; the original file is still stored as the source FileVersion.
// Keep this module free of runtime imports so node --test can load it directly.
import type { ProgrammeActivityCandidate } from "./programme-csv";

export type P6Format = "xer" | "xml";

export type P6ImportSummary = {
  format: P6Format;
  projectName: string | null;
  activityCount: number;
  milestoneCount: number;
  criticalCount: number;
  relationshipCount: number;
  /** Links that are not plain finish-to-start without lag; kept as simple predecessors. */
  simplifiedRelationshipCount: number;
  /** Links to activities outside this project or this file; dropped. */
  externalRelationshipCount: number;
  /** Links to or from skipped summary/level-of-effort activities; dropped. */
  summaryRelationshipCount: number;
  /** Summary (WBS) and level-of-effort activities that were skipped. */
  skippedSummaryCount: number;
  /** Activities other than the first that have no predecessor. */
  openStartIds: string[];
  /** Activities other than the last that have no successor. */
  openEndIds: string[];
  negativeFloatIds: string[];
  /** Activities with no usable planned dates; they still import with blank dates for correction. */
  missingDateIds: string[];
};

export type P6ImportResult = { activities: ProgrammeActivityCandidate[]; summary: P6ImportSummary };

export class P6FormatError extends Error {
  readonly code: "unrecognized" | "no-project" | "multiple-projects" | "empty" | "limit";
  constructor(code: "unrecognized" | "no-project" | "multiple-projects" | "empty" | "limit") { super(code); this.code = code; }
}

export const P6_MAX_ACTIVITIES = 5000;

type RawActivity = {
  key: string;
  code: string;
  name: string;
  wbsKey: string | null;
  calendarKey: string | null;
  type: string;
  start: string;
  end: string;
  durationHours: number | null;
  totalFloatHours: number | null;
  driving: boolean;
};
type RawLink = { successorKey: string; predecessorKey: string; type: string; lagHours: number; external: boolean };
type RawModel = {
  format: P6Format;
  projectName: string | null;
  activities: RawActivity[];
  links: RawLink[];
  calendars: Map<string, { name: string; hoursPerDay: number }>;
  wbsNames: Map<string, string>;
  resourceNames: Map<string, string>;
  assignments: Array<{ activityKey: string; resourceKey: string }>;
  disciplineByActivity: Map<string, string>;
};

const BOM = new RegExp("^" + String.fromCharCode(0xfeff));

/**
 * Decode bytes as UTF-8. Older P6 exports use the Windows code page of the PC that exported them:
 * Arabic text (Windows-1256) appears as runs of high bytes, while Western text (Windows-1252)
 * has mostly isolated accented letters between ASCII letters, so pick the code page from that pattern.
 */
export function decodeP6Bytes(bytes: Uint8Array): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(BOM, ""); }
  catch { /* not UTF-8 */ }
  let high = 0;
  let inRuns = 0;
  for (let index = 0; index < bytes.length; index++) {
    if (bytes[index] < 0x80) continue;
    high++;
    if ((index > 0 && bytes[index - 1] >= 0x80) || (index + 1 < bytes.length && bytes[index + 1] >= 0x80)) inRuns++;
  }
  return new TextDecoder(high > 0 && inRuns * 2 >= high ? "windows-1256" : "windows-1252").decode(bytes);
}

export function detectP6Format(text: string): P6Format | null {
  const head = text.slice(0, 4096).replace(BOM, "").trimStart();
  if (head.startsWith("ERMHDR")) return "xer";
  if (head.startsWith("<") && /<APIBusinessObjects\b/.test(head)) return "xml";
  return null;
}

export function looksLikeP6File(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".xer") || lower.endsWith(".xml");
}

/* ---------------- shared helpers ---------------- */

function toDate(value: string | undefined | null): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return "";
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso ? "" : iso;
}

function toNumber(value: string | undefined | null): number | null {
  if (value === undefined || value === null || value.trim() === "") return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveOr(value: number | null | undefined, fallback: number): number {
  return value !== null && value !== undefined && value > 0 ? value : fallback;
}

function clip(value: string, maximum: number): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length <= maximum ? trimmed : trimmed.slice(0, maximum).trimEnd();
}

const SUMMARY_TYPES = new Set(["TT_WBS", "TT_LOE", "WBS Summary", "Level of Effort"]);
const MILESTONE_TYPES = new Set(["TT_Mile", "TT_FinMile", "Start Milestone", "Finish Milestone"]);

function linkIsPlain(type: string, lagHours: number): boolean {
  return (type === "PR_FS" || type === "Finish to Start" || type === "") && lagHours === 0;
}

/* ---------------- XER ---------------- */

function readXer(text: string): RawModel {
  const tables = new Map<string, Array<Record<string, string>>>();
  let table: string | null = null;
  let fields: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine === "") continue;
    const cells = rawLine.split("\t");
    const marker = cells[0];
    if (marker === "%T") { table = (cells[1] ?? "").trim(); fields = []; if (!tables.has(table)) tables.set(table, []); }
    else if (marker === "%F") fields = cells.slice(1).map((field) => field.trim());
    else if (marker === "%R" && table) {
      const row: Record<string, string> = {};
      fields.forEach((field, index) => { row[field] = cells[index + 1] ?? ""; });
      tables.get(table)?.push(row);
    } else if (marker === "%E") break;
  }
  const rows = (name: string) => tables.get(name) ?? [];
  const projects = rows("PROJECT").filter((project) => (project.export_flag ?? "Y") !== "N");
  if (projects.length === 0) throw new P6FormatError("no-project");
  if (projects.length > 1) throw new P6FormatError("multiple-projects");
  const project = projects[0];
  const projectId = project.proj_id;

  const calendars = new Map<string, { name: string; hoursPerDay: number }>();
  for (const calendar of rows("CALENDAR")) {
    calendars.set(calendar.clndr_id, { name: calendar.clndr_name ?? "", hoursPerDay: positiveOr(toNumber(calendar.day_hr_cnt), 8) });
  }
  const wbsNames = new Map<string, string>();
  for (const wbs of rows("PROJWBS")) if (wbs.proj_id === projectId) wbsNames.set(wbs.wbs_id, wbs.wbs_name || wbs.wbs_short_name || "");

  const activities: RawActivity[] = rows("TASK").filter((task) => task.proj_id === projectId).map((task) => ({
    key: task.task_id,
    code: task.task_code ?? "",
    name: task.task_name ?? "",
    wbsKey: task.wbs_id || null,
    calendarKey: task.clndr_id || null,
    type: task.task_type ?? "",
    start: toDate(task.target_start_date) || toDate(task.early_start_date) || toDate(task.act_start_date),
    end: toDate(task.target_end_date) || toDate(task.early_end_date) || toDate(task.act_end_date),
    durationHours: toNumber(task.target_drtn_hr_cnt),
    totalFloatHours: toNumber(task.total_float_hr_cnt),
    driving: task.driving_path_flag === "Y",
  }));
  const inProject = new Set(activities.map((activity) => activity.key));
  const links: RawLink[] = rows("TASKPRED").filter((link) => inProject.has(link.task_id) || inProject.has(link.pred_task_id)).map((link) => ({
    successorKey: link.task_id,
    predecessorKey: link.pred_task_id,
    type: link.pred_type ?? "",
    lagHours: toNumber(link.lag_hr_cnt) ?? 0,
    external: !inProject.has(link.task_id) || !inProject.has(link.pred_task_id),
  }));
  const resourceNames = new Map<string, string>();
  for (const resource of rows("RSRC")) resourceNames.set(resource.rsrc_id, resource.rsrc_name || resource.rsrc_short_name || "");
  const assignments = rows("TASKRSRC").filter((assignment) => inProject.has(assignment.task_id))
    .map((assignment) => ({ activityKey: assignment.task_id, resourceKey: assignment.rsrc_id }));

  const disciplineByActivity = new Map<string, string>();
  const disciplineTypes = new Set(rows("ACTVTYPE").filter((type) => /discipline|trade|تخصص/i.test(type.actv_code_type ?? "")).map((type) => type.actv_code_type_id));
  if (disciplineTypes.size) {
    const codeNames = new Map<string, string>();
    for (const code of rows("ACTVCODE")) if (disciplineTypes.has(code.actv_code_type_id)) codeNames.set(code.actv_code_id, code.actv_code_name || code.short_name || "");
    for (const assignment of rows("TASKACTV")) {
      const name = codeNames.get(assignment.actv_code_id);
      if (name && !disciplineByActivity.has(assignment.task_id)) disciplineByActivity.set(assignment.task_id, name);
    }
  }
  return { format: "xer", projectName: project.proj_short_name || null, activities, links, calendars, wbsNames, resourceNames, assignments, disciplineByActivity };
}

/* ---------------- P6 XML ---------------- */

type XmlNode = { name: string; children: XmlNode[]; text: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
function unescapeXml(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
    if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return ENTITIES[entity] ?? "";
  });
}

/** Minimal element tree reader for P6 XML (elements and text only; attributes ignored). */
function parseXmlTree(source: string): XmlNode {
  const root: XmlNode = { name: "#root", children: [], text: "" };
  const stack: XmlNode[] = [root];
  const pattern = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)[^>]*?(\/?)>|([^<]+)/g;
  for (const match of source.matchAll(pattern)) {
    const current = stack[stack.length - 1];
    if (match[1] !== undefined) current.text += match[1];
    else if (match[2] !== undefined) { if (stack.length > 1 && current.name === match[2]) stack.pop(); else throw new P6FormatError("unrecognized"); }
    else if (match[3] !== undefined) {
      const node: XmlNode = { name: match[3].replace(/^[^:]+:/, ""), children: [], text: "" };
      current.children.push(node);
      if (match[4] !== "/") stack.push(node);
    } else if (match[5] !== undefined) current.text += unescapeXml(match[5]);
  }
  if (stack.length !== 1) throw new P6FormatError("unrecognized");
  return root;
}

function child(node: XmlNode, name: string): string {
  const found = node.children.find((item) => item.name === name);
  return found ? found.text.trim() : "";
}
function all(node: XmlNode, name: string): XmlNode[] { return node.children.filter((item) => item.name === name); }

function readP6Xml(text: string): RawModel {
  const root = parseXmlTree(text);
  const api = root.children.find((node) => node.name === "APIBusinessObjects");
  if (!api) throw new P6FormatError("unrecognized");
  const projects = all(api, "Project");
  if (projects.length === 0) throw new P6FormatError("no-project");
  if (projects.length > 1) throw new P6FormatError("multiple-projects");
  const project = projects[0];
  const scopes = [api, project];
  const gather = (name: string) => scopes.flatMap((scope) => all(scope, name));

  const calendars = new Map<string, { name: string; hoursPerDay: number }>();
  for (const calendar of gather("Calendar")) calendars.set(child(calendar, "ObjectId"), { name: child(calendar, "Name"), hoursPerDay: positiveOr(toNumber(child(calendar, "HoursPerDay")), 8) });
  const wbsNames = new Map<string, string>();
  for (const wbs of gather("WBS")) wbsNames.set(child(wbs, "ObjectId"), child(wbs, "Name") || child(wbs, "Code"));

  const activities: RawActivity[] = all(project, "Activity").map((activity) => ({
    key: child(activity, "ObjectId"),
    code: child(activity, "Id"),
    name: child(activity, "Name"),
    wbsKey: child(activity, "WBSObjectId") || null,
    calendarKey: child(activity, "CalendarObjectId") || null,
    type: child(activity, "Type"),
    start: toDate(child(activity, "PlannedStartDate")) || toDate(child(activity, "StartDate")),
    end: toDate(child(activity, "PlannedFinishDate")) || toDate(child(activity, "FinishDate")),
    durationHours: toNumber(child(activity, "PlannedDuration")),
    totalFloatHours: toNumber(child(activity, "TotalFloat")),
    driving: /^(true|1)$/i.test(child(activity, "IsCritical")) || /^(true|1)$/i.test(child(activity, "IsLongestPath")),
  }));
  const inProject = new Set(activities.map((activity) => activity.key));
  const links: RawLink[] = gather("Relationship").map((link) => ({
    successorKey: child(link, "SuccessorActivityObjectId"),
    predecessorKey: child(link, "PredecessorActivityObjectId"),
    type: child(link, "Type"),
    lagHours: toNumber(child(link, "Lag")) ?? 0,
    external: false,
  })).filter((link) => inProject.has(link.successorKey) || inProject.has(link.predecessorKey))
    .map((link) => ({ ...link, external: !inProject.has(link.successorKey) || !inProject.has(link.predecessorKey) }));
  const resourceNames = new Map<string, string>();
  for (const resource of gather("Resource")) resourceNames.set(child(resource, "ObjectId"), child(resource, "Name") || child(resource, "Id"));
  const assignments = gather("ResourceAssignment").map((assignment) => ({ activityKey: child(assignment, "ActivityObjectId"), resourceKey: child(assignment, "ResourceObjectId") }))
    .filter((assignment) => inProject.has(assignment.activityKey));

  const disciplineByActivity = new Map<string, string>();
  const disciplineTypes = new Set(gather("ActivityCodeType").filter((type) => /discipline|trade|تخصص/i.test(child(type, "Name"))).map((type) => child(type, "ObjectId")));
  if (disciplineTypes.size) {
    const codeNames = new Map<string, string>();
    for (const code of gather("ActivityCode")) if (disciplineTypes.has(child(code, "CodeTypeObjectId"))) codeNames.set(child(code, "ObjectId"), child(code, "Description") || child(code, "CodeValue"));
    for (const activity of all(project, "Activity")) {
      for (const code of all(activity, "Code")) {
        const name = codeNames.get(child(code, "ValueObjectId"));
        if (name) { disciplineByActivity.set(child(activity, "ObjectId"), name); break; }
      }
    }
  }
  return { format: "xml", projectName: child(project, "Id") || child(project, "Name") || null, activities, links, calendars, wbsNames, resourceNames, assignments, disciplineByActivity };
}

/* ---------------- mapping ---------------- */

function toCandidates(model: RawModel): P6ImportResult {
  const kept = model.activities.filter((activity) => !SUMMARY_TYPES.has(activity.type));
  const skippedSummaryCount = model.activities.length - kept.length;
  if (kept.length === 0) throw new P6FormatError("empty");
  if (kept.length > P6_MAX_ACTIVITIES) throw new P6FormatError("limit");
  const codeByKey = new Map(kept.map((activity) => [activity.key, activity.code.trim()]));

  const predecessors = new Map<string, string[]>();
  const hasSuccessor = new Set<string>();
  let relationshipCount = 0;
  let simplifiedRelationshipCount = 0;
  let externalRelationshipCount = 0;
  let summaryRelationshipCount = 0;
  const summaryKeys = new Set(model.activities.filter((activity) => SUMMARY_TYPES.has(activity.type)).map((activity) => activity.key));
  for (const link of model.links) {
    const successor = codeByKey.get(link.successorKey);
    const predecessor = codeByKey.get(link.predecessorKey);
    if (link.external || successor === undefined || predecessor === undefined) {
      if (!link.external && (summaryKeys.has(link.successorKey) || summaryKeys.has(link.predecessorKey))) summaryRelationshipCount++;
      else externalRelationshipCount++;
      continue;
    }
    if (successor === predecessor) continue;
    const list = predecessors.get(link.successorKey) ?? [];
    if (list.includes(predecessor)) continue;
    list.push(predecessor);
    predecessors.set(link.successorKey, list);
    hasSuccessor.add(link.predecessorKey);
    relationshipCount++;
    if (!linkIsPlain(link.type, link.lagHours)) simplifiedRelationshipCount++;
  }

  const resources = new Map<string, string[]>();
  for (const assignment of model.assignments) {
    const name = clip(model.resourceNames.get(assignment.resourceKey) ?? "", 200);
    if (!name) continue;
    const list = resources.get(assignment.activityKey) ?? [];
    if (!list.includes(name) && list.length < 100) list.push(name);
    resources.set(assignment.activityKey, list);
  }

  const ordered = [...kept].sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999") || (a.end || "9999").localeCompare(b.end || "9999"));
  const firstKey = ordered[0]?.key;
  const lastKey = [...kept].sort((a, b) => (b.end || "").localeCompare(a.end || ""))[0]?.key;
  const openStartIds: string[] = [];
  const openEndIds: string[] = [];
  const negativeFloatIds: string[] = [];
  const missingDateIds: string[] = [];
  let milestoneCount = 0;
  let criticalCount = 0;

  const activities: ProgrammeActivityCandidate[] = ordered.map((activity) => {
    const calendar = activity.calendarKey ? model.calendars.get(activity.calendarKey) : undefined;
    const hoursPerDay = positiveOr(calendar?.hoursPerDay, 8);
    const milestone = MILESTONE_TYPES.has(activity.type);
    if (milestone) milestoneCount++;
    let start = activity.start;
    let end = activity.end;
    if (milestone) { start ||= end; end ||= start; }
    if (!start || !end) missingDateIds.push(activity.code);
    const days = activity.durationHours !== null && activity.durationHours > 0 ? Math.max(1, Math.round(activity.durationHours / hoursPerDay)) : null;
    const critical = activity.totalFloatHours !== null ? activity.totalFloatHours <= 0 : activity.driving;
    if (critical) criticalCount++;
    if (activity.totalFloatHours !== null && activity.totalFloatHours < 0) negativeFloatIds.push(activity.code);
    const preds = predecessors.get(activity.key) ?? [];
    if (preds.length === 0 && activity.key !== firstKey) openStartIds.push(activity.code);
    if (!hasSuccessor.has(activity.key) && activity.key !== lastKey) openEndIds.push(activity.code);
    const discipline = clip(model.disciplineByActivity.get(activity.key) ?? (activity.wbsKey ? model.wbsNames.get(activity.wbsKey) ?? "" : ""), 120) || "General";
    return {
      activity_id: clip(activity.code, 120),
      discipline,
      planned_start: start,
      planned_end: end,
      duration_days: days !== null && days <= 36500 ? days : null,
      calendar_ref: calendar?.name ? clip(calendar.name, 120) : null,
      predecessors: preds,
      resources: resources.get(activity.key) ?? [],
      milestone_ref: milestone && activity.name ? clip(activity.name, 200) : null,
      critical_path: critical,
      cash_flow: [],
    };
  });

  return {
    activities,
    summary: {
      format: model.format, projectName: model.projectName, activityCount: activities.length, milestoneCount, criticalCount,
      relationshipCount, simplifiedRelationshipCount, externalRelationshipCount, summaryRelationshipCount, skippedSummaryCount,
      openStartIds, openEndIds, negativeFloatIds, missingDateIds,
    },
  };
}

/** Parse a P6 export already decoded to text. Throws P6FormatError for files it cannot read. */
export function parseP6Programme(_fileName: string, text: string): P6ImportResult {
  const format = detectP6Format(text);
  if (format === null) throw new P6FormatError("unrecognized");
  return toCandidates(format === "xer" ? readXer(text) : readP6Xml(text));
}
