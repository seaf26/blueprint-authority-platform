const items = (result) => (result?.status === "ready" && Array.isArray(result.items) ? result.items : []);
const timestamp = (value) => {
  const parsed = Date.parse(value ?? "");
  return Number.isNaN(parsed) ? null : parsed;
};

/** @param {object} data @param {number|null} [now] */
export function deriveSiteCommandCenter(data, now = null) {
  const inspections = items(data.inspections);
  const routingRfis = items(data.routingRfis);
  const responseRfis = items(data.responseRfis);
  const ncrs = items(data.ncrs).filter((item) => item.state === "open");
  const drawings = items(data.drawings);
  const reports = items(data.reports)
    .slice()
    .sort((left, right) => (timestamp(right.reportDate) ?? 0) - (timestamp(left.reportDate) ?? 0))
    .slice(0, 5);
  const actions = items(data.meetingDetails).flatMap((minute) => {
    let meetingActions = [];
    if (Array.isArray(minute.openActions)) meetingActions = minute.openActions;
    else if (Array.isArray(minute.actions)) meetingActions = minute.actions;
    return meetingActions.map((action) => ({ ...action, meeting: minute }));
  });
  const pendingActions = actions.filter((action) => action.state === "open");
  const overdueInspections = inspections.filter((item) => {
    const due = timestamp(item.adjusted_due_at ?? item.due_at);
    return now !== null && item.state === "open" && due !== null && due < now;
  });

  return {
    inspections,
    overdueInspections,
    rfis: [
      ...routingRfis.map((item) => ({ ...item, queue: "routing" })),
      ...responseRfis.map((item) => ({ ...item, queue: "response" })),
    ],
    ncrs,
    drawings,
    reports,
    pendingActions,
  };
}

export function deriveSiteAlerts(data, now = null) {
  const alerts = [];
  const push = (category, id, title, href, date = null) => alerts.push({ category, id, title, href, date });

  for (const item of items(data.responseRfis)) {
    push("assigned", `rfi-${item.id}`, item.subject, `#site-rfi-response-${item.id}`, item.submittedAt ?? null);
  }
  for (const minute of items(data.meetingDetails)) {
    for (const action of Array.isArray(minute.openActions) ? minute.openActions : []) {
      push(
        "assigned",
        `action-${action.ref.recordId}`,
        action.title,
        `#site-meeting-action-${action.ref.recordId}`,
        action.dueDate,
      );
      const due = timestamp(action.dueDate);
      if (now !== null && due !== null && due < now)
        push(
          "overdue",
          `action-overdue-${action.ref.recordId}`,
          action.title,
          `#site-meeting-action-${action.ref.recordId}`,
          action.dueDate,
        );
    }
  }
  for (const item of items(data.returnedDrawings)) {
    push(
      "returned",
      `drawing-${item.parentReviewRef.recordId}`,
      item.title || item.drawingNumber,
      "#site-contractor-drawing-form",
    );
  }
  for (const item of items(data.myInspections)) {
    if (item.correctionFollowUp || item.state === "correction-required")
      push(
        "returned",
        `inspection-returned-${item.ref.recordId}`,
        item.activity,
        "#site-inspection-history",
        item.submittedAt,
      );
    if (item.gradeOutcome)
      push(
        "approved",
        `inspection-approved-${item.ref.recordId}`,
        item.activity,
        "#site-inspection-history",
        item.decision?.inspectedAt ?? item.submittedAt,
      );
  }
  for (const item of items(data.inspections)) {
    const dueAt = item.adjusted_due_at ?? item.due_at;
    const due = timestamp(dueAt);
    if (now !== null && item.state === "open" && due !== null && due < now)
      push("overdue", `inspection-overdue-${item.id}`, item.activity, `#site-inspection-queue`, dueAt);
  }
  for (const item of items(data.ncrs)) {
    const due = timestamp(item.deadlineAt);
    if (now !== null && item.state === "open" && due !== null && due < now)
      push(
        "overdue",
        `ncr-overdue-${item.ref.recordId}`,
        item.description,
        `#site-ncr-${item.ref.recordId}`,
        item.deadlineAt,
      );
  }

  const order = { overdue: 0, returned: 1, assigned: 2, approved: 3 };
  return alerts.sort(
    (left, right) =>
      order[left.category] - order[right.category] || (timestamp(right.date) ?? 0) - (timestamp(left.date) ?? 0),
  );
}
