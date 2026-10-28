import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as firstAdministrator from "./validate-first-administrator.mjs";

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
const apply = (data) => commitFirstAdministratorEffect(data, deriveFirstAdministratorEffect(data, activation(data))).fixture;
const updateProfile = (data, change) => {
  change(profile(data));
  for (const stage of ["mandate", "review", "approval", "acceptance"]) data.cases[0][stage].profile = structuredClone(profile(data));
};
const projectGrant = (changes = {}) => ({ companyId: "company:owner-a", projectId: "project:a", roleId: "owner-project-manager", targetAccountId: "account:nominated", grantId: "grant:owner-pm", actions: ["project.read"], effectiveFrom: "2026-10-23T10:00:00Z", effectiveUntil: "2026-10-30T00:00:00Z", reason: "Grant named project work.", ...changes });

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
  assert.equal(decide("invite-company-user", { companyId: "company:owner-a", targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("invite-company-user", { companyId: "company:owner-b", targetAccountId: "account:nominated" }).status, 403);
  assert.equal(decide("read-project-content", { projectId: "project:a" }).status, 403);
  assert.equal(decide("nominate-company-staff", { companyId: "company:owner-a", targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("nominate-company-staff", { companyId: "company:owner-b", targetAccountId: "account:nominated" }).status, 403);
  assert.equal(decide("register-organisation", { companyId: "company:owner-a", organisationType: "owner", legalIdentityKey: "new-owner-identity" }).status, 200);
  assert.equal(decide("register-organisation", { companyId: "company:owner-a", organisationType: "contractor", legalIdentityKey: "owner-a-identity" }).status, 403);
  assert.equal(decide("delegate-project-role", projectGrant()).status, 200);
  assert.equal(decide("delegate-project-role", projectGrant({ projectId: "project:b" })).status, 403);
  assert.equal(decide("delegate-billing-administration", { companyId: "company:owner-a", targetAccountId: "account:billing" }).status, 200);
  assert.equal(decide("make-construction-decision", { projectId: "project:a" }).status, 403);
});

test("delegation requires one matching approved entry and protected mutations require independent fresh facts and replacement safeguard", () => {
  const data = fixture();
  data.administrativeApprovals.push({ id: "approval:change", approvedByAccountId: "account:approver", companyId: "company:owner-a", targetAccountId: "account:nominated", action: "protected-admin-change", capability: "company-account-administration", status: "approved" });
  data.administrativeApprovals.push({ id: "approval:remove", approvedByAccountId: "account:approver", companyId: "company:owner-a", targetAccountId: "account:ada", action: "remove-administrator", status: "approved" });
  data.replacementSafeguards.push({ id: "safeguard:replacement", companyId: "company:owner-a", targetAccountId: "account:ada", replacementAccountId: "account:nominated", status: "verified" });
  const applied = commitFirstAdministratorEffect(data, deriveFirstAdministratorEffect(data, activation(data))).fixture;
  const command = { actorAccountId: "account:ada", action: "delegate-project-role", ...projectGrant() };
  assert.equal(deriveCapabilityDecision(applied, command).status, 200);
  const spliced = fixture();
  updateProfile(spliced, (item) => { item.delegationScopes = [{ kind: "project", companyId: "company:owner-a", projectId: "project:a", roles: ["owner-ceo"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }, { kind: "project", companyId: "company:owner-a", projectId: "project:b", roles: ["owner-project-manager"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }]; });
  const splicedApplied = apply(spliced);
  assert.equal(deriveCapabilityDecision(splicedApplied, command).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "protected-admin-change", companyId: "company:owner-a", targetAccountId: "account:nominated", capability: "company-account-administration", approvalId: "approval:change", freshAuthentication: true }).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "protected-admin-change", companyId: "company:owner-a", targetAccountId: "account:ada", capability: "company-account-administration", approvalId: "approval:change", freshAuthentication: true }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "remove-administrator", companyId: "company:owner-a", targetAccountId: "account:ada", approvalId: "approval:remove", freshAuthentication: true, replacementSafeguardId: "safeguard:replacement" }).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "remove-administrator", companyId: "company:owner-a", targetAccountId: "account:ada", approvalId: "approval:remove", freshAuthentication: true }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...command, sodConflict: true }).status, 403);
});

test("fixture and standalone contract remain coherent", () => {
  assert.deepEqual(validateFirstAdministrator(), []);
});

