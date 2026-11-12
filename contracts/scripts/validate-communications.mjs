import { isDeepStrictEqual } from "node:util";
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
function activeAssignments(site, irRef) {
  const record = sourceRecord(site, irRef);
  return site.facts.assignments.filter((assignment) => assignment.irId === irRef.recordId && assignment.status === "active" && assignment.projectId === site.facts.scope.projectId && assignment.contractId === site.facts.scope.contractId && assignment.discipline === record?.discipline);
}

function isCurrentRecipient(site, irRef, actorId, at, requiredPermission) {
  const record = sourceRecord(site, irRef);
  const user = site.facts.users.find((candidate) => candidate.id === actorId);
  const appointment = site.facts.executionAppointment;
  if (!record || !user || user.status !== "active" || !sameScope(record.scope, site.facts.scope) || !current(appointment, at) || appointment.projectId !== site.facts.scope.projectId || appointment.contractId !== site.facts.scope.contractId || user.companyId !== appointment.consultantCompanyId) return false;
  const grant = site.facts.grants.some((candidate) => candidate.customerUserId === actorId && candidate.companyId === user.companyId && candidate.roleId === "execution-site-engineer" && current(candidate, at) && candidate.scope.kind === "contract" && candidate.scope.projectId === site.facts.scope.projectId && candidate.scope.contractId === site.facts.scope.contractId && candidate.restrictions.phases.some((phase) => phase === "Execution" || phase === "ALL_PHASES") && candidate.restrictions.disciplines.some((discipline) => discipline === record.discipline || discipline === "ALL_DISCIPLINES") && candidate.restrictions.recordStates.some((state) => state === record.state || state === "ALL_RECORD_STATES") && (!requiredPermission || candidate.permissionIds.includes(requiredPermission)));
  return grant;
}

function actionPendingAt(site, notice, event, intent, at) {
  const record = sourceRecord(site, event.payload.irRef);
  const assignments = activeAssignments(site, event.payload.irRef);
  return record?.state === "submitted" && Date.parse(at) >= Date.parse(notice.persistedAt) && Date.parse(at) < Date.parse(intent.dueAt) && assignments.length === 1 && assignments[0].inspectorId === intent.sourceAssignmentInspectorId && assignments[0].inspectorId === notice.recipientId && isCurrentRecipient(site, event.payload.irRef, notice.recipientId, at, "site.ir.claim");
}

