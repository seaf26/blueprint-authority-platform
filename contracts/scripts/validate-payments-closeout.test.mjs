import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const validatorUrl = new URL("./validate-payments-closeout.mjs", import.meta.url);
const fixtureUrl = new URL("../fixtures/payments-closeout.fixture.json", import.meta.url);

if (!existsSync(validatorUrl)) {
  test("payments/closeout validator is provided", () => {
    assert.ok(false, "production change required: provide the payments/closeout contract validator");
  });
} else {
  const { validatePaymentsCloseoutContracts } = await import(validatorUrl);
  const fixture = () => JSON.parse(readFileSync(fixtureUrl, "utf8"));

  test("accepted payments/closeout supplied-facts fixture validates", () => {
    assert.deepEqual(validatePaymentsCloseoutContracts(), []);
  });

  test("Grade C/D, rival-contract and consumed IR quantity cannot support an IPC", () => {
    for (const [scenarioId, change] of [
      ["PC-IPC-GRADE-CD-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-IPC-GRADE-CD-DENIED").facts.irGrade = "A"; }],
      ["PC-IPC-RIVAL-CONTRACT-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-IPC-RIVAL-CONTRACT-DENIED").facts.contractId = data.foreign.contracts[0].id; }],
      ["PC-IPC-CONSUMED-QUANTITY-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-IPC-CONSUMED-QUANTITY-DENIED").facts.claimedQuantity = 1; data.scenarios.find((item) => item.id === "PC-IPC-CONSUMED-QUANTITY-DENIED").facts.availableQuantity = 1; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && error.includes("derived outcome")), scenarioId);
    }
  });

  test("sequence, exact versions, grants and separation of duties fail closed", () => {
    for (const [scenarioId, change] of [
      ["PC-RE-MISSING-QS-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-RE-MISSING-QS-DENIED").facts.qsCertified = true; }],
      ["PC-OWNER-CHANGED-VERSION-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-OWNER-CHANGED-VERSION-DENIED").facts.reVersion = 2; }],
      ["PC-RE-REVOKED-GRANT-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-RE-REVOKED-GRANT-DENIED").facts.grantActive = true; }],
      ["PC-FINAL-SITE-MANAGER-DENIED", (data) => { const item = data.scenarios.find((entry) => entry.id === "PC-FINAL-SITE-MANAGER-DENIED"); item.input.actorId = "10000000-0000-0000-0000-000000000005"; item.facts.directorSigned = true; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && error.includes("derived outcome")), scenarioId);
    }
  });

  test("payment results derive from verified distinct installments and never receipt or instruction alone", () => {
    for (const [scenarioId, change] of [
      ["PC-PAYMENT-UNVERIFIED-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-UNVERIFIED-DENIED").facts.transferVerified = true; }],
      ["PC-PAYMENT-DUPLICATE-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-DUPLICATE-DENIED").facts.transferReferenceUnique = true; }],
      ["PC-PAYMENT-EXCESS-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-EXCESS-DENIED").facts.transferAmount = 40; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && error.includes("derived outcome")), scenarioId);
    }
  });

  test("the first RE certification keeps the clock origin across an identical retry", () => {
    const data = fixture();
    const retry = data.scenarios.find((item) => item.id === "PC-RE-IDENTICAL-RETRY-HISTORICAL");
    retry.expected.dueClockOrigin = "2026-10-23T11:30:00+03:00";
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("PC-RE-IDENTICAL-RETRY-HISTORICAL") && error.includes("due-clock origin")));
  });

  test("closeout and penalty checks protect once-only and separate-ledger invariants", () => {
    for (const [scenarioId, change] of [
      ["PC-CLOSEOUT-OPEN-DEFECT-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-CLOSEOUT-OPEN-DEFECT-DENIED").facts.requiredDefectsOpen = false; }],
      ["PC-FINAL-AGREED-NOT-COMPLETE", (data) => { data.scenarios.find((item) => item.id === "PC-FINAL-AGREED-NOT-COMPLETE").expected.status = "Complete"; }],
      ["PC-PENALTY-CONSULTANT-EXCLUDED", (data) => { data.scenarios.find((item) => item.id === "PC-PENALTY-CONSULTANT-EXCLUDED").facts.penaltyLiableParty = "Contractor"; }],
      ["PC-PENALTY-PARTIAL-RESERVED", (data) => { data.scenarios.find((item) => item.id === "PC-PENALTY-PARTIAL-RESERVED").expected.penaltyState = "Applied"; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && (error.includes("derived") || error.includes("penalty"))), scenarioId);
    }
  });

  test("derived events reject foreign producer, record type, transition, scope and evidence", () => {
    for (const [label, change] of [
      ["producer", (data) => { data.events[0].producer.name = "site-quality"; }],
      ["source", (data) => { data.events[0].source.recordType = "inspection-request"; }],
      ["transition", (data) => { data.events[0].payload.transition = "site.ir.accept"; }],
      ["scope", (data) => { data.events[0].scope.contractId = data.foreign.contracts[1].id; }],
      ["evidence", (data) => { data.events[0].payload.evidenceRefs[0].checksumSha256 = "b".repeat(64); }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("events/") || error.includes("payments-closeout fixture")), label);
    }
  });

  test("fixture isolates VO, advance, retention and each closeout blocker", () => {
    const ids = new Set(fixture().scenarios.map((item) => item.id));
    for (const id of ["PC-VO-UNAPPROVED-DENIED", "PC-ADVANCE-EXCESS-DENIED", "PC-RETENTION-ONCE-DENIED", "PC-CLOSEOUT-NO-COUNTERSIGN-DENIED", "PC-CLOSEOUT-DLP-OPEN-DENIED", "PC-RE-CONFLICTING-RETRY"]) assert.ok(ids.has(id), `fixture is missing ${id}`);
  });
}
