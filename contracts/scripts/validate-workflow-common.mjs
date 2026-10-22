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

function sameScope(left, right) {
  return left.projectId === right.projectId && left.companyId === right.companyId && left.contractId === right.contractId && left.tenderId === right.tenderId;
}

function sameEvidence(left, right) {
  return left.fileVersionId === right.fileVersionId && left.fileId === right.fileId && left.objectVersionId === right.objectVersionId && left.checksumSha256 === right.checksumSha256 &&
    sameScope(left.scope, right.scope) && sameRef(left.owningBusinessVersion, right.owningBusinessVersion);
}

function knownEvidence(fixture, evidence, record) {
  return sameRef(evidence.owningBusinessVersion, record.ref) && sameScope(evidence.scope, record.scope) &&
    fixture.facts.fileVersions.some((fact) => sameEvidence(fact, evidence));
}

function deriveOutcome(fixture, transition) {
  const { command } = transition.inputs;
  if (command.commandType === "notification.redeliver") {
    const progress = fixture.consumerProgress.find((item) => item.eventId === transition.inputs.deliveryEventId && item.consumerId === transition.inputs.consumerId);
    return fixture.events.some((item) => item.eventId === transition.inputs.deliveryEventId) && progress?.state === "failed" ? "redelivered" : "denied";
  }
  const record = fixture.facts.records.find((item) => sameRef(item.ref, command.target));
  if (!sameRef(command.businessVersion, command.target)) return "denied";
  const grant = fixture.facts.grants.find((item) => item.grantId === transition.inputs.grantId && item.actorId === transition.inputs.actorId);
  const currentAccess = record && grant?.status === "active" && sameScope(grant.scope, record.scope);
  const completed = fixture.completedCommands.find((entry) => entry.retryKey === command.retryKey);
  if (completed) {
    if (completed.inputFingerprint !== command.inputFingerprint || completed.actorId !== transition.inputs.actorId ||
        completed.commandType !== command.commandType || !sameRef(completed.target, command.target)) return "conflict";
    return currentAccess ? "historical-result" : "denied";
  }
  if (!currentAccess) return "denied";
  if (!record) return "denied";
  if (command.expectedConcurrencyVersion !== record.versions.concurrencyVersion) return "denied";
  if (command.evidenceRefs.some((item) => !knownEvidence(fixture, item, record))) return "denied";
  if (command.commandType === "transmittal.issue" && (command.evidenceRefs.length !== record.issuedEvidenceRefs.length ||
      command.evidenceRefs.some((item, index) => !sameEvidence(item, record.issuedEvidenceRefs[index])))) return "denied";
  if (transition.inputs.transactionState === "rollback") return "rolled-back";
  return "committed";
}