function validateRoutingAndIntents(fixture, site) {
  const errors = [];
  const expected = [
    { eventType: "site.inspection.overdue.detected", purpose: "inspection-overdue", role: "execution-site-engineer", state: "ready" },
    { eventType: "site.inspection.overdue.detected", purpose: "inspection-overdue", role: "owner-unresolved", state: "routing-unresolved" },
    { eventType: "site.inspection.consultant-breach.recorded", purpose: "inspection-breach", role: "owner-unresolved", state: "routing-unresolved" },
  ];
  if (fixture.routing.length !== expected.length || fixture.intents.length !== expected.length) errors.push("routing: exactly the supplied consultant Site Engineer and unresolved Owner routes/intents are required");
  for (const { eventType, purpose, role, state } of expected) {
    const routes = fixture.routing.filter((rule) => rule.eventType === eventType && rule.purpose === purpose && rule.recipientRole === role);
    if (routes.length !== 1) { errors.push(`routing: ${eventType}/${role} requires one unambiguous supplied rule`); continue; }
    const route = routes[0];
    if (route.state !== (state === "ready" ? "synthetic-supplied" : "routing-unresolved") || state === "ready" && !route.channels.includes("in-app") || state === "routing-unresolved" && route.channels.length !== 0) errors.push(`routing/${route.ruleId}: selected state or channels contradict source boundary`);
    const intents = fixture.intents.filter((intent) => intent.routingRule.ruleId === route.ruleId && intent.routingRule.version === route.version);
    if (intents.length !== 1) { errors.push(`routing/${route.ruleId}: exactly one notification intent must bind this versioned rule`); continue; }
    const intent = intents[0];
    const event = fixture.events.find((candidate) => candidate.eventId === intent.eventId && candidate.eventType === eventType && candidate.schemaVersion === 1);
    const clock = event && clockFor(site, event.payload.irRef);
    const breach = eventType.includes("breach") && site.facts.breaches.find((candidate) => sameRef(candidate.ref, event?.source));
    const dueAt = eventType.includes("overdue") ? clock?.escalationDueAt : null;
    const ageFromAt = eventType.includes("breach") ? breach?.recordedAt : null;
    const action = role === "execution-site-engineer" ? "review-overdue-ir" : null;
    const assignments = event ? activeAssignments(site, event.payload.irRef) : [];
    if (assignments.length > 1) errors.push(`routing/${route.ruleId}: ambiguous active source assignment`);
    const assignment = assignments.length === 1 ? assignments[0] : null;
    if (!event || !clock || !assignment || intent.purpose !== purpose || !sameRef(intent.sourceRef, event.source) || !sameRef(intent.irRef, event.payload.irRef) || intent.sourceAssignmentInspectorId !== assignment.inspectorId || intent.requiredAction !== action || intent.dueAt !== dueAt || intent.ageFromAt !== ageFromAt || intent.state !== state) errors.push(`routing/${route.ruleId}: intent must retain exact source, assignment, action, due/age and resolution state`);
    const named = fixture.notices.filter((notice) => notice.intentId === intent.intentId).map((notice) => notice.recipientId).sort();
    const eligible = state === "ready" && event && sourceRecord(site, event.payload.irRef)?.state === "submitted" && assignments.length === 1
      ? site.facts.users.filter((user) => user.id === assignment.inspectorId && isCurrentRecipient(site, event.payload.irRef, user.id, event.recordedAt, "site.ir.claim")).map((user) => user.id).sort()
      : [];
    if (!isDeepStrictEqual(named, eligible)) errors.push(`routing/${route.ruleId}: named recipients must equal currently eligible scoped users; unresolved Owner has none`);
  }
  if (new Set(fixture.routing.map((route) => `${route.ruleId}:${route.version}`)).size !== fixture.routing.length || new Set(fixture.intents.map((intent) => intent.intentId)).size !== fixture.intents.length) errors.push("routing: duplicate rule or intent identity");
  return errors;
}

function validateSystemBinding(fixture, site) {
  const errors = [];
  if (fixture.sourceBindings.siteFixtureId !== site.fixtureId || !sameScope(fixture.sourceBindings.scope, site.facts.scope)) errors.push("sourceBindings: Site fixture identity and scope must match the validated producer");
  const system = fixture.events.filter((event) => event.schemaVersion === 1);
  const onTime = site.facts.inspectionClocks.find((clock) => clock.status === "on-time");
  if (system.some((event) => sameRef(event.payload?.irRef, onTime?.irRef))) errors.push("source/on-time: an on-time Site clock must not create an overdue notification event");
  const overdue = site.facts.inspectionClocks.find((clock) => clock.status === "overdue");
  const overdueEvents = system.filter((event) => event.eventType === "site.inspection.overdue.detected");
  if (overdueEvents.length !== 1) errors.push("source/overdue: exactly one current overdue source event is required");
  else {
    const event = overdueEvents[0];
    if (!sameRef(event.source, overdue.irRef) || !sameRef(event.payload.irRef, overdue.irRef) || event.payload.submittedAt !== overdue.submittedAt || event.payload.originalDueAt !== overdue.originalDueAt || event.payload.adjustedDueAt !== overdue.adjustedDueAt || event.payload.escalationDueAt !== overdue.escalationDueAt || event.payload.responsibility !== "Consultant" || !sameScope(event.scope, site.facts.scope) || event.evaluation.evaluatedAt !== overdue.checkedAt || event.occurredAt !== overdue.adjustedDueAt || Date.parse(event.recordedAt) < Date.parse(event.evaluation.evaluatedAt) || event.causation.kind !== "deadline-evaluation" || (event.causation.sourceRef && !sameRef(event.causation.sourceRef, event.payload.irRef))) errors.push("source/overdue: event must bind the actual Site IR, scope, due facts, chronology and Consultant responsibility");
  }
  const breached = site.facts.inspectionClocks.find((clock) => clock.status === "breached");
  const breach = site.facts.breaches.find((candidate) => sameRef(candidate.ref, breached?.breachRef));
  const breachEvents = system.filter((event) => event.eventType === "site.inspection.consultant-breach.recorded");
  if (breachEvents.length !== 1) errors.push("source/breach: exactly one current breach source event is required");
  else {
    const event = breachEvents[0];
    if (!sameRef(event.source, breach?.ref) || !sameRef(event.payload.irRef, breached?.irRef) || !sameRef(event.payload.breachRef, breach?.ref) || event.payload.submittedAt !== breached?.submittedAt || event.payload.originalDueAt !== breach?.originalDueAt || event.payload.adjustedDueAt !== breach?.adjustedDueAt || event.payload.escalationDueAt !== breach?.escalationDueAt || event.payload.responsibility !== "Consultant" || event.evaluation.evaluatedAt !== breach?.recordedAt || event.occurredAt !== breach?.escalationDueAt || Date.parse(event.recordedAt) < Date.parse(event.evaluation.evaluatedAt) || !sameScope(event.scope, site.facts.scope) || event.causation.kind !== "breach-recording" || (event.causation.sourceRef && !sameRef(event.causation.sourceRef, event.payload.irRef))) errors.push("source/breach: event must bind the actual Site breach, IR, due facts, chronology and Consultant responsibility");
  }
  return errors;
}

