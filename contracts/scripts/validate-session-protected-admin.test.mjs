import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  commitInvalidationEffect,
  commitProtectedAdministrationEffect,
  deriveAuthenticationState,
  deriveInvalidationEffect,
  deriveCurrentUserAuthentication,
  deriveCurrentUserResponse,
  deriveProtectedAdministrationEffect,
  deriveProtectedAdministrationOutcome,
  deriveReadAuthentication,
  validateSessionProtectedAdministration,
} from "./validate-session-protected-admin.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/session-protected-admin.fixture.json", import.meta.url), "utf8"));
const evidence = (data, id) => data.authenticationEvidence.find((item) => item.id === id);
const decision = (data, id) => data.protectedDecisions.find((item) => item.id === id);

test("trusted evidence derives access only for its exact policy, purpose, principal, session and clock", () => {
  const data = fixture();
  assert.equal(deriveAuthenticationState(data, evidence(data, "AUTH-ALLOW")), "valid");
  assert.equal(deriveReadAuthentication(data, "AUTH-ALLOW").authenticationState, "valid");
  for (const id of ["AUTH-WRONG-POLICY", "AUTH-WRONG-PURPOSE", "AUTH-WRONG-PRINCIPAL", "AUTH-REVOKED", "AUTH-EXPIRED"]) {
    assert.equal(deriveAuthenticationState(data, evidence(data, id)), "invalid", id);
  }
});

test("fresh-authentication proof cannot authenticate an ordinary read", () => {
  const data = fixture();
  assert.deepEqual(deriveReadAuthentication(data, "FRESH-ADA-A"), { authenticationState: "invalid", projectIds: [] });
});

test("current-user projection follows the bound principal rather than the owner specimen", () => {
  const data = fixture();
  const nominated = structuredClone(evidence(data, "AUTH-ALLOW"));
  nominated.id = "AUTH-NOMINATED";
  nominated.principalId = "10000000-0000-0000-0000-000000000006";
  nominated.sessionId = "session:nominated-a";
  data.authenticationEvidence.push(nominated);
  const result = deriveCurrentUserResponse(data, nominated.id);
  assert.equal(result.status, 200);
  assert.equal(result.body.data.id, nominated.principalId);
});

test("an approval for a different actor or session cannot authorise the protected change", () => {
  const data = fixture();
  data.administrativeApprovals[0].binding.actorPrincipalId = "10000000-0000-0000-0000-000000000006";
  assert.equal(deriveProtectedAdministrationOutcome(data, decision(data, "ADMIN-ALLOW")).status, 403);
});

test("policy rollover may explicitly retain a validated evidence version", () => {
  const data = fixture();
  data.policies[0].version = 2;
  data.policies[0].acceptedEvidenceVersions = [1];
  assert.equal(deriveAuthenticationState(data, evidence(data, "AUTH-ALLOW")), "valid");
  assert.equal(deriveProtectedAdministrationOutcome(data, decision(data, "ADMIN-ALLOW")).status, 403);
});

