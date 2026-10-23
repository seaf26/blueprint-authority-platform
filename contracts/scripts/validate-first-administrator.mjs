import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { deriveCommand as deriveScopedGrantCommand } from "./validate-access-delegation.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "first-administrator.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/first-administrator-fixture/v1";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const acceptedRoleFacts = json(join(root, "fixtures", "access-delegation.fixture.json")).roles;
const byId = (items, id) => items.find((item) => item.id === id);
const profileFor = (fixture, id, version) => fixture.profiles.find((item) => item.id === id && item.version === version);
const account = (fixture, id) => byId(fixture.accounts, id);
const company = (fixture, id) => byId(fixture.companies, id);
const caseById = (fixture, id) => byId(fixture.cases, id);
const noEffect = (status) => ({ status, effects: { audit: false, outbox: false } });
const bodyFor = (caseFact, profile) => ({ case_id: caseFact.id, profile_id: profile.id, profile_version: profile.version, outcome: "first-administrator-activated" });
const bindingKeys = ["caseId", "companyId", "recipientAccountId", "profileId", "profileVersion", "capabilities", "delegationScopes", "delegableCapabilities", "evidenceRef", "evidenceVersion", "evidenceChecksum"];
const fingerprint = (command) => createHash("sha256").update(JSON.stringify(Object.fromEntries(Object.keys(command).filter((key) => key !== "id").sort().map((key) => [key, command[key]])))).digest("hex");
const validCommand = (command) => command && isDeepStrictEqual(Object.keys(command).sort(), ["actorAccountId", "caseId", "id", "idempotencyKey", "type"]) &&
  [command.id, command.idempotencyKey, command.caseId, command.actorAccountId].every((value) => typeof value === "string" && value.length > 0) && command.type === "activate-profile";
const hasWildcard = (value) => value === "*" || (Array.isArray(value) && value.some(hasWildcard)) || (value && typeof value === "object" && Object.values(value).some(hasWildcard));
let profileValidator;

function ajv() {
  const value = new Ajv2020({ allErrors: true, strict: true }); addFormats(value);
  for (const name of readdirSync(join(root, "schemas")).filter((item) => item.endsWith(".json")).sort()) value.addSchema(json(join(root, "schemas", name)));
  return value;
}

function currentAuthority(fixture, accountId, purpose, companyId, caseId) {
  const now = Date.parse(fixture.clock.now);
  const actor = account(fixture, accountId);
  return actor?.status === "active" && !fixture.holds.some((hold) => hold.accountId === accountId && hold.status === "active") &&
    fixture.authorities.some((item) => item.accountId === accountId && item.purpose === purpose && item.companyId === companyId && item.caseId === caseId && item.status === "active" && Date.parse(item.effectiveFrom) <= now && now < Date.parse(item.until));
}

function profileBound(fixture, caseFact, profile) {
  const mandate = caseFact.mandate;
  const evidence = byId(fixture.evidences, mandate?.evidenceRef);
  const exact = (part) => !!evidence && part?.caseId === caseFact.id && part.evidenceRef === evidence.id &&
    part.evidenceVersion === evidence.version && part.evidenceChecksum === evidence.checksum && isDeepStrictEqual(part.profile, profile);
  return profile.companyId === caseFact.companyId && profile.recipientAccountId === caseFact.recipientAccountId &&
    evidence?.status === "verified" && evidence.companyId === caseFact.companyId && evidence.recipientAccountId === caseFact.recipientAccountId &&
    mandate.companyId === caseFact.companyId && mandate.recipientAccountId === caseFact.recipientAccountId &&
    exact(mandate) && exact(caseFact.review) && exact(caseFact.approval) && exact(caseFact.acceptance);
}

function activeProfile(fixture, actorAccountId) {
  const actor = account(fixture, actorAccountId);
  const ref = actor?.activeProfile;
  const profile = ref && profileFor(fixture, ref.id, ref.version);
  const receipt = fixture.committedReceipts.find((item) => item.profileId === ref?.id && item.profileVersion === ref?.version && item.recipientAccountId === actorAccountId);
  return actor?.status === "active" && profile && receipt && isDeepStrictEqual(actor.activatedProfile, profile) &&
    profile.recipientAccountId === actor.id && receipt.companyId === profile.companyId &&
    isDeepStrictEqual(receipt.capabilities, profile.capabilities) && isDeepStrictEqual(receipt.delegationScopes, profile.delegationScopes) &&
    isDeepStrictEqual(receipt.delegableCapabilities, profile.delegableCapabilities) &&
    actor.companyIds.length === 1 && actor.companyIds[0] === profile.companyId && company(fixture, profile.companyId)?.adminAccountIds.includes(actor.id) &&
    !fixture.holds.some((hold) => hold.accountId === actor.id && hold.status === "active") ? profile : null;
}