function checkReferences(fixture) {
  const errors = [];
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`events: duplicate eventId ${event.eventId}`);
    eventIds.add(event.eventId);
  }
  const recordFor = (ref) => fixture.facts.records.find((candidate) => sameRef(candidate.ref, ref));
  for (const record of fixture.facts.records) {
    if (record.ref.businessVersion !== record.versions.businessVersion) errors.push(`records/${record.ref.recordId}: business version fields disagree`);
  }
  const fileVersionIds = new Set();
  for (const evidence of fixture.facts.fileVersions) {
    if (fileVersionIds.has(evidence.fileVersionId)) errors.push(`fileVersions: duplicate fileVersionId ${evidence.fileVersionId}`);
    fileVersionIds.add(evidence.fileVersionId);
    if (!recordFor(evidence.owningBusinessVersion) || !sameScope(evidence.scope, recordFor(evidence.owningBusinessVersion).scope)) errors.push(`fileVersions/${evidence.fileVersionId}: owner revision or scope is unknown`);
  }
  for (const record of fixture.facts.records) {
    for (const evidence of record.issuedEvidenceRefs) if (!knownEvidence(fixture, evidence, record)) errors.push(`records/${record.ref.recordId}: issued evidence is not an immutable known file version`);
  }
  for (const event of fixture.events) {
    const record = recordFor(event.source);
    if (!record || !sameScope(event.scope, record.scope)) errors.push(`events/${event.eventId}: source record or scope is unknown`);
    if (Date.parse(event.recordedAt) < Date.parse(event.occurredAt)) errors.push(`events/${event.eventId}: recordedAt precedes occurredAt`);
    if ((event.eventType === "workflow.transition.committed") !== (event.payload.kind === "workflow-transition")) errors.push(`events/${event.eventId}: type and payload disagree`);
    if (event.payload.kind === "workflow-transition") {
      if (!sameRef(event.payload.result, event.source)) errors.push(`events/${event.eventId}: transition result differs from source`);
      for (const evidence of event.payload.evidenceRefs) {
        if (!record || !knownEvidence(fixture, evidence, record)) errors.push(`events/${event.eventId}: evidence is not an immutable known file version for source scope`);
      }
    } else if (!sameRef(event.payload.sourceRecord, event.source)) {
      errors.push(`events/${event.eventId}: notification source differs from event source`);
    }
  }
  const completedByKey = new Map();
  for (const entry of fixture.completedCommands) {
    if (completedByKey.has(entry.retryKey)) errors.push(`completedCommands: duplicate retry key ${entry.retryKey}`);
    completedByKey.set(entry.retryKey, entry);
    const event = fixture.events.find((item) => item.eventId === entry.result.eventId);
    if (!event || !sameRef(event.source, entry.target) || event.attribution.actorId !== entry.actorId ||
        (event.payload.kind === "workflow-transition" && event.payload.transition !== entry.commandType)) errors.push(`completedCommands/${entry.retryKey}: historical event does not match command`);
  }
  for (const transition of fixture.transitions) {
    const derived = deriveOutcome(fixture, transition);
    if (transition.expected.outcome !== derived) errors.push(`transitions/${transition.id}: derived outcome is ${derived}`);
    const expectedEvents = transition.expected.eventIds;
    if (["denied", "conflict", "rolled-back"].includes(derived) && expectedEvents.length !== 0) errors.push(`transitions/${transition.id}: ${derived} cannot emit a committed event`);
    if (derived === "historical-result") {
      const completed = completedByKey.get(transition.inputs.command.retryKey);
      if (!completed || expectedEvents.length !== 1 || expectedEvents[0] !== completed.result.eventId ||
          transition.expected.result?.resultId !== completed.result.resultId || transition.expected.result?.eventId !== completed.result.eventId) errors.push(`transitions/${transition.id}: historical retry must return its original result and event identity`);
    }
    if (derived === "committed") {
      const event = fixture.events.find((item) => item.eventId === expectedEvents[0]);
      const stored = fixture.completedCommands.find((item) => item.result.eventId === expectedEvents[0] && item.actorId === transition.inputs.actorId && item.commandType === transition.inputs.command.commandType);
      if (expectedEvents.length !== 1 || !event || !transition.expected.result || transition.expected.result.eventId !== event.eventId ||
          (stored && transition.expected.result.resultId !== stored.result.resultId) ||
          event.eventType !== "workflow.transition.committed" || event.payload.kind !== "workflow-transition" ||
          !sameRef(event.source, transition.inputs.command.target) || event.payload.transition !== transition.inputs.command.commandType ||
          event.attribution.actorId !== transition.inputs.actorId || event.causationId !== transition.inputs.command.commandId ||
          event.payload.evidenceRefs.length !== transition.inputs.command.evidenceRefs.length ||
          event.payload.evidenceRefs.some((item, index) => !sameEvidence(item, transition.inputs.command.evidenceRefs[index]))) errors.push(`transitions/${transition.id}: committed event does not match the supplied command`);
    }
    if (derived === "redelivered" && (expectedEvents.length !== 1 || expectedEvents[0] !== transition.inputs.deliveryEventId)) errors.push(`transitions/${transition.id}: redelivery must retain original event identity`);
    if (["denied", "conflict", "rolled-back", "redelivered"].includes(derived) && transition.expected.result) errors.push(`transitions/${transition.id}: ${derived} cannot create a command result`);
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
  const independent = fixture.consumerProgress.some((item) => item.state === "succeeded" && fixture.consumerProgress.some((other) => other.eventId === item.eventId && other.consumerId !== item.consumerId && other.state === "failed"));
  if (!independent) errors.push("consumerProgress: one event requires independent succeeded and failed consumer facts");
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
