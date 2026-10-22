import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractsRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractsRoot, "schemas");
const fixturePath = join(contractsRoot, "fixtures", "site.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/site-fixture/v1";

function readJson(path) { return JSON.parse(readFileSync(path, "utf8")); }
function sameRef(left, right) { return left?.recordType === right?.recordType && left?.recordId === right?.recordId && left?.businessVersion === right?.businessVersion; }
function sameScope(left, right) { return left?.projectId === right?.projectId && left?.companyId === right?.companyId && left?.contractId === right?.contractId; }
function sameEvidence(left, right) {
  return left?.fileVersionId === right?.fileVersionId && left?.fileId === right?.fileId && left?.objectVersionId === right?.objectVersionId && left?.checksumSha256 === right?.checksumSha256 && sameScope(left?.scope, right?.scope) && sameRef(left?.owningBusinessVersion, right?.owningBusinessVersion);
}

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function recordFor(fixture, ref) { return fixture.facts.records.find((record) => sameRef(record.ref, ref)); }
function ncrFor(fixture, ref) { return fixture.facts.ncrs.find((record) => sameRef(record.ref, ref)); }
function knownDrawing(fixture, ref, contractId) { return fixture.facts.drawings.find((drawing) => sameRef(drawing.ref, ref) && drawing.contractId === contractId); }
function grantAllows(fixture, transition) {
  const grant = fixture.facts.grants.find((candidate) => candidate.grantId === transition.inputs.grantId);
  const command = transition.inputs.command;
  return grant?.status === "active" && grant.actorId === transition.inputs.actorId && sameScope(grant.scope, fixture.facts.scope) && grant.actions.includes(command.commandType);
}
function completedFor(fixture, command) { return fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey); }
function handoverActive(fixture, contractId) {
  const required = new Set(["owner-project-manager", "contractor-site-manager", "resident-engineer"]);
  return fixture.facts.contract.active && fixture.facts.contract.ref.recordId === contractId && fixture.facts.handover.active && fixture.facts.handover.contractId === contractId &&
    fixture.facts.handover.signers.length === 3 && fixture.facts.handover.signers.every((signer) => required.delete(signer.role)) && required.size === 0;
}

function deriveOutcome(fixture, transition) {
  const { command } = transition.inputs;
  const target = recordFor(fixture, command.target) || ncrFor(fixture, command.target);
  if (!target || !sameRef(command.target, command.businessVersion) || command.contractId !== target.contractId || !sameScope(target.scope, fixture.facts.scope) || command.expectedConcurrencyVersion !== command.target.businessVersion) return "denied";
  if (!grantAllows(fixture, transition)) return "denied";
  if (!command.evidenceRefs.every((evidence) => fixture.facts.drawings.some((drawing) => drawing.contractId === command.contractId && sameEvidence(drawing.evidence, evidence)))) return "denied";
  const completed = completedFor(fixture, command);
  if (completed) {
    if (completed.inputFingerprint !== command.inputFingerprint || completed.actorId !== transition.inputs.actorId || completed.commandType !== command.commandType || !sameRef(completed.target, command.target)) return "conflict";
    return "historical-result";
  }
  if (command.commandType === "site.ir.submit") {
    const drawing = knownDrawing(fixture, command.drawingRef, command.contractId);
    const assignment = fixture.facts.assignments.find((entry) => entry.irId === command.target.recordId && entry.contractId === command.contractId);
    return target.state === "draft" && handoverActive(fixture, command.contractId) && drawing?.fieldEligible && assignment ? "committed" : "denied";
  }
  if (command.commandType === "site.ir.assign") {
    const predecessor = target.predecessorIrId && fixture.facts.records.find((record) => record.ref.recordId === target.predecessorIrId);
    return !predecessor || predecessor.state === "accepted" ? "committed" : "denied";
  }
  if (command.commandType === "site.ncr.close") return target.state === "closeable" && command.reason ? "committed" : "denied";
  const assignment = fixture.facts.assignments.find((entry) => entry.irId === command.target.recordId && entry.inspectorId === transition.inputs.actorId && entry.contractId === command.contractId);
  const requiredGrade = command.commandType.at(-1).toUpperCase();
  if (target.state !== "assigned" || !assignment || command.grade !== requiredGrade) return "denied";
  if (["B", "C", "D"].includes(command.grade) && !command.reason) return "denied";
  if (target.predecessorIrId) {
    const predecessor = fixture.facts.records.find((record) => record.ref.recordId === target.predecessorIrId);
    if (!predecessor || predecessor.state !== "accepted") return "denied";
  }
  return "committed";
}

