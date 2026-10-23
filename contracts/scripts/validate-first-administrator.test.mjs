import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  commitFirstAdministratorEffect,
  deriveCapabilityDecision,
  deriveFirstAdministratorActivation,
  deriveFirstAdministratorEffect,
  validateFirstAdministrator,
} from "./validate-first-administrator.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/first-administrator.fixture.json", import.meta.url), "utf8"));
const activation = (data) => data.commands.find((item) => item.type === "activate-profile");
const profile = (data) => data.profiles.find((item) => item.id === "profile:owner-a:first-admin" && item.version === 1);

test("approved exact profile activates once and binds profile through effect, audit, outbox and replay", () => {
  const data = fixture();
  const result = deriveFirstAdministratorActivation(data, activation(data));
  assert.equal(result.status, 201);
  assert.deepEqual(result.body, { case_id: "case:first-admin:owner-a", profile_id: profile(data).id, profile_version: 1, outcome: "first-administrator-activated" });
  assert.equal("evidence" in result.body, false);
  const effect = deriveFirstAdministratorEffect(data, activation(data));
  assert.equal(effect.audit.profileId, profile(data).id);
  assert.equal(effect.audit.profileVersion, 1);
  assert.deepEqual(effect.outbox.capabilities, profile(data).capabilities);
  const committed = commitFirstAdministratorEffect(data, effect);
  assert.equal(committed.committed, true);
  assert.deepEqual(committed.fixture.accounts.find((item) => item.id === "account:ada").activeProfile, { id: profile(data).id, version: 1 });
  const replay = deriveFirstAdministratorActivation(committed.fixture, activation(committed.fixture));
  assert.equal(replay.replay, "stored-outcome");
  assert.deepEqual(replay.body, result.body);
});

test("activation rejects substituted profile facts, stale authority, same humans, holds, expiry and existing administrator conflict", () => {
  const mutations = [
    (d) => { profile(d).capabilities.push("unknown-capability"); },
    (d) => { d.cases[0].profileVersion = 2; },
    (d) => { d.cases[0].review.profile.version = 2; },
    (d) => { d.authorities.find((item) => item.id === "authority:executor").status = "revoked"; },
    (d) => { d.accounts.find((item) => item.id === "account:approver").humanId = "human:ada"; },
    (d) => { d.holds.push({ accountId: "account:ada", status: "active" }); },
    (d) => { d.cases[0].approval.expiresAt = "2026-10-23T09:00:00Z"; },
    (d) => { d.companies[0].adminAccountIds.push("account:other-admin"); },
  ];
  for (const mutate of mutations) {
    const data = fixture(); mutate(data);
    assert.notEqual(deriveFirstAdministratorActivation(data, activation(data)).status, 201);
  }
});

test("each profile capability invokes a downstream current-fact decision and carries an important denial", () => {
  const data = fixture();
  const applied = commitFirstAdministratorEffect(data, deriveFirstAdministratorEffect(data, activation(data))).fixture;
  const decide = (action, facts = {}) => deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action, ...facts });
  assert.equal(decide("invite-company-user", { companyId: "company:owner-a" }).status, 200);
  assert.equal(decide("invite-company-user", { companyId: "company:owner-b" }).status, 403);
  assert.equal(decide("read-project-content", { projectId: "project:a" }).status, 403);
  assert.equal(decide("nominate-company-staff", { companyId: "company:owner-a", targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("nominate-company-staff", { companyId: "company:owner-b", targetAccountId: "account:nominated" }).status, 403);
  assert.equal(decide("register-organisation", { companyId: "company:owner-a", organisationType: "owner" }).status, 200);
  assert.equal(decide("register-organisation", { companyId: "company:owner-a", organisationType: "contractor" }).status, 403);
  assert.equal(decide("delegate-project-role", { companyId: "company:owner-a", projectId: "project:a", roleId: "OwnerProjectManager", targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("delegate-project-role", { companyId: "company:owner-a", projectId: "project:b", roleId: "OwnerProjectManager", targetAccountId: "account:nominated" }).status, 403);
  assert.equal(decide("delegate-billing-administration", { companyId: "company:owner-a", targetAccountId: "account:billing" }).status, 200);
  assert.equal(decide("make-construction-decision", { projectId: "project:a" }).status, 403);
});

test("delegation requires one matching approved entry and protected mutations require independent fresh facts and replacement safeguard", () => {
  const data = fixture();
  const applied = commitFirstAdministratorEffect(data, deriveFirstAdministratorEffect(data, activation(data))).fixture;
  const command = { actorAccountId: "account:ada", action: "delegate-project-role", companyId: "company:owner-a", projectId: "project:a", roleId: "OwnerProjectManager", targetAccountId: "account:nominated" };
  assert.equal(deriveCapabilityDecision(applied, command).status, 200);
  const spliced = structuredClone(applied); spliced.profiles[0].delegationScopes = [{ companyId: "company:owner-a", projectId: "project:a", roles: ["OwnerCEO"] }, { companyId: "company:owner-a", projectId: "project:b", roles: ["OwnerProjectManager"] }];
  assert.equal(deriveCapabilityDecision(spliced, command).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "protected-admin-change", companyId: "company:owner-a", targetAccountId: "account:nominated", independentApproval: true, freshAuthentication: true }).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "protected-admin-change", companyId: "company:owner-a", targetAccountId: "account:ada", independentApproval: true, freshAuthentication: true }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "remove-administrator", companyId: "company:owner-a", targetAccountId: "account:ada", independentApproval: true, freshAuthentication: true, verifiedReplacementAccountId: "account:nominated" }).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "remove-administrator", companyId: "company:owner-a", targetAccountId: "account:ada", independentApproval: true, freshAuthentication: true }).status, 403);
  const inactiveTarget = structuredClone(applied); inactiveTarget.accounts.find((item) => item.id === "account:nominated").status = "inactive";
  assert.equal(deriveCapabilityDecision(inactiveTarget, { ...command, action: "revoke-project-role", targetAccountId: "account:nominated" }).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { ...command, sodConflict: true }).status, 403);
});

test("fixture and standalone contract remain coherent", () => {
  assert.deepEqual(validateFirstAdministrator(), []);
});
