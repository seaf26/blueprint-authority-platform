import assert from "node:assert/strict";
import test from "node:test";

import { readFileSync } from "node:fs";

import { deriveCommittedCompanyEvents, deriveCompanyChannelDecision, deriveCompanyNoticeAccess, deriveNotificationInteraction, deriveNotificationLedger, stableCompanyEventIdentity, validateCompanyEventNotification } from "./validate-company-event-notification.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/company-event-notification.fixture.json", import.meta.url), "utf8"));

test("company event notifications derive committed producer events without exposing private source bodies", () => {
  assert.deepEqual(validateCompanyEventNotification(), []);
});

test("producer-qualified identity keeps matching raw IDs separate and checkpoint fingerprints reject changed source payloads", () => {
  assert.notEqual(stableCompanyEventIdentity("access-delegation", "event:shared"), stableCompanyEventIdentity("first-administrator", "event:shared"));
  const sources = { "company-verification-recovery": JSON.parse(readFileSync(new URL("../fixtures/company-verification-recovery.fixture.json", import.meta.url), "utf8")) };
  sources["company-verification-recovery"].clock.now = "2026-10-23T10:01:00Z";
  const errors = validateCompanyEventNotification({ overrideSources: sources });
  assert.ok(errors.some((error) => error.includes("consumerProgress")), errors.join("\n"));
});

test("access delegation needs matching historical audit, outbox and receipt rather than a claimed commit", () => {
  const data = fixture();
  data.historicalAccessEvidence.outbox.companyId = "forged-company";
  const errors = validateCompanyEventNotification({ overrideFixture: data });
  assert.ok(errors.some((error) => error.includes("historicalAccessEvidence")), errors.join("\n"));
});

test("a ready route can persist while a required unresolved route stays unacknowledged", () => {
  const data = fixture();
  const checkpoints = data.consumerProgress.filter((item) => item.stableIdentity === "session-protected-administration:decision:ADMIN-ALLOW");
  assert.deepEqual(checkpoints.map((item) => [item.routeId, item.state, item.acknowledged]), [
    ["route-session-administration", "processed", true],
    ["route-session-administration-unresolved", "routing-unresolved", false],
  ]);
  assert.deepEqual(validateCompanyEventNotification({ overrideFixture: data }), []);
});

test("current ordinary authority gates list count digest open and attachment independently of historical persistence", () => {
  const data = fixture();
  const adaList = deriveCompanyNoticeAccess(data, { operation: "list", recipientId: "recipient:ada" });
  assert.deepEqual(adaList, { expected: "allowed", result: { noticeIds: [
    "notice:first-administrator:event:command:activate:owner-a:company-administration:recipient:ada",
    "notice:session-protected-administration:decision:ADMIN-ALLOW:company-administration:recipient:ada",
  ] } });
  assert.deepEqual(deriveCompanyNoticeAccess(data, { operation: "count", recipientId: "recipient:ada" }), { expected: "allowed", result: { count: 2 } });
  const open = deriveCompanyNoticeAccess(data, { operation: "open", recipientId: "recipient:ada", requestedNoticeId: adaList.result.noticeIds[0] });
  assert.equal(open.expected, "allowed");
  assert.deepEqual(open.result.projections, [{ kind: "company-event", eventType: "identity.first-administrator.activated" }]);
  const denied = structuredClone(data); denied.recipients.find((item) => item.id === "recipient:ada").status = "revoked";
  assert.deepEqual(deriveCompanyNoticeAccess(denied, { operation: "digest", recipientId: "recipient:ada" }), { expected: "denied", result: { noticeIds: [] } });
  assert.deepEqual(deriveCompanyNoticeAccess(denied, { operation: "attachment", recipientId: "recipient:ada", requestedNoticeId: adaList.result.noticeIds[0] }), { expected: "denied", result: { fileVersionIds: [] } });
});

test("a contained person can receive only a minimal safe security warning", () => {
  const data = fixture();
  const warning = data.notices.find((item) => item.recipientId === "recipient:compromised");
  assert.deepEqual(deriveCompanyNoticeAccess(data, { operation: "open", recipientId: "recipient:compromised", requestedNoticeId: warning.noticeId }), { expected: "allowed", result: { noticeIds: [warning.noticeId], projections: [{ kind: "security-warning", eventType: "identity.security.hold.committed" }] } });
  assert.deepEqual(deriveCompanyNoticeAccess(data, { operation: "attachment", recipientId: "recipient:compromised", requestedNoticeId: warning.noticeId }), { expected: "denied", result: { fileVersionIds: [] } });
});

