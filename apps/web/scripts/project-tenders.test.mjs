import {
  parseProjectTenders,
  tenderStep,
} from "../src/app/(main)/dashboard/projects/[projectId]/tenders/project-tenders.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const projectId = "1c9ada8a-f4f2-41ac-8493-3906c6f88e1c";
const item = {
  tenderId: "4d26dc2b-5b2f-45b7-b41f-f6f7f385ed89",
  packageNumber: "NILE-01",
  state: "published",
  bidDeadline: "2026-12-20T10:00:00Z",
  openingAt: "2026-12-21T10:00:00Z",
  links: { status: true },
};
const body = (items) => ({ projectId, canCreate: false, items });

test("a project's tender list is read only when it is for this project and well formed", () => {
  const list = parseProjectTenders(body([item]), projectId);
  assert.deepEqual(list.items[0].links, { status: true, openingSession: false, addenda: false });
  assert.equal(list.items[0].counts, null);
  assert.equal(parseProjectTenders(body([item]), item.tenderId), null);
  assert.equal(parseProjectTenders(body([{ ...item, state: "secret" }]), projectId), null);
});

test("each tender says where it stands", () => {
  const [tender] = parseProjectTenders(body([item]), projectId).items;
  const before = Date.parse("2026-12-10T00:00:00Z");
  const after = Date.parse("2026-12-22T00:00:00Z");
  assert.equal(tenderStep(tender, before), "bidding");
  assert.equal(tenderStep(tender, after), "waitingOpening");
  assert.equal(tenderStep({ ...tender, openedAt: item.openingAt }, after), "evaluating");
  assert.equal(tenderStep({ ...tender, awardState: "accepted" }, after), "awardAccepted");
});

test("the owner's Tender menu item opens the Tender page, in both languages", () => {
  const route = readFileSync("src/navigation/sidebar/project-route.ts", "utf8");
  assert.match(route, /ownsTenders \? `\$\{project\}\/tenders`/);
  const copy = readFileSync("src/lib/i18n/dashboard-locale.ts", "utf8");
  assert.equal(copy.match(/^ {4}projectTenders: \{/gm).length, 2);
});
