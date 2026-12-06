// Stitch "team workload" (consultant Project Director; owner decision 2026-12-06: each company sees only its own
// people, managers only). These helpers check the API's answer and work out how long the oldest item has waited.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const WORKLOAD_DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];
const DAY_MS = 86_400_000;

const count = (value) => Number.isSafeInteger(value) && value >= 0;
const disciplineList = (value) =>
  Array.isArray(value) && value.every((item) => WORKLOAD_DISCIPLINES.includes(item)) ? [...value] : null;

/** The workload as the API returns it, or null when the answer is not what the API promises. */
export function parseTeamWorkload(data, projectId) {
  if (!data || typeof data !== "object" || typeof data.project_id !== "string" || !UUID.test(data.project_id))
    return null;
  if (typeof projectId !== "string" || data.project_id.toLowerCase() !== projectId.toLowerCase()) return null;
  const disciplines = disciplineList(data.disciplines);
  if (!disciplines || disciplines.length === 0 || !Array.isArray(data.people)) return null;
  const people = [];
  for (const row of data.people) {
    if (!row || typeof row !== "object" || typeof row.person_id !== "string" || !UUID.test(row.person_id)) return null;
    if (typeof row.name !== "string") return null;
    if (!Array.isArray(row.roles) || !row.roles.every((role) => typeof role === "string")) return null;
    const numbers = [
      "comments_to_answer",
      "major_comments_to_answer",
      "comments_to_close",
      "reviews_waiting",
      "open_items",
    ];
    if (!numbers.every((key) => count(row[key]))) return null;
    if (row.major_comments_to_answer > row.comments_to_answer) return null;
    if (row.open_items !== row.comments_to_answer + row.comments_to_close + row.reviews_waiting) return null;
    const since = row.oldest_waiting_since;
    if (since !== null && (typeof since !== "string" || Number.isNaN(Date.parse(since)))) return null;
    if ((since === null) !== (row.open_items === 0)) return null;
    const leads = disciplineList(row.leads);
    const assigned = disciplineList(row.disciplines);
    if (!leads || !assigned) return null;
    people.push({
      id: row.person_id,
      name: row.name,
      roles: [...row.roles],
      toAnswer: row.comments_to_answer,
      majorToAnswer: row.major_comments_to_answer,
      toClose: row.comments_to_close,
      reviews: row.reviews_waiting,
      open: row.open_items,
      oldestSince: since,
      leads,
      disciplines: assigned,
    });
  }
  const totals = data.totals;
  if (!totals || typeof totals !== "object") return null;
  const sum = (key) => people.reduce((total, person) => total + person[key], 0);
  if (
    totals.people !== people.length ||
    totals.comments_to_answer !== sum("toAnswer") ||
    totals.comments_to_close !== sum("toClose") ||
    totals.reviews_waiting !== sum("reviews")
  )
    return null;
  return {
    projectId: data.project_id.toLowerCase(),
    disciplines,
    people,
    totals: { people: people.length, toAnswer: sum("toAnswer"), toClose: sum("toClose"), reviews: sum("reviews") },
  };
}

/** Whole days an item has waited (0 when under a day), or null when nothing is waiting. */
export function waitingDays(since, now = Date.now()) {
  if (since === null) return null;
  const at = Date.parse(since);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.floor((now - at) / DAY_MS));
}
