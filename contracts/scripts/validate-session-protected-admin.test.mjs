import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  commitInvalidationEffect,
  commitProtectedAdministrationEffect,
  deriveAuthenticationState,
  deriveInvalidationEffect,
  deriveCurrentUserAuthentication,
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
});

test("derived authentication reaches the accepted project read predicate and current grants remain decisive", () => {
  const data = fixture();
  assert.deepEqual(deriveReadAuthentication(data, "READ-ALLOW"), { authenticationState: "valid", projectIds: ["20000000-0000-0000-0000-000000000001"] });
  assert.deepEqual(deriveReadAuthentication(data, "READ-GRANT-REVOKED"), { authenticationState: "valid", projectIds: [] });
  assert.deepEqual(deriveReadAuthentication(data, "READ-INDEPENDENT-GRANT"), { authenticationState: "valid", projectIds: ["20000000-0000-0000-0000-000000000001"] });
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
  for (const id of ["ADMIN-CHANGED-INTENT", "ADMIN-STALE-DELEGATION", "ADMIN-SOD", "ADMIN-OTHER-SESSION", "ADMIN-OTHER-ACTOR"]) {
    assert.equal(deriveProtectedAdministrationOutcome(data, decision(data, id)).status, 403, id);
  }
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
  const revokedAfterCommit = structuredClone(committed.fixture);
  revokedAfterCommit.administrativeApprovals[0].status = "revoked";
  const replay = deriveProtectedAdministrationOutcome(revokedAfterCommit, decision(revokedAfterCommit, "ADMIN-ALLOW"));
  assert.equal(replay.replay, "stored-outcome");
  assert.deepEqual(replay.effects, { audit: false, outbox: false });
  const disclosureRevoked = structuredClone(committed.fixture);
  disclosureRevoked.authorityOverrides.actorEntitlementStatus = "revoked";
  assert.equal(deriveProtectedAdministrationOutcome(disclosureRevoked, decision(disclosureRevoked, "ADMIN-ALLOW")).status, 403);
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
});

test("fixture is closed, safe, and has all declared semantic guards", () => {
  assert.deepEqual(validateSessionProtectedAdministration(), []);
  const data = fixture();
  data.authenticationEvidence[0].validation.keyLocation = "client-selected";
  const errors = validateSessionProtectedAdministration({ overrideFixture: data });
  assert.ok(errors.some((error) => error.includes("keyLocation")), errors.join("\n"));
});
