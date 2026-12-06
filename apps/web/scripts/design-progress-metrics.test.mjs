import {
  combineDesignMetrics,
  metricsCoverage,
  parseDesignMetrics,
  reviewDuration,
} from "../src/app/(main)/dashboard/projects/[projectId]/design/design-metrics.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const P = "11111111-1111-4111-8111-111111111111";
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

const counts = (extra = {}) => ({
  drawings: 5,
  approved: 1,
  inReview: 2,
  awaitingCeo: 1,
  needsResubmission: 1,
  inProgress: 1,
  approvedPercent: 20,
  openComments: 2,
  openMajorComments: 1,
  decidedReviews: 1,
  averageReviewDays: 3,
  lastSubmissionAt: "2026-12-05T08:00:00.000000Z",
  ...extra,
});
const read = (extra = {}) => ({
  projectId: P,
  totals: { ...counts(), disciplines: 1 },
  disciplines: [{ discipline: "structural", ...counts() }],
  ...extra,
});

test("parses the numbers and keeps nulls for nothing-to-count", () => {
  const metrics = parseDesignMetrics(read());
  assert.equal(metrics.totals.approvedPercent, 20);
  assert.equal(metrics.disciplines[0].discipline, "structural");
  assert.equal(metricsCoverage(metrics), "some");

  const empty = counts({
    drawings: 0,
    approved: 0,
    inReview: 0,
    awaitingCeo: 0,
    needsResubmission: 0,
    inProgress: 0,
    approvedPercent: null,
    averageReviewDays: null,
    decidedReviews: 0,
    lastSubmissionAt: null,
  });
  const none = parseDesignMetrics(
    read({ totals: { ...empty, disciplines: 1 }, disciplines: [{ discipline: "mep", ...empty }] }),
  );
  assert.equal(none.totals.approvedPercent, null);
  assert.equal(none.totals.averageReviewDays, null);
});

test("refuses numbers that do not add up or have the wrong shape", () => {
  assert.equal(parseDesignMetrics(read({ projectId: "not-a-uuid" })), null);
  assert.equal(parseDesignMetrics(read({ disciplines: [] })), null);
  assert.equal(parseDesignMetrics(read({ disciplines: [{ discipline: "electrical", ...counts() }] })), null);
  assert.equal(
    parseDesignMetrics(read({ totals: { ...counts({ approved: 3 }), disciplines: 1 } })),
    null,
    "buckets must sum to drawings",
  );
  assert.equal(parseDesignMetrics(read({ totals: { ...counts({ awaitingCeo: 3 }), disciplines: 1 } })), null);
  assert.equal(parseDesignMetrics(read({ totals: { ...counts({ approvedPercent: 120 }), disciplines: 1 } })), null);
  assert.equal(parseDesignMetrics(read({ totals: { ...counts({ averageReviewDays: -1 }), disciplines: 1 } })), null);
  assert.equal(
    parseDesignMetrics(read({ totals: { ...counts(), disciplines: 2 } })),
    null,
    "totals must match the rows",
  );
  const twice = [
    { discipline: "structural", ...counts() },
    { discipline: "structural", ...counts() },
  ];
  assert.equal(parseDesignMetrics(read({ totals: { ...counts(), disciplines: 2 }, disciplines: twice })), null);
});

test("review days round to one decimal and coverage says when all five are counted", () => {
  assert.equal(reviewDuration(null), null);
  assert.deepEqual(reviewDuration(2.96), { unit: "days", value: 3 });
  assert.deepEqual(reviewDuration(1.24), { unit: "days", value: 1.2 });
  assert.deepEqual(reviewDuration(0.25), { unit: "hours", value: 6 });
  assert.deepEqual(reviewDuration(0.006), { unit: "under-hour", value: 0 });
  const all = ["architectural", "structural", "mep", "low-current", "civil"].map((discipline) => ({
    discipline,
    ...counts(),
  }));
  const totals = {
    ...counts({ drawings: 25, approved: 5, inReview: 10, awaitingCeo: 5, needsResubmission: 5, inProgress: 5 }),
    disciplines: 5,
  };
  assert.equal(metricsCoverage(parseDesignMetrics(read({ totals, disciplines: all }))), "all");
});