test("requester independence, profile owner and material evidence are activation preconditions", () => {
  const requesterReview = fixture();
  requesterReview.cases[0].requesterAccountId = "account:requester";
  requesterReview.accounts.find((item) => item.id === "account:verifier").humanId = "human:requester";
  assert.equal(deriveFirstAdministratorActivation(requesterReview, activation(requesterReview)).status, 403);

  const swappedCompany = fixture();
  swappedCompany.profiles[0].companyId = "company:owner-b";
  for (const stage of ["mandate", "review", "approval", "acceptance"]) swappedCompany.cases[0][stage].profile.companyId = "company:owner-b";
  assert.equal(deriveFirstAdministratorActivation(swappedCompany, activation(swappedCompany)).status, 403);

  const missingEvidence = fixture();
  for (const stage of ["mandate", "review", "approval", "acceptance"]) delete missingEvidence.cases[0][stage].evidenceRef;
  assert.equal(deriveFirstAdministratorActivation(missingEvidence, activation(missingEvidence)).status, 403);
});

test("activation rejects unauthorized scopes and malformed capability catalogues", () => {
  const wrongScope = fixture();
  for (const item of wrongScope.authorities) item.companyId = "company:owner-b";
  assert.equal(deriveFirstAdministratorActivation(wrongScope, activation(wrongScope)).status, 403);
  for (const add of ["*", "billing-delegation"]) {
    const data = fixture();
    profile(data).capabilities.push(add);
    for (const stage of ["mandate", "review", "approval", "acceptance"]) data.cases[0][stage].profile.capabilities.push(add);
    assert.equal(deriveFirstAdministratorActivation(data, activation(data)).status, 403);
  }
});

test("commit rechecks current state and rejects a stale or altered effect", () => {
  const data = fixture();
  const effect = deriveFirstAdministratorEffect(data, activation(data));
  assert.ok(effect);
  const changed = structuredClone(data);
  changed.companies[0].adminAccountIds.push("account:other-admin");
  assert.equal(commitFirstAdministratorEffect(changed, effect).committed, false);
  const tampered = structuredClone(effect);
  tampered.outbox.capabilities.push("unexpected-power");
  assert.equal(commitFirstAdministratorEffect(data, tampered).committed, false);
});

test("replay is stored, disclosure-scoped and cannot reinterpret changed input", () => {
  const data = fixture();
  const committed = commitFirstAdministratorEffect(data, deriveFirstAdministratorEffect(data, activation(data))).fixture;
  const changed = { ...activation(committed), requestedCapability: "billing-delegation" };
  assert.equal(deriveFirstAdministratorActivation(committed, changed).status, 409);
  const wrongScope = structuredClone(committed);
  wrongScope.authorities.find((item) => item.purpose === "profile-disclose").companyId = "company:owner-b";
  assert.equal(deriveFirstAdministratorActivation(wrongScope, activation(wrongScope)).status, 403);
  const later = structuredClone(committed);
  later.cases[0].approval.expiresAt = "2026-10-23T09:00:00Z";
  assert.equal(deriveFirstAdministratorActivation(later, activation(later)).replay, "stored-outcome");
});