test("trusted validation rejects wrong configured classification, stale references, and exact time boundaries", () => {
  const cases = [
    (data) => { evidence(data, "AUTH-ALLOW").validation.result = "invalid"; },
    (data) => { evidence(data, "AUTH-ALLOW").validation.algorithm = "other-algorithm"; },
    (data) => { evidence(data, "AUTH-ALLOW").validation.keyId = "other-key"; },
    (data) => { evidence(data, "AUTH-ALLOW").validation.issuer = "other-issuer"; },
    (data) => { evidence(data, "AUTH-ALLOW").validation.audience = "other-audience"; },
    (data) => { evidence(data, "AUTH-ALLOW").validation.claimsProfile = "missing-required-claims"; },
    (data) => { evidence(data, "AUTH-ALLOW").validation.keyLocation = "client-selected"; },
    (data) => { delete data.policies[0].configuredKeyId; delete evidence(data, "AUTH-ALLOW").validation.keyId; },
    (data) => { evidence(data, "AUTH-ALLOW").sessionVersion += 1; },
    (data) => { evidence(data, "AUTH-ALLOW").identityVersion += 1; },
    (data) => { evidence(data, "AUTH-ALLOW").companyMappingVersion += 1; },
    (data) => { data.policies[0].acceptedEvidenceVersions = [2]; },
    (data) => { data.policies.splice(0, 1); },
    (data) => { data.sessions.find((item) => item.id === "session:ada-a").status = "revoked"; },
    (data) => { data.sessions.push(structuredClone(data.sessions[0])); },
    (data) => { data.clock.now = evidence(data, "AUTH-ALLOW").expiresAt; },
    (data) => { evidence(data, "AUTH-ALLOW").validatedAt = evidence(data, "AUTH-ALLOW").expiresAt; },
  ];
  for (const [index, mutate] of cases.entries()) {
    const data = fixture();
    mutate(data);
    assert.equal(deriveAuthenticationState(data, evidence(data, "AUTH-ALLOW")), "invalid", `classification ${index}`);
  }
  const future = fixture();
  future.clock.now = "2026-10-23T09:58:59Z";
  assert.equal(deriveAuthenticationState(future, evidence(future, "AUTH-ALLOW")), "invalid");
  assert.equal(deriveAuthenticationState(fixture(), undefined), "missing");
  assert.equal(deriveReadAuthentication(fixture(), "AUTH-NOT-FOUND").authenticationState, "invalid");
  assert.equal(deriveReadAuthentication(fixture(), undefined).authenticationState, "missing");
  const injected = { ...evidence(fixture(), "AUTH-ALLOW"), authenticated: true };
  assert.equal(deriveAuthenticationState(fixture(), injected), "invalid");
});

test("current identity, mapping and snapshot cannot cross persons or companies", () => {
  const data = fixture();
  assert.equal(deriveAuthenticationState(data, evidence(data, "AUTH-NOMINATED-A")), "valid");
  assert.equal(deriveCurrentUserResponse(data, "AUTH-NOMINATED-A").body.data.company_id, "00000000-0000-0000-0000-000000000001");
  const wrongCompany = fixture();
  wrongCompany.identityMappings[0].publicCompanyId = "00000000-0000-0000-0000-000000000002";
  assert.equal(deriveAuthenticationState(wrongCompany, evidence(wrongCompany, "AUTH-ALLOW")), "invalid");
  const duplicate = fixture();
  duplicate.identityMappings.push(structuredClone(duplicate.identityMappings[0]));
  assert.equal(deriveAuthenticationState(duplicate, evidence(duplicate, "AUTH-ALLOW")), "invalid");
  const staleMapping = fixture();
  staleMapping.identityMappings[0].version += 1;
  assert.equal(deriveAuthenticationState(staleMapping, evidence(staleMapping, "AUTH-ALLOW")), "invalid");
  const wrongHuman = fixture();
  wrongHuman.identityMappings[0].authorityHumanId = "human:requester";
  assert.equal(deriveAuthenticationState(wrongHuman, evidence(wrongHuman, "AUTH-ALLOW")), "invalid");
  const wrongSnapshot = fixture();
  wrongSnapshot.identityMappings[0].readSnapshotId = "SNAP-BILLING";
  assert.deepEqual(deriveReadAuthentication(wrongSnapshot, "READ-ALLOW"), { authenticationState: "invalid", projectIds: [] });
});

test("session invalidation and current holds deny otherwise valid evidence", () => {
  const sessionInvalidated = fixture();
  sessionInvalidated.sessions.find((item) => item.id === "session:ada-a").status = "invalidated";
  assert.equal(deriveAuthenticationState(sessionInvalidated, evidence(sessionInvalidated, "AUTH-ALLOW")), "invalid");
  const actorHeld = fixture();
  actorHeld.accountHolds.push({ accountId: "account:ada", status: "active" });
  assert.equal(deriveAuthenticationState(actorHeld, evidence(actorHeld, "AUTH-ALLOW")), "invalid");
  const targetHeld = fixture();
  targetHeld.accountHolds.push({ accountId: "account:nominated", status: "active" });
  assert.equal(deriveProtectedAdministrationOutcome(targetHeld, decision(targetHeld, "ADMIN-ALLOW")).status, 403);
  const suspended = fixture();
  suspended.authoritySnapshot.accounts.find((item) => item.id === "account:ada").status = "suspended";
  assert.equal(deriveAuthenticationState(suspended, evidence(suspended, "AUTH-ALLOW")), "invalid");
});

