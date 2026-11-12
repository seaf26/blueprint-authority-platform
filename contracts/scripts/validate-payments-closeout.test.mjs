import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const validatorUrl = new URL("./validate-payments-closeout.mjs", import.meta.url);
const fixtureUrl = new URL("../fixtures/payments-closeout.fixture.json", import.meta.url);

if (!existsSync(validatorUrl)) {
  test("payments/closeout validator is provided", () => {
    assert.ok(false, "production change required: provide the payments/closeout contract validator");
  });
} else {
  const { validatePaymentsCloseoutContracts } = await import(validatorUrl);
  const fixture = () => JSON.parse(readFileSync(fixtureUrl, "utf8"));
  const useAcceptedHandoff = (data, scenarioId) => {
    const accepted = data.scenarios.find((item) => item.id === "PC-IPC-A-COMMITTED");
    const item = data.scenarios.find((entry) => entry.id === scenarioId);
    item.facts.sources.ir = structuredClone(accepted.facts.sources.ir);
    item.facts.sources.consumption = structuredClone(accepted.facts.sources.consumption);
    for (const key of ["irVersion", "operativeDecisionRef", "acceptedQuantityRef", "workItemRef", "unit", "evidenceRefs"]) item.input[key] = structuredClone(accepted.input[key]);
  };

  test("accepted payments/closeout supplied-facts fixture validates", () => {
    assert.deepEqual(validatePaymentsCloseoutContracts(), []);
  });

  test("Grade C/D, rival-contract and consumed IR quantity cannot support an IPC", () => {
    for (const [scenarioId, change] of [
      ["PC-IPC-GRADE-CD-DENIED", (data) => { useAcceptedHandoff(data, "PC-IPC-GRADE-CD-DENIED"); }],
      ["PC-IPC-GRADE-C-DENIED", (data) => { useAcceptedHandoff(data, "PC-IPC-GRADE-C-DENIED"); }],
      ["PC-IPC-RIVAL-CONTRACT-DENIED", (data) => { useAcceptedHandoff(data, "PC-IPC-RIVAL-CONTRACT-DENIED"); }],
      ["PC-IPC-CONSUMED-QUANTITY-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-IPC-CONSUMED-QUANTITY-DENIED").facts.sources.consumption.consumedQuantity = 0; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && error.includes("derived outcome")), scenarioId);
    }
  });

  test("sequence, exact versions, grants and separation of duties fail closed", () => {
    for (const [scenarioId, change] of [
      ["PC-RE-MISSING-QS-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-RE-MISSING-QS-DENIED").facts.sources.qsDecision = structuredClone(data.scenarios.find((item) => item.id === "PC-RE-FIRST-COMMITTED").facts.sources.qsDecision); }],
      ["PC-OWNER-CHANGED-VERSION-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-OWNER-CHANGED-VERSION-DENIED").facts.sources.reDecision.ref.businessVersion = 2; }],
      ["PC-RE-REVOKED-GRANT-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-RE-REVOKED-GRANT-DENIED").facts.revokedGrantIds = []; }],
      ["PC-FINAL-SITE-MANAGER-DENIED", (data) => { const item = data.scenarios.find((entry) => entry.id === "PC-FINAL-SITE-MANAGER-DENIED"); item.input.actorId = "10000000-0000-0000-0000-000000000005"; item.facts.sources.finalAccount.signatures[1].actorId = data.foreign.grants[5].actorId; item.facts.sources.finalAccount.signatures[1].role = "ContractorDirector"; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && error.includes("derived outcome")), scenarioId);
    }
  });

  test("QS reduction requires a written reason on the exact submitted version", () => {
    const withoutReason = fixture();
    withoutReason.scenarios.find((item) => item.id === "PC-QS-REDUCED-WITH-REASON-COMMITTED").input.reductionReason = "";
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: withoutReason }).length > 0);
    const withReason = fixture();
    withReason.scenarios.find((item) => item.id === "PC-QS-REDUCED-NO-REASON-DENIED").input.reductionReason = "Measured eight units";
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: withReason }).some((error) => error.includes("PC-QS-REDUCED-NO-REASON-DENIED") && error.includes("derived outcome")));
  });

  test("payment results derive from verified distinct installments and never receipt or instruction alone", () => {
    for (const [scenarioId, change] of [
      ["PC-PAYMENT-UNVERIFIED-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-UNVERIFIED-DENIED").facts.sources.transfer.verified = true; }],
      ["PC-PAYMENT-DUPLICATE-DENIED", (data) => {
        const item = data.scenarios.find((scenario) => scenario.id === "PC-PAYMENT-DUPLICATE-DENIED");
        item.facts.sources.transfer.reference = "transfer.new";
        item.facts.sources.transfer.id = "32000000-0000-0000-0000-000000000003";
        item.input.transferId = "32000000-0000-0000-0000-000000000003";
        item.input.transferReference = "transfer.new";
      }],
      ["PC-PAYMENT-EXCESS-DENIED", (data) => {
        const item = data.scenarios.find((scenario) => scenario.id === "PC-PAYMENT-EXCESS-DENIED");
        item.facts.sources.transfer.amount = 40;
        item.facts.sources.transfer.amountMinor = 4000;
        item.input.amountMinor = 4000;
      }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenarioId) && error.includes("derived outcome")), scenarioId);
    }
  });

  test("Owner payable and payment commands match their exact currency, amount, reference, evidence and server timestamp", () => {
    for (const [scenarioId, change] of [
      ["PC-OWNER-INSTRUCTION-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-OWNER-INSTRUCTION-COMMITTED").input.approvedPayableCurrency = "USD"; }],
      ["PC-OWNER-INSTRUCTION-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-OWNER-INSTRUCTION-COMMITTED").input.approvedPayableMinor += 1; }],
      ["PC-OWNER-INSTRUCTION-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-OWNER-INSTRUCTION-COMMITTED").input.approvedPayableEvidenceFileVersionId = "24000000-0000-0000-0000-000000000099"; }],
      ["PC-PAYMENT-PARTIAL-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-PARTIAL-COMMITTED").input.amountMinor += 1; }],
      ["PC-PAYMENT-PARTIAL-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-PARTIAL-COMMITTED").input.currency = "USD"; }],
      ["PC-PAYMENT-PARTIAL-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-PARTIAL-COMMITTED").input.transferReference = "transfer.other"; }],
      ["PC-PAYMENT-PARTIAL-COMMITTED", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-PARTIAL-COMMITTED").input.transferredAt = "2026-10-23T11:02:00+03:00"; }],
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
      ["PC-CLOSEOUT-OPEN-DEFECT-DENIED", (data) => { data.scenarios.find((item) => item.id === "PC-CLOSEOUT-OPEN-DEFECT-DENIED").facts.sources.completion.requiredDefectsOpen = false; }],
      ["PC-FINAL-AGREED-NOT-COMPLETE", (data) => { data.scenarios.find((item) => item.id === "PC-FINAL-AGREED-NOT-COMPLETE").expected.status = "Complete"; }],
      ["PC-PENALTY-CONSULTANT-EXCLUDED", (data) => { data.scenarios.find((item) => item.id === "PC-PENALTY-CONSULTANT-EXCLUDED").facts.sources.penalty.liableParty = "Contractor"; }],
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
      ["attribution", (data) => { data.events[0].attribution.organisationId = data.foreign.contracts[0].ownerCompanyId; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("events/") || error.includes("payments-closeout fixture")), label);
    }
  });

  test("fixture isolates VO, advance, retention and each closeout blocker", () => {
    const ids = new Set(fixture().scenarios.map((item) => item.id));
    for (const id of ["PC-VO-UNAPPROVED-DENIED", "PC-ADVANCE-CAPPED-COMMITTED", "PC-RETENTION-FIRST-BEFORE-DLP-COMMITTED", "PC-RETENTION-FINAL-AFTER-DLP-COMMITTED", "PC-RETENTION-ONCE-DENIED", "PC-CLOSEOUT-NO-COUNTERSIGN-DENIED", "PC-CLOSEOUT-DLP-OPEN-DENIED", "PC-RE-CONFLICTING-RETRY"]) assert.ok(ids.has(id), `fixture is missing ${id}`);
  });

  test("current scoped grant and exact target revision bind the action", () => {
    for (const [label, change] of [
      ["rival company grant", (data) => { data.foreign.grants[3].companyId = data.foreign.contracts[1].ownerCompanyId; }],
      ["revoked appointment", (data) => { data.foreign.executionAppointments[0].active = false; }],
      ["stale target", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-PARTIAL-COMMITTED").input.target.businessVersion = 1; }],
      ["stale concurrency", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-PARTIAL-COMMITTED").input.expectedConcurrencyVersion = 3; }],
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("derived outcome")), label);
    }
  });

  test("every committed event binds action, actor, command and exact source", () => {
    for (const [label, change] of [
      ["missing committed event", (data) => { data.scenarios.find((item) => item.id === "PC-PAYMENT-FULL-COMMITTED").expected.eventIds = []; }],
      ["wrong actor", (data) => { data.events[1].attribution.actorId = data.foreign.grants[4].actorId; }],
      ["wrong cause", (data) => { data.events[1].causationId = data.events[0].causationId; }],
      ["wrong source version", (data) => { data.events[1].source.businessVersion = 1; }],
    ]) {
      const data = fixture();
      change(data);
      assert.notDeepEqual(validatePaymentsCloseoutContracts({ overrideFixture: data }), [], label);
    }
  });

  test("historical retry is bound to original actor and target", () => {
    for (const change of [
      (data) => { data.completedCommands[0].actorId = data.foreign.grants[4].actorId; },
      (data) => { data.completedCommands[0].target.businessVersion = 1; },
    ]) {
      const data = fixture();
      change(data);
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("PC-RE-IDENTICAL-RETRY-HISTORICAL") && error.includes("derived outcome")));
    }
    const wrongResult = fixture();
    wrongResult.scenarios.find((item) => item.id === "PC-RE-IDENTICAL-RETRY-HISTORICAL").expected.resultId = "29000000-0000-0000-0000-000000000099";
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: wrongResult }).some((error) => error.includes("retry must retain original result")));
    const revoked = fixture();
    revoked.scenarios.find((item) => item.id === "PC-RE-IDENTICAL-RETRY-HISTORICAL").facts.revokedGrantIds = [revoked.foreign.grants[2].id];
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: revoked }).some((error) => error.includes("PC-RE-IDENTICAL-RETRY-HISTORICAL") && error.includes("derived outcome")));
    const staleNew = fixture();
    const stale = staleNew.scenarios.find((item) => item.id === "PC-RE-STALE-NEW-COMMAND-DENIED");
    stale.input.target.businessVersion = 2;
    stale.input.businessVersion.businessVersion = 2;
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: staleNew }).some((error) => error.includes(stale.id) && error.includes("derived outcome")));
  });

  test("Owner, Contractor and Consultant companies remain distinct and current appointment is required", () => {
    const data = fixture();
    const [owner, contractor, consultant] = [data.foreign.contracts[0].ownerCompanyId, data.foreign.contracts[0].contractorCompanyId, data.foreign.executionAppointments[0].consultantCompanyId];
    assert.equal(new Set([owner, contractor, consultant]).size, 3);
    assert.deepEqual(validatePaymentsCloseoutContracts({ overrideFixture: data }), []);
    data.foreign.executionAppointments[0].consultantCompanyId = data.foreign.contracts[1].contractorCompanyId;
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("PC-RE-FIRST-COMMITTED") && error.includes("derived outcome")));
    const ambiguousAppointment = fixture();
    ambiguousAppointment.foreign.executionAppointments.push({ ...structuredClone(ambiguousAppointment.foreign.executionAppointments[0]), id: "41000000-0000-0000-0000-000000000002", consultantCompanyId: ambiguousAppointment.foreign.contracts[1].contractorCompanyId });
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: ambiguousAppointment }).some((error) => error.includes("PC-RE-FIRST-COMMITTED") && error.includes("derived outcome")));
    const contractorMismatch = fixture();
    contractorMismatch.foreign.grants[0].companyId = owner;
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: contractorMismatch }).some((error) => error.includes("PC-IPC-A-COMMITTED") && error.includes("derived outcome")));
    const wrongProjectOwner = fixture();
    wrongProjectOwner.foreign.projects[0].ownerCompanyId = wrongProjectOwner.foreign.projects[1].ownerCompanyId;
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: wrongProjectOwner }).some((error) => error.includes("PC-OWNER-INSTRUCTION-COMMITTED") && error.includes("derived outcome")));
    const inactiveUser = fixture();
    inactiveUser.foreign.users.find((user) => user.id === inactiveUser.foreign.grants[2].actorId).status = "Inactive";
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: inactiveUser }).some((error) => error.includes("PC-RE-FIRST-COMMITTED") && error.includes("derived outcome")));
  });

  test("submitted source, command business version and immutable evidence pin must agree", () => {
    for (const [id, change] of [
      ["PC-IPC-A-COMMITTED", (item) => { item.input.businessVersion.businessVersion = 1; }],
      ["PC-IPC-A-COMMITTED", (item) => { item.input.irVersion.businessVersion = 2; }],
      ["PC-IPC-A-COMMITTED", (item) => { item.input.evidenceRefs[0].checksumSha256 = "f".repeat(64); }],
      ["PC-QS-EXACT-COMMITTED", (item) => { item.facts.sources.submitted.locked = false; }],
      ["PC-PAYMENT-PARTIAL-COMMITTED", (item) => { item.input.evidenceRefs[0].fileVersionId = "24000000-0000-0000-0000-000000000005"; }],
    ]) {
      const data = fixture();
      change(data.scenarios.find((entry) => entry.id === id));
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(id) && error.includes("derived outcome")), id);
    }
  });

  test("Site decision, accepted quantity, work item, unit and linked evidence bind the claim", () => {
    const accepted = fixture().scenarios.find((item) => item.id === "PC-IPC-A-COMMITTED");
    const conditional = fixture().scenarios.find((item) => item.id === "PC-IPC-B-WARNING-COMMITTED");
    const dependent = fixture().scenarios.find((item) => item.id === "PC-IPC-DEPENDENT-A-COMMITTED");
    assert.equal(accepted.facts.sources.ir.acceptedQuantity.verifiedQuantity, 10);
    assert.equal(conditional.facts.sources.ir.acceptedQuantity.verifiedQuantity, 12);
    assert.equal(dependent.facts.sources.ir.acceptedQuantity.verifiedQuantity, 3);
    assert.equal(dependent.input.workItemRef, "boq-item-dependent-released");
    assert.equal(accepted.facts.sources.ir.acceptedQuantity.unit, "m3");
    assert.deepEqual(accepted.input.evidenceRefs.map((ref) => ref.owningBusinessVersion.recordType), ["shop-drawing", "inspection-evidence"]);
    assert.notEqual(accepted.input.evidenceRefs[0].scope.companyId, accepted.input.evidenceRefs[1].scope.companyId);
    assert.deepEqual(conditional.expected.gradeConditions, conditional.facts.sources.ir.gradeDecision.conditions);
    for (const [label, change] of [
      ["operative decision selector", (item) => { item.input.operativeDecisionRef.businessVersion = 2; }],
      ["accepted quantity selector", (item) => { item.input.acceptedQuantityRef.businessVersion = 2; }],
      ["Site result decision", (item) => { item.facts.sources.ir.result.operativeDecisionRef.businessVersion = 2; }],
      ["Site result quantity", (item) => { item.facts.sources.ir.result.acceptedQuantityRef.businessVersion = 2; }],
      ["reciprocal decision link", (item) => { item.facts.sources.ir.acceptedQuantity.decisionRef.businessVersion = 2; }],
      ["reciprocal IR link", (item) => { item.facts.sources.ir.gradeDecision.irRef.businessVersion = 2; }],
      ["IR contract scope", (item) => { item.facts.sources.ir.scope.contractId = "22000000-0000-0000-0000-000000000002"; }],
      ["IR drawing version", (item) => { item.facts.sources.ir.drawingRef.businessVersion = 3; }],
      ["work item", (item) => { item.input.workItemRef = "boq-item-other"; }],
      ["unit", (item) => { item.input.unit = "m2"; }],
      ["source evidence", (item) => { item.facts.sources.ir.gradeDecision.evidenceRefs[1].checksumSha256 = "f".repeat(64); }],
      ["inspection evidence IR", (item) => { item.facts.sources.ir.inspectionEvidence[0].irRef.businessVersion = 2; }],
      ["consumption source selector", (item) => { item.facts.sources.consumption.acceptedQuantityRef.businessVersion = 2; }],
      ["missing consumption state", (item) => { delete item.facts.sources.consumption; }],
    ]) {
      const data = fixture();
      change(data.scenarios.find((item) => item.id === "PC-IPC-A-COMMITTED"));
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes("PC-IPC-A-COMMITTED") && error.includes("derived outcome")), label);
    }
    const wrongInspectorCompany = fixture();
    wrongInspectorCompany.foreign.executionAppointments[0].consultantCompanyId = wrongInspectorCompany.foreign.contracts[1].contractorCompanyId;
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: wrongInspectorCompany }).some((error) => error.includes("PC-IPC-A-COMMITTED") && error.includes("derived outcome")));
    for (const [label, change] of [
      ["missing condition", (item) => { item.facts.sources.ir.gradeDecision.conditions = []; }],
      ["additional condition lost", (item) => { item.facts.sources.ir.gradeDecision.conditions.push({ description: "Second repair remains open", responsibleCompanyId: "30000000-0000-0000-0000-000000000001", status: "open" }); }],
      ["result warning changed", (item) => { item.facts.sources.ir.result.warnings = []; }],
      ["changed responsible company", (item) => { item.expected.gradeConditions[0].responsibleCompanyId = "30000000-0000-0000-0000-000000000002"; }],
      ["changed condition status", (item) => { item.expected.gradeConditions[0].status = "closed"; }],
    ]) {
      const data = fixture();
      change(data.scenarios.find((item) => item.id === "PC-IPC-B-WARNING-COMMITTED"));
      const errors = validatePaymentsCloseoutContracts({ overrideFixture: data });
      assert.ok(label === "changed condition status" ? errors.length > 0 : errors.some((error) => error.includes("PC-IPC-B-WARNING-COMMITTED")), label);
    }
  });

  test("combined grants never allow a signer to approve their own source decision", () => {
    const data = fixture();
    const owner = data.scenarios.find((item) => item.id === "PC-OWNER-INSTRUCTION-COMMITTED");
    owner.facts.sources.reDecision.actorId = owner.input.actorId;
    data.foreign.executionAppointments[0].consultantCompanyId = data.foreign.projects[0].ownerCompanyId;
    data.foreign.grants.push({ ...structuredClone(data.foreign.grants[2]), id: "11000000-0000-0000-0000-000000000099", actorId: owner.input.actorId, companyId: data.foreign.projects[0].ownerCompanyId });
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(owner.id) && error.includes("derived outcome")));
  });

  test("Owner Finance approval needs a named current capability", () => {
    const data = fixture();
    const scenario = data.scenarios.find((item) => item.id === "PC-OWNER-FINANCE-INSTRUCTION-COMMITTED");
    assert.deepEqual(validatePaymentsCloseoutContracts({ overrideFixture: data }), []);
    data.foreign.grants.find((grant) => grant.actorId === scenario.input.actorId).capabilities = [];
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(scenario.id) && error.includes("derived outcome")));
  });

  test("positive verified transfer, penalty exclusion and final signatures derive from source records", () => {
    for (const [id, change] of [
      ["PC-PAYMENT-PARTIAL-COMMITTED", (item) => { item.facts.sources.transfer.amount = 0; }],
      ["PC-PAYMENT-PENDING-DISPUTED-COMMITTED", (item) => { item.facts.sources.penalties[1].status = "Reserved"; item.facts.sources.penalties[1].reservedIpcRef = structuredClone(item.input.target); }],
      ["PC-PAYMENT-FULL-COMMITTED", (item) => { item.expected.penaltyStates["33000000-0000-0000-0000-000000000001"] = "Reserved"; }],
      ["PC-FINAL-AGREED-NOT-COMPLETE", (item) => { item.facts.sources.finalAccount.signatures[1].ref.businessVersion = 2; }],
      ["PC-FINAL-AGREED-NOT-COMPLETE", (item) => { item.facts.sources.finalAccount.signatures[1].role = "ContractorSiteManager"; }],
      ["PC-PAYMENT-NONPOSITIVE-DENIED", (item) => {
        item.facts.sources.transfer.amount = 1;
        item.facts.sources.transfer.amountMinor = 100;
        item.input.amountMinor = 100;
      }],
      ["PC-FINAL-BALANCE-DUE-COMPLETE-DENIED", (item) => { item.facts.sources.finalAccount.amountDue = 0; item.facts.sources.finalAccount.verifiedSettlement = true; }],
      ["PC-RECEIPT-SEPARATE-COMMITTED", (item) => { item.facts.sources.receipt.alreadyConfirmed = true; }],
      ["PC-RECEIPT-SEPARATE-COMMITTED", (item) => { item.input.paymentEventId = "26000000-0000-0000-0000-000000000099"; }],
      ["PC-ADVANCE-CAPPED-COMMITTED", (item) => { item.expected.advanceRecovery = 11; }],
      ["PC-ADVANCE-FULLY-RECOVERED-COMMITTED", (item) => { item.expected.advanceRecovery = 1; }],
      ["PC-RETENTION-FIRST-BEFORE-DLP-COMMITTED", (item) => { item.facts.sources.completion.ceoCountersignedRef.businessVersion = 2; }],
      ["PC-RETENTION-FIRST-BEFORE-DLP-COMMITTED", (item) => { item.facts.sources.completion.ceoSignerId = "10000000-0000-0000-0000-000000000007"; }],
      ["PC-RETENTION-FINAL-AFTER-DLP-COMMITTED", (item) => { item.facts.sources.completion.dlpEndsAt = "2026-11-23T12:00:00+03:00"; }],
      ["PC-FINAL-DLP-OPEN-DENIED", (item) => { item.facts.sources.completion.dlpEndsAt = "2026-10-23T12:00:00+03:00"; }],
      ["PC-FINAL-OPEN-DEFECT-DENIED", (item) => { item.facts.sources.completion.requiredDefectsOpen = false; }],
    ]) {
      const data = fixture();
      change(data.scenarios.find((entry) => entry.id === id));
      assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: data }).some((error) => error.includes(id)), id);
    }
    const wrongDirectorScope = fixture();
    wrongDirectorScope.foreign.grants[5].scope.contractId = wrongDirectorScope.foreign.contracts[1].id;
    assert.ok(validatePaymentsCloseoutContracts({ overrideFixture: wrongDirectorScope }).some((error) => error.includes("PC-FINAL-AGREED-NOT-COMPLETE") && error.includes("derived outcome")));
  });

  test("public API projects FileVersion IDs without storage pins or fixture assertions", () => {
    const document = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    const queues = document.split("    IpcQuantityDisputeActorQueueEnvelope:")[1].split("    PaymentEvidenceUploadResult:")[0];
    for (const internalField of ["objectVersionId", "checksumSha256", "evidenceRefs:", "contractorEvidenceRefs:", "qsEvidenceRefs:"]) assert.ok(!queues.includes(internalField), internalField);
    for (const publicField of ["contractorEvidenceFileVersionIds:", "qsEvidenceFileVersionIds:", "evidenceFileVersionIds:"]) assert.ok(queues.includes(publicField), publicField);
    assert.ok(queues.includes("additionalProperties: false"));
  });

  test("Contractor IPC claim creation is closed, source-only, idempotency-keyed, and has no monetary fields", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    assert.match(spec, /\/api\/v1\/contracts\/\{contractId\}\/payment-ipc-claims:/);
    assert.match(spec, /\/api\/v1\/contracts\/\{contractId\}\/payment-ipc-claim-options:/);
    assert.match(spec, /IpcClaimOptionsEnvelope/);
    assert.match(spec, /workItemRef: \{ type: string, format: uuid/);
    assert.match(spec, /IpcClaimCreationEnvelope/);
    assert.match(spec, /IdempotencyKey/);
    assert.match(spec, /siteGradeConditions/);
    assert.match(spec, /evidenceFileVersionIds/);
    const claimPath = spec.split("/api/v1/contracts/{contractId}/payment-ipc-claims:")[1].split("  /api/v1/ipc-versions/")[0];
    assert.doesNotMatch(claimPath, /(?:^|\s)(?:amount|paymentStatus|approvedPayable):/i);
  });

  test("QS quantity certification is an exact-version, decimal-string, non-monetary command", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    assert.match(spec, /\/api\/v1\/contracts\/\{contractId\}\/payment-ipc-claims\/\{claimId\}\/commands:qs-certify:/);
    assert.match(spec, /IpcClaimQsCertificationEnvelope/);
    assert.match(spec, /expectedBusinessVersion/);
    assert.match(spec, /expectedConcurrencyVersion/);
    assert.match(spec, /qsQuantity: \{ \$ref: '#\/components\/schemas\/DecimalQuantity'/);
    assert.match(spec, /reductionReason/);
    const qsPath = spec.split("/api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/commands:qs-certify:")[1].split("  /api/v1/contracts/{contractId}/payment-ipc-claim-options:")[0];
    assert.doesNotMatch(qsPath, /(?:^|\s)(?:amount|paymentStatus|approvedPayable):/i);
  });

  test("QS and RE queues carry one closed open Grade B condition snapshot per line", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    assert.match(spec, /payment-ipc-claims\/qs-queue:/);
    assert.match(spec, /payment-ipc-claims\/re-queue:/);
    const lineSchema = spec.split("    PendingReIpcClaimLine:")[1].split("    PendingOwnerIpcClaimQueueEnvelope:")[0];
    assert.match(lineSchema, /required: \[claimLineId, workItemId, acceptedQuantityRef, acceptedQuantity, unit, submittedQuantity, conditions, qsEvidenceFileVersionIds, qsLineDecision\]/);
    assert.match(lineSchema, /acceptedQuantityRef: \{ \$ref: '#\/components\/schemas\/AcceptedQuantitySelector' \}/);
    assert.match(lineSchema, /acceptedQuantity: \{ \$ref: '#\/components\/schemas\/DecimalQuantity' \}/);
    assert.match(lineSchema, /conditions: \{ type: array, maxItems: 1, items: \{ \$ref: '#\/components\/schemas\/SiteGradeCondition' \} \}/);
    assert.match(lineSchema, /additionalProperties: false/);
    assert.doesNotMatch(lineSchema, /storageLocator|objectVersionId|checksumSha256/);
  });

  test("RE certification starts one immutable IPC clock origin without calculating money or a due date", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    assert.match(spec, /payment-ipc-claims\/re-queue:/);
    assert.match(spec, /payment-ipc-claims\/\{claimId\}\/commands:re-certify:/);
    assert.match(spec, /IpcClaimReCertificationEnvelope/);
    assert.match(spec, /clockStartedAt/);
    const rePath = spec.split("/api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/commands:re-certify:")[1].split("  /api/v1/contracts/{contractId}/payment-ipc-claim-options:")[0];
    assert.doesNotMatch(rePath, /(?:^|\s)(?:amount|dueAt|paymentStatus|approvedPayable):/i);
  });

  test("Owner instruction uses the published IPC-version command envelope and remains unpaid when contract payment sources are unset", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    assert.match(spec, /\/api\/v1\/ipc-versions\/\{ipcVersionId\}\/commands\/owner-approve:/);
    assert.match(spec, /OwnerApprovalEnvelope/);
    assert.match(spec, /IpcOwnerInstructionResultEnvelope/);
    const ownerPath = spec.split("/api/v1/ipc-versions/{ipcVersionId}/commands/owner-approve:")[1].split("  /api/v1/ipc-versions/{ipcVersionId}/commands/record-verified-payment:")[0];
    assert.match(ownerPath, /'202':/);
    assert.match(ownerPath, /IpcOwnerInstructionResultEnvelope/);
    assert.doesNotMatch(ownerPath, /(?:^|\s)(?:amount|deduction|dueAt|transferId|penalty):/i);
    const ownerResult = spec.split("    IpcOwnerInstructionResult:")[1].split("    IpcClaimOptionsEnvelope:")[0];
    assert.match(ownerResult, /status: \{ const: OwnerApproved \}/);
    assert.match(ownerResult, /paymentStatus: \{ const: Unpaid \}/);
    assert.match(ownerResult, /paymentAvailability:/);
    assert.match(ownerResult, /missingSource:/);
  });

  test("Owner instruction history is scoped, versioned, status-only, and unavailable for execution", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    const historyPath = spec.split("/api/v1/contracts/{contractId}/payment-ipc-status-history:")[1].split("  /api/v1/contracts/{contractId}/payment-ipc-claims:")[0];
    assert.match(historyPath, /IpcPaymentStatusHistoryEnvelope/);
    assert.match(historyPath, /status is derived only from an exact Owner-approved payable and manually verified installments/i);
    assert.match(historyPath, /response exposes no amount, currency, transfer reference, evidence bytes, due date, or bank data/i);
    assert.match(historyPath, /creates no payment event, formula, due date, transfer, provider call, bank verification, or payment transition/i);
    const historyItem = spec.split("    IpcPaymentStatusHistoryItem:")[1].split("    BusinessVersion:")[0];
    assert.match(historyItem, /instructionRef/);
    assert.match(historyItem, /ipcVersionRef/);
    assert.match(historyItem, /qsDecisionRef/);
    assert.match(historyItem, /reCertificationRef/);
    assert.match(historyItem, /status: \{ const: OwnerApproved \}/);
    assert.match(historyItem, /paymentStatus: \{ enum: \[Unpaid, PartiallyPaid, Paid, Unavailable\] \}/);
    assert.match(historyItem, /status: \{ const: Unavailable \}/);
    assert.match(historyItem, /status: \{ const: Available \}/);
    assert.match(historyItem, /paymentStatus: \{ enum: \[PartiallyPaid, Paid\] \}[\s\S]*status: \{ const: Available \}/);
    assert.match(historyItem, /paymentStatus: \{ const: Unavailable \}[\s\S]*status: \{ const: Unavailable \}/);
    assert.match(historyItem, /businessVersion/);
    assert.doesNotMatch(historyItem, /approvedPayable|verifiedPaid|balanceDue|dueClockOrigin|transferId/i);
  });

  test("Owner instruction queue is exact-version, participant-separated, and contains no payment fields", () => {
    const phase = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    const aggregate = readFileSync(new URL("../openapi/v1.yaml", import.meta.url), "utf8");
    const inventory = JSON.parse(readFileSync(new URL("../fixtures/api-route-inventory.fixture.json", import.meta.url), "utf8"));
    const path = phase.split("/api/v1/contracts/{contractId}/payment-ipc-claims/owner-queue:")[1]
      .split("  /api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/commands:re-certify:")[0];
    assert.match(path, /payments\.ipc\.owner-approve/);
    assert.match(path, /excluding claims where the current Owner acted as submitter, QS, or RE/);
    assert.match(path, /no monetary values, payment terms, bank evidence, or transfer controls/);
    assert.match(path, /PendingOwnerIpcClaimQueueEnvelope/);
    const item = phase.split("    PendingOwnerIpcClaim:")[1].split("    IpcClaimReCertificationEnvelope:")[0];
    assert.match(item, /qsCertifiedAt/);
    assert.match(item, /reCertifiedAt/);
    assert.match(aggregate, /payment-ipc-claims\/owner-queue/);
    assert.ok(inventory.routes.some((route) => route.method === "GET" && route.uri === "api/v1/contracts/{contractId}/payment-ipc-claims/owner-queue" && route.name === "payments.ipc-claims.owner-queue"));
    assert.doesNotMatch(item, /amount|bank|transfer|storageLocator/i);
  });

  test("QS decision history retains exact historical versions and exposes no payment execution fields", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    const historyPath = spec.split("/api/v1/contracts/{contractId}/payment-ipc-claims/qs-history:")[1].split("  /api/v1/contracts/{contractId}/payment-ipc-claims/re-queue:")[0];
    assert.match(historyPath, /contract\.read/);
    assert.match(historyPath, /Older rows remain visible when the Contract advances/);
    assert.match(historyPath, /IpcQsDecisionHistoryEnvelope/);
    assert.match(historyPath, /name: page/);
    assert.match(historyPath, /decidedAt-descending and decisionId-ascending/);
    const historyItem = spec.split("    IpcQsDecisionHistoryItem:")[1].split("    IpcQsDecisionHistoryLine:")[0];
    assert.match(historyItem, /decisionRef/);
    assert.match(historyItem, /claimRef/);
    assert.match(historyItem, /claimBusinessVersion/);
    assert.match(historyItem, /contractRef/);
    assert.match(historyItem, /recordedAt/);
    assert.match(historyItem, /reductionReason/);
    assert.doesNotMatch(historyItem, /actor|storageLocator|paymentAmount|rate|dueAt|bank|provider/i);
    const historyEnvelope = spec.split("    IpcQsDecisionHistoryEnvelope:")[1].split("    IpcQsDecisionHistoryItem:")[0];
    assert.match(historyEnvelope, /pageSize: \{ const: 100 \}/);
    assert.match(historyEnvelope, /hasNext: \{ type: boolean \}/);
    assert.match(historyEnvelope, /hasPrevious: \{ type: boolean \}/);
  });

  test("every public IPC quantity command uses canonical decimal strings", () => {
    const spec = readFileSync(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url), "utf8");
    assert.match(spec, /claimedQuantity: \{ \$ref: '#\/components\/schemas\/DecimalQuantity' \}/);
    assert.match(spec, /qsQuantity: \{ \$ref: '#\/components\/schemas\/DecimalQuantity' \}/);
    assert.match(spec, /claimedQuantity: '1\.000000000'/);
    assert.match(spec, /qsQuantity: '8\.000000000'/);
  });

  test("each modeled mandatory payment action has one closed public command and route", () => {
    const outputDir = mkdtempSync(join(tmpdir(), "pl01-openapi-parity-"));
    try {
      const specPath = fileURLToPath(new URL("../openapi/phases/payments-closeout.yaml", import.meta.url));
      const cliPath = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
      const bundlePath = join(outputDir, "payments-closeout.json");
      execFileSync(process.execPath, [cliPath, "bundle", specPath, "--ext", "json", "--output", bundlePath], { stdio: "pipe" });
      const document = JSON.parse(readFileSync(bundlePath, "utf8"));
      const ajv = new Ajv2020({ strict: false, allErrors: true });
      addFormats(ajv);
      ajv.addSchema({ $id: "urn:pl01:public-api", components: document.components });
      const cases = [
        ["PC-IPC-A-COMMITTED", "ipc.submit", "submit", "IpcSubmissionEnvelope", "IpcSubmissionCommand"],
        ["PC-QS-REDUCED-WITH-REASON-COMMITTED", "ipc.qs-certify", "qs-certify", "QsCertificationEnvelope", "QsReductionCommand"],
        ["PC-RE-FIRST-COMMITTED", "ipc.re-certify", "re-certify", "ReCertificationEnvelope", "ReCertificationCommand"],
        ["PC-OWNER-INSTRUCTION-COMMITTED", "ipc.owner-approve", "owner-approve", "OwnerApprovalEnvelope", "OwnerApprovalCommand"],
        ["PC-PAYMENT-PARTIAL-COMMITTED", "ipc.payment-record", "record-verified-payment", "VerifiedPaymentEnvelope", "VerifiedInstallmentCommand"],
        ["PC-RECEIPT-SEPARATE-COMMITTED", "ipc.receipt-confirm", "confirm-receipt", "ReceiptConfirmationEnvelope", "ReceiptConfirmationCommand"],
        ["PC-FINAL-AGREED-NOT-COMPLETE", "final-account.agree", "agree", "FinalAgreementEnvelope", "FinalAgreementCommand"],
      ];
      const allPaths = Object.keys(document.paths);
      assert.equal(allPaths.filter((path) => path.includes("/commands/")).length, cases.length);
      for (const [scenarioId, action, suffix, envelope, example] of cases) {
        const scenario = fixture().scenarios.find((item) => item.id === scenarioId);
        const input = scenario.input;
        const path = allPaths.find((item) => item.endsWith(`/commands/${suffix}`));
        assert.ok(path, `${action} route`);
        const operation = document.paths[path].post;
        assert.equal(operation.requestBody.content["application/json"].schema.$ref, `#/components/schemas/${envelope}`);
        const validate = ajv.compile({ $ref: `urn:pl01:public-api#/components/schemas/${envelope}` });
        const command = {
          commandId: input.commandId,
          commandType: action,
          target: input.target,
          businessVersion: input.businessVersion,
          expectedConcurrencyVersion: input.expectedConcurrencyVersion,
          evidenceFileVersionIds: input.evidenceRefs.map((ref) => ref.fileVersionId),
          retryKey: input.retryKey,
        };
        if (input.irVersion) command.irVersion = input.irVersion;
        if (input.operativeDecisionRef) command.operativeDecisionRef = input.operativeDecisionRef;
        if (input.acceptedQuantityRef) command.acceptedQuantityRef = input.acceptedQuantityRef;
        if (input.workItemRef) command.workItemRef = input.workItemRef;
        if (input.unit) command.unit = input.unit;
        if (input.claimedQuantity !== undefined) command.claimedQuantity = input.claimedQuantity.toFixed(9);
        if (input.qsQuantity !== undefined) command.qsQuantity = input.qsQuantity.toFixed(9);
        if (input.reductionReason !== undefined) command.reductionReason = input.reductionReason;
        if (input.transferId) command.verifiedTransferId = input.transferId;
        if (input.paymentEventId) command.verifiedPaymentEventId = input.paymentEventId;
        if (action === "ipc.payment-record") {
          command.transferReference = input.transferReference;
          command.amountMinor = input.amountMinor;
          command.currency = input.currency;
          command.transferredAt = input.transferredAt;
        }
        if (action === "ipc.owner-approve") {
          command.approvedPayableMinor = input.approvedPayableMinor;
          command.approvedPayableCurrency = input.approvedPayableCurrency;
          command.approvedPayableEvidenceFileVersionId = input.approvedPayableEvidenceFileVersionId;
        }
        assert.equal(validate({ command }), true, `${action}: ${JSON.stringify(validate.errors)}`);
        assert.deepEqual(document.components.examples[example].value, { command }, `${action} example matches normalized fixture projection`);
        const otherAction = action === "ipc.submit" ? "ipc.qs-certify" : "ipc.submit";
        assert.equal(validate({ command: { ...command, commandType: otherAction } }), false, `${action} rejects another action`);
        assert.equal(validate({ command: { ...command, actorId: input.actorId } }), false, `${action} rejects caller actor`);
        assert.equal(validate({ command: { ...command, inputFingerprint: input.fingerprint } }), false, `${action} rejects caller fingerprint`);
        assert.equal(validate({ command: { ...command, sourceStatus: "Paid" } }), false, `${action} rejects caller state`);
        assert.equal(validate({ command: { ...command, evidenceRefs: input.evidenceRefs } }), false, `${action} rejects full internal pins`);
        assert.equal(validate({ command: { ...command, verifiedTransferId: "32000000-0000-0000-0000-000000000001", verifiedPaymentEventId: "26000000-0000-0000-0000-000000000002" } }), false, `${action} rejects unrelated action fields`);
        if (action === "ipc.submit") {
          assert.equal(validate({ command: { ...command, acceptedQuantityRef: undefined } }), false, "submission requires accepted quantity selector");
          assert.equal(validate({ command: { ...command, operativeDecisionRef: undefined } }), false, "submission requires decision selector");
          assert.equal(validate({ command: { ...command, evidenceFileVersionIds: command.evidenceFileVersionIds.slice(0, 1) } }), false, "submission requires linked drawing and inspection evidence");
        }
      }
      const validateSubmissionResult = ajv.compile({ $ref: "urn:pl01:public-api#/components/schemas/IpcSubmissionResultEnvelope" });
      const conditional = document.components.examples.ConditionalSubmissionResult.value;
      const gradeB = fixture().scenarios.find((item) => item.id === "PC-IPC-B-WARNING-COMMITTED");
      assert.equal(validateSubmissionResult(conditional), true, JSON.stringify(validateSubmissionResult.errors));
      assert.deepEqual(conditional.data.siteGradeConditions, gradeB.expected.gradeConditions);
      assert.deepEqual(conditional.data.siteWarnings, gradeB.expected.warnings);
      assert.equal(validateSubmissionResult({ data: { ...conditional.data, siteGradeConditions: undefined } }), false, "submission result cannot drop Grade B conditions");
      const validateRead = ajv.compile({ $ref: "urn:pl01:public-api#/components/schemas/PaymentPositionEnvelope" });
      assert.equal(validateRead(document.components.examples.PartialPosition.value), true, JSON.stringify(validateRead.errors));
      assert.equal(validateRead({ data: { ...document.components.examples.PartialPosition.value.data, siteGradeConditions: undefined } }), false, "IPC read cannot omit Grade B conditions");
    } finally {
      rmSync(outputDir, { recursive: true, force: true });
    }
  });

  test("internal normalized commands are closed and phase actions bind target type", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    addFormats(ajv);
    const schemaUrl = new URL("../schemas/", import.meta.url);
    for (const name of readdirSync(schemaUrl).filter((item) => item.endsWith(".json"))) ajv.addSchema(JSON.parse(readFileSync(new URL(name, schemaUrl), "utf8")));
    const validate = ajv.getSchema("https://blueprint-authority.local/contracts/payments-closeout/v1#/$defs/PaymentCloseoutCommand");
    const input = fixture().scenarios.find((item) => item.id === "PC-IPC-A-COMMITTED").input;
    const command = { commandId: input.commandId, commandType: input.commandType, target: input.target, businessVersion: input.businessVersion, expectedConcurrencyVersion: input.expectedConcurrencyVersion, evidenceRefs: input.evidenceRefs, retryKey: input.retryKey, inputFingerprint: input.fingerprint };
    assert.equal(validate(command), true);
    assert.equal(validate({ ...command, actorId: input.actorId }), false);
    assert.equal(validate({ ...command, approval: "OwnerApproved" }), false);
    assert.equal(validate({ ...command, commandType: "final-account.agree" }), false);
    assert.equal(validate({ ...command, commandType: "ipc.payment-record", evidenceRefs: [] }), false);
    const validateEvent = ajv.getSchema("https://blueprint-authority.local/contracts/payments-closeout/v1#/$defs/PaymentsCloseoutEvent");
    const event = fixture().events[0];
    assert.equal(validateEvent(event), true);
    const notification = { ...structuredClone(event), eventType: "workflow.notification.requested", payload: { kind: "workflow-notification", requiredAction: "payment.follow-up", sourceRecord: structuredClone(event.source) } };
    assert.equal(validateEvent(notification), true);
    assert.equal(validateEvent({ ...notification, payload: { ...notification.payload, sealedFinancials: {} } }), false);
    assert.equal(validateEvent({ ...notification, eventType: "workflow.transition.committed" }), false);
  });
}
