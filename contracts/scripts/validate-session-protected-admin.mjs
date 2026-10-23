import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { derivePermittedProjectIds, validateApiContracts } from "./validate-api-contracts.mjs";
import { commitFirstAdministratorEffect, deriveCapabilityDecision, deriveFirstAdministratorEffect } from "./validate-first-administrator.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "session-protected-admin.fixture.json");
const firstAdministratorFixturePath = join(root, "fixtures", "first-administrator.fixture.json");
const identityProjectFixturePath = join(root, "fixtures", "identity-project-access.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/session-protected-admin-fixture/v1";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const byId = (items, id) => items.find((item) => item.id === id);
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function validator() {
  const instance = new Ajv2020({ allErrors: true, strict: true });
  addFormats(instance);
  for (const name of readdirSync(join(root, "schemas")).filter((item) => item.endsWith(".json")).sort()) instance.addSchema(json(join(root, "schemas", name)));
  return instance;
}

function mappingFor(data, principalId) { return data.identityMappings.find((item) => item.principalId === principalId); }
function policyFor(data, id) { return byId(data.policies, id); }
function sessionFor(data, id) { return byId(data.sessions, id); }
function evidenceFor(data, id) { return byId(data.authenticationEvidence, id); }
function accountHold(data, accountId) { return (data.accountHolds ?? []).some((item) => item.accountId === accountId && item.status === "active"); }

// Evidence arrives from a trusted adapter.  The public caller can select only an
// opaque evidence reference; it cannot provide a validation result or verifier
// location.  This synthetic adapter deliberately does not model cryptography.
export function deriveAuthenticationState(data, suppliedEvidence) {
  if (!suppliedEvidence) return "missing";
  const evidence = evidenceFor(data, suppliedEvidence.id);
  if (!evidence || !isDeepStrictEqual(evidence, suppliedEvidence)) return "invalid";
  const session = sessionFor(data, evidence.sessionId);
  const mapping = mappingFor(data, evidence.principalId);
  const policy = policyFor(data, evidence.policyId);
  const now = Date.parse(data.clock.now);
  const validation = evidence.validation;
  if (!session || !mapping || !policy || session.status !== "active" || accountHold(data, session.accountId) ||
    session.principalId !== evidence.principalId || session.accountId !== mapping.accountId ||
    policy.version !== evidence.policyVersion || policy.purpose !== evidence.purpose ||
    validation.result !== "valid" || validation.algorithm !== policy.configuredAlgorithm ||
    validation.issuer !== policy.configuredIssuer || validation.audience !== policy.configuredAudience ||
    validation.claimsProfile !== policy.requiredClaimsProfile || validation.keyLocation !== "server-configured" ||
    !Number.isFinite(now) || Date.parse(evidence.validatedAt) > now || now >= Date.parse(evidence.expiresAt)) return "invalid";
  return "valid";
}

function readSource(data, readCase, evidence) {
  const source = structuredClone(json(identityProjectFixturePath));
  const mapping = mappingFor(data, evidence.principalId);
  let snapshotId = mapping?.readSnapshotId;
  if (readCase?.sourceMutation === "revoke-primary-project-read") source.grants.find((item) => item.id === "30000000-0000-0000-0000-000000000001").status = "revoked";
  if (readCase?.sourceMutation === "retain-independent-project-read") snapshotId = "SNAP-INDEPENDENT-OWNER";
  return { source, authority: { principalKind: "customer-user", principalId: evidence.principalId, snapshotId } };
}

// This is the actual accepted read predicate; this adapter only supplies its
// authentication classification and trusted authority reference.
export function deriveReadAuthentication(data, caseOrEvidenceId) {
  const readCase = byId(data.readCases, caseOrEvidenceId);
  const evidence = evidenceFor(data, readCase?.evidenceId ?? caseOrEvidenceId);
  const authenticationState = deriveAuthenticationState(data, evidence);
  if (authenticationState !== "valid") return { authenticationState, projectIds: [] };
  const { source, authority } = readSource(data, readCase, evidence);
  return { authenticationState, projectIds: derivePermittedProjectIds(source, authority, readCase?.query ?? {}) };
}

// `validate-api-contracts.mjs` intentionally exposes no separate /me decision
// function.  This preserves the accepted public shape and proves the bridge at
// its existing fixture/schema seam instead of inventing a second current-user
// evaluator or an HTTP route.
export function deriveCurrentUserAuthentication(data, evidenceId) {
  const authenticationState = deriveAuthenticationState(data, evidenceFor(data, evidenceId));
  const apiFixture = structuredClone(json(join(root, "fixtures", "identity-project-api.fixture.json")));
  const currentUser = byId(apiFixture.cases, "API-ME-OWNER");
  if (authenticationState === "valid") currentUser.authority.authenticationState = "valid";
  else {
    const unauthenticated = byId(apiFixture.cases, "API-ME-UNAUTHENTICATED");
    currentUser.authority.authenticationState = "invalid";
    currentUser.response = structuredClone(unauthenticated.response);
  }
  return { authenticationState, status: currentUser.response.status, errors: validateApiContracts({ overrideFixture: apiFixture }) };
}

function activeAuthorityFixture(data) {
  const base = json(firstAdministratorFixturePath);
  const activation = base.commands.find((item) => item.type === "activate-profile");
  const committed = commitFirstAdministratorEffect(base, deriveFirstAdministratorEffect(base, activation));
  if (!committed.committed) throw new Error("accepted first-administrator activation could not establish test authority");
  const authority = committed.fixture;
  authority.administrativeApprovals = data.administrativeApprovals.map(({ version, ...approval }) => structuredClone(approval));
  authority.actorEntitlements = authority.actorEntitlements.map((item) => item.accountId === "account:ada" ? { ...item, status: data.authorityOverrides.actorEntitlementStatus } : item);
  return authority;
}

function currentSourceVersions(data, decision) {
  const session = sessionFor(data, decision.sessionId);
  const approval = byId(data.administrativeApprovals, decision.approvalId);
  const authority = activeAuthorityFixture(data);
  const actor = byId(authority.accounts, mappingFor(data, decision.actorPrincipalId)?.accountId);
  const target = byId(authority.accounts, decision.targetAccountId);
  const policy = policyFor(data, evidenceFor(data, decision.accessEvidenceId)?.policyId);
  return { policy: policy?.version, session: session?.version, delegation: actor?.activeProfile?.version, approval: approval?.version, target: target?.revision };
}

function exactFreshAuthentication(data, decision) {
  const access = evidenceFor(data, decision.accessEvidenceId);
  const fresh = evidenceFor(data, decision.freshEvidenceId);
  return deriveAuthenticationState(data, access) === "valid" && deriveAuthenticationState(data, fresh) === "valid" &&
    fresh.purpose === "fresh-authentication" && access.principalId === decision.actorPrincipalId && fresh.principalId === decision.actorPrincipalId &&
    access.sessionId === decision.sessionId && fresh.sessionId === decision.sessionId;
}

function exactApproval(data, decision) {
  const approval = byId(data.administrativeApprovals, decision.approvalId);
  return approval?.status === "approved" && approval.companyId === decision.companyId && approval.targetAccountId === decision.targetAccountId &&
    approval.action === decision.action && approval.capability === decision.capability;
}

function firstExecutionResult(data, decision) {
  const mapping = mappingFor(data, decision.actorPrincipalId);
  const sourceVersions = currentSourceVersions(data, decision);
  if (!mapping || accountHold(data, mapping.accountId) || accountHold(data, decision.targetAccountId) || !isDeepStrictEqual(sourceVersions, decision.sourceVersions) || !exactFreshAuthentication(data, decision) || !exactApproval(data, decision)) return { status: 403 };
  const authority = activeAuthorityFixture(data);
  // Do not reimplement company authority: all protected decisions run the
  // accepted capability evaluator with only verified, derived facts.
  return deriveCapabilityDecision(authority, { actorAccountId: mapping.accountId, action: decision.action, companyId: decision.companyId, targetAccountId: decision.targetAccountId, capability: decision.capability, approvalId: decision.approvalId, freshAuthentication: true, sodConflict: decision.sodConflict === true });
}

function decisionFingerprint(decision) {
  return hash({ actorPrincipalId: decision.actorPrincipalId, sessionId: decision.sessionId, action: decision.action, companyId: decision.companyId, targetAccountId: decision.targetAccountId, capability: decision.capability, accessEvidenceId: decision.accessEvidenceId, freshEvidenceId: decision.freshEvidenceId, approvalId: decision.approvalId, sourceVersions: decision.sourceVersions });
}

function currentDisclosureAuthority(data, decision) {
  const mapping = mappingFor(data, decision.actorPrincipalId);
  if (!mapping || deriveAuthenticationState(data, evidenceFor(data, decision.accessEvidenceId)) !== "valid" || accountHold(data, mapping.accountId)) return false;
  return deriveCapabilityDecision(activeAuthorityFixture(data), { actorAccountId: mapping.accountId, action: "summarize-minimum-access", companyId: decision.companyId, targetAccountId: decision.targetAccountId }).status === 200;
}

export function deriveProtectedAdministrationOutcome(data, suppliedDecision) {
  const decision = byId(data.protectedDecisions, suppliedDecision?.id);
  if (!decision || !isDeepStrictEqual(decision, suppliedDecision)) return { status: 403 };
  const receipt = data.committedReceipts.find((item) => item.idempotencyKey === decision.idempotencyKey);
  if (receipt) {
    if (!currentDisclosureAuthority(data, decision) || receipt.fingerprint !== decisionFingerprint(decision)) return { status: 403 };
    return { status: 200, replay: "stored-outcome", body: structuredClone(receipt.body), effects: { audit: false, outbox: false } };
  }
  const result = firstExecutionResult(data, decision);
  return result.status === 200 ? { status: 200, body: { outcome: "protected-administration-authorized", decision_id: decision.id }, effects: { audit: true, outbox: true } } : { status: result.status === null ? 403 : result.status, effects: { audit: false, outbox: false } };
}

export function deriveProtectedAdministrationEffect(data, decision) {
  const result = deriveProtectedAdministrationOutcome(data, decision);
  if (result.status !== 200 || result.replay) return null;
  const binding = { decisionId: decision.id, actorPrincipalId: decision.actorPrincipalId, sessionId: decision.sessionId, action: decision.action, companyId: decision.companyId, targetAccountId: decision.targetAccountId, capability: decision.capability, sourceVersions: structuredClone(decision.sourceVersions) };
  return { audit: { type: "session.protected-administration.authorized", ...binding, occurredAt: data.clock.now }, outbox: { type: "session.protected-administration.authorized", version: 1, ...binding, occurredAt: data.clock.now }, receipt: { idempotencyKey: decision.idempotencyKey, fingerprint: decisionFingerprint(decision), body: result.body, ...binding } };
}

export function commitProtectedAdministrationEffect(data, effect) {
  const decision = data.protectedDecisions.find((item) => item.id === effect?.receipt?.decisionId);
  const fresh = decision && deriveProtectedAdministrationEffect(data, decision);
  if (!fresh || !isDeepStrictEqual(fresh, effect) || data.committedReceipts.some((item) => item.idempotencyKey === effect.receipt.idempotencyKey)) return { committed: false, fixture: structuredClone(data) };
  const fixture = structuredClone(data);
  fixture.committedReceipts.push(fresh.receipt); fixture.committedAudits.push(fresh.audit); fixture.outboxEvents.push(fresh.outbox);
  return { committed: true, fixture };
}

export function deriveInvalidationEffect(data, invalidation) {
  const command = byId(data.invalidations, invalidation?.id);
  const decision = byId(data.protectedDecisions, command?.authorisingDecisionId);
  if (!command || !isDeepStrictEqual(command, invalidation) || !decision || !isDeepStrictEqual(command.sourceVersions, decision.sourceVersions) || decision.targetAccountId !== command.targetAccountId || deriveProtectedAdministrationOutcome(data, decision).status !== 200) return null;
  const targets = command.targetSessionIds.map((id) => sessionFor(data, id));
  if (targets.some((session) => !session || session.accountId !== command.targetAccountId || session.status !== "active")) return null;
  return { id: command.id, targetAccountId: command.targetAccountId, targetSessionIds: structuredClone(command.targetSessionIds), sourceVersions: structuredClone(command.sourceVersions), audit: { type: "session.targeted-invalidated", invalidationId: command.id, targetAccountId: command.targetAccountId, targetSessionIds: structuredClone(command.targetSessionIds), occurredAt: data.clock.now } };
}

export function commitInvalidationEffect(data, effect) {
  const command = byId(data.invalidations, effect?.id);
  const fresh = command && deriveInvalidationEffect(data, command);
  if (!fresh || !isDeepStrictEqual(fresh, effect)) return { committed: false, fixture: structuredClone(data) };
  const fixture = structuredClone(data);
  for (const id of fresh.targetSessionIds) byId(fixture.sessions, id).status = "invalidated";
  fixture.committedAudits.push(fresh.audit);
  return { committed: true, fixture };
}

function semanticErrors(data) {
  const errors = [];
  const duplicate = (label, items) => { if (new Set(items.map((item) => item.id)).size !== items.length) errors.push(`${label}: duplicate id`); };
  for (const [label, items] of [["policies", data.policies], ["sessions", data.sessions], ["authenticationEvidence", data.authenticationEvidence], ["protectedDecisions", data.protectedDecisions], ["administrativeApprovals", data.administrativeApprovals], ["invalidations", data.invalidations]]) duplicate(label, items);
  for (const mapping of data.identityMappings) if (data.identityMappings.filter((item) => item.principalId === mapping.principalId || item.accountId === mapping.accountId).length !== 1) errors.push(`identityMappings/${mapping.principalId}: mapping must be one-to-one`);
  for (const evidence of data.authenticationEvidence) {
    const session = sessionFor(data, evidence.sessionId); const policy = policyFor(data, evidence.policyId);
    if (!session || !policy || !mappingFor(data, evidence.principalId)) errors.push(`authenticationEvidence/${evidence.id}: unknown trusted reference`);
    if (Date.parse(evidence.validatedAt) > Date.parse(evidence.expiresAt)) errors.push(`authenticationEvidence/${evidence.id}: invalid trusted time window`);
  }
  for (const decision of data.protectedDecisions) if (!mappingFor(data, decision.actorPrincipalId) || !sessionFor(data, decision.sessionId) || !evidenceFor(data, decision.accessEvidenceId) || !evidenceFor(data, decision.freshEvidenceId) || !byId(data.administrativeApprovals, decision.approvalId)) errors.push(`protectedDecisions/${decision.id}: unknown bound evidence or identity`);
  if (!data.unresolvedDependencies.some((item) => item.includes("JWT cryptography"))) errors.push("unresolvedDependencies: cryptography boundary must remain explicit");
  return errors;
}

export function validateSessionProtectedAdministration({ overrideFixture = {} } = {}) {
  const data = { ...json(fixturePath), ...overrideFixture };
  try {
    const check = validator().getSchema(fixtureSchemaId);
    if (!check) return [`Missing schema ${fixtureSchemaId}`];
    if (!check(data)) return check.errors.map((error) => `session-protected-admin fixture${error.instancePath || "/"}: ${error.message}`);
    return semanticErrors(data);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateSessionProtectedAdministration();
  if (errors.length) { console.error(`Session/protected-administration validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Session/protected-administration validation passed: trusted synthetic evidence reaches accepted read and capability guards.");
}
