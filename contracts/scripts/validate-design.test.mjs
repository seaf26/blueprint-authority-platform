import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { deriveDesignOutcome, validateDesign } from "./validate-design.mjs";

function fixture() { return JSON.parse(readFileSync(new URL("../fixtures/design.fixture.json", import.meta.url), "utf8")); }

test("accepted Design contract fixture validates", () => assert.deepEqual(validateDesign(), []));
test("open Major blocks technical signoff and a Minor alone does not", () => {
  const major = fixture();
  major.facts.comments[0].state = "open";
  assert.equal(deriveDesignOutcome(major, major.transitions.find((item) => item.id === "DES-MAJOR-BLOCKS-SIGNOFF")), "denied");
  const minor = fixture();
  assert.equal(deriveDesignOutcome(minor, minor.transitions.find((item) => item.id === "DES-MAJOR-BLOCKS-SIGNOFF")), "committed");
});
test("requires exact current grant, project scope, action, assignment, and concurrency version", () => {
  for (const mutate of [
    (f) => { f.facts.grants[2].status = "revoked"; },
    (f) => { f.facts.grants[2].scope.projectId = "20000000-0000-4000-8000-000000000099"; },
    (f) => { f.facts.grants[2].action = "design.ceo.approve"; },
    (f) => { f.facts.assignments = []; },
    (f) => { f.transitions.find((item) => item.id === "DES-MAJOR-BLOCKS-SIGNOFF").command.expectedConcurrencyVersion = 6; }
  ]) { const f = fixture(); mutate(f); assert.equal(deriveDesignOutcome(f, f.transitions.find((item) => item.id === "DES-MAJOR-BLOCKS-SIGNOFF")), "denied"); }
});
test("idempotency retains an exact historical result and conflicts on changed input", () => {
  const f = fixture();
  assert.equal(deriveDesignOutcome(f, f.transitions.find((item) => item.id === "DES-SIGNOFF-HISTORICAL-RETRY")), "historical-result");
  assert.equal(deriveDesignOutcome(f, f.transitions.find((item) => item.id === "DES-SIGNOFF-CONFLICTING-RETRY")), "conflict");
});
test("all five supplied discipline facts are required for freeze readiness", () => {
  const f = fixture(); f.facts.disciplineRegister.find((item) => item.discipline === "civil").frozen = false;
  assert.equal(deriveDesignOutcome(f, f.transitions.find((item) => item.id === "DES-FREEZE-ALL-FIVE")), "denied");
});
test("a supplied separation-of-duties conflict denies even with an otherwise matching grant", () => {
  const f = fixture();
  f.facts.grants[2].dutyConflict = true;
  assert.equal(deriveDesignOutcome(f, f.transitions.find((item) => item.id === "DES-MAJOR-BLOCKS-SIGNOFF")), "denied");
});
test("closed event specializations reject wrong producer, source type, transition, scope and extra payload data", () => {
  for (const mutate of [
    (f) => { f.events[0].producer.name = "tender"; },
    (f) => { f.events[0].source.recordType = "tender.package"; },
    (f) => { f.events[0].payload.transition = "tender.publish"; },
    (f) => { f.events[0].scope.projectId = "20000000-0000-4000-8000-000000000099"; },
    (f) => { f.events[0].payload.privateRecipient = "forbidden"; }
  ]) { const f = fixture(); mutate(f); assert.notDeepEqual(validateDesign({ overrideFixture: f }), []); }
});
test("concept gate blocks architectural formal registration only when configured", () => {
  const f = fixture(); const transition = f.transitions.find((item) => item.id === "DES-CONCEPT-GATE-REQUIRES-APPROVAL");
  assert.equal(deriveDesignOutcome(f, transition), "denied");
  f.facts.conceptGateEnabled = false;
  assert.equal(deriveDesignOutcome(f, transition), "committed");
});
