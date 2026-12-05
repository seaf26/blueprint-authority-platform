import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  currentTenderStep,
  minutesConfirmations,
  scoredBids,
  tenderSteps,
} from "../src/app/(main)/dashboard/tenders/[tenderId]/status/tender-overview.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

const now = Date.parse("2026-12-06T12:00:00Z");
const status = (stage, bid, pending = 0) => ({
  stage,
  deadlines: { bid },
  pendingItems: Array.from({ length: pending }, () => ({})),
  counts: { bidSubmitted: 2 },
});
const opening = (overrides = {}) => ({
  session: null,
  blockers: [],
  bids: [],
  minutes: null,
  letter_of_award: null,
  ...overrides,
});

test("a draft tender is waiting on its documents", () => {
  const steps = tenderSteps(status("draft", "2026-12-20T00:00:00Z"), null, now);
  assert.equal(steps.documents, "current");
  assert.equal(steps.sealedBids, "upcoming");
  assert.equal(currentTenderStep(steps), "documents");
});

test("open questions keep the addenda step running while bidding is open", () => {
  const steps = tenderSteps(status("published", "2026-12-20T00:00:00Z", 1), opening({ blockers: ["bid-deadline-not-passed"] }), now);
  assert.equal(steps.addenda, "current");
  assert.equal(steps.sealedBids, "current");
  assert.equal(steps.opening, "upcoming");
  assert.equal(currentTenderStep(steps), "addenda");
});

test("opening is complete only when every attendee confirmed; the award waits for the contractor", () => {
  const held = opening({
    session: { bid_count: 2 },
    bids: [{ technical_score_percentage: 80 }, { technical_score_percentage: null }],
    minutes: { final: false, attendees: [{ confirmed: true }, { confirmed: false }] },
  });
  let steps = tenderSteps(null, held, now);
  assert.equal(steps.documents, "complete");
  assert.equal(steps.addenda, "complete");
  assert.equal(steps.opening, "current");
  assert.equal(steps.award, "upcoming");
  assert.deepEqual(minutesConfirmations(held), { confirmed: 1, total: 2 });
  assert.deepEqual(scoredBids(held), { scored: 1, total: 2 });

  steps = tenderSteps(null, { ...held, minutes: { final: true, attendees: [] }, letter_of_award: { state: "issued" } }, now);
  assert.equal(steps.opening, "complete");
  assert.equal(steps.evaluation, "complete");
  assert.equal(steps.award, "current");
  assert.equal(currentTenderStep(steps), "award");

  steps = tenderSteps(null, { ...held, minutes: { final: true, attendees: [] }, letter_of_award: { state: "declined" } }, now);
  assert.equal(steps.evaluation, "current", "a declined letter sends the decision back");

  steps = tenderSteps(null, { ...held, minutes: { final: true, attendees: [] }, letter_of_award: { state: "accepted" } }, now);
  assert.equal(currentTenderStep(steps), null);
});

test("records the viewer cannot read stay unknown instead of guessed", () => {
  const steps = tenderSteps(null, opening(), now);
  assert.equal(steps.documents, "unknown", "an opening record without a held opening does not prove publication");
  assert.equal(steps.addenda, "unknown");
  assert.equal(steps.sealedBids, "unknown");
  const none = tenderSteps(null, null, now);
  assert.ok(Object.values(none).every((state) => state === "unknown"));
});

test("status page shows the Stitch W-03 hub to Owner readers, including the CEO without the status record", async () => {
  const [page, hub, locales] = await Promise.all([
    source("app/(main)/dashboard/tenders/[tenderId]/status/page.tsx"),
    source("app/(main)/dashboard/tenders/[tenderId]/status/owner-tender-hub.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  assert.match(page, /const ownerSide = result\.status === "denied" \|\| \(result\.status === "ready" && result\.workspace\.audience === "owner"\)/);
  assert.match(page, /\/api\/v1\/tenders\/\$\{encodeURIComponent\(tenderId\)\}\/opening-session/);
  assert.match(page, /if \(result\.status !== "ready" && opening !== null\)/);
  assert.match(page, /status=\{null\}/);
  for (const marker of ["<WorkspaceHeader", "<StatCards", "TENDER_STEPS.map", "<BidderTable", "<CommitteeCard", "<AwardCard"]) {
    assert.ok(hub.includes(marker), `${marker} is rendered`);
  }
  assert.match(hub, /bid\.minutes_entry \?/, "prices come only from the minutes");
  assert.doesNotMatch(hub, /Export Sealed Dossier|Audit Certificate|Simulate/);
  assert.match(locales, /title: "Tender: bidding and award"/);
  assert.match(locales, /title: "المناقصة: العطاءات والترسية"/);
  assert.match(locales, /It does not open the site/);
});