function ownCompany(profile, companyId) { return profile?.companyId === companyId; }
function has(profile, capability) { return profile?.capabilities.includes(capability); }
function grantScope(item) { return { kind: item.kind, companyId: item.companyId, ...(item.kind === "company" ? {} : { projectId: item.projectId }), ...(item.kind === "tender" ? { tenderId: item.tenderId } : {}), ...(item.kind === "contract" ? { contractId: item.contractId } : {}) }; }

function validDelegationLimits(fixture, profile) {
  if (profile.delegationScopes.length && company(fixture, profile.companyId)?.kind !== "owner") return false;
  return profile.delegationScopes.every((entry) => {
    const targetCompany = company(fixture, entry.companyId);
    const functions = targetCompany?.kind === "owner" ? ["owner"] : targetCompany?.kind === "consultant" ? ["design-consultant", "execution-consultant"] : targetCompany?.kind === "contractor" ? ["contractor"] : [];
    const project = entry.kind === "company" ? null : byId(fixture.projects, entry.projectId);
    if (!targetCompany || !Number.isFinite(Date.parse(entry.effectiveFrom)) || !Number.isFinite(Date.parse(entry.effectiveUntil)) || Date.parse(entry.effectiveFrom) >= Date.parse(entry.effectiveUntil) ||
      (entry.kind === "company" ? entry.companyId !== profile.companyId : project?.ownerCompanyId !== profile.companyId) ||
      (entry.kind === "tender" && byId(fixture.tenders, entry.tenderId)?.projectId !== project.id) ||
      (entry.kind === "contract" && byId(fixture.contracts, entry.contractId)?.projectId !== project.id)) return false;
    return entry.roles.every((id) => {
      const role = acceptedRoleFacts.find((item) => item.id === id);
      return role && role.id !== "owner-administrator" && functions.includes(role.companyFunctionId) && role.contexts.includes(entry.kind) &&
        (entry.kind !== "company" || ["owner-ceo", "owner-project-manager"].includes(id)) &&
        !(entry.kind === "contract" && role.companyFunctionId === "contractor" && byId(fixture.contracts, entry.contractId)?.contractorCompanyId !== entry.companyId);
    });
  });
}

function businessGrantAllows(fixture, actorAccountId, action, projectId, recordId) {
  const actor = account(fixture, actorAccountId);
  const now = Date.parse(fixture.clock.now);
  return actor?.status === "active" && byId(fixture.projects, projectId) && (fixture.businessGrants ?? []).some((grant) =>
    grant.accountId === actorAccountId && actor.companyIds.includes(grant.companyId) && grant.projectId === projectId && grant.action === action &&
    grant.status === "active" && Date.parse(grant.effectiveFrom) <= now && now < Date.parse(grant.effectiveUntil) &&
    (action === "read-project-content" || action === "approve-award-recommendation" || (recordId && grant.recordId === recordId)));
}