test("notice interactions cannot advance business state or disclose operational replay content", () => {
  const data = fixture();
  assert.deepEqual(deriveNotificationInteraction(data, data.interactions.find((item) => item.kind === "read")), { businessEffect: "none", contentDisclosure: "current-scoped" });
  assert.deepEqual(deriveNotificationInteraction(data, data.interactions.find((item) => item.kind === "operational-replay")), { businessEffect: "none", contentDisclosure: "none" });
  const forged = fixture(); forged.interactions[0].contentDisclosure = "none";
  assert.ok(validateCompanyEventNotification({ overrideFixture: forged }).some((error) => error.includes("interactions/read")));
});

test("duplicate notices, foreign checkpoint receipts and uncertain retries are rejected", () => {
  const duplicate = fixture(); duplicate.notices.push(structuredClone(duplicate.notices[0]));
  assert.ok(validateCompanyEventNotification({ overrideFixture: duplicate }).some((error) => error.includes("duplicate logical notice")));
  const foreign = fixture(); foreign.consumerProgress[0].sourceFingerprint = "receipt-from-another-event";
  assert.ok(validateCompanyEventNotification({ overrideFixture: foreign }).some((error) => error.includes("consumerProgress")));
  const uncertain = fixture(); const email = uncertain.attempts.find((item) => item.state === "acceptance-uncertain");
  uncertain.attempts.push({ ...structuredClone(email), attemptId: `${email.attemptId}:retry`, attemptNumber: 2, state: "provider-accepted", providerReceiptRef: "foreign-retry" });
  assert.ok(validateCompanyEventNotification({ overrideFixture: uncertain }).some((error) => error.includes("acceptance uncertainty")));
});

test("all committed producer families are consumed through their actual accepted source outputs", () => {
  const { events } = deriveCommittedCompanyEvents();
  assert.deepEqual(events.map((event) => [event.producer, event.type]), [
    ["access-delegation", "access.invitation.issued"],
    ["access-delegation", "access.grant.changed"],
    ["company-verification-recovery", "identity.security.hold.committed"],
    ["company-verification-recovery", "identity.company-access.committed"],
    ["first-administrator", "identity.first-administrator.activated"],
    ["session-protected-administration", "session.protected-administration.authorized"],
    ["session-protected-administration", "session.targeted-invalidated"],
  ]);
});

test("grant and company-access commits enter separate unresolved routes until exact notice policy is supplied", () => {
  const data = fixture();
  const { events, effects } = deriveCommittedCompanyEvents();
  assert.equal(effects.accessGrant.outbox.type, "access.grant.changed");
  assert.equal(effects.companyAccess.committed, true);
  assert.equal(effects.companyAccess.fixture.outboxEvents.filter((item) => item.type === "identity.company-access.committed" && item.commandId === "command:case-replacement").length, 1);
  const selected = events.filter((item) => ["GRANT-ISSUE-DESIGN-VALID", "command:case-replacement"].includes(item.sourceId));
  assert.deepEqual(selected.map((item) => [item.sourceId, item.type, item.companyId]), [
    ["GRANT-ISSUE-DESIGN-VALID", "access.grant.changed", "company-design"],
    ["command:case-replacement", "identity.company-access.committed", "company-existing"],
  ]);
  const ledger = deriveNotificationLedger(data);
  assert.deepEqual(ledger.progress.filter((item) => ["route-access-grant-unresolved", "route-company-access-unresolved"].includes(item.routeId)).map((item) => [item.state, item.acknowledged]), [
    ["routing-unresolved", false], ["routing-unresolved", false],
  ]);
  assert.ok(!ledger.notices.some((item) => selected.some((event) => event.stableIdentity === item.stableIdentity)));
  const forged = fixture(); forged.historicalGrantEvidence.receipt.fingerprint = "forged";
  assert.ok(validateCompanyEventNotification({ overrideFixture: forged }).some((error) => error.includes("historicalGrantEvidence")));
  const rejected = JSON.parse(readFileSync(new URL("../fixtures/company-verification-recovery.fixture.json", import.meta.url), "utf8"));
  rejected.committedReceipts.push({ caseId: "case-replacement", idempotencyKey: "idempotency:case-replacement" });
  assert.ok(!deriveCommittedCompanyEvents({ "company-verification-recovery": rejected }).events.some((item) => item.sourceId === "command:case-replacement"));
});

