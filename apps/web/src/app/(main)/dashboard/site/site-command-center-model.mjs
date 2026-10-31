const items = (result) => (result?.status === "ready" && Array.isArray(result.items) ? result.items : []);
const timestamp = (value) => {
  const parsed = Date.parse(value ?? "");
  return Number.isNaN(parsed) ? null : parsed;
};

export function deriveSiteCommandCenter(data, now = Date.now()) {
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
    const due = timestamp(item.due_at);
    return item.state === "open" && due !== null && due < now;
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
