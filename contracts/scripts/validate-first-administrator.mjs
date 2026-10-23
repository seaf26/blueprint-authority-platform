import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "first-administrator.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/first-administrator-fixture/v1";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const byId = (items, id) => items.find((item) => item.id === id);
const profileFor = (fixture, id, version) => fixture.profiles.find((item) => item.id === id && item.version === version);
const account = (fixture, id) => byId(fixture.accounts, id);
const company = (fixture, id) => byId(fixture.companies, id);
const caseById = (fixture, id) => byId(fixture.cases, id);
const noEffect = (status) => ({ status, effects: { audit: false, outbox: false } });
const bodyFor = (caseFact, profile) => ({ case_id: caseFact.id, profile_id: profile.id, profile_version: profile.version, outcome: "first-administrator-activated" });
const fingerprint = (command) => createHash("sha256").update(JSON.stringify({ type: command.type, caseId: command.caseId, actorAccountId: command.actorAccountId })).digest("hex");

function ajv() {
  const value = new Ajv2020({ allErrors: true, strict: true }); addFormats(value);
  for (const name of readdirSync(join(root, "schemas")).filter((item) => item.endsWith(".json")).sort()) value.addSchema(json(join(root, "schemas", name)));
  return value;
}

function currentAuthority(fixture, accountId, purpose) {
  const now = Date.parse(fixture.clock.now);
  return fixture.authorities.some((item) => item.accountId === accountId && item.purpose === purpose && item.status === "active" && now < Date.parse(item.until));
}

function profileBound(caseFact, profile) {
  const binding = (part) => part && part.companyId === caseFact.companyId && part.recipientAccountId === caseFact.recipientAccountId && isDeepStrictEqual(part.profile, profile);
  return binding(caseFact.mandate) && caseFact.review?.evidenceRef === caseFact.mandate.evidenceRef && isDeepStrictEqual(caseFact.review.profile, profile) &&
    caseFact.approval?.evidenceRef === caseFact.mandate.evidenceRef && isDeepStrictEqual(caseFact.approval.profile, profile) &&
    caseFact.acceptance?.evidenceRef === caseFact.mandate.evidenceRef && isDeepStrictEqual(caseFact.acceptance.profile, profile);
}

function activeProfile(fixture, actorAccountId) {
  const actor = account(fixture, actorAccountId);
  const ref = actor?.activeProfile;
  return actor?.status === "active" && ref && !fixture.holds.some((hold) => hold.accountId === actor.id && hold.status === "active") && profileFor(fixture, ref.id, ref.version);
}

function ownCompany(profile, companyId) { return profile?.companyId === companyId; }
function has(profile, capability) { return profile?.capabilities.includes(capability); }

export function deriveFirstAdministratorActivation(fixture, command) {
  const receipt = fixture.committedReceipts.find((item) => item.idempotencyKey === command?.idempotencyKey);
  if (receipt) {
    if (!currentAuthority(fixture, command.actorAccountId, "profile-disclose") || receipt.fingerprint !== fingerprint(command)) return noEffect(receipt.fingerprint === fingerprint(command) ? 403 : 409);
    return { status: 200, replay: "stored-outcome", body: structuredClone(receipt.body), effects: { audit: false, outbox: false } };
  }
  const caseFact = caseById(fixture, command?.caseId);
  if (!caseFact || command?.type !== "activate-profile" || !command.idempotencyKey || caseFact.status !== "approved") return noEffect(403);
  const profile = profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
  const target = account(fixture, caseFact.recipientAccountId); const sourceCompany = company(fixture, caseFact.companyId);
  if (!profile || !target || !sourceCompany || target.status !== "active" || sourceCompany.adminAccountIds.length !== 0 || !currentAuthority(fixture, command.actorAccountId, "profile-execute")) return noEffect(403);
  const humans = [account(fixture, caseFact.mandate?.recipientAccountId)?.humanId, account(fixture, caseFact.review?.actorAccountId)?.humanId, account(fixture, caseFact.approval?.actorAccountId)?.humanId];
  if (new Set(humans).size !== 3 || humans.some((item) => !item) || !currentAuthority(fixture, caseFact.review.actorAccountId, "profile-review") || !currentAuthority(fixture, caseFact.approval.actorAccountId, "profile-approve")) return noEffect(403);
  if (!profileBound(caseFact, profile) || caseFact.acceptance.accountId !== target.id || caseFact.acceptance.status !== "accepted" || Date.parse(fixture.clock.now) >= Date.parse(caseFact.approval.expiresAt) ||
    caseFact.approval.companyRevision !== sourceCompany.revision || caseFact.approval.recipientRevision !== target.revision || fixture.holds.some((item) => item.accountId === target.id && item.status === "active")) return noEffect(403);
  return { status: 201, body: bodyFor(caseFact, profile), effects: { audit: true, outbox: true } };
}

