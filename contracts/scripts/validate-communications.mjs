import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { validateSiteContracts } from "./validate-site.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const schemas = join(root, "schemas");
const fixturePath = join(root, "fixtures", "communications.fixture.json");
const sitePath = join(root, "fixtures", "site.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/communications-fixture/v1";
const humanEventSchemaId = "https://blueprint-authority.local/contracts/event-envelope/v2";
const systemEventSchemaId = "https://blueprint-authority.local/contracts/system-event-envelope/v1";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const sameRef = (a, b) => !!a && !!b && a.recordType === b.recordType && a.recordId === b.recordId && a.businessVersion === b.businessVersion;
const sameScope = (a, b) => !!a && !!b && a.projectId === b.projectId && a.companyId === b.companyId && a.contractId === b.contractId;
const current = (item, at) => item?.status === "active" && Date.parse(item.effectiveFrom) <= Date.parse(at) && Date.parse(at) < Date.parse(item.effectiveUntil);

function ajvValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const file of readdirSync(schemas).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(json(join(schemas, file)));
  return ajv;
}

function clockFor(site, irRef) { return site.facts.inspectionClocks.find((clock) => sameRef(clock.irRef, irRef)); }
function sourceRecord(site, irRef) { return site.facts.records.find((record) => sameRef(record.ref, irRef)); }

function isCurrentRecipient(site, irRef, actorId, at) {
  const record = sourceRecord(site, irRef);
  const user = site.facts.users.find((candidate) => candidate.id === actorId);
  const assignment = site.facts.assignments.find((candidate) => candidate.irId === irRef.recordId && candidate.inspectorId === actorId);
  const grant = site.facts.grants.find((candidate) => candidate.customerUserId === actorId && candidate.roleId === "execution-site-engineer" && candidate.permissionIds.some((permission) => permission.startsWith("site.ir.grade-")));
  const appointment = site.facts.executionAppointment;
  return !!record && record.state === "submitted" && !!user && user.status === "active" && !!assignment && assignment.status === "active" && assignment.projectId === site.facts.scope.projectId && assignment.contractId === site.facts.scope.contractId && assignment.discipline === record.discipline && assignment.inspectorCompanyId === appointment.consultantCompanyId && !!grant && current(grant, at) && grant.companyId === user.companyId && grant.scope.kind === "contract" && grant.scope.projectId === site.facts.scope.projectId && grant.scope.contractId === site.facts.scope.contractId && grant.restrictions.phases.includes("Execution") && grant.restrictions.disciplines.includes(record.discipline) && appointment.status === "active" && current(appointment, at);
}

function validateSystemBinding(fixture, site) {
  const errors = [];
  const system = fixture.events.filter((event) => event.schemaVersion === 1);
  const onTime = site.facts.inspectionClocks.find((clock) => clock.status === "on-time");
  if (system.some((event) => sameRef(event.payload?.irRef, onTime?.irRef))) errors.push("source/on-time: an on-time Site clock must not create an overdue notification event");
  const overdue = site.facts.inspectionClocks.find((clock) => clock.status === "overdue");
  const overdueEvents = system.filter((event) => event.eventType === "site.inspection.overdue.detected");
  if (overdueEvents.length !== 1) errors.push("source/overdue: exactly one current overdue source event is required");
  else {
    const event = overdueEvents[0];
    if (!sameRef(event.source, overdue.irRef) || !sameRef(event.payload.irRef, overdue.irRef) || event.payload.originalDueAt !== overdue.originalDueAt || event.payload.adjustedDueAt !== overdue.adjustedDueAt || event.payload.responsibility !== "Consultant" || !sameScope(event.scope, site.facts.scope) || event.evaluation.evaluatedAt !== overdue.checkedAt || event.causation.kind !== "deadline-evaluation") errors.push("source/overdue: event must bind the actual Site IR, scope, due facts and Consultant responsibility");
  }
  const breached = site.facts.inspectionClocks.find((clock) => clock.status === "breached");
  const breach = site.facts.breaches.find((candidate) => sameRef(candidate.ref, breached?.breachRef));
  const breachEvents = system.filter((event) => event.eventType === "site.inspection.consultant-breach.recorded");
  if (breachEvents.length !== 1) errors.push("source/breach: exactly one current breach source event is required");
  else {
    const event = breachEvents[0];
    if (!sameRef(event.source, breach?.ref) || !sameRef(event.payload.irRef, breached?.irRef) || !sameRef(event.payload.breachRef, breach?.ref) || event.payload.originalDueAt !== breach?.originalDueAt || event.payload.adjustedDueAt !== breach?.adjustedDueAt || event.payload.responsibility !== "Consultant" || event.evaluation.evaluatedAt !== breach?.recordedAt || !sameScope(event.scope, site.facts.scope) || event.causation.kind !== "breach-recording") errors.push("source/breach: event must bind the actual Site breach, IR, due facts and Consultant responsibility");
  }
  return errors;
}

