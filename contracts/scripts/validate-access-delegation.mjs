import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import { findCompleteDesignGrant } from "./validate-grant-discipline.mjs";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractRoot, "schemas");
const fixturePath = join(contractRoot, "fixtures", "access-delegation.fixture.json");
const designFixturePath = join(contractRoot, "fixtures", "grant-discipline.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/access-delegation-fixture/v1";
const redocly = join(contractRoot, "node_modules", "@redocly", "cli", "bin", "cli.js");
// PL-01.4C v1's 26 target-role/context rows. This is a catalogue, not an
// action-permission table or an implicit authority inheritance rule.
const roleCatalogue = new Map([
  ["owner-administrator", ["owner", "company", "project", "tender", "contract"]],
  ["owner-ceo", ["owner", "company", "project", "tender", "contract"]],
  ["owner-project-manager", ["owner", "company", "project", "contract"]],
  ["owner-procurement-manager", ["owner", "project", "tender", "contract"]],
  ["owner-technical-reviewer", ["owner", "project"]],
  ["owner-document-controller", ["owner", "project"]],
  ["owner-finance", ["owner", "project", "contract"]],
  ["owner-technical-evaluator", ["owner", "tender"]],
  ["owner-tender-committee-chair", ["owner", "tender"]],
  ["owner-tender-committee-member", ["owner", "tender"]],
  ["owner-auditor", ["owner", "project", "tender", "contract"]],
  ["design-project-director", ["design-consultant", "project", "tender"]],
  ["design-lead-architect", ["design-consultant", "project"]],
  ["design-discipline-engineer", ["design-consultant", "project"]],
  ["design-document-controller", ["design-consultant", "project"]],
  ["contractor-director", ["contractor", "tender", "contract"]],
  ["contractor-contracts-manager", ["contractor", "tender"]],
  ["contractor-estimator", ["contractor", "tender"]],
  ["contractor-site-manager", ["contractor", "contract"]],
  ["contractor-site-engineer", ["contractor", "contract"]],
  ["contractor-document-controller", ["contractor", "contract"]],
  ["execution-resident-engineer", ["execution-consultant", "contract"]],
  ["execution-site-engineer", ["execution-consultant", "contract"]],
  ["execution-scheduler", ["execution-consultant", "contract"]],
  ["execution-document-controller", ["execution-consultant", "contract"]],
  ["execution-quantity-surveyor", ["execution-consultant", "contract"]],
]);

const denied = (status) => ({ status, effects: { membership: null, grants: [], audit: false, outbox: false } });
const changed = (kind) => ({ status: 201, effects: { membership: null, grants: [kind], audit: true, outbox: true } });
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])) : value;
const fingerprint = (command) => {
  const { id: ignoredId, expected: ignoredExpected, ...payload } = command;
  return createHash("sha256").update(JSON.stringify(stable(payload))).digest("hex");
};

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((item) => item.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

const byId = (items, id) => items.find((item) => item.id === id);
const actorMembership = (fixture, companyId, accountId) => fixture.memberships.some((item) => item.companyId === companyId && item.accountId === accountId && item.status === "active");
const current = (record, fixture) => record && record.status === "active" && (!record.effectiveFrom || Date.parse(record.effectiveFrom) <= Date.parse(fixture.clock.now)) && (!record.effectiveUntil || Date.parse(fixture.clock.now) < Date.parse(record.effectiveUntil));
const effectiveAppointment = (record, fixture) => record.status === "effective" && Date.parse(record.effectiveFrom) <= Date.parse(fixture.clock.now) && Date.parse(fixture.clock.now) < Date.parse(record.effectiveUntil);
const accountActive = (fixture, accountId) => byId(fixture.accounts, accountId)?.status === "active";
const hasCapability = (fixture, accountId, companyId, capability) => fixture.accountCapabilities.some((item) => item.accountId === accountId && item.companyId === companyId && item.capability === capability && current(item, fixture)) && accountActive(fixture, accountId) && actorMembership(fixture, companyId, accountId);
const scopeEqual = (left, right) => isDeepStrictEqual(left, right);
const scopeKeys = { company: ["companyId", "kind"], project: ["companyId", "kind", "projectId"], tender: ["companyId", "kind", "projectId", "tenderId"], contract: ["companyId", "contractId", "kind", "projectId"] };
const validScopeShape = (scope) => scope && scopeKeys[scope.kind] && isDeepStrictEqual(Object.keys(scope).sort(), scopeKeys[scope.kind]) && Object.values(scope).every((value) => typeof value === "string" && value.length > 0);

function projectForScope(fixture, scope) {
  if (!validScopeShape(scope)) return undefined;
  if (scope.kind === "company") return null;
  const project = byId(fixture.projects, scope.projectId);
  if (!project) return undefined;
  if (scope.kind === "tender" && byId(fixture.tenders, scope.tenderId)?.projectId !== project.id) return undefined;
  if (scope.kind === "contract" && byId(fixture.contracts, scope.contractId)?.projectId !== project.id) return undefined;
  return project;
}

function commandAuthority(fixture, command) {
  const project = projectForScope(fixture, command.scope);
  if (project === undefined) return undefined;
  return fixture.authorities.find((authority) =>
    current(authority, fixture) && authority.actorAccountId === command.actorAccountId &&
    authority.targetCompanyId === command.scope.companyId && authority.targetRoleId === command.roleId &&
    scopeEqual(authority.scope, command.scope) &&
    accountActive(fixture, command.actorAccountId) && actorMembership(fixture, authority.ownerCompanyId, command.actorAccountId) &&
    fixture.ownerAdministrators.some((admin) => admin.accountId === command.actorAccountId && admin.companyId === authority.ownerCompanyId && current(admin, fixture)) &&
    (project ? project.ownerCompanyId === authority.ownerCompanyId : authority.ownerCompanyId === command.scope.companyId));
}

function invitationResult(fixture, command) {
  const invitation = byId(fixture.invitations, command.invitationId);
  const target = byId(fixture.accounts, command.targetAccountId);
  if (!invitation || !target || invitation.status !== "issued" || Date.parse(invitation.expiresAt) <= Date.parse(fixture.clock.now)) return denied(422);
  if (command.companyId !== invitation.companyId) return denied(403);
  if (!hasCapability(fixture, invitation.inviterAccountId, invitation.companyId, "invite-company-user")) return denied(403);
  if (command.recipientVerified !== true || target.recipientRef !== invitation.recipientRef) return denied(403);
  const memberships = fixture.memberships.filter((item) => item.accountId === target.id && item.status === "active");
  if (memberships.some((item) => item.companyId !== invitation.companyId)) return denied(409);
  return { status: memberships.length === 1 ? 200 : 201, effects: { membership: { companyId: invitation.companyId, accountId: target.id, operation: memberships.length === 1 ? "reused" : "created" }, grants: [], audit: true, outbox: true } };
}

function invitationCreateResult(fixture, command) {
  const invitation = byId(fixture.invitations, command.invitationId);
  if (!invitation || invitation.status !== "draft" || invitation.companyId !== command.companyId || invitation.inviterAccountId !== command.actorAccountId || !invitation.recipientRef || !invitation.purpose || Date.parse(invitation.expiresAt) <= Date.parse(fixture.clock.now)) return denied(422);
  if (!hasCapability(fixture, command.actorAccountId, command.companyId, "invite-company-user")) return denied(403);
  return { status: 201, effects: { membership: null, grants: [], audit: true, outbox: true } };
}

function nominationResult(fixture, command) {
  const nomination = byId(fixture.nominations, command.nominationId);
  const project = byId(fixture.projects, command.projectId);
  if (!hasCapability(fixture, command.actorAccountId, command.companyId, "nominate-own-staff")) return denied(403);
  if (!nomination || nomination.status !== "draft" || nomination.nominatorAccountId !== command.actorAccountId || nomination.targetAccountId !== command.targetAccountId || nomination.targetCompanyId !== command.companyId || nomination.projectId !== command.projectId || !project || project.ownerCompanyId === command.companyId) return denied(422);
  if (!accountActive(fixture, command.targetAccountId) || !actorMembership(fixture, command.companyId, command.targetAccountId)) return denied(403);
  return { status: 202, effects: { membership: null, grants: [], audit: true, outbox: true } };
}

function relationshipAllows(fixture, command, role) {
  const companyId = command.scope.companyId;
  if (role.companyFunctionId === "owner") {
    if (command.scope.kind === "company" && ["owner-ceo", "owner-project-manager"].includes(role.id)) return fixture.organisationNominations?.some((item) => item.accountId === command.targetAccountId && item.companyId === companyId && item.roleId === role.id && item.status === "verified") ?? false;
    return true;
  }
  const nomination = fixture.nominations.some((item) => item.targetAccountId === command.targetAccountId && item.targetCompanyId === companyId && item.projectId === command.scope.projectId && item.status === "accepted" && hasCapability(fixture, item.nominatorAccountId, companyId, "nominate-own-staff"));
  if (!nomination) return false;
  if (role.companyFunctionId === "design-consultant") return fixture.designAppointments.some((item) => item.projectId === command.scope.projectId && item.companyId === companyId && effectiveAppointment(item, fixture));
  if (role.companyFunctionId === "execution-consultant") return fixture.executionAppointments.some((item) => item.projectId === command.scope.projectId && item.companyId === companyId && item.contractId === command.scope.contractId && effectiveAppointment(item, fixture));
  if (command.scope.kind === "tender") return fixture.participations.some((item) => item.companyId === companyId && item.projectId === command.scope.projectId && item.tenderId === command.scope.tenderId && item.status === "participating");
  if (command.scope.kind === "contract") return fixture.contracts.some((item) => item.id === command.scope.contractId && item.projectId === command.scope.projectId && item.contractorCompanyId === companyId && ["draft", "active"].includes(item.status));
  return false;
}

function issueResult(fixture, command) {
  if (command.actorAccountId === command.targetAccountId) return denied(403);
  const role = byId(fixture.roles, command.roleId);
  const authority = commandAuthority(fixture, command);
  const approved = roleCatalogue.get(command.roleId);
  if (!role || role.id === "owner-administrator" || !approved || approved[0] !== role.companyFunctionId || !approved.slice(1).includes(command.scope.kind) || !authority || !role.contexts.includes(command.scope.kind) || !fixture.companies.some((company) => company.id === command.scope.companyId && company.functionIds.includes(role.companyFunctionId)) || !accountActive(fixture, command.targetAccountId) || !actorMembership(fixture, command.scope.companyId, command.targetAccountId) || !relationshipAllows(fixture, command, role)) return denied(403);
  if (!command.grantId || !Array.isArray(command.actions) || command.actions.length === 0 || new Set(command.actions).size !== command.actions.length || !Number.isFinite(Date.parse(command.effectiveFrom)) || !Number.isFinite(Date.parse(command.effectiveUntil)) || Date.parse(command.effectiveFrom) >= Date.parse(command.effectiveUntil)) return denied(422);
  if (byId(fixture.grants, command.grantId)) return denied(409);
  if (Date.parse(command.effectiveFrom) < Date.parse(authority.effectiveFrom) || Date.parse(command.effectiveUntil) > Date.parse(authority.effectiveUntil)) return denied(403);
  return changed("issued");
}

function narrowResult(fixture, command) {
  if (command.roleId === "owner-administrator") return denied(403);
  const grant = byId(fixture.grants, command.grantId);
  const authority = commandAuthority(fixture, command);
  if (!grant || grant.status !== "active" || !authority || grant.accountId !== command.targetAccountId || grant.companyId !== command.scope.companyId || grant.roleId !== command.roleId || !scopeEqual(grant.scope, command.scope)) return denied(403);
  if (command.expectedVersion !== grant.historyVersion) return denied(409);
  const actions = command.actions ?? grant.actions;
  const effectiveFrom = command.effectiveFrom ?? grant.effectiveFrom;
  const effectiveUntil = command.effectiveUntil ?? grant.effectiveUntil;
  if (!Array.isArray(actions) || actions.length === 0 || new Set(actions).size !== actions.length || actions.some((action) => !grant.actions.includes(action)) || !Number.isFinite(Date.parse(effectiveFrom)) || !Number.isFinite(Date.parse(effectiveUntil)) || Date.parse(effectiveFrom) < Date.parse(grant.effectiveFrom) || Date.parse(effectiveUntil) > Date.parse(grant.effectiveUntil) || Date.parse(effectiveFrom) >= Date.parse(effectiveUntil)) return denied(422);
  if (actions.length === grant.actions.length && Date.parse(effectiveFrom) === Date.parse(grant.effectiveFrom) && Date.parse(effectiveUntil) === Date.parse(grant.effectiveUntil)) return denied(422);
  return changed("narrowed");
}

function revokeResult(fixture, command) {
  if (command.roleId === "owner-administrator") return denied(403);
  const grant = byId(fixture.grants, command.grantId);
  const authority = commandAuthority(fixture, command);
  if (!grant || grant.status !== "active" || !authority || grant.accountId !== command.targetAccountId || grant.companyId !== command.scope.companyId || grant.roleId !== command.roleId || !scopeEqual(grant.scope, command.scope)) return denied(403);
  if (command.expectedVersion !== grant.historyVersion) return denied(409);
  // Current target membership, appointment, plan and consent do not block removal.
  return changed("revoked");
}

export function deriveCommand(fixture, command) {
  const receipt = fixture.committedReceipts?.find((item) => item.commandId === command.id);
  if (receipt) return receipt.fingerprint === fingerprint(command) ? { ...denied(null), replay: "response-unresolved" } : denied(409);
  if (["nominate", "issue", "narrow", "revoke"].includes(command.type) && (typeof command.reason !== "string" || !command.reason.trim())) return denied(422);
  if (["issue", "narrow", "revoke"].includes(command.type)) {
    const entitlement = fixture.actorEntitlements?.find((item) => item.accountId === command.actorAccountId);
    if (entitlement?.status === "expired-unresolved") return { ...denied(null), decision: "actor-administrative-entitlement-unresolved" };
    if (entitlement?.status !== "current" && fixture.authorities.some((item) => item.actorAccountId === command.actorAccountId)) return denied(403);
  }
  if (command.type === "invite-create") return invitationCreateResult(fixture, command);
  if (command.type === "invite") return invitationResult(fixture, command);
  if (command.type === "nominate") return nominationResult(fixture, command);
  if (command.type === "issue") return issueResult(fixture, command);
  if (command.type === "narrow") return narrowResult(fixture, command);
  if (command.type === "revoke") return revokeResult(fixture, command);
  return denied(422);
}

// A proposed committed effect is derived from the same source record and
// command as the response. This stops at the transactional outbox boundary;
// Communications has no adapter for this additive event yet.
export function deriveCommittedEffect(fixture, command) {
  const result = deriveCommand(fixture, command);
  if (typeof result.status !== "number" || result.status >= 400) return null;
  const invitation = byId(fixture.invitations, command.invitationId);
  const nomination = byId(fixture.nominations, command.nominationId);
  const grant = byId(fixture.grants, command.grantId);
  const source = invitation ? { kind: "invitation", id: invitation.id, beforeVersion: invitation.recordVersion } :
    nomination ? { kind: "nomination", id: nomination.id, beforeVersion: nomination.recordVersion } :
    { kind: "grant", id: command.grantId ?? `grant:${command.id}`, beforeVersion: grant?.historyVersion ?? 0 };
  const companyId = invitation?.companyId ?? nomination?.targetCompanyId ?? command.scope.companyId;
  const actorAccountId = command.actorAccountId ?? command.targetAccountId;
  const grantChange = command.type === "issue" ? { previous: null, next: { id: command.grantId, accountId: command.targetAccountId, companyId: command.scope.companyId, roleId: command.roleId, scope: structuredClone(command.scope), status: "active", actions: [...command.actions], effectiveFrom: command.effectiveFrom, effectiveUntil: command.effectiveUntil, historyVersion: 1 } } :
    !grant ? null : { previous: structuredClone(grant), next: { ...structuredClone(grant), status: command.type === "revoke" ? "revoked" : grant.status, actions: command.type === "narrow" ? [...(command.actions ?? grant.actions)] : [...grant.actions], effectiveFrom: command.effectiveFrom ?? grant.effectiveFrom, effectiveUntil: command.effectiveUntil ?? grant.effectiveUntil, historyVersion: grant.historyVersion + 1 } };
  const scope = command.scope ?? (nomination ? { kind: "project", companyId, projectId: nomination.projectId } : { kind: "company", companyId });
  const audit = { commandId: command.id, actorAccountId, targetAccountId: command.targetAccountId ?? null, source: { ...source, afterVersion: source.beforeVersion + 1 }, companyId, scope, reason: command.reason ?? invitation.purpose, previousScope: grantChange?.previous?.scope ?? null, nextScope: command.type === "revoke" ? null : structuredClone(scope), occurredAt: fixture.clock.now, effectiveAt: fixture.clock.now };
  const type = command.type === "invite-create" ? "access.invitation.issued" : command.type === "invite" ? "access.invitation.accepted" : command.type === "nominate" ? "access.nomination.requested" : "access.grant.changed";
  const outbox = { eventId: `event:${command.id}`, commandId: command.id, type, version: 1, occurredAt: fixture.clock.now, actorAccountId, companyId, scope: structuredClone(audit.scope), source: { kind: source.kind, id: source.id, version: source.beforeVersion + 1 } };
  const projectId = nomination?.projectId ?? command.scope?.projectId;
  if (projectId) outbox.projectId = projectId;
  const receipt = { commandId: command.id, fingerprint: fingerprint(command), sourceId: source.id, sourceVersion: source.beforeVersion + 1 };
  return { audit, outbox, grantChange, receipt };
}

// This applies a proposed change to the accepted v3 source facts and delegates
// the read decision to the shared complete-grant predicate; it does not redefine it.
export function applyDesignGrantChange(proof, delegationFixture = readJson(fixturePath)) {
  const fixture = structuredClone(readJson(designFixturePath));
  const source = delegationFixture.designSource;
  const authority = { principalId: source.principalId, snapshotId: source.snapshotId };
  const snapshot = byId(fixture.snapshots, source.snapshotId);
  if (!snapshot) return { outcome: "denied", changeApplied: false };
  if (proof.alternate) {
    const independent = structuredClone(source.alternateGrant);
    if (byId(fixture.grants, independent.id) || independent.id === proof.commandId) return { outcome: "denied", changeApplied: false };
    fixture.grants.push(independent);
    snapshot.grantIds.push(independent.id);
  }
  if (proof.commandId) {
    const command = byId(delegationFixture.commands, proof.commandId);
    const committed = command && deriveCommittedEffect(delegationFixture, command);
    const grant = command && byId(fixture.grants, command.grantId);
    if (!committed || committed.audit.source.id !== grant?.id || !snapshot.grantIds.includes(grant.id)) return { outcome: findCompleteDesignGrant(fixture, authority, source.request) ? "allowed" : "denied", changeApplied: false };
    if (command.type === "revoke") grant.status = "revoked";
    else if (command.type === "narrow") grant.permissionIds = [...command.actions];
    else return { outcome: "denied", changeApplied: false };
    fixture.projectionGeneration += 1;
    snapshot.projectionGeneration = fixture.projectionGeneration;
  }
  return { outcome: findCompleteDesignGrant(fixture, authority, source.request) ? "allowed" : "denied", changeApplied: Boolean(proof.commandId) };
}

function bundleOpenApi() {
  const directory = mkdtempSync(join(tmpdir(), "blueprint-access-openapi-"));
  const output = join(directory, "access-delegation.json");
  try {
    execFileSync(process.execPath, [redocly, "bundle", "openapi/access-delegation.yaml", "--dereferenced", "--output", output, "--ext", "json"], { cwd: contractRoot, stdio: "pipe" });
    return readJson(output);
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

const httpError = (status) => ({ status, body: { error: { code: ({ 400: "INVALID_REQUEST", 403: "FORBIDDEN", 409: "CONFLICT", 422: "GUARD_FAILED" })[status] } } });
const snakeScope = (scope) => Object.fromEntries(Object.entries(scope).map(([key, value]) => [({ companyId: "company_id", projectId: "project_id", tenderId: "tender_id", contractId: "contract_id" })[key] ?? key, value]));

function httpResponse(fixture, apiCase, operation) {
  const { request } = apiCase;
  const params = operation.parameters ?? [];
  const parameterNames = new Set(params.filter((item) => item.in === "path").map((item) => item.name));
  if (Object.keys(request.path).some((name) => !parameterNames.has(name)) || params.some((item) => item.in === "path" && item.required && !request.path[item.name])) return httpError(400);
  const requestSchema = operation.requestBody?.content?.["application/json"]?.schema;
  if ((!requestSchema && request.body !== undefined) || (operation.requestBody?.required && request.body === undefined)) return httpError(400);
  if (requestSchema) {
    const ajv = new Ajv2020({ allErrors: true, strict: true }); addFormats(ajv);
    if (!ajv.compile(requestSchema)(request.body)) return httpError(400);
  }
  const command = byId(fixture.commands, apiCase.sourceCommandId);
  if (!command) return httpError(400);
  const invitation = byId(fixture.invitations, command.invitationId);
  const expected = {
    createOrdinaryCompanyInvitation: () => command.type === "invite-create" && request.path.companyId === command.companyId && request.body.recipient_ref === invitation?.recipientRef && request.body.purpose === invitation.purpose,
    acceptOrdinaryCompanyInvitation: () => command.type === "invite" && request.path.companyId === command.companyId && request.path.invitationId === command.invitationId,
    nominateExternalProjectParticipant: () => command.type === "nominate" && request.path.companyId === command.companyId && request.body.account_id === command.targetAccountId && request.body.project_id === command.projectId && request.body.reason === command.reason,
    changeScopedAccessGrant: () => ["issue", "narrow", "revoke"].includes(command.type) && request.body.type === command.type && request.body.target_account_id === command.targetAccountId && request.body.role_id === command.roleId && request.body.reason === command.reason && isDeepStrictEqual(request.body.scope, snakeScope(command.scope)) && (command.type === "issue" ? isDeepStrictEqual(request.body.actions, command.actions) && request.body.effective_from === command.effectiveFrom && request.body.effective_until === command.effectiveUntil : request.body.grant_id === command.grantId && request.body.expected_version === command.expectedVersion) && (command.type !== "narrow" || isDeepStrictEqual(request.body.actions, command.actions)),
  }[apiCase.operationId];
  if (!expected?.()) return httpError(400);
  const derived = deriveCommand(fixture, command);
  if (typeof derived.status !== "number") return { status: null, body: { unresolved: derived.decision ?? derived.replay } };
  if (derived.status >= 400) return httpError(derived.status);
  const committed = deriveCommittedEffect(fixture, command);
  if (!committed) return httpError(409);
  const outcome = command.type === "invite-create" ? "invitation-issued" : command.type === "invite" ? `membership-${derived.effects.membership.operation}` : command.type === "nominate" ? "nomination-requested" : `grant-${command.type === "issue" ? "issued" : command.type === "narrow" ? "narrowed" : "revoked"}`;
  return { status: derived.status, body: { data: { command_id: command.id, source_id: committed.outbox.source.id, source_version: committed.outbox.source.version, outcome } } };
}

function checkHttpCases(fixture) {
  let document;
  try { document = bundleOpenApi(); } catch (error) { return [`apiCases: cannot bundle access OpenAPI: ${error.message}`]; }
  const operations = new Map();
  for (const item of Object.values(document.paths ?? {})) for (const method of ["get", "post", "put", "patch", "delete"]) if (item[method]?.operationId) operations.set(item[method].operationId, item[method]);
  const required = ["createOrdinaryCompanyInvitation", "acceptOrdinaryCompanyInvitation", "nominateExternalProjectParticipant", "changeScopedAccessGrant"];
  const errors = [];
  for (const id of required) if (!operations.has(id) || !fixture.apiCases.some((item) => item.operationId === id)) errors.push(`apiCases: missing ${id} operation or example`);
  for (const apiCase of fixture.apiCases) {
    const operation = operations.get(apiCase.operationId);
    if (!operation) { errors.push(`apiCases/${apiCase.id}: unknown operation`); continue; }
    const response = httpResponse(fixture, apiCase, operation);
    if (!isDeepStrictEqual(response, apiCase.response)) errors.push(`apiCases/${apiCase.id}: source-derived response differs`);
    const schema = operation.responses?.[String(response.status)]?.content?.["application/json"]?.schema;
    if (!schema) { errors.push(`apiCases/${apiCase.id}: response ${response.status} has no OpenAPI JSON schema`); continue; }
    const ajv = new Ajv2020({ allErrors: true, strict: true }); addFormats(ajv);
    if (!ajv.compile(schema)(response.body)) errors.push(`apiCases/${apiCase.id}: response violates OpenAPI schema`);
  }
  return errors;
}

function checkReferences(fixture, ajv) {
  const errors = [];
  const validEvent = ajv.getSchema("https://blueprint-authority.local/contracts/access-delegation/v1#/$defs/companyDomainEvent");
  const validAudit = ajv.getSchema("https://blueprint-authority.local/contracts/access-delegation/v1#/$defs/auditRecord");
  const commandShapes = Object.fromEntries([
    ["invite-create", "ordinaryInvitationCreateCommand"], ["invite", "ordinaryInvitationAcceptanceCommand"],
    ["nominate", "externalNominationCommand"], ["issue", "scopedGrantCommand"],
    ["narrow", "scopedGrantCommand"], ["revoke", "scopedGrantCommand"],
  ].map(([type, name]) => [type, ajv.getSchema(`https://blueprint-authority.local/contracts/access-delegation/v1#/$defs/${name}`)]));
  const companyIds = new Set(fixture.companies.map((item) => item.id));
  const accountIds = new Set(fixture.accounts.map((item) => item.id));
  const roleIds = new Set(fixture.roles.map((item) => item.id));
  if (companyIds.size !== fixture.companies.length || !["owner", "design-consultant", "contractor", "execution-consultant"].every((id) => fixture.companies.some((item) => item.functionIds.includes(id)))) errors.push("companies: require distinct identities covering four construction functions");
  if (roleIds.size !== 26 || fixture.roles.length !== 26) errors.push("roles: require all 26 distinct construction roles");
  for (const role of fixture.roles) {
    const approved = roleCatalogue.get(role.id);
    if (!approved || role.companyFunctionId !== approved[0] || !Array.isArray(role.contexts) || !isDeepStrictEqual([...role.contexts].sort(), approved.slice(1).sort())) errors.push(`roles/${role.id}: differs from approved 26-role company/context matrix`);
  }
  for (const invitation of fixture.invitations) if (!companyIds.has(invitation.companyId) || !accountIds.has(invitation.inviterAccountId)) errors.push(`invitations/${invitation.id}: unknown company or inviter`);
  for (const authority of fixture.authorities) {
    if (!accountIds.has(authority.actorAccountId) || !companyIds.has(authority.ownerCompanyId) || !companyIds.has(authority.targetCompanyId)) errors.push(`authorities/${authority.id}: unknown actor or company`);
    if (!roleIds.has(authority.targetRoleId)) errors.push(`authorities/${authority.id}: unknown role ${authority.targetRoleId}`);
    if (authority.scope.companyId !== authority.targetCompanyId || projectForScope(fixture, authority.scope) === undefined) errors.push(`authorities/${authority.id}: invalid complete scope`);
  }
  for (const command of fixture.commands) {
    const { expected: declaredResult, ...sourceCommand } = command;
    if (!commandShapes[command.type]?.(sourceCommand)) { errors.push(`commands/${command.id}: command shape is invalid`); continue; }
    const derived = deriveCommand(fixture, command);
    if (JSON.stringify(derived) !== JSON.stringify(declaredResult)) errors.push(`commands/${command.id}: derived ${JSON.stringify(derived)} differs from declared result`);
    if (derived.status >= 400 && (derived.effects.audit || derived.effects.outbox || derived.effects.grants.length > 0)) errors.push(`commands/${command.id}: denied command cannot commit effects`);
    const committed = deriveCommittedEffect(fixture, command);
    if (derived.status >= 400 && committed !== null) errors.push(`commands/${command.id}: denied command fabricated effects`);
    if (typeof derived.status === "number" && derived.status < 400 && (!committed || !validAudit(committed.audit) || !validEvent(committed.outbox) || committed.audit.source.id !== committed.outbox.source.id || committed.audit.source.afterVersion !== committed.outbox.source.version || committed.audit.companyId !== committed.outbox.companyId || committed.audit.commandId !== committed.outbox.commandId || committed.audit.reason !== (command.reason ?? byId(fixture.invitations, command.invitationId)?.purpose) || committed.audit.effectiveAt !== fixture.clock.now || !scopeEqual(committed.audit.scope, committed.outbox.scope) || !scopeEqual(committed.audit.previousScope, committed.grantChange?.previous?.scope ?? null) || !scopeEqual(committed.audit.nextScope, command.type === "revoke" ? null : committed.audit.scope) || (committed.grantChange && !scopeEqual(committed.audit.scope, committed.grantChange.next.scope)) || (committed.grantChange?.previous && !scopeEqual(committed.grantChange.previous.scope, committed.grantChange.next.scope)))) errors.push(`commands/${command.id}: audit/outbox source or schema mismatch`);
  }
  for (const proof of fixture.designReadProofs) if (applyDesignGrantChange(proof).outcome !== proof.expectedOutcome) errors.push(`designReadProofs/${proof.id}: shared v3 predicate outcome differs`);
  for (const required of ["Invitation token transport, lifetime, resend limit and replay response are unresolved.", "Protected administrator change approval and authentication freshness remain outside this evaluator.", "The Communications adapter and actual invitation delivery remain later work."]) if (!fixture.unresolvedDependencies.includes(required)) errors.push(`unresolvedDependencies: missing ${required}`);
  return errors;
}

export function validateAccessDelegation({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  let ajv;
  try {
    ajv = createValidator();
    const validate = ajv.getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `access-delegation fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return [...checkReferences(fixture, ajv), ...checkHttpCases(fixture)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateAccessDelegation();
  if (errors.length) { console.error(`Access delegation validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Access delegation validation passed: invitations, nomination, delegation, grant history, effects, and connected v3 Design reads are coherent.");
}
