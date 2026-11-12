import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyDesignGrantChange,
  deriveCommand,
  validateAccessDelegation,
} from "./validate-access-delegation.mjs";
import * as delegation from "./validate-access-delegation.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/access-delegation.fixture.json", import.meta.url), "utf8"));

test("accepted invitation and delegation facts derive commands instead of trusting labels", () => {
  const data = fixture();
  assert.deepEqual(validateAccessDelegation(), []);
  for (const command of data.commands) assert.deepEqual(deriveCommand(data, command), command.expected, command.id);
});

test("ordinary invitation acceptance creates one membership and no business grant", () => {
  const data = fixture();
  const result = deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-VALID"));
  assert.equal(result.status, 201);
  assert.deepEqual(result.effects.membership, { companyId: "company-owner", accountId: "account-new", operation: "created" });
  assert.deepEqual(result.effects.grants, []);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-WRONG-RECIPIENT")).status, 403);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-OTHER-COMPANY-CONFLICT")).status, 409);
  for (const id of ["INVITATION-ACCEPT-REVOKED", "INVITATION-ACCEPT-SUPERSEDED", "INVITATION-ACCEPT-EXPIRED"]) {
    assert.equal(deriveCommand(data, data.commands.find((item) => item.id === id)).status, 422, id);
  }
});

test("delegation requires one current complete authority tuple and source relationships", () => {
  const data = fixture();
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID")).status, 201);
  for (const id of ["GRANT-ISSUE-SELF-DENIED", "GRANT-ISSUE-INCOMPLETE-TUPLE-DENIED", "GRANT-ISSUE-MISSING-NOMINATION-DENIED", "GRANT-ISSUE-WRONG-ROLE-DENIED"]) {
    assert.equal(deriveCommand(data, data.commands.find((item) => item.id === id)).status, 403, id);
  }
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-TENDER-PARTICIPATION-VALID")).status, 201);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-DRAFT-CONTRACT-SIGNING-VALID")).status, 201);
});

test("grant narrowing and removal preserve history and re-evaluate the accepted Design read helper", () => {
  const data = fixture();
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-NARROW-VALID")).status, 201);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-NARROW-EXPANSION-DENIED")).status, 422);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-REVOKE-INACTIVE-TARGET-VALID")).status, 201);
  for (const proof of data.designReadProofs) assert.equal(applyDesignGrantChange(proof).outcome, proof.expectedOutcome, proof.id);
});

test("invitation acceptance rejects a member whose own-company invite authority was removed", () => {
  const data = fixture();
  data.accountCapabilities = [];
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-VALID")).status, 403);
});

test("project delegation cannot cross into another Owner's project", () => {
  const data = fixture();
  data.projects = [{ id: "project-1", ownerCompanyId: "company-owner" }, { id: "project-other", ownerCompanyId: "company-execution" }];
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID"));
  command.scope.projectId = "project-other";
  data.nominations.push({ ...data.nominations[0], projectId: "project-other" });
  assert.equal(deriveCommand(data, command).status, 403);
});

test("a target without active membership cannot receive a new grant", () => {
  const data = fixture();
  data.memberships.find((item) => item.accountId === "account-design").status = "inactive";
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID")).status, 403);
});

test("revocation cannot change the target identity of an existing grant", () => {
  const data = fixture();
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-REVOKE-INACTIVE-TARGET-VALID"));
  command.targetAccountId = "account-design";
  assert.equal(deriveCommand(data, command).status, 403);
});

test("the approved catalogue rejects a changed role context", () => {
  const data = fixture();
  data.roles.find((item) => item.id === "execution-resident-engineer").contexts.push("project");
  assert.match(validateAccessDelegation({ overrideFixture: { roles: data.roles } }).join("\n"), /approved 26-role/);
});