function semanticErrors(fixture, site, currentSite) {
  const errors = [...validateSystemBinding(fixture, site), ...validateRoutingAndIntents(fixture, site)];
  const eventIds = new Set();
  for (const event of fixture.events) {
    if (eventIds.has(event.eventId)) errors.push(`events: duplicate stable event id ${event.eventId}`);
    eventIds.add(event.eventId);
    if (event.schemaVersion === 2 && !isDeepStrictEqual(event, site.events.find((source) => source.eventId === event.eventId))) errors.push(`events/${event.eventId}: human v2 event must equal the accepted Site producer event, including evidence pins`);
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
    if (event.schemaVersion === 1) {
      const expected = fixture.intents.some((intent) => intent.eventId === event.eventId && intent.state === "routing-unresolved") ? "routing-unresolved" : "processed";
      if (progress.get(`${event.eventId}:communications`) !== expected) errors.push(`consumerProgress/${event.eventId}: Communications must expose ${expected} independently of Reporting`);
    }
    if (progress.get(`${event.eventId}:reporting`) === "routing-unresolved") errors.push(`consumerProgress/${event.eventId}: Reporting cannot use Communications routing state`);
  }
  const tuple = new Set();
  const notices = new Map(fixture.notices.map((notice) => [notice.noticeId, notice]));
  for (const notice of fixture.notices) {
    const key = `${notice.eventId}:${notice.purpose}:${notice.recipientId}`;
    if (tuple.has(key)) errors.push(`notices: duplicate logical event-purpose-recipient identity ${key}`);
    tuple.add(key);
    const event = fixture.events.find((candidate) => candidate.eventId === notice.eventId);
    const intent = fixture.intents.find((candidate) => candidate.intentId === notice.intentId);
    if (!event || event.schemaVersion !== 1 || !intent || intent.state !== "ready" || intent.eventId !== notice.eventId || intent.purpose !== notice.purpose) errors.push(`notices/${notice.noticeId}: logical notices require a routed, ready system intent`);
    else {
      const expectedPurpose = event.eventType === "site.inspection.overdue.detected" ? "inspection-overdue" : "inspection-breach";
      if (notice.purpose !== expectedPurpose) errors.push(`notices/${notice.noticeId}: purpose does not match the source event`);
      if (notice.noticeId !== `notice:${notice.eventId}:${notice.purpose}:${notice.recipientId}`) errors.push(`notices/${notice.noticeId}: logical identity must be stable event-purpose-recipient tuple`);
      if (Date.parse(notice.persistedAt) < Date.parse(event.recordedAt)) errors.push(`notices/${notice.noticeId}: persistedAt cannot precede its recorded source event`);
      if (!isCurrentRecipient(site, event.payload.irRef, notice.recipientId, event.recordedAt, "site.ir.claim")) errors.push(`notices/${notice.noticeId}: recipient lacks current Consultant Site Engineer scope, appointment or claim capability`);
      if (activeAssignments(currentSite, event.payload.irRef).length > 1) errors.push(`notices/${notice.noticeId}: ambiguous current source assignment`);
      const actionPending = actionPendingAt(currentSite, notice, event, intent, fixture.noticeEvaluatedAt);
      if (notice.actionState !== (actionPending ? "pending" : "suppressed")) errors.push(`notices/${notice.noticeId}: actionState must follow current source completion, reassignment and access independently of read state`);
    }
  }
  const attemptIds = new Set();
  const channelAttempts = new Map();
  for (const attempt of fixture.attempts) {
    const notice = notices.get(attempt.noticeId);
    const intent = fixture.intents.find((candidate) => candidate.intentId === notice?.intentId);
    const route = fixture.routing.find((candidate) => candidate.ruleId === intent?.routingRule.ruleId && candidate.version === intent?.routingRule.version);
    if (!notice || !route?.channels.includes(attempt.channel)) errors.push(`attempts/${attempt.attemptId}: channel is not in the routed logical notice`);
    if (attemptIds.has(attempt.attemptId)) errors.push(`attempts/${attempt.attemptId}: duplicate attempt identity`);
    attemptIds.add(attempt.attemptId);
    if (attempt.channelId !== `channel:${attempt.noticeId}:${attempt.channel}` || attempt.attemptId !== `${attempt.channelId}:${attempt.attemptNumber}`) errors.push(`attempts/${attempt.attemptId}: unstable channel or attempt identity`);
    const group = channelAttempts.get(attempt.channelId) ?? [];
    group.push(attempt);
    channelAttempts.set(attempt.channelId, group);
    const inAppInvalid = attempt.channel === "in-app" && (attempt.state !== "persisted-in-app" || attempt.providerReceiptRef || attempt.deliveryEvidenceRef);
    const emailInvalid = attempt.channel === "email" && (
      attempt.state === "persisted-in-app" ||
      ["provider-accepted", "evidenced-delivered"].includes(attempt.state) && !attempt.providerReceiptRef ||
      attempt.state === "evidenced-delivered" && !attempt.deliveryEvidenceRef ||
      attempt.state !== "evidenced-delivered" && !!attempt.deliveryEvidenceRef ||
      ["failed", "acceptance-uncertain"].includes(attempt.state) && !!attempt.providerReceiptRef
    );
    if (inAppInvalid || emailInvalid) errors.push(`attempts/${attempt.attemptId}: channel outcome lacks the required distinct evidence`);
  }
  for (const notice of fixture.notices) {
    const intent = fixture.intents.find((candidate) => candidate.intentId === notice.intentId);
    const route = fixture.routing.find((candidate) => candidate.ruleId === intent?.routingRule.ruleId && candidate.version === intent?.routingRule.version);
    for (const channel of route?.channels ?? []) if (!channelAttempts.has(`channel:${notice.noticeId}:${channel}`)) errors.push(`notices/${notice.noticeId}: routed ${channel} channel lacks an outcome`);
    if (!channelAttempts.has(`channel:${notice.noticeId}:in-app`)) errors.push(`notices/${notice.noticeId}: persisted logical notice requires an in-app persistence outcome`);
  }
  for (const [channelId, attempts] of channelAttempts) {
    attempts.sort((left, right) => left.attemptNumber - right.attemptNumber);
    if (attempts.some((attempt, index) => attempt.attemptNumber !== index + 1) || attempts[0]?.channel === "in-app" && attempts.length !== 1 || attempts.some((attempt, index) => index > 0 && attempts[index - 1].state !== "failed")) errors.push(`attempts/${channelId}: retries require distinct sequential attempts after an evidenced failure; uncertain acceptance remains unresolved`);
  }
  for (const caseItem of fixture.accessCases) {
    const visible = fixture.notices.filter((notice) => {
      const event = fixture.events.find((candidate) => candidate.eventId === notice.eventId);
      return notice.recipientId === caseItem.actorId && event && Date.parse(caseItem.evaluatedAt) >= Date.parse(notice.persistedAt) && isCurrentRecipient(currentSite, event.payload.irRef, caseItem.actorId, caseItem.evaluatedAt);
    });
    const target = visible.find((notice) => notice.noticeId === caseItem.requestedNoticeId);
    const sourceRefs = visible.map((notice) => fixture.intents.find((intent) => intent.intentId === notice.intentId)?.sourceRef).filter(Boolean);
    let outcome = visible.length ? "allowed" : "denied";
    let result;
    if (caseItem.operation === "send") {
      const event = target && fixture.events.find((candidate) => candidate.eventId === target.eventId);
      const intent = target && fixture.intents.find((candidate) => candidate.intentId === target.intentId);
      outcome = target ? event && intent && actionPendingAt(currentSite, target, event, intent, caseItem.evaluatedAt) ? "allowed" : "suppressed" : "denied";
      result = { noticeIds: outcome === "allowed" ? [target.noticeId] : [] };
    } else if (caseItem.operation === "open") {
      const intent = target && fixture.intents.find((candidate) => candidate.intentId === target.intentId);
      outcome = target && intent ? "allowed" : "denied";
      const event = target && fixture.events.find((candidate) => candidate.eventId === target.eventId);
      const actionPending = target && event && intent && actionPendingAt(currentSite, target, event, intent, caseItem.evaluatedAt);
      result = { sourceRefs: intent ? [intent.sourceRef] : [], requiredActions: actionPending && intent.requiredAction ? [intent.requiredAction] : [], dueAts: actionPending && intent.dueAt ? [intent.dueAt] : [] };
    } else if (caseItem.operation === "list" || caseItem.operation === "digest") {
      result = { noticeIds: visible.map((notice) => notice.noticeId), sourceRefs };
    } else if (caseItem.operation === "count") {
      result = { count: visible.length };
    } else if (caseItem.operation === "attachment") {
      outcome = target ? "allowed" : "denied";
      result = { fileVersionIds: [] };
    }
    if (caseItem.expected !== outcome || !isDeepStrictEqual(caseItem.declaredResult, result)) errors.push(`accessCases/${caseItem.id}: current scoped ${caseItem.operation} result must equal the source-derived ${outcome} projection`);
  }
  for (const dependency of [
    "Owner routing is supplied synthetic configuration; no canonical Owner role or channel is selected.",
    "Production routing matrix, provider semantics, retry/backoff/leases, retention and replay authority remain unresolved.",
    "This fixture does not prove transactions, concurrency, provider delivery, JWT or current runtime policy enforcement."
  ]) if (!fixture.unresolvedDependencies.includes(dependency)) errors.push(`unresolvedDependencies: missing ${dependency}`);
  return errors;
}

