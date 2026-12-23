import {
  consultantSiteTasks,
  contractorSiteTasks,
  staffSiteTasks,
} from "../src/app/(main)/dashboard/_home/site-today.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const now = Date.parse("2026-12-11T08:00:00Z");
const base = { projectId: "p1", contractId: "c1", accountId: "me" };

test("a new inspection request and one the engineer holds are today's tasks; one held by a colleague is not", () => {
  const tasks = consultantSiteTasks(
    {
      ...base,
      queue: {
        items: [
          { id: "a", state: "open", activity: "Slab rebar", inspection_number: 7, due_at: "2026-12-11T10:00:00Z" },
          { id: "b", state: "claimed", activity: "Columns", current_assignee: { id: "me" } },
          { id: "c", state: "claimed", activity: "Beams", current_assignee: { id: "someone-else" } },
        ],
      },
      routing: null,
      answers: { items: [{ id: "r1", subject: "Door height", submittedAt: "2026-12-10T09:00:00Z" }] },
    },
    now,
  );
  assert.deepEqual(
    tasks.map((task) => [task.kind, task.id]),
    [
      ["inspectionNew", "ir:a"],
      ["inspectionMine", "ir:b"],
      ["rfiAnswer", "rfi-answer:r1"],
    ],
  );
  assert.equal(tasks[0].status, "at-risk");
  assert.equal(tasks[0].number, 7);
  assert.equal(tasks[0].href, "/dashboard/site?projectId=p1&contractId=c1#site-inspection-queue");
});

test("the contractor sees requests sent back and open NCRs only", () => {
  const tasks = contractorSiteTasks(
    {
      ...base,
      mine: {
        items: [
          {
            ref: { recordId: "i1" },
            activity: "Slab",
            state: "correction-required",
            correctionFollowUp: { canResubmit: true },
          },
          {
            ref: { recordId: "i0" },
            activity: "Raft",
            state: "correction-required",
            correctionFollowUp: { canResubmit: false },
          },
          { ref: { recordId: "i2" }, activity: "Wall", state: "submitted" },
        ],
      },
      ncrs: {
        items: [
          { ref: { recordId: "n1" }, state: "open", description: "Honeycomb", deadlineAt: "2026-12-10T08:00:00Z" },
          { ref: { recordId: "n2" }, state: "closed", description: "Old" },
        ],
      },
    },
    now,
  );
  assert.deepEqual(
    tasks.map((task) => [task.kind, task.id, task.status]),
    [
      ["inspectionReturned", "ir-returned:i1", "at-risk"],
      ["ncrAnswer", "ncr:n1", "overdue"],
    ],
  );
});

test("Home puts Site work ahead of the other lists", () => {
  const page = readFileSync(new URL("../src/app/(main)/dashboard/page.tsx", import.meta.url), "utf8");
  // Site work first, then payment claims (UX plan step 2), then the other lists.
  assert.match(page, /const groups = \[\.\.\.siteGroups, \.\.\.stock\.groups, \.\.\.paymentGroups, \.\.\.contractGroups, \.\.\.roleGroups\]/);
});

test("only the person's own open staff tasks show, linked to the task on the Staff tasks page", () => {
  const tasks = staffSiteTasks(
    {
      projectId: "p1",
      contractId: "c1",
      staff: {
        tasks: [
          {
            id: "t1",
            isMine: true,
            status: "open",
            title: "Method statement",
            dueAt: "2026-12-10T21:59:59Z",
            givenBy: { name: "Ayman" },
          },
          { id: "t2", isMine: true, status: "done", title: "Done one" },
          { id: "t3", isMine: false, status: "open", title: "Someone else's" },
          { id: "t4", isMine: true, status: "open", title: "No date", givenAt: "2026-12-09T08:00:00Z" },
        ],
      },
    },
    now,
  );
  assert.deepEqual(
    tasks.map((task) => [task.kind, task.id, task.status]),
    [
      ["staffTask", "staff-task:t1", "overdue"],
      ["staffTask", "staff-task:t4", "pending"],
    ],
  );
  assert.equal(tasks[0].place, "Ayman");
  assert.equal(tasks[0].href, "/dashboard/site/tasks?projectId=p1&contractId=c1#staff-task-t1");
  assert.equal(tasks[1].since, "2026-12-09T08:00:00Z");
  assert.equal(staffSiteTasks({ projectId: "p1", contractId: "c1", staff: null }, now).length, 0);
});

test("the Resident Engineer sees new requests to send to an engineer first, linked to the request on the Site page", () => {
  const tasks = consultantSiteTasks(
    {
      ...base,
      queue: { items: [] },
      routing: { items: [] },
      answers: { items: [] },
      toSend: {
        items: [
          { id: "ir9", inspection_number: 9, activity: "Slab rebar", location_grid: "B/4", adjusted_due_at: "2026-12-11T10:00:00Z" },
        ],
      },
    },
    now,
  );
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].kind, "inspectionToSend");
  assert.equal(tasks[0].title, "Slab rebar");
  assert.equal(tasks[0].href, "/dashboard/site?projectId=p1&contractId=c1#site-inspection-ir9");
  const loader = readFileSync(new URL("../src/app/(main)/dashboard/_home/load-site.ts", import.meta.url), "utf8");
  assert.ok(loader.indexOf('"inspectionToSend"') < loader.indexOf('"inspectionNew"'));
});
