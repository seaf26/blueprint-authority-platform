import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { deriveCommand as deriveOrdinaryInvitationCommand } from "./validate-access-delegation.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "company-verification-recovery.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/company-verification-recovery-fixture/v1";
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const byId = (items, id) => items.find((item) => item.id === id);
const account = (fixture, id) => byId(fixture.accounts, id);
const current = (fixture, item) => item?.status === "active" && Date.parse(fixture.clock.now) < Date.parse(item.until);
const noEffects = (status, extra = {}) => ({ status, ...extra, effects: { capabilities: [], audit: false, outbox: false } });
const fingerprint = (command) => createHash("sha256").update(JSON.stringify(Object.fromEntries(Object.entries(command).filter(([key]) => key !== "id")))).digest("hex");

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const file of readdirSync(join(root, "schemas")).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(readJson(join(root, "schemas", file)));
  return ajv;
}

function authorityAllows(fixture, accountId, companyId, permission) {
  return fixture.platformAuthorities.some((item) => item.accountId === accountId && item.companyId === companyId && item.permissions.includes(permission) && current(fixture, item));
}

function independentHumans(fixture, caseFact, command) {
  const requester = account(fixture, caseFact.requesterAccountId)?.humanId;
  const beneficiary = account(fixture, caseFact.recipientAccountId)?.humanId;
  const verifier = account(fixture, command.overrideVerifierAccountId ?? caseFact.verifierAccountId)?.humanId;
  const approver = account(fixture, command.overrideApproverAccountId ?? caseFact.approverAccountId)?.humanId;
  if (caseFact.type === "same-person-recovery") return requester === beneficiary && new Set([beneficiary, verifier, approver]).size === 3;
  return new Set([requester, beneficiary, verifier, approver]).size === 4;
}

function destinationMatches(fixture, caseFact, approved) {
  const destination = fixture.destinations.find((item) => item.ref === approved.destinationRef);
  return destination?.verified === true && destination.accountId === caseFact.recipientAccountId;
}

function expectedAction(caseFact) {
  return ({ "first-admin": "first-admin-activate", "same-person-recovery": "same-person-recover", "replacement-recovery": "replacement-activate", containment: "hold-contain" })[caseFact.type];
}

function replay(fixture, command) {
  const receipt = fixture.committedReceipts.find((item) => item.commandId === command.id);
  if (!receipt) return null;
  if (receipt.fingerprint !== fingerprint(command)) return noEffects(409);
  if (!fixture.disclosureAuthorities.some((item) => item.accountId === command.actorAccountId && item.companyId === receipt.companyId && item.status === "active")) return noEffects(403);
  return { status: 200, replay: "stored-outcome", effects: { capabilities: [], audit: false, outbox: false } };
}

export function deriveCommand(fixture, command) {
  const prior = replay(fixture, command);
  if (prior) return prior;
  const caseFact = byId(fixture.cases, command.caseId);
  if (!caseFact || !command.approved || !equal(command.approved, caseFact.approved)) return noEffects(403);
  if (Date.parse(command.approved.expiresAt) <= Date.parse(fixture.clock.now)) return noEffects(403);
  const company = byId(fixture.companies, caseFact.companyId);
  const target = account(fixture, caseFact.recipientAccountId);
  if (!company || !target || !destinationMatches(fixture, caseFact, command.approved)) return noEffects(403);

  if (command.approved.action === "hold-contain") {
    if (caseFact.type !== "containment" || !authorityAllows(fixture, command.actorAccountId, caseFact.companyId, "containment-execute")) return noEffects(403);
    if (command.credible !== true) return noEffects(422, { decision: "triage-without-hold" });
    return { status: 201, effects: { capabilities: [], audit: true, outbox: true } };
  }
  if (command.approved.action === "hold-restore") return noEffects(403);
  if (caseFact.status !== "approved" || expectedAction(caseFact) !== command.approved.action || !authorityAllows(fixture, command.actorAccountId, caseFact.companyId, "case-execute") || !independentHumans(fixture, caseFact, command)) return noEffects(403);
  if (caseFact.type === "first-admin") {
    if (company.status !== "eligible" || command.activeAdminAccountId || target.companyIds.length > 0) return noEffects(403);
    if (!command.approved.capabilities.every((value) => value === "invite-company-user")) return noEffects(403);
  }
  if (caseFact.type === "same-person-recovery" && target.status !== "held") return noEffects(403);
  if (caseFact.type === "replacement-recovery" && target.companyIds.length > 0) return noEffects(403);
  return { status: 201, effects: { capabilities: [...command.approved.capabilities], audit: true, outbox: true } };
}

export function deriveCommittedEffect(fixture, command) {
  const result = deriveCommand(fixture, command);
  if (result.status !== 201) return null;
  const caseFact = byId(fixture.cases, command.caseId);
  const target = account(fixture, caseFact.recipientAccountId);
  const before = command.approved.action === "hold-contain" ? { accountStatus: target.status, sessionPaths: ["nextjs", "api-refresh", "reset-recovery"] } : { companyIds: [...target.companyIds], capabilities: [] };
  const after = command.approved.action === "hold-contain" ? { accountStatus: "held", sessionPathsInvalidated: ["nextjs", "api-refresh", "reset-recovery"], pendingActivations: "review-required" } : { companyIds: [...target.companyIds, caseFact.companyId], capabilities: [...command.approved.capabilities] };
  const sourceVersion = caseFact.revision + 1;
  const audit = { commandId: command.id, caseId: caseFact.id, companyId: caseFact.companyId, actorAccountId: command.actorAccountId, targetAccountId: target.id, action: command.approved.action, reason: caseFact.type, before, after, sourceVersion, occurredAt: fixture.clock.now };
  const outbox = { eventId: `event:${command.id}`, commandId: command.id, type: command.approved.action === "hold-contain" ? "identity.security.hold.committed" : "identity.company-access.committed", version: 1, occurredAt: fixture.clock.now, companyId: caseFact.companyId, caseId: caseFact.id, sourceVersion };
  return { audit, outbox, receipt: { commandId: command.id, fingerprint: fingerprint(command), companyId: caseFact.companyId, sourceVersion } };
}