test("ordinary invitation issuance requires own-company account authority", () => {
  const data = fixture();
  const command = { id: "INVITE-NEW", type: "invite-create", actorAccountId: "account-inviter", companyId: "company-owner", invitationId: "invite-draft" };
  assert.equal(deriveCommand(data, command).status, 201);
  data.accountCapabilities = [];
  assert.equal(deriveCommand(data, command).status, 403);
});

test("external nomination is an own-company request with no grant", () => {
  const data = fixture();
  const command = { id: "NOMINATE-DESIGN", type: "nominate", actorAccountId: "account-design-admin", companyId: "company-design", targetAccountId: "account-design", projectId: "project-1", nominationId: "nom-design-draft", reason: "Nominate staff for the stated project work." };
  const result = deriveCommand(data, command);
  assert.equal(result.status, 202);
  assert.deepEqual(result.effects.grants, []);
  command.actorAccountId = "account-inviter";
  assert.equal(deriveCommand(data, command).status, 403);
});

test("narrowing cannot extend the existing effective interval", () => {
  const data = fixture();
  data.grants.find((item) => item.id === "30000000-0000-4000-8000-000000000003").effectiveUntil = "2026-11-01T00:00:00Z";
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-NARROW-VALID"));
  command.effectiveUntil = "2026-12-01T00:00:00Z";
  assert.equal(deriveCommand(data, command).status, 422);
});