test("both pages read the numbers through the session and both languages have every label", async () => {
  const design = await source("app/(main)/dashboard/projects/[projectId]/design/page.tsx");
  assert.match(
    design,
    /onboardingSessionRequest\(handle, "GET", `\/api\/v1\/projects\/\$\{projectId\}\/design\/metrics`\)/,
  );
  assert.match(
    design,
    /<DesignProgressPanel locale=\{locale\} timeZone=\{timeZone\} metrics=\{metrics && metrics\.projectId === projectId \? metrics : null\} \/>/,
  );

  const home = await source("app/(main)/dashboard/projects/[projectId]/page.tsx");
  assert.match(home, /\/design\/metrics`\)/);
  assert.match(home, /<DesignProgressSummary/);
  // The shared stat strip keeps its three-tile limit; the numbers live in the Drawings card instead.
  assert.doesNotMatch(home, /id: "approved"/);

  const panel = await source("app/(main)/dashboard/projects/[projectId]/design/design-progress-panel.tsx");
  const keys = [...panel.matchAll(/copy\.([a-zA-Z]+)/g)].map((match) => match[1]);
  const locale = await source("lib/i18n/dashboard-locale.ts");
  const blocks = locale.split("    designMetrics: {\n").slice(1);
  assert.equal(blocks.length, 2, "one block per language");
  for (const block of blocks) {
    const body = block.slice(0, block.indexOf("\n    },\n"));
    for (const key of new Set(keys)) assert.ok(body.includes(`      ${key}:`), `missing ${key}`);
    for (const discipline of ["architectural", "structural", "mep", "civil"])
      assert.ok(body.includes(`        ${discipline}: "`));
    assert.ok(body.includes('        "low-current": "'));
  }
});

test("all-projects numbers add up the readable projects and weight review time by decided reviews", () => {
  assert.equal(combineDesignMetrics([]), null);
  const Q = "22222222-2222-4222-8222-222222222222";
  const first = parseDesignMetrics(read());
  const secondCounts = counts({
    drawings: 3,
    approved: 3,
    inReview: 0,
    awaitingCeo: 0,
    needsResubmission: 0,
    inProgress: 0,
    approvedPercent: 100,
    decidedReviews: 3,
    averageReviewDays: 1,
  });
  const second = parseDesignMetrics({
    projectId: Q,
    totals: { ...secondCounts, disciplines: 1 },
    disciplines: [{ discipline: "mep", ...secondCounts }],
  });
  const combined = combineDesignMetrics([first, second]);
  assert.equal(combined.projects, 2);
  assert.equal(combined.partial, true, "a project counted only some disciplines");
  assert.equal(combined.drawings, 8);
  assert.equal(combined.approved, 4);
  assert.equal(combined.approvedPercent, 50, "recounted from summed drawings, not averaged percentages");
  assert.equal(combined.awaitingCeo, 1);
  assert.equal(combined.decidedReviews, 4);
  assert.equal(combined.averageReviewDays, 1.5, "(3 days x 1 + 1 day x 3) / 4 decided");

  const empty = counts({
    drawings: 0,
    approved: 0,
    inReview: 0,
    awaitingCeo: 0,
    needsResubmission: 0,
    inProgress: 0,
    approvedPercent: null,
    averageReviewDays: null,
    decidedReviews: 0,
    lastSubmissionAt: null,
  });
  const none = combineDesignMetrics([
    parseDesignMetrics(read({ totals: { ...empty, disciplines: 1 }, disciplines: [{ discipline: "mep", ...empty }] })),
  ]);
  assert.equal(none.approvedPercent, null);
  assert.equal(none.averageReviewDays, null);
});

test("the portfolio page reads each project's numbers and keeps the stat strip at three tiles", async () => {
  const page = await source("app/(main)/dashboard/default/page.tsx");
  assert.match(
    page,
    /onboardingSessionRequest\(handle, "GET", `\/api\/v1\/projects\/\$\{encodeURIComponent\(project\.id\)\}\/design\/metrics`\)/,
  );
  assert.match(page, /metrics: metrics && metrics\.projectId === project\.id \? metrics : null/);
  assert.match(page, /<PortfolioDesignNumbers/);
  assert.match(page, /<DesignProgressCell locale=\{locale\} metrics=\{metrics\} \/>/);
  const strip = page.slice(page.indexOf("<StatStrip"), page.indexOf("<PortfolioDesignNumbers"));
  assert.equal([...strip.matchAll(/id: "/g)].length, 3);
});