test("current revocation hides content without erasing historical notices or rerunning the producer", () => {
  const data = fixture();
  const originalNoticeIds = data.notices.map((notice) => notice.noticeId);
  data.recipients.find((item) => item.id === "recipient:ada").status = "revoked";
  assert.deepEqual(deriveNotificationLedger(data).notices.map((notice) => notice.noticeId), originalNoticeIds);
  assert.deepEqual(deriveCompanyNoticeAccess(data, { operation: "count", recipientId: "recipient:ada" }), { expected: "allowed", result: { count: 0 } });
});

test("retry consumes a frozen historical commit capture after the original actor loses authority", () => {
  const captured = deriveCommittedCompanyEvents();
  const changed = JSON.parse(readFileSync(new URL("../fixtures/access-delegation.fixture.json", import.meta.url), "utf8"));
  changed.commands.find((item) => item.id === "INVITATION-CREATE-VALID").actorAccountId = "account:revoked-after-commit";
  assert.ok(!deriveCommittedCompanyEvents({ "access-delegation": changed }).events.some((item) => item.sourceId === "INVITATION-CREATE-VALID"));
  const data = fixture();
  const original = deriveNotificationLedger(data).notices.map((item) => item.noticeId);
  assert.deepEqual(deriveNotificationLedger(data, { "access-delegation": changed }, captured).notices.map((item) => item.noticeId), original);
  assert.equal(Object.isFrozen(captured.events[0].body), true);
  assert.throws(() => deriveNotificationLedger(data, {}, { events: captured.events, sources: captured.sources }), /historicalCapture/);
});

test("routes cannot acknowledge a different event version or source payload", () => {
  const data = fixture();
  data.routing[0].eventVersion = 99;
  assert.ok(validateCompanyEventNotification({ overrideFixture: data }).some((error) => error.includes("routing/route-access-invitation")));
});

test("missing recipient and conflicting session scope facts cannot complete a route", () => {
  const missing = fixture();
  missing.routing[0].recipientIds = ["recipient:missing"];
  assert.ok(validateCompanyEventNotification({ overrideFixture: missing }).some((error) => error.includes("routing/route-access-invitation")));
  const duplicate = fixture();
  duplicate.scopeBindings.push({ ...duplicate.scopeBindings[0], authorityCompanyId: "company:other" });
  assert.ok(validateCompanyEventNotification({ overrideFixture: duplicate }).some((error) => error.includes("scopeBindings")));
  const foreign = fixture();
  foreign.scopeBindings[0].publicCompanyId = "00000000-0000-0000-0000-000000000002";
  assert.ok(validateCompanyEventNotification({ overrideFixture: foreign }).some((error) => error.includes("scopeBindings")));
});

test("a security flag alone cannot authorize a warning and an independent current grant can preserve ordinary reads", () => {
  const data = fixture();
  const warning = data.notices.find((item) => item.recipientId === "recipient:compromised");
  data.authorityFacts = data.authorityFacts.filter((item) => item.recipientId !== "recipient:compromised");
  assert.equal(deriveCompanyNoticeAccess(data, { operation: "open", recipientId: "recipient:compromised", requestedNoticeId: warning.noticeId }).expected, "denied");
  const ordinary = fixture();
  const first = ordinary.authorityFacts.find((item) => item.recipientId === "recipient:ada" && item.purpose === "company-administration");
  first.status = "revoked";
  ordinary.authorityFacts.push({ ...first, id: "authority:independent-current", status: "current", version: 2 });
  assert.equal(deriveCompanyNoticeAccess(ordinary, { operation: "open", recipientId: "recipient:ada", requestedNoticeId: ordinary.notices.find((item) => item.routeId === "route-first-administrator").noticeId }).expected, "allowed");
});

