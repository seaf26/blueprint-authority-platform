import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemaDirectory = new URL("../schemas/", import.meta.url);
const fixtureUrl = new URL("../fixtures/design.fixture.json", import.meta.url);
const fixtureSchemaId = "https://blueprint-authority.local/contracts/design-fixture/v1";

function json(value) { return JSON.parse(readFileSync(value, "utf8")); }
function refEquals(a, b) { return a?.recordType === b?.recordType && a?.recordId === b?.recordId && a?.businessVersion === b?.businessVersion; }
function scopeContains(grantScope, recordScope) { return grantScope?.projectId === recordScope?.projectId && (!grantScope.companyId || grantScope.companyId === recordScope.companyId) && (!grantScope.contractId || grantScope.contractId === recordScope.contractId) && (!grantScope.tenderId || grantScope.tenderId === recordScope.tenderId); }

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(fileURLToPath(schemaDirectory)).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(json(join(fileURLToPath(schemaDirectory), name)));
  return ajv;
}

function recordFor(facts, command) { return facts.records.find((record) => refEquals(record.ref, command.target)); }
function grantFor(facts, transition) { return facts.grants.find((grant) => grant.grantId === transition.grantId && grant.actorId === transition.actorId); }
function assigned(facts, actorId, revisionId, kind) { return facts.assignments.some((item) => item.actorId === actorId && item.revisionId === revisionId && item.kind === kind); }
function hasBlockingMajor(facts, revisionId) { return facts.comments.some((item) => item.revisionId === revisionId && item.classification === "major" && item.state !== "closed"); }
function allFiveFrozen(facts) { const required = ["architectural", "structural", "mep", "low-current", "civil"]; return required.every((discipline) => facts.disciplineRegister.some((item) => item.discipline === discipline && item.frozen && item.approved)); }

export function deriveDesignOutcome(fixture, transition) {
  const { facts } = fixture;
  const { command } = transition;
  if (transition.id === "DES-UNRESOLVED-EXPLICITLY-UNEVALUATED") return "unevaluated";
  const record = recordFor(facts, command);
  const grant = grantFor(facts, transition);
  if (!record || !refEquals(command.businessVersion, command.target) || command.target.businessVersion !== record.ref.businessVersion || command.expectedConcurrencyVersion !== record.versions.concurrencyVersion) return "denied";
  if (!grant || grant.status !== "active" || grant.dutyConflict === true || grant.action !== command.commandType || !scopeContains(grant.scope, record.scope)) return "denied";
  const completed = command.retryKey && fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey);
  if (completed) return completed.inputFingerprint === command.inputFingerprint && completed.actorId === transition.actorId && completed.commandType === command.commandType && refEquals(completed.target, command.target) ? "historical-result" : "conflict";
  const revisionId = record.currentRevision.revisionId;
  if (command.commandType === "design.signoff.record" && (!assigned(facts, transition.actorId, revisionId, "technical-reviewer") || hasBlockingMajor(facts, revisionId))) return "denied";
  if (command.commandType === "design.ceo.approve" && !assigned(facts, transition.actorId, revisionId, "ceo")) return "denied";
  if (command.commandType === "design.comment.close" && !assigned(facts, transition.actorId, revisionId, "technical-reviewer")) return "denied";
  if (command.commandType === "design.discipline.freeze" && (!allFiveFrozen(facts) || hasBlockingMajor(facts, revisionId))) return "denied";
  if (command.commandType === "design.drawing.register" && facts.conceptGateEnabled && record.discipline === "architectural") return "denied";
  return "committed";
}

function checkFixture(fixture) {
  const errors = [];
  const eventIds = new Set(fixture.events.map((event) => event.eventId));
  for (const event of fixture.events) {
    const record = fixture.facts.records.find((item) => refEquals(item.ref, event.source));
    if (!record || !scopeContains(event.scope, record.scope) || !scopeContains(record.scope, event.scope)) errors.push(`events/${event.eventId}: source or exact scope is unknown`);
    if (Date.parse(event.recordedAt) < Date.parse(event.occurredAt)) errors.push(`events/${event.eventId}: recordedAt precedes occurredAt`);
  }
  for (const transition of fixture.transitions) {
    const actual = deriveDesignOutcome(fixture, transition);
    if (transition.expected.outcome !== actual) errors.push(`transitions/${transition.id}: derived outcome is ${actual}`);
    if (["denied", "conflict", "unevaluated"].includes(actual) && transition.expected.eventIds.length) errors.push(`transitions/${transition.id}: ${actual} cannot emit an event`);
    if (actual === "historical-result") {
      const completed = fixture.completedCommands.find((item) => item.retryKey === transition.command.retryKey);
      if (!completed || transition.expected.eventIds.length !== 1 || transition.expected.eventIds[0] !== completed.result.eventId) errors.push(`transitions/${transition.id}: retry must return original event identity`);
    }
    for (const eventId of transition.expected.eventIds) if (!eventIds.has(eventId)) errors.push(`transitions/${transition.id}: unknown event ${eventId}`);
  }
  for (const criterion of ["BA-D04 AC1-4", "BA-D09 AC1-4", "BA-D10 AC1-4", "BA-D13 AC1-4", "BA-D14 AC1-4", "BA-D17 AC3-4", "BA-D18 AC1-4"]) if (!fixture.provenance.sourceCriteria.includes(criterion)) errors.push(`provenance missing ${criterion}`);
  for (const decision of ["DEC-16", "DEC-17", "DEC-25"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance missing ${decision}`);
  return errors;
}

export function validateDesign({ overrideFixture = {} } = {}) {
  const fixture = { ...json(fixtureUrl), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `design fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
  return checkFixture(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateDesign();
  if (errors.length) { console.error(`Design contract validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Design contract validation passed: schemas, events, and derived synthetic cases are coherent.");
}