export function validateCommunications({ overrideFixture, overrideSiteFixture, overrideCurrentSiteFixture } = {}) {
  const fixture = overrideFixture ?? json(fixturePath);
  const site = overrideSiteFixture ?? json(sitePath);
  const siteErrors = validateSiteContracts({ overrideFixture: site });
  if (siteErrors.length) return siteErrors.map((error) => `source/site: ${error}`);
  const currentSite = overrideCurrentSiteFixture ?? site;
  if (overrideCurrentSiteFixture) {
    const currentErrors = validateSiteContracts({ overrideFixture: currentSite });
    if (currentErrors.length) return currentErrors.map((error) => `source/current-site: ${error}`);
  }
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
    const rejectedIds = new Set(fixture.events.map((event) => event.eventId));
    const rejectedCases = new Set();
    for (const item of fixture.rejectedEvents) {
      const version = item.envelope.schemaVersion;
      const validate = version === 2 ? validateHuman : version === 1 ? validateSystem : null;
      const expected = validate ? "malformed-visible" : "unsupported-visible";
      if (rejectedIds.has(item.envelope.eventId) || rejectedCases.has(item.caseId)) return [`rejectedEvents/${item.caseId}: repeated accepted/rejected event or failure identity`];
      rejectedIds.add(item.envelope.eventId);
      rejectedCases.add(item.caseId);
      if (item.progress.state !== expected || validate?.(item.envelope)) return [`rejectedEvents/${item.caseId}: recoverable failure must match an actually unsupported or malformed envelope`];
    }
  } catch (error) { return [`communications/schema: ${error.message}`]; }
  return semanticErrors(fixture, site, currentSite);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateCommunications();
  if (errors.length) { console.error(`Communications validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Communications fixture validation passed: system sources, scoped notices, independent consumer progress and channel outcomes are coherent.");
}
