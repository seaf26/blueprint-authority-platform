import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractsRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractsRoot, "schemas");
const fixturePath = join(contractsRoot, "fixtures", "payments-closeout.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/payments-closeout-fixture/v1";
const phaseSchemaId = "https://blueprint-authority.local/contracts/payments-closeout/v1";

function json(path) { return JSON.parse(readFileSync(path, "utf8")); }

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((entry) => entry.endsWith(".json")).sort()) ajv.addSchema(json(join(schemaDirectory, name)));
  return ajv;
}

function sameScope(left, right) {
  return left.projectId === right.projectId && left.companyId === right.companyId && left.contractId === right.contractId;
}

function sameEvidence(left, right) {
  return left.fileVersionId === right.fileVersionId && left.fileId === right.fileId && left.objectVersionId === right.objectVersionId &&
    left.checksumSha256 === right.checksumSha256 && sameScope(left.scope, right.scope) &&
    left.owningBusinessVersion.recordType === right.owningBusinessVersion.recordType &&
    left.owningBusinessVersion.recordId === right.owningBusinessVersion.recordId &&
    left.owningBusinessVersion.businessVersion === right.owningBusinessVersion.businessVersion;
}

function roleFor(fixture, actorId) { return fixture.foreign.grants.find((grant) => grant.actorId === actorId); }

function deriveOutcome(fixture, scenario) {
  const facts = scenario.facts;
  const grant = roleFor(fixture, scenario.input.actorId);
  if (!grant || !grant.active || !facts.grantActive || !facts.scopeMatches || facts.separationConflict) return "denied";
  const completed = fixture.completedCommands.find((item) => item.retryKey === scenario.input.retryKey);
  if (completed) return completed.fingerprint === scenario.input.fingerprint && completed.commandType === scenario.input.commandType ? "historical-result" : "conflict";
  const ipc = fixture.foreign.ipc;
  switch (scenario.input.commandType) {
    case "ipc.submit":
      return grant.role === "ContractorDocumentController" && ["A", "B"].includes(facts.irGrade) && facts.contractId === ipc.contractId && facts.claimedQuantity > 0 && facts.claimedQuantity <= facts.availableQuantity &&
        (!facts.voIncluded || (facts.voReApproved && facts.voOwnerApproved && facts.voIrSupported)) &&
        (facts.requestedAdvanceRecovery === undefined || facts.requestedAdvanceRecovery <= facts.advanceRemaining) ? "committed" : "denied";
    case "ipc.qs-certify":
      return grant.role === "ExecutionConsultantQs" && facts.qsQuantity <= facts.submittedQuantity ? "committed" : "denied";
    case "ipc.re-certify":
      return grant.role === "ResidentEngineer" && facts.qsCertified && facts.qsVersion === ipc.version ? "committed" : "denied";
    case "ipc.owner-approve":
      return grant.role === "OwnerCeo" && facts.reCertified && facts.reVersion === ipc.version ? "committed" : "denied";
    case "ipc.payment-record":
      return grant.role === "OwnerFinance" && facts.ownerApproved && facts.transferVerified && facts.transferReferenceUnique && facts.transferIpcMatches && facts.transferAmount > 0 && facts.priorVerified + facts.transferAmount <= ipc.approvedPayable ? "committed" : "denied";
    case "retention.release":
      return grant.role === "OwnerFinance" && facts.completionCountersigned && facts.dlpEnded && !facts.requiredDefectsOpen && !facts.retentionAlreadyReleased ? "committed" : "denied";
    case "final-account.agree":
      return grant.role === "OwnerCeo" && facts.completionCountersigned && facts.dlpEnded && !facts.requiredDefectsOpen && facts.ceoSigned && facts.directorSigned && facts.sameFinalVersion ? "committed" : "denied";
    case "final-account.complete":
      return grant.role === "OwnerCeo" && facts.ceoSigned && facts.directorSigned && facts.sameFinalVersion && facts.finalAmountDue === 0 ? "committed" : "denied";
    case "penalty.reserve":
      return grant.role === "OwnerCeo" && facts.penaltyLiableParty === "Contractor" && facts.penaltyApproved && !facts.penaltyDisputed && !facts.penaltyReserved && !facts.penaltyApplied ? "committed" : "denied";
    default: return "denied";
  }
}

function derivedPaymentStatus(fixture, scenario, outcome) {
  if (scenario.input.commandType !== "ipc.payment-record" || outcome !== "committed") return undefined;
  const total = scenario.facts.priorVerified + scenario.facts.transferAmount;
  return total === fixture.foreign.ipc.approvedPayable ? "Paid" : total > 0 ? "PartiallyPaid" : "Unpaid";
}

function derivedPenaltyState(scenario, outcome) {
  if (scenario.input.commandType !== "penalty.reserve") return undefined;
  if (scenario.facts.penaltyLiableParty !== "Contractor" || !scenario.facts.penaltyApproved || scenario.facts.penaltyDisputed) return "Excluded";
  return outcome === "committed" ? "Reserved" : scenario.facts.penaltyApplied ? "Applied" : "Excluded";
}

