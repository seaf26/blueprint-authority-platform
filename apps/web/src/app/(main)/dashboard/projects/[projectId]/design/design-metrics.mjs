// Stitch diagram M6/M7: design dashboard numbers. The API counts only the disciplines the reader can see;
// these helpers only check the shape and prepare it for display.

export const METRIC_DISCIPLINES = Object.freeze(["architectural", "structural", "mep", "low-current", "civil"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COUNT_KEYS = Object.freeze([
  "drawings",
  "approved",
  "inReview",
  "awaitingCeo",
  "needsResubmission",
  "inProgress",
  "openComments",
  "openMajorComments",
  "decidedReviews",
]);

const isCount = (value) => Number.isInteger(value) && value >= 0;

function parseCounts(value) {
  if (!value || typeof value !== "object") return null;
  if (!COUNT_KEYS.every((key) => isCount(value[key]))) return null;
  const percent = value.approvedPercent;
  if (!(percent === null || (Number.isInteger(percent) && percent >= 0 && percent <= 100))) return null;
  const days = value.averageReviewDays;
  if (!(days === null || (typeof days === "number" && Number.isFinite(days) && days >= 0))) return null;
  const last = value.lastSubmissionAt;
  if (!(last === null || (typeof last === "string" && Number.isFinite(Date.parse(last))))) return null;
  if (value.approved + value.inReview + value.needsResubmission + value.inProgress !== value.drawings) return null;
  if (value.awaitingCeo > value.inReview || value.openMajorComments > value.openComments) return null;
  const counts = Object.fromEntries(COUNT_KEYS.map((key) => [key, value[key]]));
  return { ...counts, approvedPercent: percent, averageReviewDays: days, lastSubmissionAt: last };
}

/** The whole metrics read; null when any part is not understood, so no half answer is shown. */
export function parseDesignMetrics(value) {
  if (!value || typeof value !== "object" || typeof value.projectId !== "string" || !UUID.test(value.projectId)) {
    return null;
  }
  const totals = parseCounts(value.totals);
  if (!totals || !Number.isInteger(value.totals.disciplines)) return null;
  if (!Array.isArray(value.disciplines) || value.disciplines.length === 0) return null;
  const disciplines = [];
  for (const row of value.disciplines) {
    const counts = parseCounts(row);
    if (!counts || !METRIC_DISCIPLINES.includes(row.discipline)) return null;
    if (disciplines.some((existing) => existing.discipline === row.discipline)) return null;
    disciplines.push({ discipline: row.discipline, ...counts });
  }
  if (value.totals.disciplines !== disciplines.length) return null;
  return { projectId: value.projectId, totals: { ...totals, disciplines: disciplines.length }, disciplines };
}

/** Average review time for display: days from one day up, whole hours below, or "under an hour". */
export function reviewDuration(days) {
  if (days === null) return null;
  if (days >= 1) return { unit: "days", value: Math.round(days * 10) / 10 };
  const hours = Math.round(days * 24);
  return hours >= 1 ? { unit: "hours", value: hours } : { unit: "under-hour", value: 0 };
}

/** Whether the numbers cover every discipline or only the reader's own. */
export function metricsCoverage(metrics) {
  return metrics.totals.disciplines === METRIC_DISCIPLINES.length ? "all" : "some";
}

/**
 * All-projects numbers (Stitch portfolio overview): adds up the readable projects' totals. Approved share is
 * recounted from the summed drawings; average review time is weighted by each project's decided reviews.
 * Null when no project's design numbers can be read.
 */
export function combineDesignMetrics(list) {
  if (list.length === 0) return null;
  const sum = (key) => list.reduce((total, metrics) => total + metrics.totals[key], 0);
  const drawings = sum("drawings");
  const approved = sum("approved");
  const decidedReviews = sum("decidedReviews");
  const weighted = list.reduce(
    (total, metrics) =>
      metrics.totals.averageReviewDays === null
        ? total
        : total + metrics.totals.averageReviewDays * metrics.totals.decidedReviews,
    0,
  );
  return {
    projects: list.length,
    partial: list.some((metrics) => metricsCoverage(metrics) === "some"),
    drawings,
    approved,
    inReview: sum("inReview"),
    awaitingCeo: sum("awaitingCeo"),
    needsResubmission: sum("needsResubmission"),
    openComments: sum("openComments"),
    decidedReviews,
    approvedPercent: drawings === 0 ? null : Math.floor((approved * 100) / drawings),
    averageReviewDays: decidedReviews === 0 ? null : Math.round((weighted / decidedReviews) * 1000) / 1000,
  };
}