function semanticErrors(fixture, site) {
  const errors = [...validateSystemBinding(fixture, site)];
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`events: duplicate stable event id ${event.eventId}`);
    eventIds.add(event.eventId);
  }
  const progress = new Map();
  for (const item of fixture.consumerProgress) {
    const key = `${item.eventId}:${item.consumer}`;
    if (progress.has(key)) errors.push(`consumerProgress: duplicate checkpoint ${key}`);
    progress.set(key, item.state);
    if (!eventIds.has(item.eventId)) errors.push(`consumerProgress: unknown event ${item.eventId}`);
  }
  for (const event of fixture.events) {
    if (!progress.has(`${event.eventId}:reporting`) || !progress.has(`${event.eventId}:communications`)) errors.push(`consumerProgress: every event needs independent Reporting and Communications checkpoints`);
  }
  const tuple = new Set();
  const notices = new Map(fixture.notices.map((notice) => [notice.noticeId, notice]));
  for (const notice of fixture.notices) {
    const key = `${notice.eventId}:${notice.purpose}:${notice.recipientId}`;
    if (tuple.has(key)) errors.push(`notices: duplicate logical event-purpose-recipient identity ${key}`);
    tuple.add(key);
    const event = fixture.events.find((candidate) => candidate.eventId === notice.eventId);
    if (!event || event.schemaVersion !== 1) errors.push(`notices/${notice.noticeId}: logical notices require a supported system event`);
    else {
      const expectedPurpose = event.eventType === "site.inspection.overdue.detected" ? "inspection-overdue" : "inspection-breach";
      if (notice.purpose !== expectedPurpose) errors.push(`notices/${notice.noticeId}: purpose does not match the source event`);
      if (!isCurrentRecipient(site, event.payload.irRef, notice.recipientId, event.recordedAt)) errors.push(`notices/${notice.noticeId}: recipient lacks current Site assignment, appointment, complete grant or source access`);
    }
  }
  const channelKey = new Set();
  for (const attempt of fixture.attempts) {
    if (!notices.has(attempt.noticeId)) errors.push(`attempts/${attempt.attemptId}: unknown logical notice`);
    const key = `${attempt.noticeId}:${attempt.channel}`;
    if (channelKey.has(key)) errors.push(`attempts: repeated channel attempt must not create a second active channel identity ${key}`);
    channelKey.add(key);
  }
  for (const notice of fixture.notices) {
    if (!fixture.attempts.some((attempt) => attempt.noticeId === notice.noticeId && attempt.channel === "in-app" && ["persisted-in-app", "evidenced-delivered"].includes(attempt.state))) errors.push(`notices/${notice.noticeId}: persisted logical notice requires an in-app persistence outcome`);
  }
  for (const caseItem of fixture.accessCases) {
    const canSee = fixture.notices.some((notice) => {
      const event = fixture.events.find((candidate) => candidate.eventId === notice.eventId);
      return notice.recipientId === caseItem.actorId && event && isCurrentRecipient(site, event.payload.irRef, caseItem.actorId, event.recordedAt);
    });
    const derived = canSee ? "allowed" : "denied";
    if (caseItem.expected !== derived) errors.push(`accessCases/${caseItem.id}: current scoped result is ${derived}; metadata, counts, digests and attachments follow the same source access check`);
  }
  for (const dependency of [
    "Owner routing is supplied synthetic configuration; no canonical Owner role or channel is selected.",
    "Production routing matrix, provider semantics, retry/backoff/leases, retention and replay authority remain unresolved.",
    "This fixture does not prove transactions, concurrency, provider delivery, JWT or current runtime policy enforcement."
  ]) if (!fixture.unresolvedDependencies.includes(dependency)) errors.push(`unresolvedDependencies: missing ${dependency}`);
  return errors;
}

export function validateCommunications({ overrideFixture, overrideSiteFixture } = {}) {
  const fixture = overrideFixture ?? json(fixturePath);
  const site = overrideSiteFixture ?? json(sitePath);
  const siteErrors = validateSiteContracts({ overrideFixture: site });
  if (siteErrors.length) return siteErrors.map((error) => `source/site: ${error}`);
  try {
    const ajv = ajvValidator();
    const validateFixture = ajv.getSchema(fixtureSchemaId);
    const validateHuman = ajv.getSchema(humanEventSchemaId);
    const validateSystem = ajv.getSchema(systemEventSchemaId);
    if (!validateFixture || !validateHuman || !validateSystem) return ["schema: required Communications compatibility schema is missing"];
    if (!validateFixture(fixture)) return validateFixture.errors.map((error) => `communications/schema${error.instancePath || "/"}: ${error.message}`);
    for (const [index, event] of fixture.events.entries()) {
      const validate = event.schemaVersion === 2 ? validateHuman : event.schemaVersion === 1 ? validateSystem : null;
      if (!validate || !validate(event)) return (validate?.errors ?? [{ instancePath: "", message: "unsupported event version is visible and recoverable, not acknowledged" }]).map((error) => `communications/event/${index}${error.instancePath || "/"}: ${error.message}`);
    }
  } catch (error) { return [`communications/schema: ${error.message}`]; }
  return semanticErrors(fixture, site);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateCommunications();
  if (errors.length) { console.error(`Communications validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Communications fixture validation passed: system sources, scoped notices, independent consumer progress and channel outcomes are coherent.");
}