test("derived authentication reaches the accepted project read predicate and current grants remain decisive", () => {
  const data = fixture();
  assert.deepEqual(deriveReadAuthentication(data, "READ-ALLOW"), { authenticationState: "valid", projectIds: ["20000000-0000-0000-0000-000000000001"] });
  assert.deepEqual(deriveReadAuthentication(data, "READ-GRANT-REVOKED"), { authenticationState: "valid", projectIds: [] });
  assert.deepEqual(deriveReadAuthentication(data, "READ-INDEPENDENT-GRANT"), { authenticationState: "valid", projectIds: ["20000000-0000-0000-0000-000000000001"] });
  assert.deepEqual(deriveReadAuthentication(data, "READ-CONSULTANT-APPOINTED"), { authenticationState: "valid", projectIds: ["20000000-0000-0000-0000-000000000001"] });
  assert.deepEqual(deriveReadAuthentication(data, "READ-CONSULTANT-APPOINTMENT-ENDED"), { authenticationState: "valid", projectIds: [] });
});

test("derived session classification reaches the accepted current-user fixture/schema seam without changing its payload", () => {
  const data = fixture();
  assert.deepEqual(deriveCurrentUserAuthentication(data, "AUTH-ALLOW"), { authenticationState: "valid", status: 200, errors: [] });
  const invalidated = fixture();
  invalidated.sessions.find((item) => item.id === "session:ada-a").status = "invalidated";
  assert.deepEqual(deriveCurrentUserAuthentication(invalidated, "AUTH-ALLOW"), { authenticationState: "invalid", status: 401, errors: [] });
});

test("protected administration derives exact proof facts and invokes the accepted capability decision", () => {
  const data = fixture();
  assert.equal(deriveProtectedAdministrationOutcome(data, decision(data, "ADMIN-ALLOW")).status, 200);
  for (const id of ["ADMIN-CHANGED-INTENT", "ADMIN-STALE-DELEGATION", "ADMIN-SOD", "ADMIN-OTHER-SESSION", "ADMIN-OTHER-ACTOR", "ADMIN-REMOVE-LAST"]) {
    assert.equal(deriveProtectedAdministrationOutcome(data, decision(data, id)).status, 403, id);
  }
  assert.equal(decision(data, "ADMIN-SOD").sodConflict, false);
  assert.equal(data.administrativeApprovals[0].approvedByAccountId, "account:requester");
  const replacementPresent = fixture();
  replacementPresent.authoritySnapshot.company.adminAccountIds.push("account:nominated");
  assert.equal(deriveProtectedAdministrationOutcome(replacementPresent, decision(replacementPresent, "ADMIN-REMOVE-LAST")).status, 200);
});

