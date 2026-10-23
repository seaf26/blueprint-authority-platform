import assert from "node:assert/strict";
import test from "node:test";

import { readFileSync } from "node:fs";

import { deriveCommittedCompanyEvents, deriveCompanyNoticeAccess, deriveNotificationInteraction, stableCompanyEventIdentity, validateCompanyEventNotification } from "./validate-company-event-notification.mjs";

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
    "notice:first-administrator:event:command:activate:owner-a:route-first-administrator:recipient:ada",
    "notice:session-protected-administration:decision:ADMIN-ALLOW:route-session-administration:recipient:ada",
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
  assert.deepEqual(deriveCompanyNoticeAccess(data, { operation: "attachment", recipientId: "recipient:compromised", requestedNoticeId: warning.noticeId }), { expected: "allowed", result: { fileVersionIds: [] } });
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
    ["company-verification-recovery", "identity.security.hold.committed"],
    ["first-administrator", "identity.first-administrator.activated"],
    ["session-protected-administration", "session.protected-administration.authorized"],
    ["session-protected-administration", "session.targeted-invalidated"],
  ]);
});
