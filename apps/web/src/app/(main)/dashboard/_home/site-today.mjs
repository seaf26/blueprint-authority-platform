// Home "Your tasks today" from the Site (owner request 11 Dec 2026): a site engineer with an inspection request from
// the contractor sees it first. Pure functions over the lists the API already returned for one contract; the API decides
// who may see what, so nothing here widens access.

const DAY_MS = 24 * 60 * 60 * 1000;

const list = (payload) => (payload && Array.isArray(payload.items) ? payload.items : []);
const text = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

function status(due, now) {
  const time = Date.parse(due ?? "");
  if (Number.isNaN(time)) return "pending";
  if (time < now) return "overdue";
  // Same rule as the rest of Home: due within three days is "due soon".
  if (time - now <= 3 * DAY_MS) return "at-risk";
  return "pending";
}

/** Link into the Site page of one contract, opened at the given part. */
export function siteHref(projectId, contractId, anchor) {
  return `/dashboard/site?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}#${anchor}`;
}

/**
 * Consultant side. `queue` is the inspection queue, `routing` the RFIs to route, `answers` the RFIs to answer.
 * An open request may be taken by this engineer; a taken one counts only when this person holds it.
 */
export function consultantSiteTasks({ projectId, contractId, accountId, queue, routing, answers, toSend }, now) {
  const tasks = [];
  // Owner decision 11 Dec 2026: new requests the Resident Engineer may send to one engineer.
  for (const item of list(toSend)) {
    if (typeof item.id !== "string") continue;
    const due = text(item.adjusted_due_at) ?? text(item.due_at);
    tasks.push({
      kind: "inspectionToSend",
      id: `ir-send:${item.id}`,
      title: text(item.activity) ?? text(item.work_item?.description) ?? "—",
      number: item.inspection_number ?? null,
      place: text(item.location_grid) ?? text(item.work_item?.contract_location),
      href: siteHref(projectId, contractId, `site-inspection-${item.id}`),
      due,
      status: status(due, now),
    });
  }
  for (const item of list(queue)) {
    const mine = item.state === "claimed" && item.current_assignee?.id === accountId;
    if (item.state !== "open" && !mine) continue;
    const due = text(item.adjusted_due_at) ?? text(item.due_at);
    tasks.push({
      kind: mine ? "inspectionMine" : "inspectionNew",
      id: `ir:${item.id}`,
      title: text(item.activity) ?? text(item.work_item?.description) ?? "—",
      number: item.inspection_number ?? null,
      place: text(item.location_grid) ?? text(item.work_item?.contract_location),
      href: siteHref(projectId, contractId, "site-inspection-queue"),
      due,
      status: status(due, now),
    });
  }
  for (const item of list(routing)) {
    tasks.push({
      kind: "rfiRoute",
      id: `rfi-route:${item.id}`,
      title: text(item.subject) ?? "—",
      number: null,
      place: null,
      href: siteHref(projectId, contractId, "site-rfi-routing"),
      due: null,
      since: text(item.submittedAt),
      status: "pending",
    });
  }
  for (const item of list(answers)) {
    tasks.push({
      kind: "rfiAnswer",
      id: `rfi-answer:${item.id}`,
      title: text(item.subject) ?? "—",
      number: null,
      place: null,
      href: siteHref(projectId, contractId, `site-rfi-response-${item.id}`),
      due: null,
      since: text(item.submittedAt),
      status: "in-review",
    });
  }
  return tasks;
}

/** Contractor side. `mine` is the person's own inspection requests, `ncrs` the contract's NCR list. */
export function contractorSiteTasks({ projectId, contractId, mine, ncrs }, now) {
  const tasks = [];
  for (const item of list(mine)) {
    // Returned for correction and still waiting on the contractor to send it again (the API says so; a request that
    // was already sent again keeps its old state, so the state alone is not enough).
    if (item.correctionFollowUp?.canResubmit !== true) continue;
    const id = item.ref?.recordId ?? item.id;
    tasks.push({
      kind: "inspectionReturned",
      id: `ir-returned:${id}`,
      title: text(item.activity) ?? "—",
      number: item.inspectionNumber ?? null,
      place: text(item.locationGrid),
      href: siteHref(projectId, contractId, "site-inspection-history"),
      due: null,
      status: "at-risk",
    });
  }
  for (const item of list(ncrs)) {
    if (item.state !== "open") continue;
    const id = item.ref?.recordId;
    if (!id) continue;
    const due = text(item.deadlineAt);
    tasks.push({
      kind: "ncrAnswer",
      id: `ncr:${id}`,
      title: text(item.description) ?? "—",
      number: null,
      place: text(item.location),
      href: siteHref(projectId, contractId, `site-ncr-${id}`),
      due,
      status: status(due, now),
    });
  }
  return tasks;
}

/** Link to one task on the contract's Staff tasks page, where it is marked done. */
export function staffTaskHref(projectId, contractId, taskId) {
  return `/dashboard/site/tasks?projectId=${encodeURIComponent(projectId)}&contractId=${encodeURIComponent(contractId)}#staff-task-${taskId}`;
}

/**
 * Tasks a site manager gave this person (owner decision 11 Dec 2026). `staff` is the contract's staff-task list as the
 * API returned it to this person; only their own open tasks count, due at the end of the due day in project time.
 */
export function staffSiteTasks({ projectId, contractId, staff }, now) {
  const tasks = [];
  const rows = staff && Array.isArray(staff.tasks) ? staff.tasks : [];
  for (const task of rows) {
    if (task?.isMine !== true || task.status !== "open" || typeof task.id !== "string") continue;
    const due = text(task.dueAt);
    tasks.push({
      kind: "staffTask",
      id: `staff-task:${task.id}`,
      title: text(task.title) ?? "—",
      number: null,
      place: text(task.givenBy?.name),
      href: staffTaskHref(projectId, contractId, task.id),
      due,
      since: due ? null : text(task.givenAt),
      status: status(due, now),
    });
  }
  return tasks;
}