function scopedGrantDecision(fixture, profile, facts) {
  if (!has(profile, "owner-project-role-delegation") || company(fixture, profile.companyId)?.kind !== "owner") return { status: 403 };
  const [, operation, kind] = /^(delegate|narrow|revoke)-(company|project|tender|contract)-role$/.exec(facts.action) ?? [];
  if (!operation) return { status: 403 };
  const scope = grantScope({ ...facts, kind });
  const access = {
    clock: fixture.clock,
    accounts: fixture.accounts.map((item) => ({ id: item.id, status: item.status })),
    companies: fixture.companies.map((item) => ({ id: item.id, functionIds: item.kind === "owner" ? ["owner"] : item.kind === "consultant" ? ["design-consultant", "execution-consultant"] : ["contractor"] })),
    memberships: fixture.accounts.flatMap((item) => item.companyIds.map((companyId) => ({ accountId: item.id, companyId, status: item.status }))),
    roles: acceptedRoleFacts,
    ownerAdministrators: profile.delegationScopes.map((entry) => ({ accountId: facts.actorAccountId, companyId: profile.companyId, status: "active", effectiveFrom: entry.effectiveFrom, effectiveUntil: entry.effectiveUntil })),
    authorities: profile.delegationScopes.flatMap((entry) => entry.roles.map((roleId) => ({ actorAccountId: facts.actorAccountId, ownerCompanyId: profile.companyId, targetCompanyId: entry.companyId, targetRoleId: roleId, scope: grantScope(entry), status: "active", effectiveFrom: entry.effectiveFrom, effectiveUntil: entry.effectiveUntil }))),
    actorEntitlements: fixture.actorEntitlements,
    accountCapabilities: fixture.accountCapabilities,
    nominations: fixture.nominations.filter((item) => item.status === "accepted").map((item) => ({ targetAccountId: item.targetAccountId, targetCompanyId: item.targetCompanyId, projectId: item.projectId, nominatorAccountId: item.nominatorAccountId, status: item.status })),
    designAppointments: fixture.designAppointments,
    executionAppointments: fixture.executionAppointments ?? [],
    participations: fixture.participations ?? [],
    contracts: fixture.contracts ?? [],
    tenders: fixture.tenders ?? [],
    organisationNominations: fixture.organisationNominations ?? [],
    projects: fixture.projects,
    grants: fixture.grants,
    committedReceipts: [],
  };
  const type = operation === "delegate" ? "issue" : operation;
  const command = { id: `synthetic:${type}`, type, actorAccountId: facts.actorAccountId, targetAccountId: facts.targetAccountId, roleId: facts.roleId, scope, grantId: facts.grantId, reason: facts.reason };
  if (type === "issue") Object.assign(command, { actions: facts.actions, effectiveFrom: facts.effectiveFrom, effectiveUntil: facts.effectiveUntil });
  else Object.assign(command, { expectedVersion: facts.expectedVersion, ...(type === "narrow" ? { actions: facts.actions } : {}) });
  const result = deriveScopedGrantCommand(access, command);
  return result.status === null ? { status: null, decision: result.decision } : { status: result.status === 409 ? 409 : result.status < 400 ? 200 : 403 };
}

export function deriveFirstAdministratorActivation(fixture, command) {
  const receipt = fixture.committedReceipts.find((item) => item.idempotencyKey === command?.idempotencyKey);
  if (receipt) {
    if (!currentAuthority(fixture, command?.actorAccountId, "profile-disclose", receipt.companyId, receipt.caseId)) return noEffect(403);
    if (!validCommand(command) || receipt.fingerprint !== fingerprint(command)) return noEffect(409);
    return { status: 200, replay: "stored-outcome", body: structuredClone(receipt.body), effects: { audit: false, outbox: false } };
  }
  const caseFact = caseById(fixture, command?.caseId);
  if (!validCommand(command) || !caseFact || caseFact.status !== "approved") return noEffect(403);
  if (fixture.committedReceipts.some((item) => item.caseId === caseFact.id)) return noEffect(409);
  const profile = profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
  const target = account(fixture, caseFact.recipientAccountId); const sourceCompany = company(fixture, caseFact.companyId);
  profileValidator ??= ajv().getSchema("https://blueprint-authority.local/contracts/first-administrator/v1#/$defs/profile");
  if (!profile || fixture.profiles.filter((item) => item.id === profile.id && item.version === profile.version).length !== 1 || !profileValidator(profile) || hasWildcard(profile) || !validDelegationLimits(fixture, profile) ||
    new Set(profile.delegationScopes.map((item) => JSON.stringify(item))).size !== profile.delegationScopes.length ||
    (!has(profile, "administrative-delegation") && profile.delegableCapabilities.length > 0) || !target || !sourceCompany || sourceCompany.status !== "verified" ||
    fixture.companies.filter((item) => item.legalIdentityKey === sourceCompany.legalIdentityKey).length !== 1 ||
    target.status !== "active" || target.activeProfile || target.companyIds.length !== 0 || sourceCompany.adminAccountIds.length !== 0 || !currentAuthority(fixture, command.actorAccountId, "profile-execute", caseFact.companyId, caseFact.id)) return noEffect(403);
  const requester = account(fixture, caseFact.requesterAccountId)?.humanId;
  const beneficiary = target.humanId;
  const verifier = account(fixture, caseFact.review?.actorAccountId)?.humanId;
  const approver = account(fixture, caseFact.approval?.actorAccountId)?.humanId;
  if (![requester, beneficiary, verifier, approver].every(Boolean) || verifier === requester || verifier === beneficiary || approver === requester || approver === beneficiary || approver === verifier ||
    !currentAuthority(fixture, caseFact.review.actorAccountId, "profile-review", caseFact.companyId, caseFact.id) || !currentAuthority(fixture, caseFact.approval.actorAccountId, "profile-approve", caseFact.companyId, caseFact.id)) return noEffect(403);
  if (!profileBound(fixture, caseFact, profile) || caseFact.acceptance.accountId !== target.id || caseFact.acceptance.status !== "accepted" || Date.parse(fixture.clock.now) >= Date.parse(caseFact.approval.expiresAt) ||
    caseFact.approval.companyRevision !== sourceCompany.revision || caseFact.approval.recipientRevision !== target.revision || fixture.holds.some((item) => item.accountId === target.id && item.status === "active")) return noEffect(403);
  return { status: 201, body: bodyFor(caseFact, profile), effects: { audit: true, outbox: true } };
}

