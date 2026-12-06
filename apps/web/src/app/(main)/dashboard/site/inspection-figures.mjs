// Read-only figures for one contract's inspections (Stitch W-05), taken from the Owner's project Site quality
// report. The report covers the whole project, so every figure here is recomputed from the items of this contract.

export const GRADES = ["A", "B", "C", "D"];

/** The report period: the last 366 calendar dates up to today in the project time zone (the API allows 367). */
export function overviewPeriod(today) {
  const end = Date.parse(`${today}T00:00:00.000Z`);
  const from = new Date(end - 365 * 86_400_000).toISOString().slice(0, 10);
  return { from, to: today };
}

/**
 * @param {{ inspections: Array<{ contractId: string; grade: string | null; state: string; slaOutcome: string; submittedAt: string }>;
 *   openNcrs: Array<{ contractId: string; source: string }> }} report
 * @param {string} contractId
 */
export function contractInspectionFigures(report, contractId) {
  const inspections = report.inspections
    .filter((item) => item.contractId === contractId)
    .sort((left, right) => right.submittedAt.localeCompare(left.submittedAt));
  const grades = Object.fromEntries(GRADES.map((grade) => [grade, 0]));
  const sla = { onTime: 0, pending: 0, overdue: 0, unconfigured: 0 };
  let open = 0;
  for (const item of inspections) {
    if (item.grade && item.grade in grades) grades[item.grade]++;
    if (item.state === "open") open++;
    if (item.slaOutcome === "on-time") sla.onTime++;
    else if (item.slaOutcome === "pending") sla.pending++;
    else if (item.slaOutcome === "overdue") sla.overdue++;
    else sla.unconfigured++;
  }
  const graded = GRADES.reduce((sum, grade) => sum + grades[grade], 0);
  const passed = grades.A + grades.B;
  const ncrs = report.openNcrs.filter((ncr) => ncr.contractId === contractId);
  return {
    inspections,
    total: inspections.length,
    open,
    grades,
    graded,
    passed,
    passRate: graded === 0 ? null : passed / graded,
    sla,
    openNcrs: ncrs.length,
    openGradeDNcrs: ncrs.filter((ncr) => ncr.source === "grade-d").length,
  };
}