export function deriveFirstAdministratorEffect(fixture, command) {
  const result = deriveFirstAdministratorActivation(fixture, command);
  if (result.status !== 201) return null;
  const caseFact = caseById(fixture, command.caseId); const profile = profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
  const binding = { caseId: caseFact.id, companyId: profile.companyId, recipientAccountId: profile.recipientAccountId, profileId: profile.id, profileVersion: profile.version, capabilities: structuredClone(profile.capabilities), delegationScopes: structuredClone(profile.delegationScopes) };
  const afterFixture = structuredClone(fixture); const target = account(afterFixture, profile.recipientAccountId); const sourceCompany = company(afterFixture, profile.companyId);
  target.companyIds.push(profile.companyId); target.activeProfile = { id: profile.id, version: profile.version }; sourceCompany.adminAccountIds.push(target.id);
  const audit = { commandId: command.id, ...binding, occurredAt: fixture.clock.now };
  const outbox = { eventId: `event:${command.id}`, commandId: command.id, type: "identity.first-administrator.activated", version: 1, ...binding, occurredAt: fixture.clock.now };
  const receipt = { idempotencyKey: command.idempotencyKey, fingerprint: fingerprint(command), commandId: command.id, ...binding, body: result.body };
  return { afterFixture, audit, outbox, receipt };
}

export function commitFirstAdministratorEffect(fixture, effect) {
  if (!effect || fixture.committedReceipts.some((item) => item.idempotencyKey === effect.receipt.idempotencyKey)) return { committed: false, fixture: structuredClone(fixture) };
  const next = structuredClone(effect.afterFixture); next.committedReceipts.push(effect.receipt); next.committedAudits.push(effect.audit); next.outboxEvents.push(effect.outbox);
  return { committed: true, fixture: next };
}

export function deriveCapabilityDecision(fixture, facts) {
  const profile = activeProfile(fixture, facts.actorAccountId);
  if (!profile || facts.sodConflict === true) return { status: 403 };
  const own = ownCompany(profile, facts.companyId);
  if (facts.action === "read-project-content" || facts.action === "make-construction-decision") return { status: 403 };
  if (["invite-company-user", "suspend-ordinary-user", "summarize-minimum-access"].includes(facts.action)) return { status: own && has(profile, "company-account-administration") ? 200 : 403 };
  if (facts.action === "nominate-company-staff") return { status: own && has(profile, "company-staff-nomination") && account(fixture, facts.targetAccountId)?.companyIds.includes(facts.companyId) ? 200 : 403 };
  if (facts.action === "register-organisation") return { status: own && has(profile, "owner-organisation-registration") && company(fixture, facts.companyId)?.kind === "owner" && facts.organisationType === "owner" ? 200 : 403 };
  if (["delegate-project-role", "revoke-project-role"].includes(facts.action)) {
    const project = byId(fixture.projects, facts.projectId); const scoped = profile.delegationScopes.some((item) => item.companyId === facts.companyId && item.projectId === facts.projectId && item.roles.includes(facts.roleId));
    const nominated = fixture.nominations.some((item) => item.companyId === facts.companyId && item.accountId === facts.targetAccountId && item.status === "eligible");
    const appointed = fixture.appointments.some((item) => item.companyId === facts.companyId && item.accountId === facts.targetAccountId && item.projectId === facts.projectId && item.status === "effective");
    const cleanup = facts.action === "revoke-project-role";
    return { status: own && has(profile, "owner-project-role-delegation") && project?.ownerCompanyId === facts.companyId && scoped && (cleanup || (nominated && appointed)) ? 200 : 403 };
  }
  if (facts.action === "delegate-billing-administration") return { status: own && has(profile, "billing-delegation") && account(fixture, facts.targetAccountId)?.companyIds.includes(facts.companyId) ? 200 : 403 };
  if (facts.action === "protected-admin-change") return { status: own && has(profile, "administrative-delegation") && facts.independentApproval === true && facts.freshAuthentication === true && facts.targetAccountId !== facts.actorAccountId ? 200 : 403 };
  if (facts.action === "remove-administrator") {
    const admins = company(fixture, facts.companyId)?.adminAccountIds ?? []; const replacement = account(fixture, facts.verifiedReplacementAccountId);
    return { status: own && has(profile, "administrative-delegation") && facts.independentApproval === true && facts.freshAuthentication === true && (admins.length > 1 || (replacement?.status === "active" && replacement.id !== facts.targetAccountId && replacement.companyIds.includes(facts.companyId))) ? 200 : 403 };
  }
  return { status: 403 };
}

function semanticErrors(fixture) {
  const errors = [];
  for (const profile of fixture.profiles) {
    if (profile.companyId !== caseById(fixture, fixture.cases.find((item) => item.profileId === profile.id)?.id)?.companyId) errors.push(`profile ${profile.id}: no matching company case`);
    if (new Set(profile.delegationScopes.map((item) => JSON.stringify(item))).size !== profile.delegationScopes.length) errors.push(`profile ${profile.id}: duplicate delegation scope`);
  }
  for (const caseFact of fixture.cases) {
    const profile = profileFor(fixture, caseFact.profileId, caseFact.profileVersion);
    if (!profile || !profileBound(caseFact, profile)) errors.push(`case ${caseFact.id}: profile binding differs`);
    const sourceCompany = company(fixture, caseFact.companyId); const recipient = account(fixture, caseFact.recipientAccountId);
    if (!sourceCompany || !recipient || caseFact.approval?.companyRevision !== sourceCompany.revision || caseFact.approval?.recipientRevision !== recipient.revision) errors.push(`case ${caseFact.id}: stale current facts`);
  }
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
