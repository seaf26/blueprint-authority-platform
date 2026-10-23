import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { deriveCommittedEffect as deriveAccessEffect } from "./validate-access-delegation.mjs";
import { commitDerivedEffect, deriveCommittedEffect as deriveRecoveryEffect } from "./validate-company-verification-recovery.mjs";
import { commitFirstAdministratorEffect, deriveFirstAdministratorEffect } from "./validate-first-administrator.mjs";
import { commitInvalidationEffect, commitProtectedAdministrationEffect, deriveInvalidationEffect, deriveProtectedAdministrationEffect } from "./validate-session-protected-admin.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "company-event-notification.fixture.json");
const schemaId = "https://blueprint-authority.local/contracts/company-event-notification-fixture/v1";
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const sourcePaths = {
  "access-delegation": join(root, "fixtures", "access-delegation.fixture.json"),
  "company-verification-recovery": join(root, "fixtures", "company-verification-recovery.fixture.json"),
  "first-administrator": join(root, "fixtures", "first-administrator.fixture.json"),
  "session-protected-administration": join(root, "fixtures", "session-protected-admin.fixture.json"),
};
const fingerprint = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const same = (left, right) => isDeepStrictEqual(left, right);

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(join(root, "schemas")).filter((file) => file.endsWith(".json")).sort()) ajv.addSchema(readJson(join(root, "schemas", name)));
  return ajv;
}

function sourceFixtures(overrides = {}) {
  return Object.fromEntries(Object.entries(sourcePaths).map(([name, path]) => [name, overrides[name] ?? readJson(path)]));
}

function sourceEvent(producer, sourceId, outbox, rawIdentity, companyId) {
  return {
    producer, sourceId, rawIdentity, stableIdentity: stableCompanyEventIdentity(producer, rawIdentity),
    type: outbox.type, version: outbox.version, companyId, body: structuredClone(outbox),
    sourceFingerprint: fingerprint(outbox),
  };
}

export const stableCompanyEventIdentity = (producer, rawIdentity) => `${producer}:${rawIdentity}`;

// This only consumes each producer's already-derived committed effect. It never
// authorises, repeats, or replays the original producer mutation.
export function deriveCommittedCompanyEvents(overrides = {}) {
  const sources = sourceFixtures(overrides);
  const accessCommand = sources["access-delegation"].commands.find((item) => item.id === "INVITATION-CREATE-VALID");
  const access = accessCommand && deriveAccessEffect(sources["access-delegation"], accessCommand);
  const recoveryCommand = sources["company-verification-recovery"].commands.find((item) => item.id === "command:case-containment");
  const recoveryEffect = recoveryCommand && deriveRecoveryEffect(sources["company-verification-recovery"], recoveryCommand);
  const recovery = recoveryEffect && commitDerivedEffect(sources["company-verification-recovery"], recoveryEffect);
  const firstCommand = sources["first-administrator"].commands.find((item) => item.id === "command:activate:owner-a");
  const firstEffect = firstCommand && deriveFirstAdministratorEffect(sources["first-administrator"], firstCommand);
  const first = firstEffect && commitFirstAdministratorEffect(sources["first-administrator"], firstEffect);
  const sessionDecision = sources["session-protected-administration"].protectedDecisions.find((item) => item.id === "ADMIN-ALLOW");
  const protectedEffect = sessionDecision && deriveProtectedAdministrationEffect(sources["session-protected-administration"], sessionDecision);
  const protectedCommit = protectedEffect && commitProtectedAdministrationEffect(sources["session-protected-administration"], protectedEffect);
  const invalidation = sources["session-protected-administration"].invalidations.find((item) => item.id === "INVALIDATE-ALLOW");
  const invalidationEffect = invalidation && deriveInvalidationEffect(sources["session-protected-administration"], invalidation);
  const invalidationCommit = invalidationEffect && commitInvalidationEffect(sources["session-protected-administration"], invalidationEffect);

  const events = [];
  if (access) events.push(sourceEvent("access-delegation", accessCommand.id, access.outbox, access.outbox.eventId, access.outbox.companyId));
  if (recovery?.committed) events.push(sourceEvent("company-verification-recovery", recoveryCommand.id, recoveryEffect.outbox, recoveryEffect.outbox.eventId, recoveryEffect.outbox.companyId));
  if (first?.committed) events.push(sourceEvent("first-administrator", firstCommand.id, firstEffect.outbox, firstEffect.outbox.eventId, firstEffect.outbox.companyId));
  if (protectedCommit?.committed) events.push(sourceEvent("session-protected-administration", sessionDecision.id, protectedEffect.outbox, `decision:${sessionDecision.id}`, protectedEffect.outbox.companyId));
  if (invalidationCommit?.committed) events.push(sourceEvent("session-protected-administration", invalidation.id, invalidationEffect.outbox, `invalidation:${invalidation.id}`, null));
  return { events, sources, effects: { access, recoveryEffect, recovery, firstEffect, first, protectedEffect, protectedCommit, invalidationEffect, invalidationCommit } };
}

