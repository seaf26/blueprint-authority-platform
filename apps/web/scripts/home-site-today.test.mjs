import { consultantSiteTasks, contractorSiteTasks } from "../src/app/(main)/dashboard/_home/site-today.mjs";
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
  assert.match(page, /const groups = \[\.\.\.siteGroups, \.\.\.paymentGroups, \.\.\.contractGroups, \.\.\.roleGroups\]/);
});
