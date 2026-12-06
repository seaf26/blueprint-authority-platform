import assert from "node:assert/strict";
import test from "node:test";

import { capItems, dueStatus, homeCounts, homeKindFor, sortByDue } from "../src/app/(main)/dashboard/role-home.mjs";

test("each company type gets its own home; Platform, mixed and unknown accounts keep the portfolio", () => {
  assert.equal(homeKindFor(["Owner"]), "owner");
  assert.equal(homeKindFor(["Client"]), "owner");
  assert.equal(homeKindFor(["Owner", "Client"]), "owner");
  assert.equal(homeKindFor(["Consultant"]), "consultant");
  assert.equal(homeKindFor(["Contractor"]), "contractor");
  assert.equal(homeKindFor(["Platform"]), "portfolio");
  assert.equal(homeKindFor(["Owner", "Contractor"]), "portfolio");
  assert.equal(homeKindFor(["Consultant", "Platform"]), "portfolio");
  assert.equal(homeKindFor([]), "portfolio");
  assert.equal(homeKindFor(undefined), "portfolio");
});

test("capItems keeps the first items and says how many were left out", () => {
  assert.deepEqual(capItems([1, 2, 3, 4], 2), { shown: [1, 2], more: 2 });
  assert.deepEqual(capItems([1], 6), { shown: [1], more: 0 });
  assert.deepEqual(capItems(null, 3), { shown: [], more: 0 });
});

test("a due time is overdue once past, at risk inside three days, otherwise pending", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  assert.equal(dueStatus("2026-12-05T12:00:00Z", now), "overdue");
  assert.equal(dueStatus("2026-12-08T12:00:00Z", now), "at-risk");
  assert.equal(dueStatus("2026-12-20T12:00:00Z", now), "pending");
  assert.equal(dueStatus(null, now), "pending");
  assert.equal(dueStatus("not a date", now), "pending");
});

test("counts add up waiting, late and project totals", () => {
  const groups = [
    { items: [{ status: "overdue" }, { status: "pending" }] },
    { items: [{ status: "at-risk" }] },
  ];
  assert.deepEqual(homeCounts(groups, 4), { waiting: 3, late: 2, projects: 4 });
  assert.deepEqual(homeCounts([], 0), { waiting: 0, late: 0, projects: 0 });
});

test("sortByDue puts the earliest due first and items without a date last", () => {
  const sorted = sortByDue([{ id: "c" }, { id: "b", due: "2026-12-09T00:00:00Z" }, { id: "a", due: "2026-12-07T00:00:00Z" }]);
  assert.deepEqual(sorted.map((item) => item.id), ["a", "b", "c"]);
});
