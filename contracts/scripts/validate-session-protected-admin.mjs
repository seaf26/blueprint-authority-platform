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
const byId = (items, id) => {
  if (typeof id !== "string" || !id) return undefined;
  const matches = (Array.isArray(items) ? items : []).filter((item) => item?.id === id);
  return matches.length === 1 ? matches[0] : undefined;
};
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const named = (value) => typeof value === "string" && value.length > 0;
const versioned = (value) => Number.isInteger(value) && value > 0;

function validator() {
  const instance = new Ajv2020({ allErrors: true, strict: true });
  addFormats(instance);
  for (const name of readdirSync(join(root, "schemas")).filter((item) => item.endsWith(".json")).sort()) instance.addSchema(json(join(root, "schemas", name)));
  return instance;
}

function mappingFor(data, principalId) {
  if (!named(principalId)) return undefined;
  const items = Array.isArray(data.identityMappings) ? data.identityMappings : [];
  const matches = items.filter((item) => item?.principalId === principalId);
  return matches.length === 1 && items.filter((item) => item?.accountId === matches[0].accountId).length === 1 ? matches[0] : undefined;
}
function companyMappingFor(data, publicCompanyId) {
  if (!named(publicCompanyId)) return undefined;
  const items = Array.isArray(data.companyMappings) ? data.companyMappings : [];
  const matches = items.filter((item) => item?.publicCompanyId === publicCompanyId);
  return matches.length === 1 && items.filter((item) => item?.authorityCompanyId === matches[0].authorityCompanyId).length === 1 ? matches[0] : undefined;
}
function policyFor(data, id) { return byId(data.policies, id); }
function sessionFor(data, id) { return byId(data.sessions, id); }
function evidenceFor(data, id) { return byId(data.authenticationEvidence, id); }
function accountHold(data, accountId) { return (Array.isArray(data.accountHolds) ? data.accountHolds : []).some((item) => item.accountId === accountId && item.status === "active"); }
function publicSource() { return json(identityProjectFixturePath); }

function mappedIdentity(data, principalId) {
  const mapping = mappingFor(data, principalId);
  const company = companyMappingFor(data, mapping?.publicCompanyId);
  const source = publicSource();
  const publicUser = byId(source.customerUsers, principalId);
  const authorityAccount = byId(data.authoritySnapshot?.accounts, mapping?.accountId);
  if (!mapping || !company || !publicUser || !authorityAccount || publicUser.status !== "active" ||
    authorityAccount.status !== "active" || publicUser.companyId !== mapping.publicCompanyId ||
    mapping.authorityCompanyId !== company.authorityCompanyId ||
    authorityAccount.humanId !== mapping.authorityHumanId ||
    !versioned(mapping.version) || !versioned(company.version) ||
    !Array.isArray(authorityAccount.companyIds) || !authorityAccount.companyIds.includes(mapping.authorityCompanyId) ||
    byId(source.companies, mapping.publicCompanyId)?.status !== "active") return null;
  return { mapping, companyMapping: company, publicUser, publicCompany: byId(source.companies, mapping.publicCompanyId), authorityAccount, source };
}