test("channel retries recheck current destination and never resend successful or uncertain outcomes", () => {
  const data = fixture();
  const successful = data.notices.find((item) => item.routeId === "route-first-administrator");
  assert.deepEqual(deriveCompanyChannelDecision(data, successful.noticeId, "email"), { state: "already-recorded" });
  const uncertain = data.notices.find((item) => item.routeId === "route-recovery-containment");
  assert.deepEqual(deriveCompanyChannelDecision(data, uncertain.noticeId, "email"), { state: "await-reconciliation" });
  const failed = data.notices.find((item) => item.routeId === "route-session-invalidation");
  data.attempts = data.attempts.filter((item) => !(item.noticeId === failed.noticeId && item.attemptNumber === 2));
  assert.deepEqual(deriveCompanyChannelDecision(data, failed.noticeId, "email"), { state: "eligible", destinationVersion: 1 });
  data.recipients.find((item) => item.id === "recipient:nominated").destinations.find((item) => item.channel === "email").status = "replaced";
  assert.deepEqual(deriveCompanyChannelDecision(data, failed.noticeId, "email"), { state: "withheld" });
  data.recipients.find((item) => item.id === "recipient:nominated").destinations.push({ channel: "email", version: 2, verified: true, status: "active" });
  assert.deepEqual(deriveCompanyChannelDecision(data, failed.noticeId, "email"), { state: "eligible", destinationVersion: 2 });
});

test("a supplied exact reconciliation can resolve uncertain acceptance without treating it as delivered", () => {
  const data = fixture();
  const uncertain = data.attempts.find((item) => item.state === "acceptance-uncertain");
  data.reconciliations.push({ attemptId: uncertain.attemptId, noticeId: uncertain.noticeId, channel: uncertain.channel, outcome: "confirmed-not-accepted", evidenceRef: "reconciliation:negative:1" });
  assert.deepEqual(deriveCompanyChannelDecision(data, uncertain.noticeId, "email"), { state: "eligible", destinationVersion: 2 });
  data.attempts.push({ ...uncertain, attemptId: `channel:${uncertain.noticeId}:email:2`, attemptNumber: 2, state: "provider-accepted", providerReceiptRef: "provider:accepted:reconciled" });
  data.providerEvidence.push({ attemptId: `channel:${uncertain.noticeId}:email:2`, noticeId: uncertain.noticeId, channel: "email", outcome: "provider-accepted", providerReceiptRef: "provider:accepted:reconciled" });
  assert.deepEqual(validateCompanyEventNotification({ overrideFixture: data }), []);
  const foreign = fixture();
  foreign.reconciliations.push({ attemptId: "channel:foreign:email:1", noticeId: uncertain.noticeId, channel: "email", outcome: "confirmed-not-accepted", evidenceRef: "reconciliation:negative:foreign" });
  assert.ok(validateCompanyEventNotification({ overrideFixture: foreign }).some((error) => error.includes("reconciliations")));
  const accepted = fixture();
  accepted.reconciliations.push({ attemptId: uncertain.attemptId, noticeId: uncertain.noticeId, channel: "email", outcome: "confirmed-accepted", evidenceRef: "reconciliation:positive:1", providerReceiptRef: "provider:accepted:reconciled-original" });
  accepted.providerEvidence.push({ attemptId: uncertain.attemptId, noticeId: uncertain.noticeId, channel: "email", outcome: "provider-accepted", providerReceiptRef: "provider:accepted:reconciled-original" });
  assert.deepEqual(deriveCompanyChannelDecision(accepted, uncertain.noticeId, "email"), { state: "already-recorded" });
  assert.deepEqual(validateCompanyEventNotification({ overrideFixture: accepted }), []);
});

test("rejected or already consumed source actions do not produce committed notification events", () => {
  const recovery = JSON.parse(readFileSync(new URL("../fixtures/company-verification-recovery.fixture.json", import.meta.url), "utf8"));
  const sourceCommand = recovery.commands.find((item) => item.id === "command:case-containment");
  recovery.committedReceipts.push({ caseId: sourceCommand.caseId, idempotencyKey: sourceCommand.idempotencyKey });
  assert.ok(!deriveCommittedCompanyEvents({ "company-verification-recovery": recovery }).events.some((item) => item.sourceId === "command:case-containment"));
});

