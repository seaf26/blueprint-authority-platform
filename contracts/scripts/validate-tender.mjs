import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(root, "schemas");
const fixturePath = join(root, "fixtures", "tender.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/tender-fixture/v1";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const sameScope = (left, right) => left?.projectId === right?.projectId && left?.tenderId === right?.tenderId;
const refEqual = (left, right) => left?.recordType === right?.recordType && left?.recordId === right?.recordId && left?.businessVersion === right?.businessVersion;

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((item) => item.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function hasGrant(facts, actorId, companyId, action) {
  return facts.grants.some((grant) => grant.actorId === actorId && grant.companyId === companyId && grant.action === action && grant.status === "active" && sameScope(grant.scope, facts.package.scope));
}

function allFiveFreezes(facts) {
  const required = ["Architectural", "Structural", "MEP", "LowCurrent", "Civil"];
  return facts.designFreezes.length === 5 && new Set(facts.designFreezes.map((item) => item.discipline)).size === 5 && required.every((discipline) => facts.designFreezes.some((item) => item.discipline === discipline && item.current && item.state === "Frozen" && sameScope(item.scope, { projectId: facts.package.scope.projectId })));
}

function qualified(facts, companyId) {
  return facts.qualifications.some((item) => item.companyId === companyId && item.packageId === facts.package.id && item.status === "Pass" && item.evidenceCurrent);
}

function acknowledgementsComplete(facts, companyId) {
  const acknowledgements = facts.acknowledgements.filter((item) => item.companyId === companyId && item.packageId === facts.package.id);
  return acknowledgements.length > 0 && acknowledgements.every((item) => item.acknowledged);
}

function openingReady(facts) {
  const { opening } = facts;
  return opening.configurationPresent && Date.parse(facts.now) >= Date.parse(opening.scheduledAt) && opening.actualAttendeeActorIds.length >= opening.threshold && opening.actualAttendeeActorIds.every((actorId) => hasGrant(facts, actorId, "30000000-0000-0000-0000-000000000001", "tender.open"));
}

function derive(fixture, transition) {
  const { facts } = fixture;
  const { command, actorId } = transition;
  const completed = fixture.completedCommands.find((item) => item.retryKey === command.retryKey);
  if (completed) return completed.inputFingerprint === command.inputFingerprint && completed.commandType === command.commandType && completed.actorId === actorId ? "historical-result" : "conflict";
  if (command.businessVersion !== facts.package.businessVersion && command.commandType !== "tender.loa.accept") return "denied";
  switch (command.commandType) {
    case "tender.publish": return facts.package.complete && allFiveFreezes(facts) && hasGrant(facts, actorId, command.companyId, command.commandType) ? "committed" : "denied";
    case "tender.documents.read": return qualified(facts, command.companyId) && hasGrant(facts, actorId, command.companyId, command.commandType) ? "committed" : "denied";
    case "tender.bid.submit": return facts.package.state === "published" && hasGrant(facts, actorId, command.companyId, command.commandType) && qualified(facts, command.companyId) && acknowledgementsComplete(facts, command.companyId) && Date.parse(command.serverTime) < Date.parse(facts.bidDeadline) ? "committed" : "denied";
    case "tender.open": return openingReady(facts) && hasGrant(facts, actorId, command.companyId, command.commandType) ? "committed" : "denied";
    case "tender.recommend": return facts.minutes.allActualAttendeesSigned && facts.comparison.final && facts.comparison.compliantSamePackage && (!facts.comparison.tieOrSingle || facts.comparison.committeeDecisionRecorded) && hasGrant(facts, actorId, command.companyId, command.commandType) ? "committed" : "denied";
    case "tender.award.approve": return facts.recommendation.exists && facts.recommendation.preparedByActorId !== actorId && hasGrant(facts, actorId, command.companyId, command.commandType) ? "committed" : "denied";
    case "tender.loa.accept": return facts.loa.state === "issued" && command.companyId === facts.loa.companyId && command.businessVersion === facts.loa.businessVersion && Date.parse(command.serverTime) < Date.parse(facts.loa.deadline) && hasGrant(facts, actorId, command.companyId, command.commandType) ? "committed" : "denied";
    default: return "denied";
  }
}

function validateEvidence(facts, evidence) {
  return facts.evidence.some((candidate) => candidate.fileVersionId === evidence.fileVersionId && candidate.fileId === evidence.fileId && candidate.objectVersionId === evidence.objectVersionId && candidate.checksumSha256 === evidence.checksumSha256 && sameScope(candidate.scope, evidence.scope) && refEqual(candidate.owningBusinessVersion, evidence.owningBusinessVersion));
}

function semanticErrors(fixture) {
  const errors = [];
  const criteria = ["BA-D14 AC1-4", "BA-T01 AC1-4", "BA-T02 AC1-4", "BA-T03 AC1-4", "BA-T04 AC1-4", "BA-T05 AC1-4", "BA-T06 AC1-4", "BA-T07 AC1-4", "BA-T08 AC1-4", "BA-T09 AC1-4", "BA-T10 AC1-4", "BA-T11 AC1-4", "BA-T12 AC1-4", "BA-T13 AC1-4", "BA-T14 AC1-4", "BA-T15 AC1-4", "BA-T16 AC1-4", "BA-T17 AC3-4", "BA-C03 AC5", "BA-SUB04 AC2"];
  for (const criterion of criteria) if (!fixture.provenance.criteria.includes(criterion)) errors.push(`provenance criteria missing ${criterion}`);
  for (const decision of ["DEC-03", "DEC-13", "DEC-16"]) if (!fixture.provenance.decisions.includes(decision)) errors.push(`provenance decision missing ${decision}`);
  for (const task of ["T-01", "T-02", "T-03", "T-04", "T-05", "T-06", "T-07"]) if (!fixture.provenance.tasks.includes(task)) errors.push(`provenance task missing ${task}`);
  const ids = new Set();
  for (const transition of fixture.transitions) {
    if (ids.has(transition.id)) errors.push(`transitions duplicate id ${transition.id}`);
    ids.add(transition.id);
    const actual = derive(fixture, transition);
    if (actual !== transition.expected.outcome) errors.push(`${transition.id}: derived outcome is ${actual}, not ${transition.expected.outcome}`);
    if (["denied", "conflict"].includes(actual) && transition.expected.eventIds.length) errors.push(`${transition.id}: denied/conflict command must not emit events`);
    if (actual === "denied" && !transition.expected.forbiddenEffects.some((item) => item.startsWith("no "))) errors.push(`${transition.id}: denied command must assert forbidden mutation/disclosure`);
  }
  for (const event of fixture.events) {
    if (!sameScope(event.scope, fixture.facts.package.scope)) errors.push(`event ${event.eventId}: scope differs from tender package`);
    if (event.producer.name !== "tender") errors.push(`event ${event.eventId}: producer must be tender`);
    if (!event.source.recordType.startsWith("tender.")) errors.push(`event ${event.eventId}: source must be tender record`);
    if (!refEqual(event.source, event.payload.result)) errors.push(`event ${event.eventId}: result must equal source`);
    for (const evidence of event.payload.evidenceRefs) if (!validateEvidence(fixture.facts, evidence)) errors.push(`event ${event.eventId}: evidence is unknown or mismatched`);
    if (Object.hasOwn(event.payload, "price") || Object.hasOwn(event.payload, "amount") || Object.hasOwn(event.payload, "financial")) errors.push(`event ${event.eventId}: financial disclosure is forbidden`);
  }
  return errors;
}

export function validateTenderContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `tender fixture/event schema${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`tender schema compilation failed: ${error.message}`]; }
  return semanticErrors(fixture);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const errors = validateTenderContracts();
  if (errors.length) { console.error(`Tender contract validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Tender contract validation passed: proposed schemas and synthetic deterministic facts are coherent.");
}
