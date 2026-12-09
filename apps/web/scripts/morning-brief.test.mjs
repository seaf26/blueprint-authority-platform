import {
  actionsPerDay,
  briefFacts,
  mergeActions,
  stageCounts,
  statusMix,
  waitingRows,
} from "../src/app/(main)/dashboard/_home/morning-brief.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const groups = [
  {
    id: "ceo",
    title: "Drawings awaiting your decision",
    items: [{ id: "d1", title: "S-104", href: "/a", status: "in-review", due: null }],
  },
  {
    id: "openings",
    title: "Tender openings",
    items: [
      { id: "t2", title: "TND-2", href: "/b", status: "at-risk", due: "2026-12-11T08:00:00Z" },
      { id: "t1", title: "TND-1", href: "/c", status: "overdue", due: "2026-12-08T08:00:00Z" },
      { id: "t3", title: "TND-3", href: "/d", status: "pending", due: "2026-12-20T08:00:00Z" },
    ],
  },
  { id: "reviews", title: "Transmittals", items: [], unavailable: true },
];

test("waiting rows put late first, then due soon, then the rest by due time", () => {
  assert.deepEqual(
    waitingRows(groups).map((row) => row.id),
    ["t1", "t2", "d1", "t3"],
  );
  assert.equal(waitingRows(groups)[0].kind, "Tender openings");
});

test("the brief knows the first late and due-soon item, counts, and a failed list", () => {
  const facts = briefFacts(groups);
  assert.equal(facts.firstLate.id, "t1");
  assert.equal(facts.firstSoon.id, "t2");
  assert.deepEqual([facts.lateCount, facts.soonCount, facts.total, facts.someUnavailable], [1, 1, 4, true]);
  const calm = briefFacts([{ id: "x", title: "X", items: [] }]);
  assert.deepEqual([calm.firstLate, calm.total, calm.someUnavailable], [null, 0, false]);
});

test("status mix keeps a fixed order and leaves out empty states", () => {
  assert.deepEqual(statusMix(waitingRows(groups)), [
    { status: "overdue", count: 1 },
    { status: "at-risk", count: 1 },
    { status: "in-review", count: 1 },
    { status: "pending", count: 1 },
  ]);
  assert.deepEqual(statusMix([]), []);
});

test("own actions are counted per Cairo day for the last seven days", () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  const days = actionsPerDay(
    [
      { occurredAt: "2026-12-09T08:00:00Z" },
      { occurredAt: "2026-12-08T22:30:00Z" }, // 00:30 on 9 Dec in Cairo
      { occurredAt: "2026-12-03T09:00:00Z" },
      { occurredAt: "2026-11-20T09:00:00Z" }, // too old
    ],
    now,
    "Africa/Cairo",
  );
  assert.equal(days.length, 7);
  assert.equal(days.at(-1).day, "2026-12-09");
  assert.equal(days.at(-1).count, 2);
  assert.equal(days[0].day, "2026-12-03");
  assert.equal(days[0].count, 1);
  assert.equal(
    days.reduce((sum, day) => sum + day.count, 0),
    3,
  );
});

test("actions from several projects merge newest first without repeats", () => {
  const merged = mergeActions(
    [
      [
        { id: "a", occurredAt: "2026-12-01T00:00:00Z" },
        { id: "b", occurredAt: "2026-12-05T00:00:00Z" },
      ],
      [
        { id: "b", occurredAt: "2026-12-05T00:00:00Z" },
        { id: "c", occurredAt: "2026-12-03T00:00:00Z" },
      ],
    ],
    2,
  );
  assert.deepEqual(
    merged.map((action) => action.id),
    ["b", "c"],
  );
});

test("projects are counted by stage, unknown apart", () => {
  const result = stageCounts(
    [{ stage: "design" }, { stage: "siteActive" }, { stage: "design" }, { stage: null }],
    ["design", "tenderReady", "siteActive"],
  );
  assert.deepEqual(result, {
    stages: [
      { stage: "design", count: 2 },
      { stage: "tenderReady", count: 0 },
      { stage: "siteActive", count: 1 },
    ],
    unknown: 1,
  });
});
