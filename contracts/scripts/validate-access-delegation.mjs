import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import { findCompleteDesignGrant } from "./validate-grant-discipline.mjs";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractRoot, "schemas");
const fixturePath = join(contractRoot, "fixtures", "access-delegation.fixture.json");
const designFixturePath = join(contractRoot, "fixtures", "grant-discipline.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/access-delegation-fixture/v1";

const denied = (status) => ({ status, effects: { membership: null, grants: [], audit: false, outbox: false } });
const changed = (kind) => ({ status: 201, effects: { membership: null, grants: [kind], audit: true, outbox: true } });
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((item) => item.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

const byId = (items, id) => items.find((item) => item.id === id);
const actorMembership = (fixture, companyId, accountId) => fixture.memberships.some((item) => item.companyId === companyId && item.accountId === accountId && item.status === "active");
const commandAuthority = (fixture, command) => command.forceMissingAuthority ? undefined : fixture.authorities.find((authority) => authority.status === "active" && authority.actorAccountId === command.actorAccountId && authority.targetCompanyIds.includes(command.scope.companyId) && authority.targetRoleIds.includes(command.roleId) && authority.scopeKinds.includes(command.scope.kind));

function invitationResult(fixture, command) {
  const invitation = byId(fixture.invitations, command.invitationId);
  const target = byId(fixture.accounts, command.targetAccountId);
  if (!invitation || !target || invitation.status !== "issued" || Date.parse(invitation.expiresAt) <= Date.parse(fixture.clock.now) || !actorMembership(fixture, invitation.companyId, invitation.inviterAccountId)) return denied(422);
  if (target.recipientProof !== invitation.recipientProof) return denied(403);
  const memberships = fixture.memberships.filter((item) => item.accountId === target.id && item.status === "active");
  if (memberships.some((item) => item.companyId !== invitation.companyId)) return denied(409);
  return { status: memberships.length === 1 ? 200 : 201, effects: { membership: { companyId: invitation.companyId, accountId: target.id, operation: memberships.length === 1 ? "reused" : "created" }, grants: [], audit: true, outbox: true } };
}

function relationshipAllows(fixture, command, role) {
  const companyId = command.scope.companyId;
  if (role.companyFunctionId === "design-consultant" || role.companyFunctionId === "execution-consultant") return fixture.nominations.some((item) => item.targetAccountId === command.targetAccountId && item.targetCompanyId === companyId && item.projectId === command.scope.projectId && item.status === "accepted");
  if (role.companyFunctionId !== "contractor") return true;
  if (command.scope.kind === "tender") return fixture.participations.some((item) => item.companyId === companyId && item.projectId === command.scope.projectId && item.tenderId === command.scope.tenderId && item.status === "participating");
  if (command.scope.kind === "contract" && command.roleId === "contractor-director") return fixture.appointments.some((item) => item.companyId === companyId && item.projectId === command.scope.projectId && item.contractId === command.scope.contractId && item.status === "draft");
  return fixture.nominations.some((item) => item.targetAccountId === command.targetAccountId && item.targetCompanyId === companyId && item.projectId === command.scope.projectId && item.status === "accepted");
}

function issueResult(fixture, command) {
  if (command.actorAccountId === command.targetAccountId) return denied(403);
  const role = byId(fixture.roles, command.roleId);
  const authority = commandAuthority(fixture, command);
  if (!role || !authority || !role.contexts.includes(command.scope.kind) || !relationshipAllows(fixture, command, role)) return denied(403);
  return changed("issued");
}

function narrowResult(fixture, command) {
  const grant = byId(fixture.grants, command.grantId);
  const authority = commandAuthority(fixture, command);
  if (!grant || !authority || grant.accountId !== command.targetAccountId || grant.roleId !== command.roleId || JSON.stringify(grant.scope) !== JSON.stringify(command.scope)) return denied(403);
  if (!Array.isArray(command.actions) || command.actions.length === 0 || command.actions.length >= grant.actions.length || command.actions.some((action) => !grant.actions.includes(action))) return denied(422);
  return changed("narrowed");
}

function revokeResult(fixture, command) {
  const grant = byId(fixture.grants, command.grantId);
  const authority = commandAuthority(fixture, command);
  if (!grant || !authority || grant.roleId !== command.roleId || JSON.stringify(grant.scope) !== JSON.stringify(command.scope)) return denied(403);
  // Current target membership, appointment, plan and consent do not block removal.
  return changed("revoked");
}

export function deriveCommand(fixture, command) {
  if (command.type === "invite") return invitationResult(fixture, command);
  if (command.type === "issue") return issueResult(fixture, command);
  if (command.type === "narrow") return narrowResult(fixture, command);
  if (command.type === "revoke") return revokeResult(fixture, command);
  return denied(422);
}

// This applies a proposed change to the accepted v3 source facts and delegates
// the read decision to the shared complete-grant predicate; it does not redefine it.
export function applyDesignGrantChange(proof) {
  const fixture = structuredClone(readJson(designFixturePath));
  if (proof.change) {
    const grant = byId(fixture.grants, proof.change.grantId);
    if (grant) grant.status = proof.change.status;
    if (proof.change.independentGrant && grant) {
      const independent = { ...grant, id: "30000000-0000-4000-8000-000000000099", status: "active" };
      fixture.grants.push(independent);
      fixture.snapshots.find((item) => item.id === "SNAP-DESIGN-ALL").grantIds.push(independent.id);
    }
  }
  const authority = { principalId: "10000000-0000-4000-8000-000000000001", snapshotId: "SNAP-DESIGN-ALL" };
  const request = { action: "design.workspace.read", projectId: "20000000-0000-4000-8000-000000000001", discipline: "mep", recordState: "submitted" };
  return { outcome: findCompleteDesignGrant(fixture, authority, request) ? "allowed" : "denied" };
}

function checkReferences(fixture) {
  const errors = [];
  const companyIds = new Set(fixture.companies.map((item) => item.id));
  const accountIds = new Set(fixture.accounts.map((item) => item.id));
  const roleIds = new Set(fixture.roles.map((item) => item.id));
  if (companyIds.size !== 4 || !["owner", "design-consultant", "contractor", "execution-consultant"].every((id) => fixture.companies.some((item) => item.functionId === id))) errors.push("companies: require four distinct construction functions");
  if (roleIds.size !== 26 || fixture.roles.length !== 26) errors.push("roles: require all 26 distinct construction roles");
  for (const role of fixture.roles) if (!fixture.companies.some((company) => company.functionId === role.companyFunctionId) || !Array.isArray(role.contexts) || role.contexts.length === 0) errors.push(`roles/${role.id}: invalid company/function or contexts`);
  for (const invitation of fixture.invitations) if (!companyIds.has(invitation.companyId) || !accountIds.has(invitation.inviterAccountId)) errors.push(`invitations/${invitation.id}: unknown company or inviter`);
  for (const authority of fixture.authorities) {
    if (!accountIds.has(authority.actorAccountId) || !companyIds.has(authority.sourceCompanyId)) errors.push(`authorities/${authority.id}: unknown actor or source company`);
    if (!actorMembership(fixture, authority.sourceCompanyId, authority.actorAccountId)) errors.push(`authorities/${authority.id}: actor lacks current source-company membership`);
    for (const roleId of authority.targetRoleIds) if (!roleIds.has(roleId)) errors.push(`authorities/${authority.id}: unknown role ${roleId}`);
  }
  for (const command of fixture.commands) {
    const derived = deriveCommand(fixture, command);
    if (JSON.stringify(derived) !== JSON.stringify(command.expected)) errors.push(`commands/${command.id}: derived ${JSON.stringify(derived)} differs from declared result`);
    if (derived.status >= 400 && (derived.effects.audit || derived.effects.outbox || derived.effects.grants.length > 0)) errors.push(`commands/${command.id}: denied command cannot commit effects`);
  }
  for (const proof of fixture.designReadProofs) if (applyDesignGrantChange(proof).outcome !== proof.expectedOutcome) errors.push(`designReadProofs/${proof.id}: shared v3 predicate outcome differs`);
  for (const required of ["Invitation token transport, lifetime, resend limit and replay response are unresolved.", "Protected administrator change approval and authentication freshness remain outside this evaluator.", "The Communications adapter and actual invitation delivery remain later work."]) if (!fixture.unresolvedDependencies.includes(required)) errors.push(`unresolvedDependencies: missing ${required}`);
  return errors;
}

export function validateAccessDelegation({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `access-delegation fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return checkReferences(fixture);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateAccessDelegation();
  if (errors.length) { console.error(`Access delegation validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Access delegation validation passed: invitations, nomination, delegation, grant history, effects, and connected v3 Design reads are coherent.");
}