// Evidence arrives from a trusted adapter.  The public caller can select only an
// opaque evidence reference; it cannot provide a validation result or verifier
// location.  This synthetic adapter deliberately does not model cryptography.
export function deriveAuthenticationState(data, suppliedEvidence, requiredPurpose = "access") {
  if (!suppliedEvidence) return "missing";
  const evidence = evidenceFor(data, suppliedEvidence.id);
  if (!evidence || !isDeepStrictEqual(evidence, suppliedEvidence)) return "invalid";
  const session = sessionFor(data, evidence.sessionId);
  const identity = mappedIdentity(data, evidence.principalId);
  const policy = policyFor(data, evidence.policyId);
  const now = Date.parse(data.clock?.now);
  const validation = evidence.validation;
  const validatedAt = Date.parse(evidence.validatedAt);
  const expiresAt = Date.parse(evidence.expiresAt);
  const configured = policy && [policy.configuredAlgorithm, policy.configuredKeyId, policy.configuredIssuer,
    policy.configuredAudience, policy.requiredClaimsProfile].every(named);
  const classified = validation && [validation.algorithm, validation.keyId, validation.issuer,
    validation.audience, validation.claimsProfile].every(named);
  if (!session || !identity || !policy || !validation || session.status !== "active" || accountHold(data, session.accountId) ||
    !configured || !classified || !versioned(policy.version) || !versioned(evidence.policyVersion) ||
    !versioned(session.version) || !versioned(evidence.sessionVersion) ||
    !versioned(evidence.identityVersion) || !versioned(evidence.companyMappingVersion) ||
    session.principalId !== evidence.principalId || session.accountId !== identity.mapping.accountId ||
    session.version !== evidence.sessionVersion || identity.mapping.version !== evidence.identityVersion ||
    identity.companyMapping.version !== evidence.companyMappingVersion ||
    evidence.purpose !== requiredPurpose || policy.purpose !== requiredPurpose ||
    !Array.isArray(policy.acceptedEvidenceVersions) || !policy.acceptedEvidenceVersions.includes(evidence.policyVersion) ||
    validation.result !== "valid" || validation.algorithm !== policy.configuredAlgorithm || validation.keyId !== policy.configuredKeyId ||
    validation.issuer !== policy.configuredIssuer || validation.audience !== policy.configuredAudience ||
    validation.claimsProfile !== policy.requiredClaimsProfile || validation.keyLocation !== "server-configured" ||
    !Number.isFinite(now) || !Number.isFinite(validatedAt) || !Number.isFinite(expiresAt) ||
    validatedAt >= expiresAt || validatedAt > now || now >= expiresAt) return "invalid";
  return "valid";
}

function readSource(data, readCase, evidence) {
  const identity = mappedIdentity(data, evidence.principalId);
  if (!identity) return null;
  const source = structuredClone(identity.source);
  let snapshotId = identity.mapping.readSnapshotId;
  if (["revoke-primary-project-read", "revoke-primary-retain-independent"].includes(readCase?.sourceMutation)) byId(source.grants, "30000000-0000-0000-0000-000000000001").status = "revoked";
  if (readCase?.sourceMutation === "remove-design-appointment") byId(source.foreignReferences.designAppointments, "23000000-0000-0000-0000-000000000001").status = "ended";
  if (["retain-independent-project-read", "revoke-primary-retain-independent"].includes(readCase?.sourceMutation)) snapshotId = "SNAP-INDEPENDENT-OWNER";
  const snapshot = byId(source.accessSnapshots, snapshotId);
  if (!snapshot || snapshot.principalId !== evidence.principalId || snapshot.principalKind !== "customer-user" ||
    snapshot.authorityState !== "current" || snapshot.projectionGeneration !== source.projectionGeneration) return null;
  return { source, authority: { principalKind: "customer-user", principalId: evidence.principalId, snapshotId } };
}

// This is the actual accepted read predicate; this adapter only supplies its
// authentication classification and trusted authority reference.
export function deriveReadAuthentication(data, caseOrEvidenceId) {
  const readCase = byId(data.readCases, caseOrEvidenceId);
  const evidence = evidenceFor(data, readCase?.evidenceId ?? caseOrEvidenceId);
  if (!evidence && caseOrEvidenceId) return { authenticationState: "invalid", projectIds: [] };
  const authenticationState = deriveAuthenticationState(data, evidence);
  if (authenticationState !== "valid") return { authenticationState, projectIds: [] };
  const read = readSource(data, readCase, evidence);
  if (!read) return { authenticationState: "invalid", projectIds: [] };
  const { source, authority } = read;
  return { authenticationState, projectIds: derivePermittedProjectIds(source, authority, readCase?.query ?? {}) };
}