function companyForEvent(event, fixture, sources) {
  if (event.companyId) return event.companyId;
  const binding = fixture.scopeBindings.find((item) => item.sourceId === event.sourceId);
  const mapping = sources["session-protected-administration"].companyMappings.find((item) => item.authorityCompanyId === binding?.authorityCompanyId && item.version === binding?.companyMappingVersion);
  return mapping?.authorityCompanyId === binding?.authorityCompanyId ? binding.authorityCompanyId : null;
}

function recipientAllowed(fixture, route, recipientId) {
  const recipient = fixture.recipients.find((item) => item.id === recipientId);
  if (!recipient || recipient.companyId !== route.companyId) return false;
  const intentAllowed = route.purpose === "company-administration"
    ? recipient.status === "active" && recipient.ordinaryPurposes.includes(route.purpose)
    : recipient.securityWarningEligible === true;
  return intentAllowed && route.channels.every((channel) => recipient.destinations.some((destination) => destination.channel === channel && destination.status === "active" && destination.verified === true));
}

export function deriveNotificationLedger(fixture, overrides = {}) {
  const { events, sources } = deriveCommittedCompanyEvents(overrides);
  const progress = [];
  const notices = [];
  for (const binding of fixture.sources) {
    const event = events.find((item) => item.producer === binding.producer && item.sourceId === binding.sourceId);
    if (!event) continue;
    const companyId = companyForEvent(event, fixture, sources);
    for (const routeId of binding.requiredRouteIds) {
      const route = fixture.routing.find((item) => item.id === routeId);
      if (!route || route.producer !== event.producer || route.eventType !== event.type || route.companyId !== companyId) continue;
      const state = route.state === "routing-unresolved" ? "routing-unresolved" : "processed";
      progress.push({ stableIdentity: event.stableIdentity, routeId: route.id, routeVersion: route.version, sourceFingerprint: event.sourceFingerprint, state, acknowledged: state === "processed" });
      if (state !== "processed") continue;
      for (const recipientId of route.recipientIds) {
        if (!recipientAllowed(fixture, route, recipientId)) continue;
        notices.push({ noticeId: `notice:${event.stableIdentity}:${route.id}:${recipientId}`, stableIdentity: event.stableIdentity, routeId: route.id, routeVersion: route.version, recipientId, purpose: route.purpose, projection: { kind: route.purpose === "security-warning" ? "security-warning" : "company-event", eventType: event.type } });
      }
    }
  }
  return { events, progress, notices };
}

export function deriveCompanyNoticeAccess(fixture, request, overrides = {}) {
  const { notices } = deriveNotificationLedger(fixture, overrides);
  const visible = notices.filter((notice) => {
    const route = fixture.routing.find((item) => item.id === notice.routeId);
    return notice.recipientId === request.recipientId && route && recipientAllowed(fixture, route, request.recipientId);
  });
  const target = visible.find((notice) => notice.noticeId === request.requestedNoticeId);
  if (request.operation === "list" || request.operation === "digest") return { expected: visible.length ? "allowed" : "denied", result: { noticeIds: visible.map((item) => item.noticeId) } };
  if (request.operation === "count") return { expected: "allowed", result: { count: visible.length } };
  if (!target) return { expected: "denied", result: request.operation === "attachment" ? { fileVersionIds: [] } : { noticeIds: [] } };
  if (request.operation === "attachment") return { expected: "allowed", result: { fileVersionIds: [] } };
  return { expected: "allowed", result: { noticeIds: [target.noticeId], projections: [target.projection] } };
}