test("committed company invitation effects use the exact source version without a project", () => {
  const data = fixture();
  const command = data.commands.find((item) => item.id === "INVITATION-ACCEPT-VALID");
  const effect = delegation.deriveCommittedEffect(data, command);
  assert.equal(effect.audit.source.id, "invite-new");
  assert.equal(effect.audit.source.beforeVersion, 1);
  assert.equal(effect.outbox.source.version, 2);
  assert.equal(effect.outbox.companyId, "company-owner");
  assert.equal(Object.hasOwn(effect.outbox, "projectId"), false);
  assert.equal(delegation.deriveCommittedEffect(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-WRONG-RECIPIENT")), null);
});

test("accepted v3 Design read follows a committed grant change and an independent supplied grant", () => {
  const data = fixture();
  assert.equal(applyDesignGrantChange(data.designReadProofs[0], data).outcome, "allowed");
  assert.equal(applyDesignGrantChange(data.designReadProofs[1], data).outcome, "denied");
  assert.equal(applyDesignGrantChange(data.designReadProofs[2], data).outcome, "denied");
  assert.equal(applyDesignGrantChange(data.designReadProofs[3], data).outcome, "allowed");
  const denied = structuredClone(data);
  denied.authorities = [];
  assert.equal(applyDesignGrantChange(data.designReadProofs[2], denied).changeApplied, false);
});

test("invitation and nomination transport examples remain proposals, not active routes", () => {
  const data = fixture();
  assert.deepEqual(validateAccessDelegation(), []);
  assert.deepEqual(data.apiCases, []);
  assert.ok(data.proposedApiCases.some((item) => item.operationId === "createOrdinaryCompanyInvitation"));
  assert.ok(data.proposedApiCases.some((item) => item.operationId === "nominateExternalProjectParticipant"));

  const proposal = data.proposedApiCases[0];
  const incorrectlyActivated = [{
    id: proposal.id,
    operationId: proposal.operationId,
    request: structuredClone(proposal.request),
    response: structuredClone(proposal.response),
  }];
  assert.match(
    validateAccessDelegation({ overrideFixture: { apiCases: incorrectlyActivated } }).join("\n"),
    /operation is not an active Access API route/,
  );
});

test("a date-only narrowing is valid while stale versions and wider dates are rejected", () => {
  const data = fixture();
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-NARROW-VALID"));
  delete command.actions;
  command.expectedVersion = 1;
  command.effectiveUntil = "2026-10-30T00:00:00Z";
  assert.equal(deriveCommand(data, command).status, 201);
  command.expectedVersion = 2;
  assert.equal(deriveCommand(data, command).status, 409);
});

test("new grants require distinct identity and dates inside one authority tuple", () => {
  const data = fixture();
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID"));
  command.effectiveFrom = "2026-10-23T10:00:00Z";
  command.effectiveUntil = "2026-11-01T00:00:00Z";
  assert.equal(deriveCommand(data, command).status, 201);
  assert.equal(delegation.deriveCommittedEffect(data, command).grantChange.next.historyVersion, 1);
  command.grantId = "30000000-0000-4000-8000-000000000003";
  assert.equal(deriveCommand(data, command).status, 409);
  command.grantId = "grant:new-test";
  command.effectiveUntil = "2026-12-01T00:00:00Z";
  assert.equal(deriveCommand(data, command).status, 403);
});

test("grant audit, outbox and versioned source share one exact scope", () => {
  const data = fixture();
  const command = data.commands.find((item) => item.id === "GRANT-REVOKE-DESIGN-VALID");
  const effect = delegation.deriveCommittedEffect(data, command);
  assert.deepEqual(effect.audit.scope, command.scope);
  assert.deepEqual(effect.outbox.scope, command.scope);
  assert.deepEqual(effect.grantChange.previous.scope, effect.grantChange.next.scope);
  assert.equal(effect.grantChange.previous.historyVersion, 1);
  assert.equal(effect.grantChange.next.historyVersion, 2);
  assert.equal(effect.grantChange.next.status, "revoked");
  assert.equal(effect.audit.reason, command.reason);
  assert.deepEqual(effect.audit.previousScope, command.scope);
  assert.equal(effect.audit.nextScope, null);
  assert.equal(effect.audit.effectiveAt, data.clock.now);
});

test("grant and nomination reasons are required and bound to committed audit facts", () => {
  const data = fixture();
  const issue = structuredClone(data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID"));
  delete issue.reason;
  assert.equal(deriveCommand(data, issue).status, 422);
  const nomination = structuredClone(data.commands.find((item) => item.id === "NOMINATION-REQUEST-VALID"));
  delete nomination.reason;
  assert.equal(deriveCommand(data, nomination).status, 422);
  const committed = delegation.deriveCommittedEffect(data, data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID"));
  assert.equal(committed.audit.reason, data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID").reason);
  assert.equal(committed.audit.previousScope, null);
  assert.deepEqual(committed.audit.nextScope, committed.grantChange.next.scope);
});

test("a repeated committed command cannot emit duplicate effects or reuse its ID for changed input", () => {
  const data = fixture();
  const command = data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID");
  const committed = delegation.deriveCommittedEffect(data, command);
  data.committedReceipts = [committed.receipt];
  assert.equal(deriveCommand(data, command).status, null);
  assert.equal(delegation.deriveCommittedEffect(data, command), null);
  const changed = { ...command, roleId: "design-discipline-engineer" };
  assert.equal(deriveCommand(data, changed).status, 409);
});

test("expired actor-administration entitlement stays decision-blocked without success effects", () => {
  const data = fixture();
  data.actorEntitlements.find((item) => item.accountId === "account-inviter").status = "expired-unresolved";
  const command = data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID");
  assert.equal(deriveCommand(data, command).status, null);
  assert.equal(delegation.deriveCommittedEffect(data, command), null);
});

test("one Consultant company can receive separate Design and Execution grants with distinct appointments", () => {
  const data = fixture();
  data.companies.find((item) => item.id === "company-design").functionIds = ["design-consultant", "execution-consultant"];
  data.executionAppointments = [{ projectId: "project-1", contractId: "contract-draft", companyId: "company-design", status: "effective", effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z" }];
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID"));
  command.roleId = "execution-resident-engineer";
  command.scope = { kind: "contract", companyId: "company-design", projectId: "project-1", contractId: "contract-draft" };
  command.grantId = "grant:dual-consultant";
  command.actions = ["contract.review"];
  data.authorities.push({ ...data.authorities[0], id: "authority-dual", targetRoleId: command.roleId, scope: command.scope });
  assert.equal(deriveCommand(data, command).status, 201);
  data.executionAppointments[0].effectiveUntil = "2026-10-22T00:00:00Z";
  assert.equal(deriveCommand(data, command).status, 403);
});

test("company-level Owner creation roles need verified organisational nomination", () => {
  const data = fixture();
  const command = { id: "GRANT-OWNER-CEO-C", type: "issue", actorAccountId: "account-inviter", targetAccountId: "account-owner-member", roleId: "owner-ceo", scope: { kind: "company", companyId: "company-owner" }, grantId: "grant:owner-ceo-c", effectiveFrom: "2026-10-23T10:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z", actions: ["project.create"], reason: "Create the Owner company role." };
  data.authorities.push({ ...data.authorities[0], id: "authority-ceo-c", targetCompanyId: "company-owner", targetRoleId: "owner-ceo", scope: command.scope });
  data.organisationNominations = [];
  assert.equal(deriveCommand(data, command).status, 403);
  data.organisationNominations = [{ accountId: "account-owner-member", companyId: "company-owner", roleId: "owner-ceo", status: "verified" }];
  assert.equal(deriveCommand(data, command).status, 201);
});

test("protected Owner Administrator changes cannot pass the ordinary grant route", () => {
  const data = fixture();
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-REVOKE-DESIGN-VALID"));
  command.roleId = "owner-administrator";
  command.scope = { kind: "company", companyId: "company-owner" };
  command.grantId = "grant:protected-admin";
  command.targetAccountId = "account-owner-member";
  data.grants.push({ id: command.grantId, accountId: command.targetAccountId, companyId: "company-owner", roleId: command.roleId, scope: command.scope, status: "active", actions: ["access.admin"], effectiveFrom: "2026-10-01T00:00:00Z", effectiveUntil: "2026-11-01T00:00:00Z", historyVersion: 1 });
  data.authorities.push({ ...data.authorities[0], id: "authority-protected", targetCompanyId: "company-owner", targetRoleId: command.roleId, scope: command.scope });
  assert.equal(deriveCommand(data, command).status, 403);
});

test("a Contractor contract grant uses the contract relationship after tender participation ends", () => {
  const data = fixture();
  data.participations[0].status = "ended";
  data.contracts[0].status = "active";
  const command = structuredClone(data.commands.find((item) => item.id === "GRANT-ISSUE-DRAFT-CONTRACT-SIGNING-VALID"));
  command.roleId = "contractor-site-manager";
  command.grantId = "grant:contract-site-manager";
  command.actions = ["contract.progress.read"];
  data.authorities.push({ ...data.authorities.find((item) => item.id === "authority-contractor-director"), id: "authority-contract-site-manager", targetRoleId: command.roleId });
  assert.equal(deriveCommand(data, command).status, 201);
});

test("external nomination event carries the exact project while company invitation stays company-only", () => {
  const data = fixture();
  const nomination = delegation.deriveCommittedEffect(data, data.commands.find((item) => item.id === "NOMINATION-REQUEST-VALID"));
  assert.deepEqual(nomination.outbox.scope, { kind: "project", companyId: "company-design", projectId: "project-1" });
  assert.equal(nomination.outbox.projectId, "project-1");
  const invitation = delegation.deriveCommittedEffect(data, data.commands.find((item) => item.id === "INVITATION-CREATE-VALID"));
  assert.deepEqual(invitation.outbox.scope, { kind: "company", companyId: "company-owner" });
  assert.equal(Object.hasOwn(invitation.outbox, "projectId"), false);
});

test("an invitation cannot activate membership without server-supplied recipient verification", () => {
  const data = fixture();
  const command = structuredClone(data.commands.find((item) => item.id === "INVITATION-ACCEPT-VALID"));
  command.recipientVerified = false;
  assert.equal(deriveCommand(data, command).status, 403);
});