test("a conflicting preexisting producer record cannot be composed with one committed record", () => {
  const recovery = JSON.parse(readFileSync(new URL("../fixtures/company-verification-recovery.fixture.json", import.meta.url), "utf8"));
  recovery.outboxEvents = [{ eventId: "event:command:case-containment", commandId: "command:case-containment", type: "forged.other", version: 1 }];
  assert.ok(!deriveCommittedCompanyEvents({ "company-verification-recovery": recovery }).events.some((item) => item.sourceId === "command:case-containment"));
});

test("notice interaction disclosure is bound to the requesting recipient", () => {
  const data = fixture();
  const interaction = { ...data.interactions[0], actorRecipientId: "recipient:revoked" };
  assert.deepEqual(deriveNotificationInteraction(data, interaction), { businessEffect: "none", contentDisclosure: "none" });
});

test("a formerly unresolved required route can recover without replacing its successful sibling", () => {
  const data = fixture();
  const unresolved = data.routing.find((item) => item.id === "route-session-administration-unresolved");
  unresolved.state = "ready";
  unresolved.purpose = "company-administration";
  unresolved.recipientIds = ["recipient:backup"];
  unresolved.channels = ["in-app"];
  data.recipients.push({ ...structuredClone(data.recipients.find((item) => item.id === "recipient:ada")), id: "recipient:backup" });
  data.authorityFacts.push({ ...structuredClone(data.authorityFacts.find((item) => item.stableIdentity === unresolved.stableIdentity)), id: "authority:independent-backup", recipientId: "recipient:backup" });
  const derived = deriveNotificationLedger(data);
  data.consumerProgress = derived.progress;
  const recovered = derived.notices.find((item) => item.routeId === unresolved.id);
  data.notices = derived.notices;
  data.attempts.push({ attemptId: `channel:${recovered.noticeId}:in-app:1`, noticeId: recovered.noticeId, channel: "in-app", attemptNumber: 1, state: "persisted-in-app" });
  assert.deepEqual(validateCompanyEventNotification({ overrideFixture: data }), []);
  assert.equal(data.notices.filter((item) => item.routeId === "route-session-administration").length, 1);
});

test("two routes for one event recipient and purpose cannot create two logical notices", () => {
  const data = fixture();
  const unresolved = data.routing.find((item) => item.id === "route-session-administration-unresolved");
  unresolved.state = "ready";
  unresolved.purpose = "company-administration";
  unresolved.recipientIds = ["recipient:ada"];
  unresolved.channels = ["in-app"];
  const derived = deriveNotificationLedger(data);
  data.consumerProgress = derived.progress;
  data.notices = derived.notices;
  const duplicate = derived.notices.find((item) => item.routeId === unresolved.id);
  data.attempts.push({ attemptId: `channel:${duplicate.noticeId}:in-app:1`, noticeId: duplicate.noticeId, channel: "in-app", attemptNumber: 1, state: "persisted-in-app" });
  assert.ok(validateCompanyEventNotification({ overrideFixture: data }).some((error) => error.includes("logical notices")));
});

test("missing session scope, unsafe destination and wrong actor fail closed", () => {
  const missing = fixture(); missing.scopeBindings = [];
  assert.ok(validateCompanyEventNotification({ overrideFixture: missing }).some((error) => error.includes("routing/route-session-invalidation")));
  const warning = fixture();
  const notice = warning.notices.find((item) => item.recipientId === "recipient:compromised");
  warning.recipients.find((item) => item.id === "recipient:compromised").destinations.find((item) => item.channel === "in-app").verified = false;
  assert.equal(deriveCompanyNoticeAccess(warning, { operation: "open", recipientId: "recipient:compromised", requestedNoticeId: notice.noticeId }).expected, "denied");
  assert.deepEqual(deriveNotificationInteraction(warning, { kind: "click", noticeId: notice.noticeId, actorRecipientId: "recipient:owner" }), { businessEffect: "none", contentDisclosure: "none" });
});

test("provider acceptance and delivery evidence cannot be borrowed from another attempt", () => {
  const data = fixture();
  const accepted = data.attempts.find((item) => item.providerReceiptRef === "provider:accepted:access");
  accepted.providerReceiptRef = "provider:accepted:first";
  assert.ok(validateCompanyEventNotification({ overrideFixture: data }).some((error) => error.includes("providerEvidence")));
});