export function deriveFirstAdministratorOutcomeRead(fixture, { caseId, actorAccountId }) {
  const receipt = fixture.committedReceipts.find((item) => item.caseId === caseId);
  const caseFact = caseById(fixture, caseId);
  const companyId = receipt?.companyId ?? caseFact?.companyId;
  if (!companyId || !currentAuthority(fixture, actorAccountId, "profile-disclose", companyId, caseId)) return { status: 403 };
  return receipt ? { status: 200, body: structuredClone(receipt.body) } : { status: 404 };
}

export function deriveFirstAdministratorEffect(fixture, command) {
  const result = deriveFirstAdministratorActivation(fixture, command);
  if (result.status !== 201) return null;
  const caseFact = caseById(fixture, command.caseId); const profile = profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
  const binding = { caseId: caseFact.id, companyId: profile.companyId, recipientAccountId: profile.recipientAccountId, profileId: profile.id, profileVersion: profile.version, capabilities: structuredClone(profile.capabilities), delegationScopes: structuredClone(profile.delegationScopes), delegableCapabilities: structuredClone(profile.delegableCapabilities), evidenceRef: caseFact.mandate.evidenceRef, evidenceVersion: caseFact.mandate.evidenceVersion, evidenceChecksum: caseFact.mandate.evidenceChecksum };
  const afterFixture = structuredClone(fixture); const target = account(afterFixture, profile.recipientAccountId); const sourceCompany = company(afterFixture, profile.companyId);
  target.companyIds.push(profile.companyId); target.activeProfile = { id: profile.id, version: profile.version }; target.activatedProfile = structuredClone(profile); sourceCompany.adminAccountIds.push(target.id);
  target.revision += 1; sourceCompany.revision += 1;
  caseById(afterFixture, caseFact.id).status = "executed";
  const audit = { commandId: command.id, ...binding, occurredAt: fixture.clock.now };
  const outbox = { eventId: `event:${command.id}`, commandId: command.id, type: "identity.first-administrator.activated", version: 1, ...binding, occurredAt: fixture.clock.now };
  const receipt = { idempotencyKey: command.idempotencyKey, fingerprint: fingerprint(command), commandId: command.id, ...binding, body: result.body };
  return { afterFixture, audit, outbox, receipt };
}

export function commitFirstAdministratorEffect(fixture, effect) {
  const command = fixture.commands.find((item) => item.id === effect?.receipt?.commandId);
  const fresh = command && deriveFirstAdministratorEffect(fixture, command);
  if (!effect || !fresh || !isDeepStrictEqual(fresh, effect) || fixture.committedReceipts.some((item) => item.idempotencyKey === effect.receipt.idempotencyKey || item.caseId === effect.receipt.caseId)) return { committed: false, fixture: structuredClone(fixture) };
  const next = structuredClone(fresh.afterFixture); next.committedReceipts.push(fresh.receipt); next.committedAudits.push(fresh.audit); next.outboxEvents.push(fresh.outbox);
  return { committed: true, fixture: next };
}

