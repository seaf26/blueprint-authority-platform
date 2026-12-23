const values = (queue) => (queue?.status === "ready" && Array.isArray(queue.items) ? queue.items : []);
const day = (value) => {
  const text = typeof value === "string" ? value.slice(0, 10) : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
};
const inRange = (value, startDate, endDate) => {
  const date = day(value);
  return date !== null && date >= startDate && date <= endDate;
};
const inWindow = (item, fields, startDate, endDate) =>
  fields.some((field) => inRange(item?.[field], startDate, endDate));
const textList = (value) =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === "string" && entry.trim()) : [];

/** @param {string} value @param {"en"|"ar"} locale @param {string} timeZone */
export function formatSiteReportDate(value, locale, timeZone) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (dateOnly) {
    const datePart = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(datePart.getTime()) || datePart.toISOString().slice(0, 10) !== value) return value;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const options = { dateStyle: "medium", timeZone: dateOnly ? "UTC" : timeZone };
  try {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", options).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      ...options,
      timeZone: "UTC",
    }).format(date);
  }
}

/**
 * @param {{ref:{recordId:string,businessVersion:number},meetingDate:string,meetingType:string,openActions:Array<{ref:{recordId:string,businessVersion:number},title:string,ownerAccountId:string,state:"open",dueDate:string}>}} summary
 * @returns {{ref:{recordId:string,businessVersion:number},meetingDate:string,meetingType:string,actions:Array<{ref:{recordId:string,businessVersion:number},title:string,ownerAccountId:string,state:"open",dueDate:string,completionEvidenceFileVersionIds:string[],completedAt:null}>}}
 */
export function createSiteMeetingFallback(summary) {
  return {
    ref: summary.ref,
    meetingDate: summary.meetingDate,
    meetingType: summary.meetingType,
    actions: summary.openActions.map((action) => ({
      ...action,
      state: "open",
      completionEvidenceFileVersionIds: [],
      completedAt: null,
    })),
  };
}

export function deriveSitePeriodReport(data, startDate, endDate, detailFailures = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate)
    return {
      invalidRange: true,
      unavailableSections: [],
      refusedSections: [],
      incompleteSections: [],
      progressReports: [],
      completedActivities: [],
      issues: [],
      inspections: [],
      actions: [],
      drawings: [],
      ncrs: [],
      rfis: [],
      supportingFiles: [],
    };

  const progressReports = values(data.reports)
    .filter((report) => inRange(report.reportDate, startDate, endDate))
    .map((report) => ({ ...report, content: report.detail?.content ?? null }));
  const completedActivities = progressReports.flatMap((report) => textList(report.content?.completedActivities));
  const issues = [
    ...progressReports.flatMap((report) => [...textList(report.content?.issues), ...textList(report.content?.delays)]),
    ...values(data.routingRfis)
      .filter((item) => inWindow(item, ["submittedAt"], startDate, endDate))
      .map((item) => item.subject),
    ...values(data.responseRfis)
      .filter((item) => inWindow(item, ["submittedAt"], startDate, endDate))
      .map((item) => item.subject),
  ];
  const inspections = values(data.inspections).filter((item) =>
    inWindow(item, ["submitted_at", "due_at"], startDate, endDate),
  );
  const actions = values(data.meetingDetails).flatMap((meeting) =>
    (Array.isArray(meeting.actions) ? meeting.actions : [])
      .filter(
        (action) =>
          inRange(action.dueDate, startDate, endDate) ||
          inRange(action.completedAt, startDate, endDate) ||
          inRange(meeting.meetingDate, startDate, endDate),
      )
      .map((action) => ({ ...action, meeting })),
  );
  const drawings = values(data.drawings).filter((item) => inWindow(item, ["submittedAt"], startDate, endDate));
  const ncrs = values(data.ncrs).filter((item) => inWindow(item, ["issuedAt"], startDate, endDate));
  const rfis = [
    ...values(data.routingRfis)
      .filter((item) => inWindow(item, ["submittedAt"], startDate, endDate))
      .map((item) => ({ ...item, queue: "routing" })),
    ...values(data.responseRfis)
      .filter((item) => inWindow(item, ["submittedAt"], startDate, endDate))
      .map((item) => ({ ...item, queue: "response" })),
  ];
  const supportingFiles = progressReports.flatMap((report) =>
    textList(report.content?.photoFileVersionIds).map((fileVersionId) => ({
      reportId: report.ref.recordId,
      fileVersionId,
    })),
  );
  // Owner request 20 Dec 2026: a source this person may not read is left out of the report (refused); only a source
  // that failed to load makes a section "incomplete" (unavailable). Neither is ever counted as zero.
  const unavailableSections = Object.entries(data)
    .filter(([, result]) => result?.status === "unavailable")
    .map(([name]) => name);
  const refusedSections = Object.entries(data)
    .filter(([, result]) => result?.status === "inaccessible")
    .map(([name]) => name);
  const incompleteSections = [
    ...(detailFailures.reportDetails ? ["progressReports", "issues"] : []),
    ...(detailFailures.meetingDetails ? ["actions"] : []),
  ];

  return {
    invalidRange: false,
    startDate,
    endDate,
    progressReports,
    completedActivities,
    issues,
    inspections,
    actions,
    drawings,
    ncrs,
    rfis,
    supportingFiles,
    unavailableSections,
    refusedSections,
    incompleteSections,
  };
}