export function deriveNotificationInteraction(fixture, interaction, overrides = {}) {
  if (interaction.kind === "operational-replay") return { businessEffect: "none", contentDisclosure: "none" };
  const { notices } = deriveNotificationLedger(fixture, overrides);
  const notice = notices.find((item) => item.noticeId === interaction.noticeId);
  const route = fixture.routing.find((item) => item.id === notice?.routeId);
  return { businessEffect: "none", contentDisclosure: notice && route && recipientAllowed(fixture, route, notice.recipientId) ? "current-scoped" : "none" };
}

function semanticErrors(fixture, overrides) {
  const errors = [];
  const { events, sources, effects } = deriveCommittedCompanyEvents(overrides);
  const expected = deriveNotificationLedger(fixture, overrides);
  const accessEvidence = fixture.historicalAccessEvidence;
  if (!effects.access || !same(accessEvidence.audit, effects.access.audit) || !same(accessEvidence.outbox, effects.access.outbox) || !same(accessEvidence.receipt, effects.access.receipt)) errors.push("historicalAccessEvidence: must exactly match the source-derived access audit/outbox/receipt; committed:true is insufficient");
  if (![effects.recovery?.committed, effects.first?.committed, effects.protectedCommit?.committed, effects.invalidationCommit?.committed].every(Boolean)) errors.push("sources: every supported producer must commit through its accepted simulator");
  if (events.length !== fixture.sources.length) errors.push("sources: each declared source must resolve to one actual committed producer event");
  const routeIds = new Set();
  for (const route of fixture.routing) {
    if (routeIds.has(route.id)) errors.push(`routing/${route.id}: duplicate rule`);
    routeIds.add(route.id);
    if (route.state === "routing-unresolved" && (route.recipientIds.length || route.channels.length)) errors.push(`routing/${route.id}: unresolved route cannot invent recipients or channels`);
    if (route.state === "ready" && (!route.recipientIds.length || !route.channels.length)) errors.push(`routing/${route.id}: missing mapping is unresolved, not delivered-to-nobody`);
  }
  for (const source of fixture.sources) if (!source.requiredRouteIds.every((id) => routeIds.has(id))) errors.push(`sources/${source.id}: required route is unknown`);
  for (const event of events) if (event.body.eventId && event.body.eventId !== event.rawIdentity) errors.push(`events/${event.sourceId}: original producer event identity changed`);
  if (new Set(events.map((event) => event.stableIdentity)).size !== events.length) errors.push("events: producer-qualified stable identities must be unique");
  if (!same(fixture.consumerProgress, expected.progress)) errors.push("consumerProgress: checkpoints must bind consumer route/version, producer-qualified identity and real source fingerprint; unresolved work remains unacknowledged");
  if (!same(fixture.notices, expected.notices)) errors.push("notices: one current-eligible logical notice per exact route identity is required");
  const noticeIds = new Set();
  for (const notice of fixture.notices) {
    if (noticeIds.has(notice.noticeId)) errors.push(`notices/${notice.noticeId}: duplicate logical notice`);
    noticeIds.add(notice.noticeId);
    const serialized = JSON.stringify(notice.projection);
    for (const forbidden of ["capabilities", "evidence", "checksum", "destination", "token", "secret"]) if (serialized.toLowerCase().includes(forbidden)) errors.push(`notices/${notice.noticeId}: projection leaks ${forbidden}`);
  }
  const attemptsByChannel = new Map();
  for (const attempt of fixture.attempts) {
    const notice = fixture.notices.find((item) => item.noticeId === attempt.noticeId);
    const route = fixture.routing.find((item) => item.id === notice?.routeId);
    if (!notice || !route?.channels.includes(attempt.channel)) { errors.push(`attempts/${attempt.attemptId}: unknown notice or unrouted channel`); continue; }
    const key = `${attempt.noticeId}:${attempt.channel}`;
    const values = attemptsByChannel.get(key) ?? []; values.push(attempt); attemptsByChannel.set(key, values);
    if (attempt.attemptId !== `channel:${attempt.noticeId}:${attempt.channel}:${attempt.attemptNumber}`) errors.push(`attempts/${attempt.attemptId}: unstable attempt identity`);
    if (attempt.channel === "in-app" && (attempt.state !== "persisted-in-app" || attempt.providerReceiptRef || attempt.deliveryEvidenceRef)) errors.push(`attempts/${attempt.attemptId}: in-app persistence is not provider delivery`);
    if (attempt.channel === "email" && attempt.state === "evidenced-delivered" && !attempt.deliveryEvidenceRef) errors.push(`attempts/${attempt.attemptId}: delivered email lacks evidence`);
    if (attempt.channel === "email" && attempt.state === "provider-accepted" && !attempt.providerReceiptRef) errors.push(`attempts/${attempt.attemptId}: provider acceptance lacks receipt`);
    if (attempt.state === "acceptance-uncertain" && (attempt.providerReceiptRef || attempt.deliveryEvidenceRef)) errors.push(`attempts/${attempt.attemptId}: uncertain acceptance cannot claim delivery`);
  }
  for (const notice of fixture.notices) {
    const route = fixture.routing.find((item) => item.id === notice.routeId);
    for (const channel of route.channels) if (!attemptsByChannel.has(`${notice.noticeId}:${channel}`)) errors.push(`notices/${notice.noticeId}: current routed channel lacks an outcome`);
  }
  for (const [key, attempts] of attemptsByChannel) {
    attempts.sort((a, b) => a.attemptNumber - b.attemptNumber);
    if (attempts.some((attempt, index) => attempt.attemptNumber !== index + 1) || attempts.slice(1).some((attempt, index) => attempts[index].state !== "failed")) errors.push(`attempts/${key}: retry requires prior evidenced failure; acceptance uncertainty remains unresolved`);
  }
  for (const accessCase of fixture.accessCases) {
    const derived = deriveCompanyNoticeAccess(fixture, accessCase, overrides);
    if (accessCase.expected !== derived.expected || !same(accessCase.declaredResult, derived.result)) errors.push(`accessCases/${accessCase.id}: must use current recipient, scope and destination eligibility`);
  }
  for (const interaction of fixture.interactions) {
    if (!noticeIds.has(interaction.noticeId)) errors.push(`interactions/${interaction.kind}: unknown notice`);
    const derived = deriveNotificationInteraction(fixture, interaction, overrides);
    if (!same({ businessEffect: interaction.businessEffect, contentDisclosure: interaction.contentDisclosure }, derived)) errors.push(`interactions/${interaction.kind}: notification interaction cannot complete business work, lift holds, restore authority or disclose replay content`);
  }
  const requiredDependencies = [
    "Company recipient/channel/template matrix, destination verification, invitation delivery, provider/retry/retention/lease/replay policies and runtime races remain unresolved.",
    "Trusted routing and destination facts are synthetic inputs, never production defaults.",
    "This adapter does not prove live SQL concurrency, provider delivery, browser/runtime authentication or operational checkpoint leasing.",
  ];
  for (const dependency of requiredDependencies) if (!fixture.unresolvedDependencies.includes(dependency)) errors.push(`unresolvedDependencies: missing ${dependency}`);
  return errors;
}

export function validateCompanyEventNotification({ overrideFixture, overrideSources } = {}) {
  const fixture = overrideFixture ?? readJson(fixturePath);
  try {
    const ajv = validator(); const validate = ajv.getSchema(schemaId);
    if (!validate) return [`schema: missing ${schemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `company-event-notification/schema${error.instancePath || "/"}: ${error.message}`);
  } catch (error) { return [`company-event-notification/schema: ${error.message}`]; }
  return semanticErrors(fixture, overrideSources);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateCompanyEventNotification();
  if (errors.length) { console.error(`Company event notification validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Company event notification validation passed: committed producer provenance, current safe routing, checkpoints and channel outcomes are coherent.");
}