// `validate-api-contracts.mjs` intentionally exposes no separate /me decision
// function.  This preserves the accepted public shape and proves the bridge at
// its existing fixture/schema seam instead of inventing a second current-user
// evaluator or an HTTP route.
export function deriveCurrentUserResponse(data, evidenceId) {
  const evidence = evidenceFor(data, evidenceId);
  let authenticationState = deriveAuthenticationState(data, evidence);
  if (!evidence && evidenceId) authenticationState = "invalid";
  const apiFixture = structuredClone(json(join(root, "fixtures", "identity-project-api.fixture.json")));
  const currentUser = byId(apiFixture.cases, "API-ME-OWNER");
  const identity = authenticationState === "valid" && readSource(data, null, evidence) && mappedIdentity(data, evidence.principalId);
  if (identity) {
    currentUser.authority = { principalKind: "customer-user", principalId: evidence.principalId, snapshotId: identity.mapping.readSnapshotId, authenticationState: "valid" };
    currentUser.sourceScenarioIds = [identity.mapping.readScenarioId];
    currentUser.response.body.data = { id: identity.publicUser.id, label: identity.publicUser.label, company_id: identity.publicUser.companyId, company_types: identity.publicCompany.companyTypes, record_version: identity.publicUser.recordVersion };
  } else {
    if (authenticationState === "valid") authenticationState = "invalid";
    const unauthenticated = byId(apiFixture.cases, "API-ME-UNAUTHENTICATED");
    currentUser.authority.authenticationState = authenticationState;
    currentUser.response = structuredClone(unauthenticated.response);
  }
  return { authenticationState, status: currentUser.response.status, body: currentUser.response.body, errors: validateApiContracts({ overrideFixture: apiFixture }) };
}

export function deriveCurrentUserAuthentication(data, evidenceId) {
  const { authenticationState, status, errors } = deriveCurrentUserResponse(data, evidenceId);
  return { authenticationState, status, errors };
}

function activeAuthorityFixture(data) {
  const base = json(firstAdministratorFixturePath);
  const activation = base.commands.find((item) => item.type === "activate-profile");
  const committed = commitFirstAdministratorEffect(base, deriveFirstAdministratorEffect(base, activation));
  if (!committed.committed) throw new Error("accepted first-administrator activation could not establish test authority");
  const authority = committed.fixture;
  const snapshot = data.authoritySnapshot;
  if (!snapshot || !byId(authority.companies, snapshot.company?.id) || !byId(authority.profiles, snapshot.actorProfile?.id) ||
    !Array.isArray(snapshot.accounts) || !snapshot.actorEntitlement?.accountId) return null;
  for (const current of snapshot.accounts) {
    const account = byId(authority.accounts, current.id);
    if (account) Object.assign(account, structuredClone(current));
    else authority.accounts.push(structuredClone(current));
  }
  const profile = byId(authority.profiles, snapshot.actorProfile.id);
  Object.assign(profile, structuredClone(snapshot.actorProfile));
  const actor = byId(authority.accounts, snapshot.actorEntitlement.accountId);
  if (!actor?.activeProfile || actor.activeProfile.id !== profile.id) return null;
  actor.activeProfile.version = profile.version;
  const currentCompany = byId(authority.companies, snapshot.company.id);
  currentCompany.adminAccountIds = structuredClone(snapshot.company.adminAccountIds);
  currentCompany.revision = snapshot.company.version;
  authority.actorEntitlements = [{ accountId: snapshot.actorEntitlement.accountId, status: snapshot.actorEntitlement.status }];
  authority.holds = structuredClone(data.accountHolds ?? []);
  authority.administrativeApprovals = (data.administrativeApprovals ?? []).map(({ version, authorityId, binding, approvedAt, expiresAt, ...approval }) => structuredClone(approval));
  return authority;
}

function currentSourceVersions(data, decision, authority) {
  const session = sessionFor(data, decision.sessionId);
  const approval = byId(data.administrativeApprovals, decision.approvalId);
  const approvalAuthority = byId(data.approvalAuthorities, approval?.authorityId);
  const mapping = mappingFor(data, decision.actorPrincipalId);
  const companyMapping = companyMappingFor(data, mapping?.publicCompanyId);
  const actor = byId(authority?.accounts, mapping?.accountId);
  const target = byId(authority?.accounts, decision.targetAccountId);
  const accessPolicy = policyFor(data, evidenceFor(data, decision.accessEvidenceId)?.policyId);
  const freshPolicy = policyFor(data, evidenceFor(data, decision.freshEvidenceId)?.policyId);
  const dutyRecord = byId(data.authoritySnapshot?.dutyRecords, decision.dutyRecordId);
  return { accessPolicy: accessPolicy?.version, freshPolicy: freshPolicy?.version, session: session?.version,
    identity: mapping?.version, companyMapping: companyMapping?.version,
    company: byId(authority?.companies, decision.companyId)?.revision, actor: actor?.revision,
    entitlement: data.authoritySnapshot?.actorEntitlement?.version, delegationProfileId: actor?.activeProfile?.id,
    delegation: actor?.activeProfile?.version, approval: approval?.version,
    approvalAuthority: approvalAuthority?.version, target: target?.revision, dutyRecord: dutyRecord?.version };
}

