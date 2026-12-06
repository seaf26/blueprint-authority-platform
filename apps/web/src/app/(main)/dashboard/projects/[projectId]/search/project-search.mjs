// Stitch shared navigation search for one project. The API decides what the reader may see (the same reads as the
// drawing, comment and transmittal registers); these helpers only check the answer and build addresses.

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_PATH = /^\/dashboard\/projects\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;
const DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];
const STAGES = ["draft", "awaiting-receipt", "under-review", "decided"];

const isUuid = (value) => typeof value === "string" && UUID.test(value);
const isText = (value) => typeof value === "string";

/** The search words as the API will use them: trimmed, runs of spaces as one; null when too short or too long. */
export function normaliseSearch(value) {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/gu, " ").trim();
  return text.length >= SEARCH_MIN && text.length <= SEARCH_MAX ? text : null;
}

/** The open project from the address bar, so the header search can offer to search it. */
export function projectIdFromPath(pathname) {
  const match = typeof pathname === "string" ? PROJECT_PATH.exec(pathname) : null;
  return match ? match[1].toLowerCase() : null;
}

export function projectSearchHref(projectId, query) {
  const base = `/dashboard/projects/${encodeURIComponent(projectId)}/search`;
  return query ? `${base}?q=${encodeURIComponent(query)}` : base;
}

export function projectSearchApiPath(projectId, query) {
  return `/api/v1/projects/${encodeURIComponent(projectId)}/design/search?q=${encodeURIComponent(query)}`;
}

function parseGroup(value, parseItem) {
  if (!value || typeof value !== "object" || typeof value.available !== "boolean") return null;
  if (typeof value.more !== "boolean" || typeof value.complete !== "boolean" || !Array.isArray(value.items))
    return null;
  if (value.items.length > 20 || (!value.available && value.items.length > 0)) return null;
  const items = value.items.map(parseItem);
  if (items.includes(null)) return null;
  return { available: value.available, more: value.more, complete: value.complete, items };
}

function parseDrawing(v) {
  if (!v || !isUuid(v.drawingId) || !isText(v.drawingNumber) || !isText(v.title)) return null;
  if (!DISCIPLINES.includes(v.discipline)) return null;
  return { drawingId: v.drawingId, drawingNumber: v.drawingNumber, title: v.title, discipline: v.discipline };
}

function parseComment(v) {
  if (!v || !isUuid(v.commentId) || !isUuid(v.drawingId) || !isText(v.drawingNumber) || !isText(v.text)) return null;
  if (!DISCIPLINES.includes(v.discipline) || !isText(v.classification) || !isText(v.state)) return null;
  return {
    commentId: v.commentId,
    drawingId: v.drawingId,
    drawingNumber: v.drawingNumber,
    discipline: v.discipline,
    classification: v.classification,
    state: v.state,
    text: v.text,
  };
}

function parseTransmittal(v) {
  if (!v || !isUuid(v.transmittalId) || !(v.issueNumber === null || isText(v.issueNumber))) return null;
  if (!STAGES.includes(v.stage) || !isText(v.consultantLabel) || !isText(v.recipientLabel)) return null;
  if (!Array.isArray(v.disciplines) || !v.disciplines.every((d) => DISCIPLINES.includes(d))) return null;
  return {
    transmittalId: v.transmittalId,
    issueNumber: v.issueNumber,
    stage: v.stage,
    consultantLabel: v.consultantLabel,
    recipientLabel: v.recipientLabel,
    disciplines: v.disciplines,
  };
}

/** The search answer; null when any part is not understood, so no half answer is shown. */
export function parseProjectSearch(value) {
  if (!value || typeof value !== "object" || !isUuid(value.projectId) || !isText(value.query)) return null;
  const drawings = parseGroup(value.drawings, parseDrawing);
  const comments = parseGroup(value.comments, parseComment);
  const transmittals = parseGroup(value.transmittals, parseTransmittal);
  if (!drawings || !comments || !transmittals) return null;
  return { projectId: value.projectId.toLowerCase(), query: value.query, drawings, comments, transmittals };
}

/** A short piece of a long comment around the first match, so the result shows why it matched. */
export function excerpt(text, query, size = 160) {
  const flat = text.replace(/\s+/gu, " ").trim();
  if (flat.length <= size) return flat;
  const at = flat.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, Math.min(at < 0 ? 0 : at - Math.floor(size / 3), flat.length - size));
  return `${start > 0 ? "…" : ""}${flat.slice(start, start + size).trim()}${start + size < flat.length ? "…" : ""}`;
}
