import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateContractsPhase } from "./validate-contracts-phase.mjs";

const fixturePath = new URL("../fixtures/contracts-phase.fixture.json", import.meta.url);
const fixture = () => JSON.parse(readFileSync(fixturePath, "utf8"));
const errorsFor = (change) => {
  const candidate = fixture();
  change(candidate);
  return validateContractsPhase({ overrideFixture: candidate });
};

test("contracts phase exposes a deterministic validator", async () => {
  let validator;
  try {
    validator = await import("./validate-contracts-phase.mjs");
  } catch (error) {
    assert.fail(`contracts phase validator is absent: ${error.code ?? error.message}`);
  }
  assert.equal(typeof validator.validateContractsPhase, "function");
});

test("contracts phase accepts the supplied authoritative candidate", () => {
  assert.deepEqual(validateContractsPhase(), []);
});

test("contracts phase refuses a wrong-company or stale same-version signer", () => {
  for (const change of [
    (candidate) => { candidate.facts.contracts[0].signatures[0].companyId = "20000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.facts.contracts[0].signatures[1].businessVersion = 1; },
    (candidate) => { candidate.transitions.find((item) => item.id === "CP-SAME-VERSION-SIGNATURES").command.command.expectedConcurrencyVersion = 1; }
  ]) assert.ok(errorsFor(change).some((error) => error.includes("derived outcome is denied")));
});

test("contracts phase preserves contract-local handover and configured submission authority", () => {
  for (const id of ["CP-OTHER-CONTRACT-HANDOVER", "CP-MISSING-CONFIGURED-SUBMITTER", "CP-REVOKED-SUBMITTER"]) {
    assert.ok(errorsFor((candidate) => {
      candidate.transitions.find((item) => item.id === id).expected.outcome = "committed";
    }).some((error) => error.includes("derived outcome is denied")));
  }
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-WARNED-UNAPPROVED-SHOP-SUBMISSION").command.confirmedDesignWarning = false;
  }).some((error) => error.includes("derived outcome is denied")));
});

test("contracts phase blocks a Major-dependent approval and self approval", () => {
  assert.ok(errorsFor((candidate) => {
    candidate.facts.designRevisions[0].approval = "Approved";
    candidate.facts.designRevisions[0].majorCommentsOpen = true;
    candidate.transitions.find((item) => item.id === "CP-OPEN-MAJOR-DENIES-APPROVAL").expected.outcome = "committed";
  }).some((error) => error.includes("derived outcome is denied")));
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-SELF-APPROVAL-DENIED").expected.outcome = "committed";
  }).some((error) => error.includes("derived outcome is denied")));
});

test("contracts phase requires a reasoned Resident Engineer override for a date mismatch", () => {
  assert.ok(errorsFor((candidate) => {
    candidate.facts.programme.residentEngineerOverride = { present: false, reason: "" };
  }).some((error) => error.includes("derived outcome is denied")));
});

test("contracts phase treats exact retry as historical and conflicting retry as mutation-free", () => {
  assert.deepEqual(validateContractsPhase(), []);
  assert.ok(errorsFor((candidate) => {
    candidate.transitions.find((item) => item.id === "CP-IDENTICAL-RETRY").command.command.inputFingerprint = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  }).some((error) => error.includes("derived outcome is conflict")));
});

test("contracts phase binds a committed v2 event to its producer, source scope, and command evidence", () => {
  for (const change of [
    (candidate) => { candidate.events[0].producer.name = "foreign-phase"; },
    (candidate) => { candidate.events[0].source.recordType = "tender"; },
    (candidate) => { candidate.events[0].scope.contractId = "50000000-0000-0000-0000-000000000099"; },
    (candidate) => { candidate.events[0].payload.transition = "shop.decide"; },
    (candidate) => { candidate.events[0].payload.evidenceRefs.push(candidate.facts.contracts[0].signedTermsEvidenceRefs[0]); }
  ]) assert.notDeepEqual(errorsFor(change), []);
});

test("contracts phase fixture and transition schemas stay closed", () => {
  assert.ok(errorsFor((candidate) => { candidate.clientSuppliedActor = "not-authority"; }).some((error) => error.includes("must NOT have additional properties")));
  assert.ok(errorsFor((candidate) => { candidate.transitions[0].command.claimedRole = "OwnerCEO"; }).some((error) => error.includes("must NOT have additional properties")));
});