test("current approval, delegation and account facts override stored proof labels", () => {
  const cases = [
    (data) => { evidence(data, "FRESH-ADA-A").binding.targetAccountId = "account:billing"; },
    (data) => { evidence(data, "FRESH-ADA-A").binding.sourceVersions.target += 1; },
    (data) => { data.administrativeApprovals[0].binding.sessionId = "session:ada-b"; },
    (data) => { data.administrativeApprovals[0].binding.sourceVersions.accessPolicy += 1; },
    (data) => { data.administrativeApprovals[0].status = "revoked"; },
    (data) => { data.administrativeApprovals[0].expiresAt = data.clock.now; },
    (data) => { data.approvalAuthorities[0].status = "revoked"; },
    (data) => { data.approvalAuthorities[0].version += 1; },
    (data) => { data.authoritySnapshot.accounts.find((item) => item.id === "account:requester").humanId = "human:ada"; },
    (data) => { data.authoritySnapshot.accounts.find((item) => item.id === "account:nominated").status = "suspended"; },
    (data) => { data.authoritySnapshot.accounts = data.authoritySnapshot.accounts.filter((item) => item.id !== "account:nominated"); },
    (data) => { data.authoritySnapshot.accounts = data.authoritySnapshot.accounts.filter((item) => item.id !== "account:requester"); },
    (data) => { data.authoritySnapshot.accounts.find((item) => item.id === "account:nominated").humanId = "human:ada"; },
    (data) => { data.authoritySnapshot.actorProfile.delegableCapabilities = []; },
    (data) => { data.authoritySnapshot.actorEntitlement.status = "revoked"; },
    (data) => { data.authoritySnapshot.actorEntitlement.version += 1; },
    (data) => { data.authoritySnapshot.company.version += 1; },
    (data) => { data.authoritySnapshot.accounts.find((item) => item.id === "account:ada").revision += 1; },
  ];
  for (const [index, mutate] of cases.entries()) {
    const data = fixture();
    mutate(data);
    assert.equal(deriveProtectedAdministrationOutcome(data, decision(data, "ADMIN-ALLOW")).status, 403, `current authority ${index}`);
  }
  const injected = { ...decision(fixture(), "ADMIN-ALLOW"), freshAuthentication: true, approved: true };
  assert.equal(deriveProtectedAdministrationOutcome(fixture(), injected).status, 403);
});

test("accepted duty decision receives a conflict derived from current record lineage", () => {
  const data = fixture();
  const conflict = decision(data, "ADMIN-SOD");
  assert.equal(deriveProtectedAdministrationOutcome(data, conflict).status, 403);
  const record = data.authoritySnapshot.dutyRecords.find((item) => item.id === conflict.dutyRecordId);
  record.submittedByHumanId = "human:requester";
  record.version += 1;
  conflict.sourceVersions.dutyRecord = record.version;
  evidence(data, conflict.freshEvidenceId).binding.sourceVersions.dutyRecord = record.version;
  data.administrativeApprovals.find((item) => item.id === conflict.approvalId).binding.sourceVersions.dutyRecord = record.version;
  assert.equal(deriveProtectedAdministrationOutcome(data, conflict).status, 200);
});