export function deriveCapabilityDecision(fixture, facts) {
  const profile = activeProfile(fixture, facts.actorAccountId);
  if (!profile || facts.sodConflict === true) return { status: 403 };
  const entitlement = fixture.actorEntitlements.find((item) => item.accountId === facts.actorAccountId)?.status;
  if (entitlement === "expired-unresolved") return { status: null, decision: "actor-administrative-entitlement-unresolved" };
  if (entitlement !== "current") return { status: 403 };
  const own = ownCompany(profile, facts.companyId);
  if (["read-project-content", "read-bid", "read-payment"].includes(facts.action)) return { status: businessGrantAllows(fixture, facts.actorAccountId, facts.action, facts.projectId, facts.recordId) ? 200 : 403 };
  if (facts.action === "approve-award-recommendation") {
    const record = byId(fixture.recommendations ?? [], facts.recordId);
    const submitter = account(fixture, record?.submittedByAccountId);
    return { status: record?.status === "submitted" && record.projectId === facts.projectId && record.version === facts.expectedVersion &&
      submitter && submitter.humanId !== account(fixture, facts.actorAccountId)?.humanId && businessGrantAllows(fixture, facts.actorAccountId, facts.action, facts.projectId, facts.recordId) ? 200 : 403 };
  }
  if (facts.action === "make-construction-decision") return { status: 403 };
  if (facts.action === "invite-company-user") {
    const target = account(fixture, facts.targetAccountId);
    return { status: own && has(profile, "company-account-administration") && target && target.companyIds.every((id) => id === facts.companyId) ? 200 : 403 };
  }
  if (facts.action === "suspend-ordinary-user") {
    const target = account(fixture, facts.targetAccountId);
    return { status: own && has(profile, "company-account-administration") && target?.status === "active" && target.companyIds.includes(facts.companyId) && target.id !== facts.actorAccountId && !company(fixture, facts.companyId)?.adminAccountIds.includes(target.id) ? 200 : 403 };
  }
  if (facts.action === "summarize-minimum-access") return { status: own && has(profile, "company-account-administration") && account(fixture, facts.targetAccountId)?.companyIds.includes(facts.companyId) ? 200 : 403 };
  if (facts.action === "nominate-company-staff") return { status: own && has(profile, "company-staff-nomination") && account(fixture, facts.targetAccountId)?.status === "active" && account(fixture, facts.targetAccountId)?.companyIds.includes(facts.companyId) ? 200 : 403 };
  if (facts.action === "register-organisation") return { status: own && has(profile, "owner-organisation-registration") && company(fixture, facts.companyId)?.kind === "owner" && ["owner", "consultant", "contractor"].includes(facts.organisationType) && typeof facts.legalIdentityKey === "string" && facts.legalIdentityKey.length > 0 && !fixture.companies.some((item) => item.legalIdentityKey === facts.legalIdentityKey) ? 200 : 403 };
  if (/^(delegate|narrow|revoke)-(company|project|tender|contract)-role$/.test(facts.action)) return scopedGrantDecision(fixture, profile, facts);
  if (facts.action === "delegate-billing-administration") return { status: own && has(profile, "billing-delegation") && account(fixture, facts.targetAccountId)?.status === "active" && account(fixture, facts.targetAccountId)?.companyIds.includes(facts.companyId) ? 200 : 403 };
  const approval = byId(fixture.administrativeApprovals ?? [], facts.approvalId);
  const approver = account(fixture, approval?.approvedByAccountId);
  const target = account(fixture, facts.targetAccountId);
  const independentlyApproved = approval?.status === "approved" && approval.companyId === facts.companyId && approval.targetAccountId === facts.targetAccountId && approval.action === facts.action &&
    approver?.status === "active" && approver.humanId !== account(fixture, facts.actorAccountId)?.humanId && approver.humanId !== target?.humanId;
  if (facts.action === "protected-admin-change") return { status: own && has(profile, "administrative-delegation") && profile.delegableCapabilities.includes(facts.capability) && independentlyApproved && approval.capability === facts.capability && facts.freshAuthentication === true && target?.status === "active" && target.companyIds.includes(facts.companyId) && target.humanId !== account(fixture, facts.actorAccountId)?.humanId ? 200 : 403 };
  if (facts.action === "remove-administrator") {
    const admins = company(fixture, facts.companyId)?.adminAccountIds ?? [];
    const safeguard = byId(fixture.replacementSafeguards ?? [], facts.replacementSafeguardId);
    const replacement = account(fixture, safeguard?.replacementAccountId);
    const safeguarded = safeguard?.status === "verified" && safeguard.companyId === facts.companyId && safeguard.targetAccountId === facts.targetAccountId && replacement?.status === "active" && replacement.id !== facts.targetAccountId && replacement.companyIds.includes(facts.companyId);
    return { status: own && has(profile, "administrative-delegation") && independentlyApproved && facts.freshAuthentication === true && admins.includes(facts.targetAccountId) && (admins.length > 1 || safeguarded) ? 200 : 403 };
  }
  return { status: 403 };
}