function eventFor(fixture, id) { return fixture.events.find((event) => event.eventId === id); }
function expectedEventBinding(fixture, transition, event) {
  const command = transition.inputs.command;
  return event && event.producer.name === "site-contract" && event.producer.version === "1.0.0" && event.eventType === "workflow.transition.committed" &&
    sameRef(event.source, command.target) && sameScope(event.scope, fixture.facts.scope) && sameRef(event.payload.result, command.target) && event.payload.transition === command.commandType &&
    event.attribution.actorId === transition.inputs.actorId && event.payload.evidenceRefs.length === command.evidenceRefs.length && event.payload.evidenceRefs.every((evidence, index) => sameEvidence(evidence, command.evidenceRefs[index]));
}

function checkReferences(fixture) {
  const errors = [];
  const requiredCriteria = ["BA-E01", "BA-E02", "BA-E03", "BA-E04", "BA-E05", "BA-E06", "BA-E07", "BA-E08", "BA-E09", "BA-E10", "BA-E14", "BA-E15", "BA-E17"];
  for (const criterion of requiredCriteria) if (!fixture.provenance.sourceCriteria.includes(criterion)) errors.push(`provenance/sourceCriteria: missing ${criterion}`);
  for (const task of ["E-01", "E-02", "E-03", "E-04", "E-05", "E-06"]) if (!fixture.provenance.tasks.includes(task)) errors.push(`provenance/tasks: missing ${task}`);
  for (const transition of fixture.transitions) {
    const derived = deriveOutcome(fixture, transition);
    const expected = transition.expected;
    const command = transition.inputs.command;
    if (expected.outcome !== derived) errors.push(`transitions/${transition.id}: derived outcome is ${derived}`);
    if (["denied", "conflict"].includes(derived) && expected.eventIds.length) errors.push(`transitions/${transition.id}: ${derived} cannot emit events or disclose private results`);
    if (derived === "historical-result") {
      const completed = completedFor(fixture, command);
      if (!completed || expected.eventIds.length !== 1 || expected.eventIds[0] !== completed.result.eventId || expected.result?.resultId !== completed.result.resultId || expected.result?.eventId !== completed.result.eventId) errors.push(`transitions/${transition.id}: historical retry must retain original result and event identity`);
    }
    if (derived === "committed") {
      if (command.commandType !== "site.ir.submit" && expected.eventIds.length !== 1) errors.push(`transitions/${transition.id}: committed decision needs one event`);
      for (const eventId of expected.eventIds) if (!expectedEventBinding(fixture, transition, eventFor(fixture, eventId))) errors.push(`transitions/${transition.id}: event binding is not exact`);
    }
    const target = recordFor(fixture, command.target);
    if (target && !target.locationConfirmed && !expected.warnings.includes("location confirmation absent")) errors.push(`transitions/${transition.id}: location warning is required`);
    if (command.grade === "C") {
      if (expected.eventIds.some((id) => id === fixture.ids.ncrEventId) || expected.linkedNcrRef || !expected.forbiddenEffects.includes("no automatic NCR")) errors.push(`transitions/${transition.id}: Grade C must not create an NCR`);
      if (!expected.correctionIrRef || !recordFor(fixture, expected.correctionIrRef) || expected.acceptedQuantityRef) errors.push(`transitions/${transition.id}: Grade C needs a linked correction IR and no payable quantity`);
    }
    if (command.grade === "D") {
      if (!expected.linkedNcrRef || !ncrFor(fixture, expected.linkedNcrRef) || ncrFor(fixture, expected.linkedNcrRef).origin !== "grade-d" || !expected.forbiddenEffects.includes("no duplicate NCR")) errors.push(`transitions/${transition.id}: Grade D needs one linked NCR`);
      if (expected.acceptedQuantityRef) errors.push(`transitions/${transition.id}: Grade D must not create payable quantity`);
    }
    if (["A", "B"].includes(command.grade) && derived === "committed" && !expected.acceptedQuantityRef) errors.push(`transitions/${transition.id}: accepted grade needs operative accepted-quantity reference`);
    if (command.grade === "B" && !expected.warnings.includes("condition remains visible")) errors.push(`transitions/${transition.id}: Grade B condition warning is required`);
    if (command.commandType === "site.ncr.close" && (expected.acceptedQuantityRef || !expected.forbiddenEffects.includes("no payable quantity"))) errors.push(`transitions/${transition.id}: NCR closure must not create payable quantity`);
    if (target?.predecessorIrId && derived === "committed") errors.push(`transitions/${transition.id}: predecessor completion must not silently accept dependent work`);
  }
  const ids = new Set();
  for (const event of fixture.events) {
    if (ids.has(event.eventId)) errors.push(`events: duplicate eventId ${event.eventId}`);
    ids.add(event.eventId);
  }
  return errors;
}

export function validateSiteContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `event binding/schema${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
  return checkReferences(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateSiteContracts();
  if (errors.length) {
    console.error(`Site contract validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else console.log("Site contract validation passed: proposed Site facts and transitions are coherent.");
}