// This small connected proof reuses, rather than redefines, the accepted
// ordinary-invitation evaluator. It is a fixture-only post-effect projection;
// it does not claim that either change is transacted at runtime.
export function applyApprovedBootstrapInvitationProof(recoveryFixture = readJson(fixturePath)) {
  const bootstrap = recoveryFixture.commands.find((item) => item.id === "FIRST-ADMIN-ACTIVATE");
  if (!bootstrap || deriveCommand(recoveryFixture, bootstrap).status !== 201) return { activation: "denied", ordinaryInvitation: 403, unrelatedAuthority: false };
  const ordinary = structuredClone(readJson(join(root, "fixtures", "access-delegation.fixture.json")));
  ordinary.accounts.push({ id: "account-bootstrap", status: "active", recipientRef: "proof-bootstrap" });
  ordinary.memberships.push({ companyId: "company-owner", accountId: "account-bootstrap", status: "active" });
  ordinary.accountCapabilities = ordinary.accountCapabilities.filter((item) => item.accountId !== "account-inviter");
  ordinary.accountCapabilities.push({ accountId: "account-bootstrap", companyId: "company-owner", capability: "invite-company-user", status: "active" });
  const invitation = ordinary.invitations.find((item) => item.id === "invite-draft");
  invitation.inviterAccountId = "account-bootstrap";
  const ordinaryInvitation = deriveOrdinaryInvitationCommand(ordinary, { id: "BOOTSTRAP-ORDINARY-INVITATION", type: "invite-create", actorAccountId: "account-bootstrap", companyId: "company-owner", invitationId: "invite-draft" }).status;
  return { activation: "committed", ordinaryInvitation, unrelatedAuthority: ordinary.accountCapabilities.some((item) => item.accountId === "account-bootstrap" && item.capability !== "invite-company-user") };
}

function semanticErrors(fixture, ajv) {
  const errors = [];
  const event = ajv.getSchema("https://blueprint-authority.local/contracts/company-verification-recovery/v1#/$defs/companyEvent");
  const audit = ajv.getSchema("https://blueprint-authority.local/contracts/company-verification-recovery/v1#/$defs/auditRecord");
  const companyIds = new Set(fixture.companies.map((item) => item.id));
  if (companyIds.size !== fixture.companies.length) errors.push("companies: duplicate identity");
  for (const fact of fixture.cases) {
    const claims = new Set(fact.evidence.map((item) => item.claim));
    if (["first-admin", "replacement-recovery"].includes(fact.type) && !["company", "person", "mandate"].every((claim) => claims.has(claim))) errors.push(`cases/${fact.id}: requires separate company, person and mandate evidence`);
    if (!fact.evidence.every((item) => item.source && item.objectVersion && item.checksum && item.revision === fact.approved.evidenceRevision)) errors.push(`cases/${fact.id}: evidence must carry exact protected source/version/checksum`);
    if (["first-admin", "replacement-recovery"].includes(fact.type) && !fact.approved.capabilities.every((value) => value === "invite-company-user")) errors.push(`cases/${fact.id}: approved capabilities exceed this narrow contract`);
    if (fact.type !== "containment" && (!authorityAllows(fixture, fact.verifierAccountId, fact.companyId, "case-verify") || !authorityAllows(fixture, fact.approverAccountId, fact.companyId, "case-approve") || !independentHumans(fixture, fact, {}))) errors.push(`cases/${fact.id}: verifier/approver must have current independent human authority`);
  }
  for (const command of fixture.commands) {
    const result = deriveCommand(fixture, command);
    const effect = deriveCommittedEffect(fixture, command);
    if (result.status === 201 && (!effect || !audit(effect.audit) || !event(effect.outbox) || effect.audit.sourceVersion !== effect.outbox.sourceVersion)) errors.push(`commands/${command.id}: committed audit/outbox correlation invalid`);
    if (result.status !== 201 && effect) errors.push(`commands/${command.id}: denial fabricated success effect`);
  }
  const connectedProof = applyApprovedBootstrapInvitationProof(fixture);
  if (!equal(connectedProof, { activation: "committed", ordinaryInvitation: 201, unrelatedAuthority: false })) errors.push("connectedProof: approved bootstrap must reach the accepted ordinary invitation predicate without unrelated authority");
  for (const required of ["Synthetic facts do not select production evidence sources, retention, staffing, token or session settings.", "This contract defines revocation obligations but does not claim live Next.js, API refresh, reset-link or JWT invalidation.", "Company-event Communications consumption and delivery remain separate work."]) if (!fixture.unresolvedDependencies.includes(required)) errors.push(`unresolvedDependencies: missing ${required}`);
  return errors;
}

export function validateCompanyVerificationRecovery({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const ajv = validator();
    const validate = ajv.getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `company-verification-recovery fixture${error.instancePath || "/"}: ${error.message}`);
    return semanticErrors(fixture, ajv);
  } catch (error) { return [`Schema compilation failed: ${error.message}`]; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateCompanyVerificationRecovery();
  if (errors.length) { console.error(`Company verification/recovery validation failed:\n- ${errors.join("\n- ")}`); process.exitCode = 1; }
  else console.log("Company verification/recovery validation passed: exact evidence, independent approval, narrow recovery and containment effects are coherent.");
}