function checkEvent(fixture, event, index) {
  const errors = [];
  const ipc = fixture.foreign.ipc;
  const expectedScope = { projectId: fixture.foreign.contracts[0].projectId, companyId: fixture.foreign.contracts[0].companyId, contractId: ipc.contractId };
  if (event.producer.name !== "payments-closeout" || event.producer.version !== "1.0.0") errors.push(`events/${index}: foreign producer`);
  if (event.source.recordType !== "ipc-version" || event.source.recordId !== ipc.id || event.source.businessVersion !== ipc.version) errors.push(`events/${index}: source record type or exact version is invalid`);
  if (!sameScope(event.scope, expectedScope)) errors.push(`events/${index}: source scope is invalid`);
  if (event.payload.kind !== "workflow-transition" || !["ipc.re-certify", "ipc.payment-record"].includes(event.payload.transition)) errors.push(`events/${index}: transition is outside phase contract`);
  if (event.payload.result.recordType !== event.source.recordType || event.payload.result.recordId !== event.source.recordId || event.payload.result.businessVersion !== event.source.businessVersion) errors.push(`events/${index}: result differs from source`);
  for (const evidence of event.payload.evidenceRefs) if (!fixture.evidence.some((known) => sameEvidence(known, evidence))) errors.push(`events/${index}: evidence is not immutable supplied evidence`);
  return errors;
}

function checkFixture(fixture) {
  const errors = [];
  const eventIds = new Set();
  for (const [index, event] of fixture.events.entries()) {
    if (eventIds.has(event.eventId)) errors.push(`events/${index}: duplicate event id`);
    eventIds.add(event.eventId);
    errors.push(...checkEvent(fixture, event, index));
  }
  const requiredCriteria = ["BA-F01 AC1-4", "BA-F07 AC1-4", "BA-F09 AC1-5", "BA-F14 AC1-5", "BA-F16 AC1-4", "BA-PEN08 AC1-4"];
  for (const criterion of requiredCriteria) if (!fixture.provenance.sourceCriteria.includes(criterion)) errors.push(`provenance/sourceCriteria: missing ${criterion}`);
  for (const decision of ["DEC-05", "DEC-08", "DEC-10", "DEC-11", "DEC-15", "DEC-21"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance/decisions: missing ${decision}`);
  for (const scenario of fixture.scenarios) {
    const outcome = deriveOutcome(fixture, scenario);
    if (scenario.expected.outcome !== outcome) errors.push(`${scenario.id}: derived outcome is ${outcome}`);
    const eventIdsExpected = scenario.expected.eventIds;
    if (["denied", "conflict"].includes(outcome) && eventIdsExpected.length) errors.push(`${scenario.id}: denied/conflicting command cannot emit an event`);
    for (const eventId of eventIdsExpected) if (!eventIds.has(eventId)) errors.push(`${scenario.id}: expected event is unknown`);
    if (outcome === "historical-result") {
      const completed = fixture.completedCommands.find((item) => item.retryKey === scenario.input.retryKey);
      if (!completed || eventIdsExpected.length !== 1 || eventIdsExpected[0] !== completed.eventId) errors.push(`${scenario.id}: retry must retain original event identity`);
      if (scenario.expected.dueClockOrigin !== completed?.dueClockOrigin) errors.push(`${scenario.id}: due-clock origin must remain original certification`);
    }
    const paymentStatus = derivedPaymentStatus(fixture, scenario, outcome);
    if (paymentStatus && scenario.expected.paymentStatus !== paymentStatus) errors.push(`${scenario.id}: derived payment status is ${paymentStatus}`);
    const penaltyState = derivedPenaltyState(scenario, outcome);
    if (penaltyState && scenario.expected.penaltyState !== penaltyState) errors.push(`${scenario.id}: derived penalty state is ${penaltyState}`);
    if (scenario.input.commandType === "final-account.agree" && outcome === "committed") {
      const status = scenario.facts.finalAmountDue > 0 ? "Agreed" : "Complete";
      if (scenario.expected.status !== status) errors.push(`${scenario.id}: derived final-account status is ${status}`);
    }
    if (outcome === "denied" && !scenario.expected.forbiddenEffects.length) errors.push(`${scenario.id}: denied outcome must assert forbidden effects`);
  }
  return errors;
}

export function validatePaymentsCloseoutContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...json(fixturePath), ...overrideFixture };
  try {
    const ajv = createValidator();
    if (!ajv.getSchema(phaseSchemaId)) return [`Missing schema ${phaseSchemaId}`];
    const validate = ajv.getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `payments-closeout fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
  return checkFixture(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validatePaymentsCloseoutContracts();
  if (errors.length) { console.error(`Payments/closeout contract validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Payments/closeout contract validation passed: synthetic facts and phase contracts are coherent.");
}