function intentBinding(decision) {
  return { actorPrincipalId: decision.actorPrincipalId, sessionId: decision.sessionId, action: decision.action,
    companyId: decision.companyId, targetAccountId: decision.targetAccountId,
    capability: decision.capability, dutyRecordId: decision.dutyRecordId, sourceVersions: decision.sourceVersions };
}

function exactFreshAuthentication(data, decision) {
  const access = evidenceFor(data, decision.accessEvidenceId);
  const fresh = evidenceFor(data, decision.freshEvidenceId);
  return deriveAuthenticationState(data, access, "access") === "valid" &&
    deriveAuthenticationState(data, fresh, "fresh-authentication") === "valid" &&
    isDeepStrictEqual(fresh.binding, intentBinding(decision)) &&
    access.principalId === decision.actorPrincipalId && fresh.principalId === decision.actorPrincipalId &&
    access.sessionId === decision.sessionId && fresh.sessionId === decision.sessionId;
}

function exactApproval(data, decision, authority) {
  const approval = byId(data.administrativeApprovals, decision.approvalId);
  const grant = byId(data.approvalAuthorities, approval?.authorityId);
  const approver = byId(authority?.accounts, approval?.approvedByAccountId);
  const actor = byId(authority?.accounts, mappingFor(data, decision.actorPrincipalId)?.accountId);
  const target = byId(authority?.accounts, decision.targetAccountId);
  const now = Date.parse(data.clock?.now);
  return approval?.status === "approved" && Date.parse(approval.approvedAt) <= now && now < Date.parse(approval.expiresAt) &&
    isDeepStrictEqual(approval.binding, intentBinding(decision)) &&
    approval.companyId === decision.companyId && approval.targetAccountId === decision.targetAccountId &&
    approval.action === decision.action && approval.capability === decision.capability &&
    grant?.status === "current" && grant.accountId === approval.approvedByAccountId &&
    grant.companyId === decision.companyId && grant.action === decision.action && grant.capability === decision.capability &&
    Date.parse(grant.effectiveFrom) <= now && now < Date.parse(grant.effectiveUntil) &&
    approver?.status === "active" && approver.companyIds?.includes(decision.companyId) &&
    actor && target && approver.humanId !== actor.humanId && approver.humanId !== target.humanId;
}

function firstExecutionResult(data, decision) {
  const mapping = mappingFor(data, decision.actorPrincipalId);
  const authority = activeAuthorityFixture(data);
  const sourceVersions = currentSourceVersions(data, decision, authority);
  const actor = byId(authority?.accounts, mapping?.accountId);
  const dutyRecord = byId(data.authoritySnapshot?.dutyRecords, decision.dutyRecordId);
  const approval = byId(data.administrativeApprovals, decision.approvalId);
  const currentAccounts = data.authoritySnapshot?.accounts;
  if (!mapping || !authority || mapping.authorityCompanyId !== decision.companyId ||
    !byId(currentAccounts, mapping.accountId) || !byId(currentAccounts, decision.targetAccountId) ||
    !byId(currentAccounts, approval?.approvedByAccountId) ||
    !dutyRecord || dutyRecord.action !== decision.action || dutyRecord.targetAccountId !== decision.targetAccountId ||
    accountHold(data, mapping.accountId) || accountHold(data, decision.targetAccountId) ||
    !isDeepStrictEqual(sourceVersions, decision.sourceVersions) ||
    !exactFreshAuthentication(data, decision) || !exactApproval(data, decision, authority)) return { status: 403 };
  const sodConflict = dutyRecord.submittedByHumanId === actor?.humanId;
  // Do not reimplement company authority: all protected decisions run the
  // accepted capability evaluator with only verified, derived facts.
  return deriveCapabilityDecision(authority, { actorAccountId: mapping.accountId, action: decision.action, companyId: decision.companyId, targetAccountId: decision.targetAccountId, capability: decision.capability, approvalId: decision.approvalId, freshAuthentication: true, sodConflict });
}