test("activated capabilities cannot be widened by editing a profile record", () => {
  const data = fixture();
  const committed = commitFirstAdministratorEffect(data, deriveFirstAdministratorEffect(data, activation(data))).fixture;
  committed.profiles[0].delegationScopes.push({ kind: "project", companyId: "company:owner-a", projectId: "project:b", roles: ["owner-project-manager"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" });
  committed.appointments.push({ companyId: "company:owner-a", accountId: "account:nominated", projectId: "project:b", status: "effective" });
  assert.equal(deriveCapabilityDecision(committed, { actorAccountId: "account:ada", action: "delegate-project-role", ...projectGrant({ projectId: "project:b" }) }).status, 403);
});

test("reviewed evidence version and case identity bind the effect without entering the public body", () => {
  const data = fixture();
  const effect = deriveFirstAdministratorEffect(data, activation(data));
  assert.equal(effect.audit.evidenceRef, "evidence:mandate:1");
  assert.equal(effect.audit.evidenceVersion, 2);
  assert.equal(effect.audit.evidenceChecksum, "synthetic-checksum-1");
  assert.equal(effect.outbox.evidenceChecksum, "synthetic-checksum-1");
  assert.equal(effect.receipt.evidenceChecksum, "synthetic-checksum-1");
  assert.equal("evidenceRef" in deriveFirstAdministratorActivation(data, activation(data)).body, false);

  const changedMaterial = fixture();
  changedMaterial.evidences[0].checksum = "substituted-material";
  assert.equal(deriveFirstAdministratorActivation(changedMaterial, activation(changedMaterial)).status, 403);
  const copiedApproval = fixture();
  copiedApproval.cases[0].approval.caseId = "case:other";
  assert.equal(deriveFirstAdministratorActivation(copiedApproval, activation(copiedApproval)).status, 403);
});

test("Owner project delegation reaches the accepted eligibility predicate for an appointed external nominee", () => {
  const data = fixture();
  data.companies.push({ id: "company:design", kind: "consultant", adminAccountIds: [], revision: 1 });
  data.accounts.push({ id: "account:design", humanId: "human:design", status: "active", companyIds: ["company:design"], revision: 1 });
  data.accounts.push({ id: "account:design-admin", humanId: "human:design-admin", status: "active", companyIds: ["company:design"], revision: 1 });
  data.nominations.push({ companyId: "company:design", accountId: "account:design", targetAccountId: "account:design", targetCompanyId: "company:design", nominatorAccountId: "account:design-admin", projectId: "project:a", status: "accepted" });
  data.accountCapabilities = [{ accountId: "account:design-admin", companyId: "company:design", capability: "nominate-own-staff", status: "active", effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }];
  data.designAppointments = [{ companyId: "company:design", projectId: "project:a", status: "effective", effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }];
  updateProfile(data, (item) => item.delegationScopes.push({ kind: "project", companyId: "company:design", projectId: "project:a", roles: ["design-project-director"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }));
  assert.equal(deriveFirstAdministratorActivation(data, activation(data)).status, 201);
  const applied = apply(data);
  const command = { actorAccountId: "account:ada", action: "delegate-project-role", companyId: "company:design", projectId: "project:a", roleId: "design-project-director", targetAccountId: "account:design", grantId: "grant:design", actions: ["design.workspace.read"], effectiveFrom: "2026-10-23T10:00:00Z", effectiveUntil: "2026-10-30T00:00:00Z", reason: "Provide appointed Design work." };
  assert.equal(deriveCapabilityDecision(applied, command).status, 200);
  const noNomination = structuredClone(applied); noNomination.nominations = [];
  assert.equal(deriveCapabilityDecision(noNomination, command).status, 403);
  const noAppointment = structuredClone(applied); noAppointment.designAppointments = [];
  assert.equal(deriveCapabilityDecision(noAppointment, command).status, 403);
  const wrongOwner = structuredClone(applied); wrongOwner.projects.find((item) => item.id === "project:a").ownerCompanyId = "company:owner-b";
  assert.equal(deriveCapabilityDecision(wrongOwner, command).status, 403);
  const self = { ...command, targetAccountId: "account:ada" };
  assert.equal(deriveCapabilityDecision(applied, self).status, 403);
});

test("current grant authority permits obsolete-target cleanup and rejects widening or stale grant versions", () => {
  const data = fixture();
  updateProfile(data, (item) => { item.delegationScopes[0].roles = ["owner-project-manager"]; item.delegationScopes[0].effectiveFrom = "2026-10-01T00:00:00Z"; item.delegationScopes[0].effectiveUntil = "2026-11-01T00:00:00Z"; });
  assert.equal(deriveFirstAdministratorActivation(data, activation(data)).status, 201);
  const applied = apply(data);
  applied.accounts.find((item) => item.id === "account:nominated").status = "inactive";
  applied.appointments = [];
  applied.nominations = [];
  applied.grants = [{ id: "grant:pm", accountId: "account:nominated", companyId: "company:owner-a", roleId: "owner-project-manager", scope: { kind: "project", companyId: "company:owner-a", projectId: "project:a" }, status: "active", actions: ["project.read", "project.manage"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z", historyVersion: 1 }];
  const command = { actorAccountId: "account:ada", action: "revoke-project-role", companyId: "company:owner-a", projectId: "project:a", roleId: "owner-project-manager", targetAccountId: "account:nominated", grantId: "grant:pm", expectedVersion: 1, reason: "Remove obsolete access." };
  assert.equal(deriveCapabilityDecision(applied, command).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { ...command, action: "narrow-project-role", actions: ["project.read"] }).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { ...command, action: "narrow-project-role", actions: ["project.read", "project.manage", "project.delete"] }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...command, expectedVersion: 2 }).status, 409);
  const revokedActor = structuredClone(applied); revokedActor.actorEntitlements = [{ accountId: "account:ada", status: "revoked" }];
  assert.equal(deriveCapabilityDecision(revokedActor, command).status, 403);
  const expiredAuthority = structuredClone(applied); expiredAuthority.clock.now = "2026-11-02T00:00:00Z";
  assert.equal(deriveCapabilityDecision(expiredAuthority, command).status, 403);
  const unresolvedExpiry = structuredClone(applied); unresolvedExpiry.actorEntitlements = [{ accountId: "account:ada", status: "expired-unresolved" }];
  assert.equal(deriveCapabilityDecision(unresolvedExpiry, command).status, null);
});

test("own-company account, nomination, organisation and billing decisions preserve their separate limits", () => {
  const data = apply(fixture());
  const decide = (action, facts = {}) => deriveCapabilityDecision(data, { actorAccountId: "account:ada", action, companyId: "company:owner-a", ...facts });
  assert.equal(decide("invite-company-user", { targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("invite-company-user", { targetAccountId: "account:verifier" }).status, 200);
  assert.equal(decide("invite-company-user", { targetAccountId: "account:requester", companyId: "company:owner-b" }).status, 403);
  assert.equal(decide("suspend-ordinary-user", { targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("suspend-ordinary-user", { targetAccountId: "account:ada" }).status, 403);
  assert.equal(decide("summarize-minimum-access", { targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("summarize-minimum-access", { targetAccountId: "account:billing", companyId: "company:owner-b" }).status, 403);
  assert.equal(decide("nominate-company-staff", { targetAccountId: "account:nominated" }).status, 200);
  assert.equal(decide("nominate-company-staff", { targetAccountId: "account:verifier" }).status, 403);
  assert.equal(decide("register-organisation", { organisationType: "consultant", legalIdentityKey: "new-consultant-identity" }).status, 200);
  assert.equal(decide("register-organisation", { organisationType: "contractor", legalIdentityKey: "new-contractor-identity" }).status, 200);
  assert.equal(decide("register-organisation", { organisationType: "consultant", legalIdentityKey: "owner-a-identity" }).status, 403);
  assert.equal(decide("delegate-billing-administration", { targetAccountId: "account:billing" }).status, 200);
  assert.equal(decide("delegate-billing-administration", { targetAccountId: "account:verifier" }).status, 403);
  for (const action of ["read-project-content", "read-bid", "read-payment", "make-construction-decision", "platform-operation"]) assert.equal(decide(action, { projectId: "project:a" }).status, 403);
});

test("protected administration consumes an exact independent approval and explicit delegation limit", () => {
  const data = fixture();
  updateProfile(data, (item) => { item.delegableCapabilities = ["company-account-administration"]; });
  data.administrativeApprovals = [{ id: "approval:admin-change", approvedByAccountId: "account:approver", companyId: "company:owner-a", targetAccountId: "account:nominated", action: "protected-admin-change", capability: "company-account-administration", status: "approved" }];
  const applied = apply(data);
  const change = { actorAccountId: "account:ada", action: "protected-admin-change", companyId: "company:owner-a", targetAccountId: "account:nominated", capability: "company-account-administration", approvalId: "approval:admin-change", freshAuthentication: true };
  assert.equal(deriveCapabilityDecision(applied, change).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { ...change, capability: "administrative-delegation" }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...change, targetAccountId: "account:billing" }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...change, freshAuthentication: false }).status, 403);
  const sameHuman = structuredClone(applied); sameHuman.accounts.find((item) => item.id === "account:approver").humanId = "human:ada";
  assert.equal(deriveCapabilityDecision(sameHuman, change).status, 403);
  const revoked = structuredClone(applied); revoked.administrativeApprovals[0].status = "revoked";
  assert.equal(deriveCapabilityDecision(revoked, change).status, 403);
});

test("last administrator removal requires an exact verified replacement safeguard", () => {
  const data = fixture();
  data.administrativeApprovals = [{ id: "approval:remove", approvedByAccountId: "account:approver", companyId: "company:owner-a", targetAccountId: "account:ada", action: "remove-administrator", status: "approved" }];
  data.replacementSafeguards = [{ id: "safeguard:replacement", companyId: "company:owner-a", targetAccountId: "account:ada", replacementAccountId: "account:nominated", status: "verified" }];
  const applied = apply(data);
  const remove = { actorAccountId: "account:ada", action: "remove-administrator", companyId: "company:owner-a", targetAccountId: "account:ada", approvalId: "approval:remove", replacementSafeguardId: "safeguard:replacement", freshAuthentication: true };
  assert.equal(deriveCapabilityDecision(applied, remove).status, 200);
  assert.equal(deriveCapabilityDecision(applied, { ...remove, replacementSafeguardId: "none" }).status, 403);
  const inactive = structuredClone(applied); inactive.accounts.find((item) => item.id === "account:nominated").status = "inactive";
  assert.equal(deriveCapabilityDecision(inactive, remove).status, 403);
  const other = structuredClone(applied); other.replacementSafeguards[0].companyId = "company:owner-b";
  assert.equal(deriveCapabilityDecision(other, remove).status, 403);
});

test("wildcard or duplicate profile facts never become an activated default", () => {
  const wildcard = fixture();
  updateProfile(wildcard, (item) => { item.delegationScopes[0].companyId = "*"; });
  assert.equal(deriveFirstAdministratorActivation(wildcard, activation(wildcard)).status, 403);
  const duplicate = fixture();
  duplicate.profiles.push(structuredClone(profile(duplicate)));
  assert.equal(deriveFirstAdministratorActivation(duplicate, activation(duplicate)).status, 403);
});

test("committed outcome remains semantically valid after case and account revisions change", () => {
  const data = fixture();
  const committed = apply(data);
  assert.deepEqual(validateFirstAdministrator({ overrideFixture: committed }), []);
});

test("a separate current business grant allows scoped content while a record-specific duty conflict still denies", () => {
  const applied = apply(fixture());
  const request = { actorAccountId: "account:ada", action: "read-project-content", projectId: "project:a" };
  assert.equal(deriveCapabilityDecision(applied, request).status, 403);
  applied.businessGrants = [{ id: "grant:business:read", accountId: "account:ada", companyId: "company:owner-a", projectId: "project:a", action: "read-project-content", status: "active", effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }, { id: "grant:business:approval", accountId: "account:ada", companyId: "company:owner-a", projectId: "project:a", action: "approve-award-recommendation", status: "active", effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }];
  applied.recommendations = [{ id: "recommendation:one", projectId: "project:a", version: 3, submittedByAccountId: "account:requester", status: "submitted" }];
  assert.equal(deriveCapabilityDecision(applied, request).status, 200);
  const approve = { actorAccountId: "account:ada", action: "approve-award-recommendation", projectId: "project:a", recordId: "recommendation:one", expectedVersion: 3 };
  assert.equal(deriveCapabilityDecision(applied, approve).status, 200);
  const sameHuman = structuredClone(applied); sameHuman.accounts.find((item) => item.id === "account:requester").humanId = "human:ada";
  assert.equal(deriveCapabilityDecision(sameHuman, approve).status, 403);
  const revoked = structuredClone(applied); revoked.businessGrants[1].status = "revoked";
  assert.equal(deriveCapabilityDecision(revoked, approve).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...approve, expectedVersion: 2 }).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...request, projectId: "project:b" }).status, 403);
});

test("tender and draft-contract delegation preserves exact parent, participation and nomination facts", () => {
  const data = fixture();
  data.companies.push({ id: "company:contractor", kind: "contractor", legalIdentityKey: "contractor-identity", adminAccountIds: [], revision: 1 });
  data.accounts.push({ id: "account:contractor", humanId: "human:contractor", status: "active", companyIds: ["company:contractor"], revision: 1 });
  data.accounts.push({ id: "account:contractor-admin", humanId: "human:contractor-admin", status: "active", companyIds: ["company:contractor"], revision: 1 });
  data.nominations.push({ companyId: "company:contractor", accountId: "account:contractor", targetAccountId: "account:contractor", targetCompanyId: "company:contractor", nominatorAccountId: "account:contractor-admin", projectId: "project:a", status: "accepted" });
  data.accountCapabilities.push({ accountId: "account:contractor-admin", companyId: "company:contractor", capability: "nominate-own-staff", status: "active", effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" });
  data.tenders = [{ id: "tender:a", projectId: "project:a" }];
  data.participations = [{ companyId: "company:contractor", projectId: "project:a", tenderId: "tender:a", status: "participating" }];
  data.contracts = [{ id: "contract:a", projectId: "project:a", contractorCompanyId: "company:contractor", status: "draft" }];
  updateProfile(data, (item) => item.delegationScopes.push(
    { kind: "tender", companyId: "company:contractor", projectId: "project:a", tenderId: "tender:a", roles: ["contractor-estimator"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" },
    { kind: "contract", companyId: "company:contractor", projectId: "project:a", contractId: "contract:a", roles: ["contractor-director"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }));
  assert.equal(deriveFirstAdministratorActivation(data, activation(data)).status, 201);
  const applied = apply(data);
  const tender = { actorAccountId: "account:ada", action: "delegate-tender-role", companyId: "company:contractor", projectId: "project:a", tenderId: "tender:a", roleId: "contractor-estimator", targetAccountId: "account:contractor", grantId: "grant:estimator", actions: ["tender.bid.prepare"], effectiveFrom: "2026-10-23T10:00:00Z", effectiveUntil: "2026-10-30T00:00:00Z", reason: "Permit named tender work." };
  const contract = { ...tender, action: "delegate-contract-role", contractId: "contract:a", roleId: "contractor-director", grantId: "grant:director", actions: ["contract.sign"] };
  assert.equal(deriveCapabilityDecision(applied, tender).status, 200);
  assert.equal(deriveCapabilityDecision(applied, contract).status, 200);
  const wrongTender = structuredClone(applied); wrongTender.tenders[0].projectId = "project:b";
  assert.equal(deriveCapabilityDecision(wrongTender, tender).status, 403);
  const wrongContract = structuredClone(applied); wrongContract.contracts[0].projectId = "project:b";
  assert.equal(deriveCapabilityDecision(wrongContract, contract).status, 403);
  const noParticipation = structuredClone(applied); noParticipation.participations = [];
  assert.equal(deriveCapabilityDecision(noParticipation, tender).status, 403);
  const noNomination = structuredClone(applied); noNomination.nominations = [];
  assert.equal(deriveCapabilityDecision(noNomination, contract).status, 403);
});

test("a retry with a fresh internal command ID returns the stored exact outcome", () => {
  const data = fixture();
  const committed = apply(data);
  const retry = { ...activation(committed), id: "command:retry:owner-a" };
  const result = deriveFirstAdministratorActivation(committed, retry);
  assert.equal(result.replay, "stored-outcome");
  assert.deepEqual(result.body, { case_id: "case:first-admin:owner-a", profile_id: "profile:owner-a:first-admin", profile_version: 1, outcome: "first-administrator-activated" });
  assert.deepEqual(result.effects, { audit: false, outbox: false });
});

test("outcome read uses current case disclosure authority and exposes only the safe stored body", () => {
  assert.equal(typeof firstAdministrator.deriveFirstAdministratorOutcomeRead, "function");
  const data = fixture();
  assert.equal(firstAdministrator.deriveFirstAdministratorOutcomeRead(data, { caseId: "case:first-admin:owner-a", actorAccountId: "account:executor" }).status, 404);
  const committed = apply(data);
  const read = firstAdministrator.deriveFirstAdministratorOutcomeRead(committed, { caseId: "case:first-admin:owner-a", actorAccountId: "account:executor" });
  assert.deepEqual(read.body, { case_id: "case:first-admin:owner-a", profile_id: "profile:owner-a:first-admin", profile_version: 1, outcome: "first-administrator-activated" });
  const revoked = structuredClone(committed); revoked.authorities.find((item) => item.purpose === "profile-disclose").status = "revoked";
  assert.equal(firstAdministrator.deriveFirstAdministratorOutcomeRead(revoked, { caseId: "case:first-admin:owner-a", actorAccountId: "account:executor" }).status, 403);
  assert.equal(firstAdministrator.deriveFirstAdministratorOutcomeRead(committed, { caseId: "case:first-admin:owner-a", actorAccountId: "account:requester" }).status, 403);
});

test("activation checks current verified company, unique identity, authority start and duplicate limits", () => {
  const unverified = fixture(); unverified.companies[0].status = "unverified";
  assert.equal(deriveFirstAdministratorActivation(unverified, activation(unverified)).status, 403);
  const duplicateCompany = fixture(); duplicateCompany.companies[1].legalIdentityKey = "owner-a-identity";
  assert.equal(deriveFirstAdministratorActivation(duplicateCompany, activation(duplicateCompany)).status, 403);
  const futureAuthority = fixture(); futureAuthority.authorities.find((item) => item.purpose === "profile-execute").effectiveFrom = "2026-10-23T11:00:00Z";
  assert.equal(deriveFirstAdministratorActivation(futureAuthority, activation(futureAuthority)).status, 403);
  const duplicateScope = fixture(); updateProfile(duplicateScope, (item) => item.delegationScopes.push(structuredClone(item.delegationScopes[0])));
  assert.equal(deriveFirstAdministratorActivation(duplicateScope, activation(duplicateScope)).status, 403);
});

test("company-level Owner CEO creation authority requires an explicit scope and verified nomination", () => {
  const data = fixture();
  data.organisationNominations = [{ accountId: "account:nominated", companyId: "company:owner-a", roleId: "owner-ceo", status: "verified" }];
  updateProfile(data, (item) => item.delegationScopes.push({ kind: "company", companyId: "company:owner-a", roles: ["owner-ceo"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }));
  assert.equal(deriveFirstAdministratorActivation(data, activation(data)).status, 201);
  const applied = apply(data);
  const command = { actorAccountId: "account:ada", action: "delegate-company-role", companyId: "company:owner-a", roleId: "owner-ceo", targetAccountId: "account:nominated", grantId: "grant:ceo", actions: ["project.create"], effectiveFrom: "2026-10-23T10:00:00Z", effectiveUntil: "2026-10-30T00:00:00Z", reason: "Grant named Owner creation authority." };
  assert.equal(deriveCapabilityDecision(applied, command).status, 200);
  const noNomination = structuredClone(applied); noNomination.organisationNominations = [];
  assert.equal(deriveCapabilityDecision(noNomination, command).status, 403);
  assert.equal(deriveCapabilityDecision(applied, { ...command, companyId: "company:owner-b" }).status, 403);
});

test("post-activation recipient substitution cannot borrow another account's profile", () => {
  const applied = apply(fixture());
  applied.profiles[0].recipientAccountId = "account:billing";
  applied.accounts.find((item) => item.id === "account:ada").activatedProfile.recipientAccountId = "account:billing";
  assert.equal(deriveCapabilityDecision(applied, { actorAccountId: "account:ada", action: "invite-company-user", companyId: "company:owner-a", targetAccountId: "account:nominated" }).status, 403);
});

test("activation rejects unknown scope companies, wrong Owner parents and incompatible roles", () => {
  const missingTarget = fixture(); updateProfile(missingTarget, (item) => { item.delegationScopes[0].companyId = "company:unknown"; });
  assert.equal(deriveFirstAdministratorActivation(missingTarget, activation(missingTarget)).status, 403);
  const wrongOwner = fixture(); wrongOwner.projects[0].ownerCompanyId = "company:owner-b";
  assert.equal(deriveFirstAdministratorActivation(wrongOwner, activation(wrongOwner)).status, 403);
  const incompatible = fixture(); updateProfile(incompatible, (item) => { item.delegationScopes[0].roles = ["contractor-estimator"]; });
  assert.equal(deriveFirstAdministratorActivation(incompatible, activation(incompatible)).status, 403);
});

test("committed audit, outbox and receipt cannot disagree on the approved profile or evidence", () => {
  const data = apply(fixture());
  const mismatchedAudit = structuredClone(data); mismatchedAudit.committedAudits[0].profileId = "profile:other";
  assert.ok(validateFirstAdministrator({ overrideFixture: mismatchedAudit }).some((item) => item.includes("audit/outbox")));
  const mismatchedOutbox = structuredClone(data); mismatchedOutbox.outboxEvents[0].evidenceChecksum = "substituted";
  assert.ok(validateFirstAdministrator({ overrideFixture: mismatchedOutbox }).some((item) => item.includes("audit/outbox")));
  const duplicateReceipt = structuredClone(data); duplicateReceipt.committedReceipts.push(structuredClone(duplicateReceipt.committedReceipts[0]));
  assert.ok(validateFirstAdministrator({ overrideFixture: duplicateReceipt }).some((item) => item.includes("audit/outbox")));
});