test("protected effect is exact, rejects forgery/staleness, and a permitted replay is receipt-only", () => {
  const data = fixture();
  const effect = deriveProtectedAdministrationEffect(data, decision(data, "ADMIN-ALLOW"));
  assert.equal(effect.audit.type, "session.protected-administration.authorized");
  assert.equal(JSON.stringify(effect).includes("validation"), false);
  assert.equal(JSON.stringify(effect).includes("FRESH-ADA-A"), false);
  const committed = commitProtectedAdministrationEffect(data, effect);
  assert.equal(committed.committed, true);
  assert.equal(deriveProtectedAdministrationOutcome(committed.fixture, decision(committed.fixture, "ADMIN-ALLOW")).replay, "stored-outcome");
  assert.equal(commitProtectedAdministrationEffect(data, { ...effect, audit: { ...effect.audit, targetAccountId: "account:billing" } }).committed, false);
  const stale = structuredClone(data); stale.administrativeApprovals[0].status = "revoked";
  assert.equal(commitProtectedAdministrationEffect(stale, effect).committed, false);
  const staleCompany = structuredClone(data); staleCompany.authoritySnapshot.company.version += 1;
  assert.equal(commitProtectedAdministrationEffect(staleCompany, effect).committed, false);
  const revokedAfterCommit = structuredClone(committed.fixture);
  revokedAfterCommit.administrativeApprovals[0].status = "revoked";
  const replay = deriveProtectedAdministrationOutcome(revokedAfterCommit, decision(revokedAfterCommit, "ADMIN-ALLOW"));
  assert.equal(replay.replay, "stored-outcome");
  assert.deepEqual(replay.effects, { audit: false, outbox: false });
  const disclosureRevoked = structuredClone(committed.fixture);
  disclosureRevoked.authoritySnapshot.actorEntitlement.status = "revoked";
  assert.equal(deriveProtectedAdministrationOutcome(disclosureRevoked, decision(disclosureRevoked, "ADMIN-ALLOW")).status, 403);
  const originalSessionEnded = structuredClone(committed.fixture);
  originalSessionEnded.sessions.find((item) => item.id === "session:ada-a").status = "invalidated";
  assert.equal(deriveProtectedAdministrationOutcome(originalSessionEnded, decision(originalSessionEnded, "ADMIN-ALLOW")).status, 403);
  const currentDisclosure = deriveProtectedAdministrationOutcome(originalSessionEnded, decision(originalSessionEnded, "ADMIN-ALLOW"), "AUTH-ADA-B");
  assert.equal(currentDisclosure.replay, "stored-outcome");
  assert.deepEqual(currentDisclosure.effects, { audit: false, outbox: false });
  assert.equal(deriveProtectedAdministrationEffect(originalSessionEnded, decision(originalSessionEnded, "ADMIN-ALLOW")), null);
  assert.equal(deriveProtectedAdministrationOutcome(originalSessionEnded, decision(originalSessionEnded, "ADMIN-ALLOW"), "AUTH-NOMINATED-B").status, 403);
  assert.equal(commitProtectedAdministrationEffect(committed.fixture, effect).committed, false);
  const changedIntent = structuredClone(committed.fixture);
  decision(changedIntent, "ADMIN-ALLOW").targetAccountId = "account:billing";
  assert.equal(deriveProtectedAdministrationOutcome(changedIntent, decision(changedIntent, "ADMIN-ALLOW"), "AUTH-ADA-B").status, 403);
  const forgedReceipt = structuredClone(committed.fixture);
  forgedReceipt.committedReceipts[0].targetAccountId = "account:billing";
  assert.equal(deriveProtectedAdministrationOutcome(forgedReceipt, decision(forgedReceipt, "ADMIN-ALLOW")).status, 403);
  const forgedOutbox = structuredClone(committed.fixture);
  forgedOutbox.outboxEvents[0].targetAccountId = "account:billing";
  assert.equal(deriveProtectedAdministrationOutcome(forgedOutbox, decision(forgedOutbox, "ADMIN-ALLOW")).status, 403);
});

test("authorised invalidation targets only declared sessions and preserves unrelated facts", () => {
  const data = fixture();
  const effect = deriveInvalidationEffect(data, data.invalidations.find((item) => item.id === "INVALIDATE-ALLOW"));
  const committed = commitInvalidationEffect(data, effect);
  assert.equal(committed.committed, true);
  assert.equal(committed.fixture.sessions.find((item) => item.id === "session:nominated-a").status, "invalidated");
  assert.equal(committed.fixture.sessions.find((item) => item.id === "session:nominated-b").status, "active");
  assert.equal(committed.fixture.sessions.find((item) => item.id === "session:ada-a").status, "active");
  assert.equal(committed.fixture.sessions.find((item) => item.id === "session:ada-b").status, "active");
  assert.equal(commitInvalidationEffect(data, { ...effect, targetSessionIds: ["session:ada-a"] }).committed, false);
  assert.equal(deriveAuthenticationState(data, evidence(data, "AUTH-NOMINATED-A")), "valid");
  assert.equal(deriveAuthenticationState(committed.fixture, evidence(committed.fixture, "AUTH-NOMINATED-A")), "invalid");
  assert.equal(deriveAuthenticationState(committed.fixture, evidence(committed.fixture, "AUTH-NOMINATED-B")), "valid");
  assert.deepEqual(committed.fixture.authoritySnapshot, data.authoritySnapshot);
  assert.deepEqual(committed.fixture.accountHolds, data.accountHolds);
  assert.deepEqual(committed.fixture.policies, data.policies);
  assert.deepEqual(deriveReadAuthentication(committed.fixture, "READ-GRANT-REVOKED"), deriveReadAuthentication(data, "READ-GRANT-REVOKED"));
  assert.equal(committed.fixture.committedAudits.length, 1);
  assert.equal(committed.fixture.outboxEvents.length, 1);
  assert.equal(committed.fixture.committedReceipts.length, 1);
  assert.equal(commitInvalidationEffect(committed.fixture, effect).committed, false);
});