function decisionFingerprint(decision) {
  return hash({ id: decision.id, idempotencyKey: decision.idempotencyKey, ...intentBinding(decision),
    accessEvidenceId: decision.accessEvidenceId, freshEvidenceId: decision.freshEvidenceId, approvalId: decision.approvalId });
}

function protectedBinding(decision) {
  return { decisionId: decision.id, actorPrincipalId: decision.actorPrincipalId, sessionId: decision.sessionId,
    action: decision.action, companyId: decision.companyId, targetAccountId: decision.targetAccountId,
    capability: decision.capability, approvalId: decision.approvalId, dutyRecordId: decision.dutyRecordId,
    sourceVersions: structuredClone(decision.sourceVersions) };
}

function validProtectedRecord(data, decision, receipt) {
  const binding = protectedBinding(decision);
  const body = { outcome: "protected-administration-authorized", decision_id: decision.id };
  const expectedReceipt = { idempotencyKey: decision.idempotencyKey, fingerprint: decisionFingerprint(decision), body, ...binding };
  const audits = (data.committedAudits ?? []).filter((item) => item.decisionId === decision.id);
  const outbox = (data.outboxEvents ?? []).filter((item) => item.decisionId === decision.id);
  const occurredAt = audits[0]?.occurredAt;
  return isDeepStrictEqual(receipt, expectedReceipt) && audits.length === 1 && outbox.length === 1 &&
    Number.isFinite(Date.parse(occurredAt)) &&
    isDeepStrictEqual(audits[0], { type: "session.protected-administration.authorized", ...binding, occurredAt }) &&
    isDeepStrictEqual(outbox[0], { type: "session.protected-administration.authorized", version: 1, ...binding, occurredAt });
}

function currentDisclosureAuthority(data, decision, disclosureEvidenceId) {
  const mapping = mappingFor(data, decision.actorPrincipalId);
  const evidence = evidenceFor(data, disclosureEvidenceId);
  const authority = activeAuthorityFixture(data);
  if (!mapping || !authority || mapping.authorityCompanyId !== decision.companyId ||
    !byId(data.authoritySnapshot?.accounts, decision.targetAccountId) ||
    evidence?.principalId !== decision.actorPrincipalId ||
    deriveAuthenticationState(data, evidence) !== "valid" || accountHold(data, mapping.accountId)) return false;
  return deriveCapabilityDecision(authority, { actorAccountId: mapping.accountId, action: "summarize-minimum-access", companyId: decision.companyId, targetAccountId: decision.targetAccountId }).status === 200;
}

export function deriveProtectedAdministrationOutcome(data, suppliedDecision, disclosureEvidenceId) {
  const decision = byId(data.protectedDecisions, suppliedDecision?.id);
  if (!decision || !isDeepStrictEqual(decision, suppliedDecision)) return { status: 403 };
  const receipts = (data.committedReceipts ?? []).filter((item) => item.idempotencyKey === decision.idempotencyKey);
  if (receipts.length > 1) return { status: 403 };
  const receipt = receipts[0];
  if (receipt) {
    if (!currentDisclosureAuthority(data, decision, disclosureEvidenceId ?? decision.accessEvidenceId) ||
      !validProtectedRecord(data, decision, receipt)) return { status: 403 };
    return { status: 200, replay: "stored-outcome", body: structuredClone(receipt.body), effects: { audit: false, outbox: false } };
  }
  const result = firstExecutionResult(data, decision);
  return result.status === 200 ? { status: 200, body: { outcome: "protected-administration-authorized", decision_id: decision.id }, effects: { audit: true, outbox: true } } : { status: result.status === null ? 403 : result.status, effects: { audit: false, outbox: false } };
}

