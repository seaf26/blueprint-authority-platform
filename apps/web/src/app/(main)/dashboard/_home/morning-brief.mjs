// Home "morning brief" (owner pick 9 Dec 2026): what the three sentences say, the waiting list order and the small
// figures. Pure functions over records the API already returned; nothing here decides policy.

const STATUS_RANK = { overdue: 0, "at-risk": 1, "in-review": 2, pending: 3 };

/** Every waiting item with the title of its list, late first, then due soon, then by due time. */
export function waitingRows(groups) {
  const rows = (groups ?? []).flatMap((group) =>
    (group.items ?? []).map((item) => ({ ...item, kind: group.title, groupId: group.id })),
  );
  return rows.sort((a, b) => {
    const rank = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (rank !== 0) return rank;
    const left = a.due ? new Date(a.due).getTime() : Number.POSITIVE_INFINITY;
    const right = b.due ? new Date(b.due).getTime() : Number.POSITIVE_INFINITY;
    return left - right;
  });
}

/** What the brief needs: the first late item, the first due-soon item, counts, and whether some list failed. */
export function briefFacts(groups) {
  const rows = waitingRows(groups);
  const late = rows.filter((row) => row.status === "overdue");
  const soon = rows.filter((row) => row.status === "at-risk");
  return {
    firstLate: late[0] ?? null,
    lateCount: late.length,
    firstSoon: soon[0] ?? null,
    soonCount: soon.length,
    total: rows.length,
    someUnavailable: (groups ?? []).some((group) => group.unavailable),
  };
}

/** How many waiting items are in each state, in a fixed order, leaving out states with none. */
export function statusMix(rows) {
  const counts = new Map();
  for (const row of rows ?? []) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  return ["overdue", "at-risk", "in-review", "pending"]
    .filter((status) => counts.has(status))
    .map((status) => ({ status, count: counts.get(status) }));
}

function dayKey(time, timeZone) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone }).format(new Date(time));
  } catch {
    return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" }).format(new Date(time));
  }
}

/** The person's own actions counted per calendar day for the last `days` days, oldest first, today last. */
export function actionsPerDay(actions, now, timeZone, days = 7) {
  const keys = [];
  for (let back = days - 1; back >= 0; back -= 1) keys.push(dayKey(now - back * 24 * 60 * 60 * 1000, timeZone));
  const counts = new Map(keys.map((key) => [key, 0]));
  for (const action of actions ?? []) {
    const key = dayKey(action.occurredAt, timeZone);
    if (counts.has(key)) counts.set(key, counts.get(key) + 1);
  }
  return keys.map((day) => ({ day, count: counts.get(day) }));
}

/** Newest first across projects, without repeats. */
export function mergeActions(lists, limit) {
  const seen = new Set();
  return (lists ?? [])
    .flat()
    .filter((action) => {
      if (seen.has(action.id)) return false;
      seen.add(action.id);
      return true;
    })
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, limit);
}

/** Projects counted by stage, in stage order; projects whose stage is unknown are counted apart. */
export function stageCounts(projects, order) {
  const counts = new Map(order.map((stage) => [stage, 0]));
  let unknown = 0;
  for (const project of projects ?? []) {
    if (project.stage && counts.has(project.stage)) counts.set(project.stage, counts.get(project.stage) + 1);
    else unknown += 1;
  }
  return { stages: order.map((stage) => ({ stage, count: counts.get(stage) })), unknown };
}
