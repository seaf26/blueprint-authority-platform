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
const trustedCaptures = new WeakSet();
function freezeCapture(value, visited = new WeakSet()) {
  if (!value || typeof value !== "object" || visited.has(value)) return value;
  visited.add(value);
  for (const item of Object.values(value)) freezeCapture(item, visited);
  return Object.freeze(value);
}

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(join(root, "schemas")).filter((file) => file.endsWith(".json")).sort()) ajv.addSchema(readJson(join(root, "schemas", name)));
  return ajv;
}

function sourceFixtures(overrides = {}) {
  return Object.fromEntries(Object.entries(sourcePaths).map(([name, path]) => [name, structuredClone(overrides[name] ?? readJson(path))]));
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
export function deriveCommittedCompanyEvents(overrides = {}, historicalAccessEvidence = readJson(fixturePath).historicalAccessEvidence, historicalGrantEvidence = readJson(fixturePath).historicalGrantEvidence) {
  const sources = sourceFixtures(overrides);
  const accessCommand = sources["access-delegation"].commands.find((item) => item.id === "INVITATION-CREATE-VALID");
  const access = accessCommand && deriveAccessEffect(sources["access-delegation"], accessCommand);
  const grantCommand = sources["access-delegation"].commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID");
  const accessGrant = grantCommand && deriveAccessEffect(sources["access-delegation"], grantCommand);
  const recoveryCommand = sources["company-verification-recovery"].commands.find((item) => item.id === "command:case-containment");
  const recoveryEffect = recoveryCommand && deriveRecoveryEffect(sources["company-verification-recovery"], recoveryCommand);
  const recovery = recoveryEffect && commitDerivedEffect(sources["company-verification-recovery"], recoveryEffect);
  const companyAccessCommand = sources["company-verification-recovery"].commands.find((item) => item.id === "command:case-replacement");
  const companyAccessEffect = companyAccessCommand && deriveRecoveryEffect(sources["company-verification-recovery"], companyAccessCommand);
  const companyAccess = companyAccessEffect && commitDerivedEffect(sources["company-verification-recovery"], companyAccessEffect);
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
  const accessCommitted = access && historicalAccessEvidence?.sourceId === "source-access-invitation" && same(historicalAccessEvidence.audit, access.audit) && same(historicalAccessEvidence.outbox, access.outbox) && same(historicalAccessEvidence.receipt, access.receipt);
  if (accessCommitted) events.push(sourceEvent("access-delegation", accessCommand.id, historicalAccessEvidence.outbox, historicalAccessEvidence.outbox.eventId, historicalAccessEvidence.outbox.companyId));
  const grantCommitted = accessGrant && historicalGrantEvidence?.sourceId === "source-access-grant" && same(historicalGrantEvidence.audit, accessGrant.audit) && same(historicalGrantEvidence.outbox, accessGrant.outbox) && same(historicalGrantEvidence.receipt, accessGrant.receipt);
  if (grantCommitted) events.push(sourceEvent("access-delegation", grantCommand.id, historicalGrantEvidence.outbox, historicalGrantEvidence.outbox.eventId, historicalGrantEvidence.outbox.companyId));
  const recordKey = (record) => record?.commandId ?? record?.decisionId ?? record?.invalidationId;
  const oneExact = (records, expected) => records.filter((item) => recordKey(item) === recordKey(expected)).length === 1 &&
    same(records.find((item) => recordKey(item) === recordKey(expected)), expected);
  const committedOutbox = (commit, effect) => commit?.committed && oneExact(commit.fixture.outboxEvents, effect.outbox) &&
    oneExact(commit.fixture.committedAudits, effect.audit) && oneExact(commit.fixture.committedReceipts, effect.receipt) ? effect.outbox : null;
  const recoveryOutbox = committedOutbox(recovery, recoveryEffect);
  const companyAccessOutbox = committedOutbox(companyAccess, companyAccessEffect);
  const firstOutbox = committedOutbox(first, firstEffect);
  const protectedOutbox = committedOutbox(protectedCommit, protectedEffect);
  const invalidationOutbox = committedOutbox(invalidationCommit, invalidationEffect);
  if (recoveryOutbox) events.push(sourceEvent("company-verification-recovery", recoveryCommand.id, recoveryOutbox, recoveryOutbox.eventId, recoveryOutbox.companyId));
  if (companyAccessOutbox) events.push(sourceEvent("company-verification-recovery", companyAccessCommand.id, companyAccessOutbox, companyAccessOutbox.eventId, companyAccessOutbox.companyId));
  if (firstOutbox) events.push(sourceEvent("first-administrator", firstCommand.id, firstOutbox, firstOutbox.eventId, firstOutbox.companyId));
  if (protectedOutbox) events.push(sourceEvent("session-protected-administration", sessionDecision.id, protectedOutbox, `decision:${sessionDecision.id}`, protectedOutbox.companyId));
  if (invalidationOutbox) events.push(sourceEvent("session-protected-administration", invalidation.id, invalidationOutbox, `invalidation:${invalidation.id}`, null));
  const capture = freezeCapture({ events, sources, effects: { access, accessGrant, recoveryEffect, recovery, companyAccessEffect, companyAccess, firstEffect, first, protectedEffect, protectedCommit, invalidationEffect, invalidationCommit } });
  trustedCaptures.add(capture);
  return capture;
}

function companyForEvent(event, fixture, sources) {
  if (event.companyId) return event.companyId;
  const bindings = fixture.scopeBindings.filter((item) => item.producer === event.producer && item.sourceId === event.sourceId);
  if (bindings.length !== 1) return null;
  const binding = bindings[0];
  const mappings = sources["session-protected-administration"].companyMappings.filter((item) => item.authorityCompanyId === binding.authorityCompanyId || item.publicCompanyId === binding.publicCompanyId);
  const accounts = sources["session-protected-administration"].authoritySnapshot.accounts.filter((item) => item.id === binding.targetAccountId);
  return mappings.length === 1 && mappings[0].authorityCompanyId === binding.authorityCompanyId && mappings[0].publicCompanyId === binding.publicCompanyId &&
    mappings[0].version === binding.companyMappingVersion && accounts.length === 1 && accounts[0].companyIds.includes(binding.authorityCompanyId) &&
    binding.targetAccountId === event.body.targetAccountId && binding.sourceRef === event.body.sourceRef && binding.sourceVersion === event.body.sourceVersion
    ? binding.authorityCompanyId : null;
}

function currentAuthority(fixture, route, recipientId) {
  const recipients = fixture.recipients.filter((item) => item.id === recipientId);
  if (recipients.length !== 1 || recipients[0].companyId !== route.companyId) return false;
  const recipient = recipients[0];
  const facts = (fixture.authorityFacts ?? []).filter((item) => item.recipientId === recipientId && item.stableIdentity === route.stableIdentity &&
    item.sourceFingerprint === route.sourceFingerprint && item.companyId === route.companyId && item.purpose === route.purpose);
  const valid = facts.some((item) => item.status === "current" && item.kind === (route.purpose === "security-warning" ? "minimal-security" : "ordinary-disclosure"));
  return valid && (route.purpose === "security-warning" ? recipient.status !== "revoked" : recipient.status === "active");
}

function safeDestination(fixture, route, recipientId, channel) {
  if (!currentAuthority(fixture, route, recipientId)) return null;
  const recipient = fixture.recipients.find((item) => item.id === recipientId);
  const destinations = recipient.destinations.filter((item) => item.channel === channel && item.status === "active" && item.verified === true);
  return destinations.length === 1 ? destinations[0] : null;
}

export function deriveNotificationLedger(fixture, overrides = {}, historicalCapture) {
  if (historicalCapture && !trustedCaptures.has(historicalCapture)) throw new TypeError("historicalCapture must come from accepted producer derivation");
  const { events, sources } = historicalCapture ?? deriveCommittedCompanyEvents(overrides, fixture.historicalAccessEvidence, fixture.historicalGrantEvidence);
  const progress = [];
  const notices = [];
  for (const binding of fixture.sources) {
    const event = events.find((item) => item.producer === binding.producer && item.sourceId === binding.sourceId);
    if (!event) continue;
    const companyId = companyForEvent(event, fixture, sources);
    for (const routeId of binding.requiredRouteIds) {
      const route = fixture.routing.find((item) => item.id === routeId);
      if (!route) continue;
      const exact = route.producer === event.producer && route.eventType === event.type && route.eventVersion === event.version &&
        route.stableIdentity === event.stableIdentity && route.sourceFingerprint === event.sourceFingerprint && route.companyId === companyId;
      const knownRecipients = route.recipientIds.every((id) => fixture.recipients.filter((item) => item.id === id && item.companyId === route.companyId).length === 1);
      const state = exact && route.state === "ready" && ["company-administration", "security-warning"].includes(route.purpose) && knownRecipients && route.recipientIds.length && route.channels.length ? "processed" : "routing-unresolved";
      progress.push({ consumerId: "company-notification/v1", stableIdentity: event.stableIdentity, eventVersion: event.version, routeId: route.id, routeVersion: route.version, sourceFingerprint: event.sourceFingerprint, state, acknowledged: state === "processed" });
      if (state !== "processed") continue;
      for (const recipientId of route.recipientIds) {
        notices.push({ noticeId: `notice:${event.stableIdentity}:${route.purpose}:${recipientId}`, stableIdentity: event.stableIdentity, routeId: route.id, routeVersion: route.version, recipientId, purpose: route.purpose, projection: { kind: route.purpose === "security-warning" ? "security-warning" : "company-event", eventType: event.type } });
      }
    }
  }
  return { events, progress, notices };
}

export function deriveCompanyNoticeAccess(fixture, request, overrides = {}, historicalCapture) {
  if (!["list", "count", "digest", "open", "attachment"].includes(request.operation)) return { expected: "denied", result: { noticeIds: [] } };
  const { notices } = deriveNotificationLedger(fixture, overrides, historicalCapture);
  const visible = notices.filter((notice) => {
    const route = fixture.routing.find((item) => item.id === notice.routeId);
    return notice.recipientId === request.recipientId && route && currentAuthority(fixture, route, request.recipientId) &&
      (route.purpose !== "security-warning" || safeDestination(fixture, route, request.recipientId, "in-app"));
  });
  const target = visible.find((notice) => notice.noticeId === request.requestedNoticeId);
  if (request.operation === "list" || request.operation === "digest") return { expected: visible.length ? "allowed" : "denied", result: { noticeIds: visible.map((item) => item.noticeId) } };
  if (request.operation === "count") return { expected: "allowed", result: { count: visible.length } };
  if (!target) return { expected: "denied", result: request.operation === "attachment" ? { fileVersionIds: [] } : { noticeIds: [] } };
  if (request.operation === "attachment") return { expected: "denied", result: { fileVersionIds: [] } };
  return { expected: "allowed", result: { noticeIds: [target.noticeId], projections: [target.projection] } };
}

export function deriveNotificationInteraction(fixture, interaction, overrides = {}, historicalCapture) {
  if (interaction.kind === "operational-replay") return { businessEffect: "none", contentDisclosure: "none" };
  if (!["read", "click", "ack", "delayed-event"].includes(interaction.kind)) return { businessEffect: "none", contentDisclosure: "none" };
  const { notices } = deriveNotificationLedger(fixture, overrides, historicalCapture);
  const notice = notices.find((item) => item.noticeId === interaction.noticeId);
  const route = fixture.routing.find((item) => item.id === notice?.routeId);
  return { businessEffect: "none", contentDisclosure: notice && route && interaction.actorRecipientId === notice.recipientId && currentAuthority(fixture, route, notice.recipientId) &&
    (route.purpose !== "security-warning" || safeDestination(fixture, route, notice.recipientId, "in-app")) ? "current-scoped" : "none" };
}

const routeForNotice = (fixture, notice) => fixture.routing.find((item) => item.id === notice.routeId);

export function deriveCompanyChannelDecision(fixture, noticeId, channel, historicalCapture) {
  const notice = fixture.notices.find((item) => item.noticeId === noticeId);
  if (!notice || !deriveNotificationLedger(fixture, {}, historicalCapture).notices.some((item) => same(item, notice))) return { state: "unresolved" };
  const route = notice && routeForNotice(fixture, notice);
  if (!route || !route.channels.includes(channel)) return { state: "unresolved" };
  const attempts = fixture.attempts.filter((item) => item.noticeId === noticeId && item.channel === channel).sort((a, b) => a.attemptNumber - b.attemptNumber);
  const last = attempts.at(-1);
  if (["persisted-in-app", "provider-accepted", "evidenced-delivered"].includes(last?.state)) return { state: "already-recorded" };
  if (last?.state === "acceptance-uncertain") {
    const reconciliations = fixture.reconciliations.filter((item) => item.attemptId === last.attemptId && item.noticeId === noticeId && item.channel === channel);
    if (reconciliations.length !== 1) return { state: "await-reconciliation" };
    if (reconciliations[0].outcome === "confirmed-accepted") {
      const evidence = fixture.providerEvidence.filter((item) => item.attemptId === last.attemptId && item.noticeId === noticeId &&
        item.channel === channel && item.providerReceiptRef === reconciliations[0].providerReceiptRef && item.outcome === "provider-accepted");
      return evidence.length === 1 ? { state: "already-recorded" } : { state: "await-reconciliation" };
    }
    if (reconciliations[0].outcome !== "confirmed-not-accepted") return { state: "await-reconciliation" };
  }
  const destination = safeDestination(fixture, route, notice.recipientId, channel);
  return destination ? { state: "eligible", destinationVersion: destination.version } : { state: "withheld" };
}

function semanticErrors(fixture, overrides) {
  const errors = [];
  const historicalCapture = deriveCommittedCompanyEvents(overrides, fixture.historicalAccessEvidence, fixture.historicalGrantEvidence);
  const { events, sources, effects } = historicalCapture;
  const expected = deriveNotificationLedger(fixture, overrides, historicalCapture);
  const accessEvidence = fixture.historicalAccessEvidence;
  if (accessEvidence.sourceId !== "source-access-invitation" || !effects.access || !same(accessEvidence.audit, effects.access.audit) || !same(accessEvidence.outbox, effects.access.outbox) || !same(accessEvidence.receipt, effects.access.receipt)) errors.push("historicalAccessEvidence: must exactly match the source-derived access audit/outbox/receipt; committed:true is insufficient");
  const grantEvidence = fixture.historicalGrantEvidence;
  if (grantEvidence.sourceId !== "source-access-grant" || !effects.accessGrant || !same(grantEvidence.audit, effects.accessGrant.audit) || !same(grantEvidence.outbox, effects.accessGrant.outbox) || !same(grantEvidence.receipt, effects.accessGrant.receipt)) errors.push("historicalGrantEvidence: must exactly match the source-derived grant audit/outbox/receipt");
  if (![effects.recovery?.committed, effects.companyAccess?.committed, effects.first?.committed, effects.protectedCommit?.committed, effects.invalidationCommit?.committed].every(Boolean)) errors.push("sources: every supported producer must commit through its accepted simulator");
  if (events.length !== fixture.sources.length) errors.push("sources: each declared source must resolve to one actual committed producer event");
  const unique = (label, keys) => { if (new Set(keys).size !== keys.length) errors.push(`${label}: duplicate or conflicting identity`); };
  unique("sources", fixture.sources.map((item) => `${item.producer}:${item.sourceId}`));
  unique("source declarations", fixture.sources.map((item) => item.id));
  unique("scopeBindings", fixture.scopeBindings.map((item) => `${item.producer}:${item.sourceId}`));
  unique("recipients", fixture.recipients.map((item) => item.id));
  unique("authorityFacts", fixture.authorityFacts.map((item) => item.id));
  unique("consumerProgress", fixture.consumerProgress.map((item) => `${item.consumerId}:${item.stableIdentity}:${item.routeId}:${item.routeVersion}`));
  unique("attempts", fixture.attempts.map((item) => item.attemptId));
  unique("provider receipts", [...fixture.attempts, ...fixture.reconciliations].filter((item) => item.providerReceiptRef).map((item) => item.providerReceiptRef));
  unique("reconciliations", fixture.reconciliations.map((item) => item.attemptId));
  unique("reconciliation evidence", fixture.reconciliations.map((item) => item.evidenceRef));
  unique("providerEvidence attempts", fixture.providerEvidence.map((item) => item.attemptId));
  unique("providerEvidence receipts", fixture.providerEvidence.map((item) => item.providerReceiptRef));
  for (const reconciliation of fixture.reconciliations) {
    const prior = fixture.attempts.filter((item) => item.attemptId === reconciliation.attemptId && item.noticeId === reconciliation.noticeId && item.channel === reconciliation.channel);
    if (prior.length !== 1 || prior[0].state !== "acceptance-uncertain" ||
      (reconciliation.outcome === "confirmed-accepted") !== Boolean(reconciliation.providerReceiptRef)) errors.push(`reconciliations/${reconciliation.attemptId}: foreign or unsupported uncertain-attempt resolution`);
  }
  for (const evidence of fixture.providerEvidence) {
    const attempt = fixture.attempts.find((item) => item.attemptId === evidence.attemptId && item.noticeId === evidence.noticeId && item.channel === evidence.channel);
    const direct = attempt && ["provider-accepted", "evidenced-delivered"].includes(attempt.state) &&
      attempt.state === evidence.outcome && attempt.providerReceiptRef === evidence.providerReceiptRef && attempt.deliveryEvidenceRef === evidence.deliveryEvidenceRef;
    const reconciled = attempt?.state === "acceptance-uncertain" && evidence.outcome === "provider-accepted" &&
      fixture.reconciliations.some((item) => item.attemptId === evidence.attemptId && item.noticeId === evidence.noticeId &&
        item.channel === evidence.channel && item.outcome === "confirmed-accepted" && item.providerReceiptRef === evidence.providerReceiptRef);
    if (!direct && !reconciled) errors.push(`providerEvidence/${evidence.attemptId}: foreign or conflicting provider record`);
  }
  for (const source of fixture.sources) {
    const event = events.find((item) => item.producer === source.producer && item.sourceId === source.sourceId);
    if (!event || !source.requiredRouteIds.length) errors.push(`sources/${source.id}: missing committed event or required route`);
  }
  for (const binding of fixture.scopeBindings) {
    const event = events.find((item) => item.producer === binding.producer && item.sourceId === binding.sourceId);
    if (!event || event.companyId || companyForEvent(event, fixture, sources) !== binding.authorityCompanyId) errors.push(`scopeBindings/${binding.sourceId}: absent, foreign or conflicting trusted scope`);
  }
  const routeIds = new Set();
  for (const route of fixture.routing) {
    if (routeIds.has(route.id)) errors.push(`routing/${route.id}: duplicate rule`);
    routeIds.add(route.id);
    if (route.state === "routing-unresolved" && (route.purpose !== null || route.recipientIds.length || route.channels.length)) errors.push(`routing/${route.id}: unresolved route cannot invent purpose, recipients or channels`);
    if (route.state === "ready" && (!route.purpose || !route.recipientIds.length || !route.channels.length)) errors.push(`routing/${route.id}: missing mapping is unresolved, not delivered-to-nobody`);
    const matches = events.filter((event) => event.producer === route.producer && event.stableIdentity === route.stableIdentity && event.type === route.eventType && event.version === route.eventVersion && event.sourceFingerprint === route.sourceFingerprint && companyForEvent(event, fixture, sources) === route.companyId);
    if (matches.length !== 1) errors.push(`routing/${route.id}: route must bind one exact committed event, version, source payload and company`);
    if (route.state === "ready" && route.recipientIds.some((id) => fixture.recipients.filter((recipient) => recipient.id === id && recipient.companyId === route.companyId).length !== 1)) errors.push(`routing/${route.id}: missing or foreign named recipient`);
  }
  for (const source of fixture.sources) if (!source.requiredRouteIds.every((id) => routeIds.has(id)) ||
    source.requiredRouteIds.some((id) => fixture.sources.filter((other) => other.requiredRouteIds.includes(id)).length !== 1)) errors.push(`sources/${source.id}: required route is unknown or shared with another source`);
  for (const event of events) if (event.body.eventId && event.body.eventId !== event.rawIdentity) errors.push(`events/${event.sourceId}: original producer event identity changed`);
  if (new Set(events.map((event) => event.stableIdentity)).size !== events.length) errors.push("events: producer-qualified stable identities must be unique");
  if (!same(fixture.consumerProgress, expected.progress)) errors.push("consumerProgress: checkpoints must bind consumer route/version, producer-qualified identity and real source fingerprint; unresolved work remains unacknowledged");
  if (!same(fixture.notices, expected.notices)) errors.push("notices: historical logical notices must match exact committed routes without current-access erasure");
  unique("logical notices", fixture.notices.map((item) => `${item.stableIdentity}:${item.recipientId}:${item.purpose}`));
  for (const fact of fixture.authorityFacts) {
    const route = fixture.routing.find((item) => item.stableIdentity === fact.stableIdentity && item.sourceFingerprint === fact.sourceFingerprint && item.companyId === fact.companyId && item.purpose === fact.purpose && item.recipientIds.includes(fact.recipientId));
    if (!route || fact.kind !== (fact.purpose === "security-warning" ? "minimal-security" : "ordinary-disclosure")) errors.push(`authorityFacts/${fact.id}: foreign source, scope, recipient or purpose`);
  }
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
    if (attempt.channel === "email" && attempt.state === "persisted-in-app") errors.push(`attempts/${attempt.attemptId}: email cannot be in-app persisted`);
    if (attempt.channel === "in-app" && (attempt.state !== "persisted-in-app" || attempt.providerReceiptRef || attempt.deliveryEvidenceRef)) errors.push(`attempts/${attempt.attemptId}: in-app persistence is not provider delivery`);
    if (attempt.state === "failed" && (attempt.providerReceiptRef || attempt.deliveryEvidenceRef)) errors.push(`attempts/${attempt.attemptId}: failed attempt cannot claim provider acceptance`);
    if (attempt.channel === "email" && attempt.state === "evidenced-delivered" && !attempt.deliveryEvidenceRef) errors.push(`attempts/${attempt.attemptId}: delivered email lacks evidence`);
    if (attempt.channel === "email" && attempt.state === "provider-accepted" && !attempt.providerReceiptRef) errors.push(`attempts/${attempt.attemptId}: provider acceptance lacks receipt`);
    if (attempt.state === "acceptance-uncertain" && (attempt.providerReceiptRef || attempt.deliveryEvidenceRef)) errors.push(`attempts/${attempt.attemptId}: uncertain acceptance cannot claim delivery`);
    if (attempt.state === "evidenced-delivered" && !attempt.providerReceiptRef) errors.push(`attempts/${attempt.attemptId}: evidenced delivery lacks provider acceptance`);
    if (["provider-accepted", "evidenced-delivered"].includes(attempt.state) && fixture.providerEvidence.filter((item) =>
      item.attemptId === attempt.attemptId && item.noticeId === attempt.noticeId && item.channel === attempt.channel &&
      item.outcome === attempt.state && item.providerReceiptRef === attempt.providerReceiptRef && item.deliveryEvidenceRef === attempt.deliveryEvidenceRef).length !== 1)
      errors.push(`providerEvidence/${attempt.attemptId}: accepted or delivered state lacks exact independent evidence`);
  }
  for (const notice of fixture.notices) {
    const route = fixture.routing.find((item) => item.id === notice.routeId);
    for (const channel of route.channels) if (!attemptsByChannel.has(`${notice.noticeId}:${channel}`)) errors.push(`notices/${notice.noticeId}: current routed channel lacks an outcome`);
  }
  for (const [key, attempts] of attemptsByChannel) {
    attempts.sort((a, b) => a.attemptNumber - b.attemptNumber);
    if (attempts.some((attempt, index) => attempt.attemptNumber !== index + 1) || attempts.slice(1).some((attempt, index) => {
      const previous = attempts[index];
      return previous.state !== "failed" && !(previous.state === "acceptance-uncertain" && fixture.reconciliations.filter((item) =>
        item.attemptId === previous.attemptId && item.noticeId === previous.noticeId && item.channel === previous.channel && item.outcome === "confirmed-not-accepted").length === 1);
    })) errors.push(`attempts/${key}: retry requires prior evidenced failure or exact negative reconciliation; acceptance uncertainty remains unresolved`);
  }
  for (const accessCase of fixture.accessCases) {
    const derived = deriveCompanyNoticeAccess(fixture, accessCase, overrides, historicalCapture);
    if (accessCase.expected !== derived.expected || !same(accessCase.declaredResult, derived.result)) errors.push(`accessCases/${accessCase.id}: must use current recipient, scope and destination eligibility`);
  }
  for (const interaction of fixture.interactions) {
    if (!noticeIds.has(interaction.noticeId)) errors.push(`interactions/${interaction.kind}: unknown notice`);
    const derived = deriveNotificationInteraction(fixture, interaction, overrides, historicalCapture);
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