export function deriveProtectedAdministrationEffect(data, decision) {
  const result = deriveProtectedAdministrationOutcome(data, decision);
  if (result.status !== 200 || result.replay) return null;
  const binding = protectedBinding(decision);
  return { audit: { type: "session.protected-administration.authorized", ...binding, occurredAt: data.clock.now }, outbox: { type: "session.protected-administration.authorized", version: 1, ...binding, occurredAt: data.clock.now }, receipt: { idempotencyKey: decision.idempotencyKey, fingerprint: decisionFingerprint(decision), body: result.body, ...binding } };
}

export function commitProtectedAdministrationEffect(data, effect) {
  const decision = byId(data.protectedDecisions, effect?.receipt?.decisionId);
  const fresh = decision && deriveProtectedAdministrationEffect(data, decision);
  if (!fresh || !isDeepStrictEqual(fresh, effect) || (data.committedReceipts ?? []).some((item) => item.idempotencyKey === effect.receipt.idempotencyKey)) return { committed: false, fixture: structuredClone(data) };
  const fixture = structuredClone(data);
  fixture.committedReceipts.push(fresh.receipt); fixture.committedAudits.push(fresh.audit); fixture.outboxEvents.push(fresh.outbox);
  return { committed: true, fixture };
}

function invalidationBinding(command, source) {
  return { invalidationId: command.id, sourceId: source.id, sourceVersion: source.version,
    sourceKind: source.kind, sourceRef: source.sourceRef, targetAccountId: command.targetAccountId,
    targetSessionIds: structuredClone(command.targetSessionIds), targetSessionVersions: structuredClone(source.targetSessionVersions) };
}

function validInvalidationRecord(data, command, source, receipt) {
  const binding = invalidationBinding(command, source);
  const expectedReceipt = { idempotencyKey: command.idempotencyKey, ...binding,
    body: { outcome: "sessions-invalidated", invalidation_id: command.id } };
  const audits = (data.committedAudits ?? []).filter((item) => item.invalidationId === command.id);
  const outbox = (data.outboxEvents ?? []).filter((item) => item.invalidationId === command.id);
  const occurredAt = audits[0]?.occurredAt;
  return isDeepStrictEqual(receipt, expectedReceipt) && audits.length === 1 && outbox.length === 1 &&
    Number.isFinite(Date.parse(occurredAt)) &&
    isDeepStrictEqual(audits[0], { type: "session.targeted-invalidated", ...binding, occurredAt }) &&
    isDeepStrictEqual(outbox[0], { type: "session.targeted-invalidated", version: 1, ...binding, occurredAt });
}

export function deriveInvalidationEffect(data, invalidation) {
  const command = byId(data.invalidations, invalidation?.id);
  const source = byId(data.invalidationSources, command?.sourceId);
  const now = Date.parse(data.clock?.now);
  const from = Date.parse(source?.effectiveFrom);
  const until = Date.parse(source?.effectiveUntil);
  if (!command || !isDeepStrictEqual(command, invalidation) || !source || source.status !== "authorised" ||
    !Number.isFinite(now) || !Number.isFinite(from) || !Number.isFinite(until) ||
    from >= until || from > now || now >= until ||
    !Array.isArray(command.targetSessionIds) || !Array.isArray(source.targetSessionIds) ||
    !Array.isArray(source.targetSessionVersions) ||
    source.version !== command.sourceVersion || source.targetAccountId !== command.targetAccountId ||
    !isDeepStrictEqual(source.targetSessionIds, command.targetSessionIds) ||
    source.targetSessionVersions?.length !== command.targetSessionIds.length ||
    (data.committedReceipts ?? []).some((item) => item.idempotencyKey === command.idempotencyKey)) return null;
  if (source.kind === "logout") {
    const access = evidenceFor(data, source.accessEvidenceId);
    const mapping = mappingFor(data, access?.principalId);
    if (deriveAuthenticationState(data, access) !== "valid" ||
      mapping?.accountId !== command.targetAccountId || source.targetSessionIds.length !== 1 ||
      source.targetSessionIds[0] !== access.sessionId) return null;
  } else if (source.accessEvidenceId || !["verified-reset", "approved-containment"].includes(source.kind)) return null;
  const targets = command.targetSessionIds.map((id) => sessionFor(data, id));
  if (new Set(command.targetSessionIds).size !== command.targetSessionIds.length ||
    targets.some((session, index) => !session || session.accountId !== command.targetAccountId ||
      session.status !== "active" || session.version !== source.targetSessionVersions[index])) return null;
  const binding = invalidationBinding(command, source);
  return { id: command.id, idempotencyKey: command.idempotencyKey, ...binding,
    audit: { type: "session.targeted-invalidated", ...binding, occurredAt: data.clock.now },
    outbox: { type: "session.targeted-invalidated", version: 1, ...binding, occurredAt: data.clock.now },
    receipt: { idempotencyKey: command.idempotencyKey, ...binding, body: { outcome: "sessions-invalidated", invalidation_id: command.id } } };
}