function semanticErrors(fixture) {
  const errors = [];
  for (const profile of fixture.profiles) {
    if (fixture.profiles.filter((item) => item.id === profile.id && item.version === profile.version).length !== 1 || hasWildcard(profile)) errors.push(`profile ${profile.id}: duplicate or wildcard profile`);
    if (profile.companyId !== caseById(fixture, fixture.cases.find((item) => item.profileId === profile.id)?.id)?.companyId) errors.push(`profile ${profile.id}: no matching company case`);
    if (new Set(profile.delegationScopes.map((item) => JSON.stringify(item))).size !== profile.delegationScopes.length) errors.push(`profile ${profile.id}: duplicate delegation scope`);
    if (!validDelegationLimits(fixture, profile)) errors.push(`profile ${profile.id}: incompatible delegation limit`);
  }
  for (const caseFact of fixture.cases) {
    const profile = profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
    if (!profile || !profileBound(fixture, caseFact, profile)) errors.push(`case ${caseFact.id}: profile binding differs`);
    const sourceCompany = company(fixture, caseFact.companyId); const recipient = account(fixture, caseFact.recipientAccountId);
    if (!sourceCompany || !recipient || (caseFact.status === "approved" && (caseFact.approval?.companyRevision !== sourceCompany.revision || caseFact.approval?.recipientRevision !== recipient.revision))) errors.push(`case ${caseFact.id}: stale current facts`);
    if (caseFact.status === "executed" && !fixture.committedReceipts.some((item) => item.caseId === caseFact.id && item.profileId === caseFact.profileId && item.profileVersion === caseFact.profileVersion)) errors.push(`case ${caseFact.id}: missing committed receipt`);
  }
  for (const receipt of fixture.committedReceipts) {
    const caseFact = caseById(fixture, receipt.caseId);
    const profile = caseFact && profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
    const audits = fixture.committedAudits.filter((item) => item.commandId === receipt.commandId);
    const events = fixture.outboxEvents.filter((item) => item.commandId === receipt.commandId);
    const expected = profile && caseFact && { caseId: caseFact.id, companyId: profile.companyId, recipientAccountId: profile.recipientAccountId, profileId: profile.id, profileVersion: profile.version, capabilities: profile.capabilities, delegationScopes: profile.delegationScopes, delegableCapabilities: profile.delegableCapabilities, evidenceRef: caseFact.mandate.evidenceRef, evidenceVersion: caseFact.mandate.evidenceVersion, evidenceChecksum: caseFact.mandate.evidenceChecksum };
    if (!expected || fixture.committedReceipts.filter((item) => item.caseId === receipt.caseId || item.idempotencyKey === receipt.idempotencyKey).length !== 1 || audits.length !== 1 || events.length !== 1 ||
      !isDeepStrictEqual(receipt.body, bodyFor(caseFact, profile)) || events[0]?.eventId !== `event:${receipt.commandId}` || events[0]?.type !== "identity.first-administrator.activated" ||
      events[0]?.occurredAt !== audits[0]?.occurredAt || [receipt, audits[0], events[0]].some((item) => bindingKeys.some((key) => !isDeepStrictEqual(item?.[key], expected[key])))) errors.push(`case ${receipt.caseId}: audit/outbox profile or evidence binding differs`);
  }
  if (fixture.committedAudits.length !== fixture.committedReceipts.length || fixture.outboxEvents.length !== fixture.committedReceipts.length) errors.push("audit/outbox count differs from committed receipts");
  if (!fixture.unresolvedDependencies.some((item) => item.includes("JWT/session"))) errors.push("unresolvedDependencies: must retain runtime-boundary statement");
  return errors;
}

export function validateFirstAdministrator({ overrideFixture = {} } = {}) {
  const fixture = { ...json(fixturePath), ...overrideFixture };
  try { const instance = ajv(); const validate = instance.getSchema(fixtureSchemaId); if (!validate) return [`Missing schema ${fixtureSchemaId}`]; if (!validate(fixture)) return validate.errors.map((item) => `first-administrator fixture${item.instancePath || "/"}: ${item.message}`); return semanticErrors(fixture); }
  catch (error) { return [`Schema compilation failed: ${error.message}`]; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateFirstAdministrator();
  if (errors.length) { console.error(`First-administrator validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("First-administrator validation passed: versioned profile activation and capability decisions are coherent.");
}
