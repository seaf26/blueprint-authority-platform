import {
  awardSummary,
  formatMinor,
  parseAwardReport,
  rankBids,
} from "../src/app/(main)/dashboard/tenders/[tenderId]/award-report/award-report.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const tender = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
const bidA = "33333333-3333-4333-8333-333333333333";
const bidB = "44444444-4444-4444-8444-444444444444";
const bidC = "55555555-5555-4555-8555-555555555555";
const chair = "66666666-6666-4666-8666-666666666666";
const member = "77777777-7777-4777-8777-777777777777";

function session(overrides = {}) {
  return {
    tender_id: tender,
    package_number: "TND-01",
    project_id: project,
    contract_id: null,
    session: {
      session_id: "88888888-8888-4888-8888-888888888888",
      opened_at: "2026-12-01T08:00:00+00:00",
      bid_count: 3,
    },
    blockers: [],
    technical_pass_mark_percentage: 75,
    bids: [
      {
        bid_id: bidA,
        company_id: project,
        company_label: "Atlas",
        received_at: "2026-11-30T09:00:00+00:00",
        technical_score_percentage: 90,
        meets_pass_mark: true,
        minutes_entry: null,
      },
      {
        bid_id: bidB,
        company_id: project,
        company_label: "Delta",
        received_at: "2026-11-30T10:00:00+00:00",
        technical_score_percentage: 70,
        meets_pass_mark: false,
        minutes_entry: null,
      },
      {
        bid_id: bidC,
        company_id: project,
        company_label: "Nile Build",
        received_at: "2026-11-30T11:00:00+00:00",
        technical_score_percentage: null,
        meets_pass_mark: null,
        minutes_entry: null,
      },
    ],
    minutes: {
      minutes_id: "99999999-9999-4999-8999-999999999999",
      version: 2,
      recorded_at: "2026-12-01T09:00:00+00:00",
      notes: "Opened in the presence of the committee.",
      entries: [
        { bid_id: bidA, total_minor: 100_000_000, currency: "EGP", remarks: null },
        { bid_id: bidB, total_minor: 95_000_000, currency: "EGP", remarks: "Excludes VAT" },
      ],
      confirmations: [{ account_id: chair, label: "Chair", confirmed_at: "2026-12-01T09:05:00+00:00" }],
      attendees: [
        { account_id: chair, label: "Chair", confirmed: true },
        { account_id: member, label: "Member", confirmed: false },
      ],
      final: false,
    },
    letter_of_award: null,
    viewer: {
      can_open: false,
      can_record_minutes: true,
      can_confirm_minutes: false,
      can_view_prices: true,
      can_award: false,
    },
    ...overrides,
  };
}

test("the award report keeps the opened tender's bids, minutes prices and confirmations", () => {
  const report = parseAwardReport(session(), tender.toUpperCase());
  assert.ok(report);
  assert.equal(report.packageNumber, "TND-01");
  assert.equal(report.openedAt, "2026-12-01T08:00:00+00:00");
  assert.deepEqual(report.bids[1].price, { minor: 95_000_000, currency: "EGP" });
  assert.equal(report.bids[1].remarks, "Excludes VAT");
  assert.equal(report.bids[2].price, null);
  assert.deepEqual(report.minutes.attendees, [
    { label: "Chair", confirmed: true, confirmedAt: "2026-12-01T09:05:00+00:00" },
    { label: "Member", confirmed: false, confirmedAt: null },
  ]);
  assert.equal(report.letter, null);
});

test("the award report refuses answers for another tender or with malformed records", () => {
  assert.equal(parseAwardReport(session(), project), null);
  assert.equal(parseAwardReport(session({ technical_pass_mark_percentage: 120 }), tender), null);
  assert.equal(parseAwardReport(session({ bids: [{ bid_id: "x" }] }), tender), null);
  const badEntry = session();
  badEntry.minutes.entries[0].total_minor = -1;
  assert.equal(parseAwardReport(badEntry, tender), null);
  const badLetter = session({
    letter_of_award: { company_label: "Atlas", amount_minor: 1, currency: "EGP", state: "maybe" },
  });
  assert.equal(parseAwardReport(badLetter, tender), null);
});

test("before the bids are opened the report has no opening time", () => {
  const report = parseAwardReport(session({ session: null, bids: [], minutes: null }), tender);
  assert.ok(report);
  assert.equal(report.openedAt, null);
  assert.equal(report.minutes, null);
});

test("bids are ranked by minutes price only, with ties sharing a rank and unpriced bids last", () => {
  const report = parseAwardReport(session(), tender);
  const ranked = rankBids(report.bids);
  assert.deepEqual(
    ranked.map((bid) => [bid.company, bid.rank, bid.differencePercent]),
    [
      ["Delta", 1, 0],
      ["Atlas", 2, 5.3],
      ["Nile Build", null, null],
    ],
  );
  const tie = rankBids([
    { ...report.bids[0], price: { minor: 10, currency: "EGP" } },
    { ...report.bids[1], price: { minor: 10, currency: "EGP" } },
    { ...report.bids[2], price: { minor: 12, currency: "EGP" } },
  ]);
  assert.deepEqual(
    tie.map((bid) => bid.rank),
    [1, 1, 3],
  );
  const mixed = rankBids([
    { ...report.bids[0], price: { minor: 10, currency: "EGP" } },
    { ...report.bids[1], price: { minor: 12, currency: "USD" } },
  ]);
  assert.deepEqual(
    mixed.map((bid) => [bid.rank, bid.differencePercent]),
    [
      [null, null],
      [null, null],
    ],
  );
});

test("the summary counts scored, passing, priced bids and minutes confirmations", () => {
  const report = parseAwardReport(session(), tender);
  assert.deepEqual(awardSummary(report), {
    received: 3,
    scored: 2,
    meetingPassMark: 1,
    priced: 2,
    confirmed: 1,
    attendees: 2,
  });
  const noMark = parseAwardReport(session({ technical_pass_mark_percentage: null }), tender);
  assert.equal(awardSummary(noMark).meetingPassMark, null);
});

test("amounts are shown from minor units in both languages", () => {
  assert.equal(formatMinor(14_250_000, "EGP", "en"), "142,500.00 EGP");
  assert.match(formatMinor(14_250_000, "EGP", "ar"), /^١٤٢٬٥٠٠٫٠٠ EGP$/);
});

test("the report does not label any bid as recommended and records each print first", async () => {
  const base = "../src/app/(main)/dashboard/tenders/[tenderId]/award-report/";
  const page = await readFile(new URL(`${base}page.tsx`, import.meta.url), "utf8");
  const printable = await readFile(new URL(`${base}printable-award-report.tsx`, import.meta.url), "utf8");
  const route = await readFile(
    new URL("../src/app/api/projects/[projectId]/award-report/route.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(page + printable, /recommended/i);
  assert.match(printable, /postJson\(`\/api\/projects\/\$\{encodeURIComponent\(projectId\)\}\/award-report`/);
  assert.ok(printable.indexOf("postJson(") < printable.indexOf("window.print()"));
  assert.match(route, /\/api\/v1\/projects\/\$\{projectId\}\/exports/);
  assert.match(route, /value === "award-report"/);
});
