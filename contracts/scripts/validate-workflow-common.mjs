import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemaDirectory = new URL("../schemas/", import.meta.url);
const fixtureUrl = new URL("../fixtures/workflow-foundation.fixture.json", import.meta.url);
const fixtureSchemaId = "https://blueprint-authority.local/contracts/workflow-fixture/v1";

function readJson(url) {
  return JSON.parse(readFileSync(url, "utf8"));
}

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schemas = readdirSync(fileURLToPath(schemaDirectory)).filter((name) => name.endsWith(".json")).sort().map((name) => readJson(join(fileURLToPath(schemaDirectory), name)));
  for (const schema of schemas) ajv.addSchema(schema);
  return ajv;
}

function sameRef(left, right) {
  return left.recordType === right.recordType && left.recordId === right.recordId && left.businessVersion === right.businessVersion;
}

function evidenceKey(item) {
  return `${item.fileVersionId}:${item.checksumSha256}`;
}

function deriveOutcome(fixture, transition) {
  const { command } = transition.inputs;
  const completed = fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey);
  if (completed) return completed.inputFingerprint === command.inputFingerprint ? "historical-result" : "conflict";
  if (transition.inputs.transactionState === "rollback") return "rolled-back";
  const grant = fixture.facts.grants.find((item) => item.grantId === transition.inputs.grantId && item.actorId === transition.inputs.actorId);
  if (!grant || grant.status !== "active") return "denied";
  const record = fixture.facts.records.find((item) => sameRef(item.ref, command.target));
  if (!record || !sameRef(command.businessVersion, command.target)) return "denied";
  if (command.expectedConcurrencyVersion !== record.versions.concurrencyVersion) return "denied";
  const knownEvidence = new Map(fixture.facts.fileVersions.map((item) => [evidenceKey(item), item]));
  if (command.evidenceRefs.some((item) => !knownEvidence.has(evidenceKey(item)) || !sameRef(item.owningBusinessVersion, command.target))) return "denied";
  return "committed";
}

function checkReferences(fixture) {
  const errors = [];
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`events: duplicate eventId ${event.eventId}`);
    eventIds.add(event.eventId);
  }
  const recordRefs = fixture.facts.records.map((item) => item.ref);
  const hasRecord = (ref) => recordRefs.some((candidate) => sameRef(candidate, ref));
  const knownEvidence = new Map(fixture.facts.fileVersions.map((item) => [evidenceKey(item), item]));
  for (const event of fixture.events) {
    if (!hasRecord(event.source)) errors.push(`events/${event.eventId}: source record is unknown`);
    if (event.payload.kind === "workflow-transition") {
      if (!hasRecord(event.payload.result)) errors.push(`events/${event.eventId}: transition result is unknown`);
      for (const evidence of event.payload.evidenceRefs) {
        const fact = knownEvidence.get(evidenceKey(evidence));
        if (!fact || !sameRef(fact.owningBusinessVersion, evidence.owningBusinessVersion)) errors.push(`events/${event.eventId}: evidence is not an immutable known file version`);
      }
    }
  }
  const completedByKey = new Map();
  for (const entry of fixture.completedCommands) {
    if (completedByKey.has(entry.retryKey)) errors.push(`completedCommands: duplicate retry key ${entry.retryKey}`);
    completedByKey.set(entry.retryKey, entry);
    if (!eventIds.has(entry.result.eventId)) errors.push(`completedCommands/${entry.retryKey}: historical event is unknown`);
  }
  for (const transition of fixture.transitions) {
    const derived = deriveOutcome(fixture, transition);
    if (transition.expected.outcome !== derived) errors.push(`transitions/${transition.id}: derived outcome is ${derived}`);
    const expectedEvents = transition.expected.eventIds;
    if (["denied", "conflict", "rolled-back"].includes(derived) && expectedEvents.length !== 0) errors.push(`transitions/${transition.id}: ${derived} cannot emit a committed event`);
    if (derived === "historical-result") {
      const completed = completedByKey.get(transition.inputs.command.retryKey);
      if (!completed || expectedEvents.length !== 1 || expectedEvents[0] !== completed.result.eventId) errors.push(`transitions/${transition.id}: historical retry must return its original event identity`);
    }
    if (transition.inputs.transactionState === "rollback" && !transition.expected.forbiddenEffects.includes("no committed success event")) errors.push(`transitions/${transition.id}: rollback must forbid a committed success event`);
    if (transition.inputs.requestPrivateResult && derived === "denied" && !transition.expected.forbiddenEffects.includes("no private result disclosure")) errors.push(`transitions/${transition.id}: revoked disclosure denial must forbid private result disclosure`);
    for (const eventId of expectedEvents) if (!eventIds.has(eventId)) errors.push(`transitions/${transition.id}: expected event is unknown`);
  }
  const progressKeys = new Set();
  for (const progress of fixture.consumerProgress) {
    const key = `${progress.eventId}:${progress.consumerId}`;
    if (progressKeys.has(key)) errors.push(`consumerProgress: duplicate consumer progress ${key}`);
    progressKeys.add(key);
    if (!eventIds.has(progress.eventId)) errors.push(`consumerProgress/${key}: event is unknown`);
  }
  const succeeded = fixture.consumerProgress.some((item) => item.state === "succeeded");
  const failed = fixture.consumerProgress.some((item) => item.state === "failed");
  if (!succeeded || !failed) errors.push("consumerProgress: fixture requires independent succeeded and failed consumer facts");
  for (const criterion of ["BA-C04 AC1-3", "BA-C05 AC5-6", "BA-C07 AC2-3/AC5-6"]) if (!fixture.provenance.sourceCriteria.includes(criterion)) errors.push(`provenance/sourceCriteria: missing ${criterion}`);
  for (const decision of ["DEC-12", "DEC-25", "DEC-26"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance/decisions: missing ${decision}`);
  return errors;
}

export function validateWorkflowCommon({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixtureUrl), ...overrideFixture };
  try {
    const validateFixture = createValidator().getSchema(fixtureSchemaId);
    if (!validateFixture) return [`Missing schema ${fixtureSchemaId}`];
    if (!validateFixture(fixture)) return validateFixture.errors.map((error) => `event-envelope-v2/workflow fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return checkReferences(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateWorkflowCommon();
  if (errors.length) {
    console.error(`Workflow contract validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else console.log("Workflow contract validation passed: candidate shared schemas and synthetic facts are coherent.");
}