test("logout, reset and containment consume only exact trusted causes and session versions", () => {
  const data = fixture();
  const reset = data.invalidations.find((item) => item.id === "INVALIDATE-RESET-TWO");
  const resetEffect = deriveInvalidationEffect(data, reset);
  const resetCommitted = commitInvalidationEffect(data, resetEffect);
  assert.equal(resetCommitted.committed, true);
  assert.equal(resetCommitted.fixture.sessions.find((item) => item.id === "session:nominated-a").status, "invalidated");
  assert.equal(resetCommitted.fixture.sessions.find((item) => item.id === "session:nominated-b").status, "invalidated");
  assert.equal(resetCommitted.fixture.sessions.find((item) => item.id === "session:ada-a").status, "active");
  assert.deepEqual(resetCommitted.fixture.committedReceipts[0].targetSessionIds, ["session:nominated-a", "session:nominated-b"]);
  assert.equal(JSON.stringify(resetCommitted.fixture.outboxEvents).includes("AUTH-"), false);
  const logout = fixture();
  const logoutEffect = deriveInvalidationEffect(logout, logout.invalidations.find((item) => item.id === "INVALIDATE-LOGOUT-SELF"));
  assert.equal(commitInvalidationEffect(logout, logoutEffect).fixture.sessions.find((item) => item.id === "session:ada-a").status, "active");
  const forgedTarget = fixture();
  forgedTarget.invalidations[0].targetSessionIds = ["session:ada-a"];
  assert.equal(deriveInvalidationEffect(forgedTarget, forgedTarget.invalidations[0]), null);
  assert.equal(deriveInvalidationEffect(data, { ...data.invalidations[0], authorised: true }), null);
  const revokedSource = fixture();
  revokedSource.invalidationSources[0].status = "revoked";
  assert.equal(deriveInvalidationEffect(revokedSource, revokedSource.invalidations[0]), null);
  const expiredSource = fixture();
  expiredSource.invalidationSources[0].effectiveUntil = expiredSource.clock.now;
  assert.equal(deriveInvalidationEffect(expiredSource, expiredSource.invalidations[0]), null);
  const malformedSource = fixture();
  malformedSource.invalidationSources[0].effectiveFrom = "not-a-time";
  assert.equal(deriveInvalidationEffect(malformedSource, malformedSource.invalidations[0]), null);
  const staleSession = fixture();
  const staleEffect = deriveInvalidationEffect(staleSession, staleSession.invalidations[0]);
  staleSession.sessions.find((item) => item.id === "session:nominated-a").version += 1;
  assert.equal(commitInvalidationEffect(staleSession, staleEffect).committed, false);
});

test("committed invalidation records validate against their trusted source and exact targets", () => {
  const data = fixture();
  const effect = deriveInvalidationEffect(data, data.invalidations[0]);
  const committed = commitInvalidationEffect(data, effect).fixture;
  assert.deepEqual(validateSessionProtectedAdministration({ overrideFixture: committed }), []);
  committed.outboxEvents[0].targetSessionIds = ["session:ada-a"];
  assert.ok(validateSessionProtectedAdministration({ overrideFixture: committed }).some((error) => error.includes("invalidation audit/outbox binding differs")));
});

test("fixture is closed, safe, and has all declared semantic guards", () => {
  assert.deepEqual(validateSessionProtectedAdministration(), []);
  const data = fixture();
  data.authenticationEvidence[0].validation.keyLocation = "client-selected";
  const errors = validateSessionProtectedAdministration({ overrideFixture: data });
  assert.ok(errors.some((error) => error.includes("keyLocation")), errors.join("\n"));
});
