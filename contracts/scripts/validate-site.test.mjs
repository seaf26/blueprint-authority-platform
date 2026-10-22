import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateSiteContracts } from "./validate-site.mjs";

function readFixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/site.fixture.json", import.meta.url), "utf8"));
}

function errorsFor(change) {
  const fixture = readFixture();
  change(fixture);
  return validateSiteContracts({ overrideFixture: fixture });
}

test("site fixture derives approved A/B, correction C, one D NCR, and explicit NCR closure", () => {
  assert.deepEqual(validateSiteContracts(), []);
});

test("IR intake fails closed on missing handover party, wrong contract, ineligible drawing, revoked grant, and missing assignment", () => {
  for (const change of [
    (f) => { f.facts.handover.signers = f.facts.handover.signers.slice(0, 2); },
    (f) => { f.transitions.find((t) => t.id === "SITE-IR-SUBMIT").inputs.command.contractId = f.ids.otherContractId; },
    (f) => { f.facts.drawings[0].fieldEligible = false; },
    (f) => { f.facts.grants.find((g) => g.grantId === f.ids.siteEngineerGrantId).status = "revoked"; },
    (f) => { f.facts.assignments = []; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes("derived outcome is denied")));
});

test("grade decision requires a reason for B/C/D and warns when location presence is missing", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-B").inputs.command.reason = undefined; }).some((e) => e.includes("derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-A").expected.warnings = []; }).some((e) => e.includes("location warning")));
});

test("grade C preserves the original decision and creates no NCR", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-C").expected.eventIds.push(f.ids.ncrEventId); }).some((e) => e.includes("must not create an NCR")));
});

test("grade D retry is idempotent and cannot duplicate its linked NCR", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-D-RETRY").expected.eventIds.push(f.ids.ncrEventId); }).some((e) => e.includes("historical retry")));
});

test("stale versions and conflicting idempotency retry fail without private disclosure", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-A").inputs.command.expectedConcurrencyVersion = 999; }).some((e) => e.includes("derived outcome is denied")));
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-GRADE-D-RETRY").inputs.command.inputFingerprint = "f".repeat(64); }).some((e) => e.includes("derived outcome is conflict")));
});

test("unreleased predecessor prevents dependent assignment and grading without accepting dependent work", () => {
  for (const id of ["SITE-DEPENDENT-ASSIGN", "SITE-DEPENDENT-GRADE"]) {
    assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === id).expected.outcome = "committed"; }).some((e) => e.includes("derived outcome is denied")));
  }
});

test("NCR closure is explicit and never emits accepted quantity", () => {
  assert.ok(errorsFor((f) => { f.transitions.find((t) => t.id === "SITE-NCR-CLOSE").expected.acceptedQuantityRef = { recordType: "accepted-quantity", recordId: f.ids.acceptedQuantityId, businessVersion: 1 }; }).some((e) => e.includes("must not create payable quantity")));
});

test("derived v2 Site events reject incorrect producer, source, transition, scope, or exact evidence", () => {
  for (const change of [
    (f) => { f.events[0].producer.name = "other-contract"; },
    (f) => { f.events[0].source.recordType = "ncr"; },
    (f) => { f.events[0].payload.transition = "site.ir.grade-c"; },
    (f) => { f.events[0].scope.contractId = f.ids.otherContractId; },
    (f) => { f.events[0].payload.evidenceRefs[0].fileId = f.ids.otherFileId; }
  ]) assert.ok(errorsFor(change).some((e) => e.includes("event binding")));
});