export function commitInvalidationEffect(data, effect) {
  const command = byId(data.invalidations, effect?.id);
  const fresh = command && deriveInvalidationEffect(data, command);
  if (!fresh || !isDeepStrictEqual(fresh, effect)) return { committed: false, fixture: structuredClone(data) };
  const fixture = structuredClone(data);
  for (const id of fresh.targetSessionIds) {
    const session = sessionFor(fixture, id);
    session.status = "invalidated";
    session.version += 1;
  }
  fixture.committedAudits.push(fresh.audit);
  fixture.outboxEvents.push(fresh.outbox);
  fixture.committedReceipts.push(fresh.receipt);
  return { committed: true, fixture };
}

function semanticErrors(data) {
  const errors = [];
  const duplicate = (label, items) => { if (new Set(items.map((item) => item.id)).size !== items.length) errors.push(`${label}: duplicate id`); };
  for (const [label, items] of [["policies", data.policies], ["sessions", data.sessions], ["authenticationEvidence", data.authenticationEvidence], ["protectedDecisions", data.protectedDecisions], ["approvalAuthorities", data.approvalAuthorities], ["administrativeApprovals", data.administrativeApprovals], ["invalidationSources", data.invalidationSources], ["invalidations", data.invalidations], ["authoritySnapshot/accounts", data.authoritySnapshot.accounts], ["authoritySnapshot/dutyRecords", data.authoritySnapshot.dutyRecords]]) duplicate(label, items);
  for (const mapping of data.companyMappings) if (data.companyMappings.filter((item) => item.publicCompanyId === mapping.publicCompanyId || item.authorityCompanyId === mapping.authorityCompanyId).length !== 1) errors.push(`companyMappings/${mapping.publicCompanyId}: mapping must be one-to-one`);
  const apiSource = publicSource();
  const scenarios = new Set(apiSource.scenarios.map((item) => item.id));
  for (const mapping of data.identityMappings) {
    if (data.identityMappings.filter((item) => item.principalId === mapping.principalId || item.accountId === mapping.accountId).length !== 1) errors.push(`identityMappings/${mapping.principalId}: mapping must be one-to-one`);
    const snapshot = byId(apiSource.accessSnapshots, mapping.readSnapshotId);
    if (!mappedIdentity(data, mapping.principalId) || snapshot?.principalId !== mapping.principalId ||
      snapshot?.authorityState !== "current" || snapshot?.projectionGeneration !== apiSource.projectionGeneration ||
      !scenarios.has(mapping.readScenarioId)) errors.push(`identityMappings/${mapping.principalId}: stale or cross-person/company source binding`);
  }
  for (const policy of data.policies) if (!policy.acceptedEvidenceVersions.length) errors.push(`policies/${policy.id}: no accepted evidence version`);
  for (const evidence of data.authenticationEvidence) {
    const session = sessionFor(data, evidence.sessionId); const policy = policyFor(data, evidence.policyId);
    if (!session || !policy || !mappingFor(data, evidence.principalId)) errors.push(`authenticationEvidence/${evidence.id}: unknown trusted reference`);
    if (Date.parse(evidence.validatedAt) >= Date.parse(evidence.expiresAt)) errors.push(`authenticationEvidence/${evidence.id}: invalid trusted time window`);
    if (evidence.purpose === "fresh-authentication" && !evidence.binding) errors.push(`authenticationEvidence/${evidence.id}: fresh proof lacks exact intent binding`);
    if (evidence.purpose === "access" && evidence.binding) errors.push(`authenticationEvidence/${evidence.id}: access proof cannot carry admin intent`);
  }
  for (const approval of data.administrativeApprovals) if (!byId(data.approvalAuthorities, approval.authorityId) || !byId(data.authoritySnapshot.accounts, approval.approvedByAccountId)) errors.push(`administrativeApprovals/${approval.id}: missing current approver or authority`);
  for (const decision of data.protectedDecisions) if (!mappingFor(data, decision.actorPrincipalId) || !sessionFor(data, decision.sessionId) || !evidenceFor(data, decision.accessEvidenceId) || !evidenceFor(data, decision.freshEvidenceId) || !byId(data.administrativeApprovals, decision.approvalId)) errors.push(`protectedDecisions/${decision.id}: unknown bound evidence or identity`);
  for (const source of data.invalidationSources) if (source.targetSessionIds.length !== source.targetSessionVersions.length ||
    source.targetSessionIds.some((id) => !sessionFor(data, id)) ||
    (source.kind === "logout" && !evidenceFor(data, source.accessEvidenceId))) errors.push(`invalidationSources/${source.id}: missing or ambiguous target/source`);
  for (const command of data.invalidations) if (!byId(data.invalidationSources, command.sourceId)) errors.push(`invalidations/${command.id}: unknown trusted cause`);
  for (const receipt of data.committedReceipts) {
    if (receipt.decisionId) {
      const decision = byId(data.protectedDecisions, receipt.decisionId);
      if (!decision || !validProtectedRecord(data, decision, receipt)) errors.push(`committedReceipts/${receipt.idempotencyKey}: protected audit/outbox binding differs`);
    } else if (receipt.invalidationId) {
      const command = byId(data.invalidations, receipt.invalidationId);
      const source = byId(data.invalidationSources, command?.sourceId);
      if (!command || !source || !validInvalidationRecord(data, command, source, receipt)) errors.push(`committedReceipts/${receipt.idempotencyKey}: invalidation audit/outbox binding differs`);
    } else errors.push(`committedReceipts/${receipt.idempotencyKey}: unknown result type`);
  }
  if (!data.committedReceipts.length) {
    for (const readCase of data.readCases) {
      const actual = deriveReadAuthentication(data, readCase.id);
      if (actual.authenticationState !== readCase.expectedAuthenticationState ||
        !isDeepStrictEqual(actual.projectIds, readCase.expectedProjectIds)) errors.push(`readCases/${readCase.id}: accepted project decision differs`);
    }
    for (const currentUserCase of data.currentUserCases) {
      const actual = deriveCurrentUserResponse(data, currentUserCase.evidenceId);
      if (actual.errors.length || actual.status !== currentUserCase.expectedStatus ||
        (actual.status === 200 && actual.body.data.id !== currentUserCase.expectedPrincipalId)) errors.push(`currentUserCases/${currentUserCase.id}: accepted /me fixture/schema seam differs`);
    }
    for (const decision of data.protectedDecisions) if (deriveProtectedAdministrationOutcome(data, decision).status !== decision.expectedStatus) errors.push(`protectedDecisions/${decision.id}: accepted capability decision differs`);
    for (const command of data.invalidations) if (Boolean(deriveInvalidationEffect(data, command)) !== command.expectedEffect) errors.push(`invalidations/${command.id}: trusted exact-target effect differs`);
  }
  if (new Set([...data.protectedDecisions, ...data.invalidations].map((item) => item.idempotencyKey)).size !== data.protectedDecisions.length + data.invalidations.length) errors.push("commands: duplicate idempotency key");
  if (new Set(data.committedReceipts.map((item) => item.idempotencyKey)).size !== data.committedReceipts.length) errors.push("committedReceipts: duplicate idempotency key");
  const forbiddenLogKey = /^(?:raw|password|.*token|secret|private|validation|credential|recoveryEvidence)/i;
  const unsafe = (value) => value && typeof value === "object" && Object.entries(value).some(([key, nested]) => forbiddenLogKey.test(key) || unsafe(nested));
  for (const [label, items] of [["committedReceipts", data.committedReceipts], ["committedAudits", data.committedAudits], ["outboxEvents", data.outboxEvents]]) if (items.some(unsafe)) errors.push(`${label}: private or credential field forbidden`);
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
