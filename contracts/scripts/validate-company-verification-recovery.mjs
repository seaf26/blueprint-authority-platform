import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { deriveCommand as deriveOrdinaryInvitationCommand } from "./validate-access-delegation.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturePath = join(root, "fixtures", "company-verification-recovery.fixture.json");
const schemaId = "https://blueprint-authority.local/contracts/company-verification-recovery/v1";
const fixtureSchemaId = "https://blueprint-authority.local/contracts/company-verification-recovery-fixture/v1";
const redocly = join(root, "node_modules", "@redocly", "cli", "bin", "cli.js");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const byId = (items, id) => items.find((item) => item.id === id);
const account = (fixture, id) => byId(fixture.accounts, id);
const company = (fixture, id) => byId(fixture.companies, id);
const caseById = (fixture, id) => byId(fixture.cases, id);
const destination = (fixture, ref) => fixture.destinations.find((item) => item.ref === ref);
const activeHolds = (fixture, accountId) => fixture.holds.filter((item) => item.accountId === accountId && item.status === "active").map((item) => item.id).sort();
const noEffects = (status, decision) => ({ status, ...(decision ? { decision } : {}), effects: { capabilities: [], audit: false, outbox: false } });
const fingerprint = (command) => createHash("sha256").update(JSON.stringify({ type: command.type, caseId: command.caseId, actorAccountId: command.actorAccountId })).digest("hex");
const purpose = (caseFact) => caseFact.type === "first-admin" ? "bootstrap" : caseFact.type === "containment" ? "containment" : "recovery";
const actionFor = (type) => ({ "first-admin": "first-admin-activate", "same-person-recovery": "same-person-recover", "replacement-recovery": "replacement-activate", "hold-restore": "hold-restore" })[type];
const outcomeFor = (type) => ({ "first-admin": "company-access-activated", "same-person-recovery": "same-person-recovered", "replacement-recovery": "replacement-activated", containment: "containment-committed", "hold-restore": "hold-released" })[type];
const reasonFor = (type) => ({ "first-admin": "first-admin-request", "same-person-recovery": "channel-loss", "replacement-recovery": "administrator-replacement", containment: "suspected-compromise", "hold-restore": "remediation-complete" })[type];
const neededClaims = (type) => ({ "first-admin": ["company", "person", "mandate"], "same-person-recovery": ["person"], "replacement-recovery": ["company", "person", "mandate"], "hold-restore": ["person", "remediation"], containment: ["compromise"] })[type] ?? [];
const evidenceFingerprint = (caseFact) => createHash("sha256").update(JSON.stringify(caseFact.evidence.map((item) => ({
  id: item.id, claim: item.claim, companyId: item.companyId, subjectAccountId: item.subjectAccountId,
  companyIdentityKey: item.companyIdentityKey,
  source: item.source, objectVersion: item.objectVersion, checksum: item.checksum, revision: item.revision,
  status: item.status, independentlyCorroborated: item.independentlyCorroborated, mandate: item.mandate,
})).sort((a, b) => a.id.localeCompare(b.id)))).digest("hex");
const caseFingerprint = (caseFact) => createHash("sha256").update(JSON.stringify({
  id: caseFact.id, type: caseFact.type, companyId: caseFact.companyId,
  requesterAccountId: caseFact.requesterAccountId, recipientAccountId: caseFact.recipientAccountId,
  destinationRef: caseFact.destinationRef, requestedCapabilities: caseFact.requestedCapabilities,
  reason: caseFact.reason, replacedAccountId: caseFact.replacedAccountId, holdId: caseFact.holdId,
  revision: caseFact.revision, evidenceRevision: caseFact.evidenceRevision,
})).digest("hex");
const destinationFingerprint = (item) => item && createHash("sha256").update(JSON.stringify({
  ref: item.ref, companyId: item.companyId, accountId: item.accountId, revision: item.revision,
  verified: item.verified, independentlyVerified: item.independentlyVerified,
  source: item.source, objectVersion: item.objectVersion, status: item.status,
})).digest("hex");

function validator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const file of readdirSync(join(root, "schemas")).filter((name) => name.endsWith(".json")).sort()) ajv.addSchema(readJson(join(root, "schemas", file)));
  return ajv;
}

function authorityAllows(fixture, actorId, companyId, casePurpose, permission) {
  return canUseAccount(fixture, actorId) && fixture.platformAuthorities.some((item) =>
    item.accountId === actorId && item.companyId === companyId && item.purpose === casePurpose &&
    item.permissions.includes(permission) && item.status === "active" &&
    Date.parse(item.effectiveFrom) <= Date.parse(fixture.clock.now) && Date.parse(fixture.clock.now) < Date.parse(item.until));
}

function reviewAuthorityWasValid(fixture, caseFact) {
  const review = caseFact.review;
  const source = fixture.platformAuthorities.find((item) => item.id === review?.authorityId);
  const checkedAt = Date.parse(review?.verifiedAt);
  return !!source && source.accountId === review.verifierAccountId && source.companyId === caseFact.companyId &&
    source.purpose === purpose(caseFact) && source.permissions.includes("case-verify") &&
    source.sourceVersion === review.authoritySourceVersion && Number.isFinite(checkedAt) &&
    checkedAt <= Date.parse(fixture.clock.now) && Date.parse(source.effectiveFrom) <= checkedAt &&
    checkedAt < Date.parse(source.until) && (source.status === "active" || !!source.revokedAt) &&
    (!source.revokedAt || checkedAt < Date.parse(source.revokedAt));
}

function independentHumans(fixture, caseFact, requireApprover = true) {
  const requester = account(fixture, caseFact.requesterAccountId)?.humanId;
  const beneficiary = account(fixture, caseFact.recipientAccountId)?.humanId;
  const verifier = account(fixture, caseFact.review?.verifierAccountId)?.humanId;
  const approver = account(fixture, caseFact.approval?.approverAccountId)?.humanId;
  if (![requester, beneficiary, verifier].every(Boolean) || (requireApprover && !approver)) return false;
  return verifier !== requester && verifier !== beneficiary &&
    (!requireApprover || (approver !== requester && approver !== beneficiary && approver !== verifier));
}

function evidenceReady(fixture, caseFact) {
  if (caseFact.evidence.some((item) => item.status === "disputed")) return false;
  return neededClaims(caseFact.type).every((claim) => {
    const matches = caseFact.evidence.filter((item) => item.claim === claim);
    if (matches.length !== 1) return false;
    const item = matches[0];
    if (item.claim !== claim || item.companyId !== caseFact.companyId || item.revision !== caseFact.evidenceRevision ||
      !item.source || !item.objectVersion || !item.checksum || item.status !== "verified" || !item.independentlyCorroborated) return false;
    if (claim === "company" && item.companyIdentityKey !== company(fixture, caseFact.companyId)?.legalIdentityKey) return false;
    if (["person", "compromise", "remediation"].includes(claim) && item.subjectAccountId !== caseFact.recipientAccountId) return false;
    if (claim === "mandate" && (item.mandate?.recipientAccountId !== caseFact.recipientAccountId ||
      item.mandate.action !== actionFor(caseFact.type) || !isDeepStrictEqual(item.mandate.capabilities, caseFact.requestedCapabilities) ||
      !item.mandate.nominatorRef || !item.mandate.authorityChainSource || !item.mandate.authorityChainVersion ||
      item.mandate.authorityChainVerified !== true)) return false;
    return true;
  });
}

function currentDestination(fixture, caseFact) {
  const item = destination(fixture, caseFact.destinationRef);
  return item && item.companyId === caseFact.companyId && item.accountId === caseFact.recipientAccountId &&
    item.verified === true && item.independentlyVerified === true && item.status === "active" ? item : null;
}

function snapshot(fixture, caseFact) {
  const sourceCompany = company(fixture, caseFact.companyId);
  const target = account(fixture, caseFact.recipientAccountId);
  if (!sourceCompany || !target) return null;
  return {
    companyRevision: sourceCompany.revision,
    companyIdentityKey: sourceCompany.legalIdentityKey,
    companyRecordOrigin: sourceCompany.recordOrigin,
    recipientRevision: target.revision,
    recipientHumanId: target.humanId,
    activeAdminAccountIds: [...sourceCompany.adminAccountIds].sort(),
    recipientCompanyIds: [...target.companyIds].sort(),
    activeHoldIds: activeHolds(fixture, target.id),
  };
}

function reviewerReady(fixture, caseFact) {
  const review = caseFact.review;
  return !!review && review.recommendation === "verified" && review.caseRevision === caseFact.revision &&
    review.caseFingerprint === caseFingerprint(caseFact) &&
    review.destinationFingerprint === destinationFingerprint(currentDestination(fixture, caseFact)) &&
    review.evidenceRevision === caseFact.evidenceRevision && review.evidenceFingerprint === evidenceFingerprint(caseFact) && evidenceReady(fixture, caseFact) &&
    reviewAuthorityWasValid(fixture, caseFact) && independentHumans(fixture, caseFact, false);
}

function approverReady(fixture, caseFact) {
  const approval = caseFact.approval;
  const checkedDestination = currentDestination(fixture, caseFact);
  return reviewerReady(fixture, caseFact) && independentHumans(fixture, caseFact) && !!approval && !!checkedDestination &&
    authorityAllows(fixture, approval.approverAccountId, caseFact.companyId, purpose(caseFact), "case-approve") &&
    Date.parse(fixture.clock.now) < Date.parse(approval.expiresAt) &&
    approval.caseId === caseFact.id && approval.companyId === caseFact.companyId &&
    approval.recipientAccountId === caseFact.recipientAccountId && approval.action === actionFor(caseFact.type) &&
    isDeepStrictEqual(approval.capabilities, caseFact.requestedCapabilities) &&
    approval.destinationRef === checkedDestination.ref && approval.destinationRevision === checkedDestination.revision &&
    approval.destinationFingerprint === destinationFingerprint(checkedDestination) &&
    approval.caseRevision === caseFact.revision && approval.evidenceRevision === caseFact.evidenceRevision &&
    approval.caseFingerprint === caseFingerprint(caseFact) &&
    approval.evidenceFingerprint === evidenceFingerprint(caseFact) &&
    approval.verifierAccountId === caseFact.review.verifierAccountId &&
    isDeepStrictEqual(approval.preconditions, snapshot(fixture, caseFact));
}

// These are source-derived transition decisions, not state updates. The HTTP
// reviewer and approver operations cannot assert their own authority in a body.
export function deriveReview(fixture, { caseId, actorAccountId }) {
  const caseFact = caseById(fixture, caseId);
  if (!caseFact || caseFact.type === "containment" || !["requested", "reviewing", "needs-evidence", "approved"].includes(caseFact.status) ||
    caseFact.review?.verifierAccountId !== actorAccountId) return noEffects(403);
  if (!authorityAllows(fixture, actorAccountId, caseFact.companyId, purpose(caseFact), "case-verify") || !independentHumans(fixture, caseFact, false)) return noEffects(403);
  return evidenceReady(fixture, caseFact) && caseFact.review.caseRevision === caseFact.revision &&
    caseFact.review.caseFingerprint === caseFingerprint(caseFact) &&
    caseFact.review.destinationFingerprint === destinationFingerprint(currentDestination(fixture, caseFact)) &&
    caseFact.review.evidenceRevision === caseFact.evidenceRevision && caseFact.review.evidenceFingerprint === evidenceFingerprint(caseFact) ?
    { status: 200, decision: "reviewed", effects: { capabilities: [], audit: false, outbox: false } } : noEffects(422, "needs-evidence");
}

export function deriveApproval(fixture, { caseId, actorAccountId }) {
  const caseFact = caseById(fixture, caseId);
  if (!caseFact || caseFact.type === "containment" || !["reviewing", "approved"].includes(caseFact.status) ||
    caseFact.approval?.approverAccountId !== actorAccountId) return noEffects(403);
  if (!authorityAllows(fixture, actorAccountId, caseFact.companyId, purpose(caseFact), "case-approve") || !reviewerReady(fixture, caseFact)) return noEffects(403);
  return approverReady(fixture, caseFact) ?
    { status: 200, decision: "approved", effects: { capabilities: [], audit: false, outbox: false } } : noEffects(409, "renew-review");
}

export function deriveDisclosure(fixture, { caseId, actorAccountId, kind = "case" }) {
  const caseFact = caseById(fixture, caseId);
  const permission = kind === "evidence" ? "case-evidence-read" : "case-disclose";
  return caseFact && authorityAllows(fixture, actorAccountId, caseFact.companyId, purpose(caseFact), permission) ?
    { status: 200, caseId, kind } : { status: 403 };
}

export function deriveOutcomeRead(fixture, { caseId, actorAccountId }) {
  const receipt = fixture.committedReceipts.find((item) => item.caseId === caseId);
  const caseFact = caseById(fixture, caseId);
  const companyId = receipt?.companyId ?? caseFact?.companyId;
  const casePurpose = receipt?.purpose ?? (caseFact && purpose(caseFact));
  if (!companyId || !authorityAllows(fixture, actorAccountId, companyId, casePurpose, "case-disclose")) return { status: 403 };
  return receipt ? { status: 200, body: structuredClone(receipt.outcome.body) } : { status: 404 };
}

function recipientAccepted(fixture, caseFact) {
  const exact = fixture.acceptances.filter((item) => item.caseId === caseFact.id && item.accountId === caseFact.recipientAccountId &&
    item.destinationRef === caseFact.destinationRef && item.caseRevision === caseFact.revision);
  return exact.length === 1 && exact[0].status === "accepted";
}

function replay(fixture, command) {
  const receipt = fixture.committedReceipts.find((item) => item.idempotencyKey === command.idempotencyKey);
  if (!receipt) return null;
  if (!authorityAllows(fixture, command.actorAccountId, receipt.companyId, receipt.purpose, "case-disclose")) return noEffects(403);
  if (receipt.fingerprint !== fingerprint(command)) return noEffects(409);
  return { status: 200, replay: "stored-outcome", body: structuredClone(receipt.outcome.body), effects: { capabilities: [], audit: false, outbox: false } };
}

export function canUseAccount(fixture, accountId) {
  const target = account(fixture, accountId);
  return !!target && target.status === "active" && target.restrictions.length === 0 && activeHolds(fixture, accountId).length === 0;
}

export function deriveCommand(fixture, command) {
  const prior = replay(fixture, command);
  if (prior) return prior;
  if (fixture.committedReceipts.some((item) => item.caseId === command.caseId)) return noEffects(409);
  const caseFact = caseById(fixture, command.caseId);
  if (!caseFact || !command.idempotencyKey) return noEffects(403);
  if (caseFact.reason !== reasonFor(caseFact.type)) return noEffects(422);
  const target = account(fixture, caseFact.recipientAccountId);
  const sourceCompany = company(fixture, caseFact.companyId);
  if (!target || !sourceCompany) return noEffects(403);
  if (command.type === "contain") {
    if (caseFact.type !== "containment" || caseFact.status !== "triaged" ||
      !authorityAllows(fixture, command.actorAccountId, caseFact.companyId, "containment", "containment-execute") ||
      !target.companyIds.includes(caseFact.companyId)) return noEffects(403);
    if (!evidenceReady(fixture, caseFact) || !caseFact.reviewDueAt) return noEffects(422, "triage-without-hold");
    if (fixture.holds.some((item) => item.caseId === caseFact.id)) return noEffects(409);
    return { status: 201, body: { caseId: caseFact.id, outcome: outcomeFor(caseFact.type), sourceVersion: caseFact.revision + 1 }, effects: { capabilities: [], audit: true, outbox: true } };
  }
  if ((caseFact.type === "hold-restore" ? command.type !== "release" : command.type !== "apply") ||
    caseFact.status !== "approved" || !authorityAllows(fixture, command.actorAccountId, caseFact.companyId, purpose(caseFact), "case-execute") ||
    !approverReady(fixture, caseFact) || !recipientAccepted(fixture, caseFact) || sourceCompany.status !== "verified" || target.status !== "active") return noEffects(403);
  if (fixture.companies.filter((item) => item.legalIdentityKey === sourceCompany.legalIdentityKey).length !== 1) return noEffects(409);
  if (["first-admin", "replacement-recovery"].includes(caseFact.type) && !canUseAccount(fixture, target.id)) return noEffects(403);
  if (caseFact.type === "first-admin" && (sourceCompany.adminAccountIds.length !== 0 || target.companyIds.some((id) => id !== sourceCompany.id) ||
    !isDeepStrictEqual(caseFact.requestedCapabilities, ["invite-company-user"]))) return noEffects(403);
  if (caseFact.type === "same-person-recovery" && (target.companyIds.length !== 1 || target.companyIds[0] !== sourceCompany.id || caseFact.requestedCapabilities.length !== 0)) return noEffects(403);
  if (caseFact.type === "replacement-recovery") {
    const former = account(fixture, caseFact.replacedAccountId);
    if (target.companyIds.length !== 0 || !former?.companyIds.includes(sourceCompany.id) || former.id === target.id || former.humanId === target.humanId ||
      !sourceCompany.adminAccountIds.includes(former.id) || !isDeepStrictEqual(caseFact.requestedCapabilities, ["invite-company-user"])) return noEffects(403);
  }
  if (caseFact.type === "hold-restore") {
    const hold = byId(fixture.holds, caseFact.holdId);
    if (!hold || hold.status !== "active" || hold.companyId !== sourceCompany.id || hold.accountId !== target.id ||
      !evidenceReady(fixture, caseFact) || caseFact.requestedCapabilities.length !== 0) return noEffects(403);
  }
  return { status: 201, body: { caseId: caseFact.id, outcome: outcomeFor(caseFact.type), sourceVersion: caseFact.revision + 1 }, effects: {
    capabilities: caseFact.type === "same-person-recovery" || caseFact.type === "hold-restore" ? [] : [...caseFact.requestedCapabilities],
    ...(caseFact.type === "first-admin" ? { companyOperation: sourceCompany.recordOrigin === "new-verified-candidate" ? "created" : "matched" } : {}),
    audit: true, outbox: true } };
}

function effectState(fixture, target) {
  return { companyIds: [...target.companyIds], capabilities: [...target.capabilities], activeHoldIds: activeHolds(fixture, target.id), ...(target.recoveryDestinationRef ? { destinationRef: target.recoveryDestinationRef } : {}) };
}

export function deriveCommittedEffect(fixture, command) {
  const result = deriveCommand(fixture, command);
  if (result.status !== 201) return null;
  const caseFact = caseById(fixture, command.caseId);
  const target = account(fixture, caseFact.recipientAccountId);
  const afterFixture = structuredClone(fixture);
  const nextCase = caseById(afterFixture, caseFact.id);
  const nextTarget = account(afterFixture, target.id);
  const nextCompany = company(afterFixture, caseFact.companyId);
  if (caseFact.type === "first-admin" || caseFact.type === "replacement-recovery") {
    if (!nextTarget.companyIds.includes(caseFact.companyId)) nextTarget.companyIds.push(caseFact.companyId);
    nextTarget.capabilities.push(...caseFact.requestedCapabilities.filter((value) => !nextTarget.capabilities.includes(value)));
    nextCompany.adminAccountIds.push(nextTarget.id);
    if (caseFact.type === "first-admin") nextCompany.recordOrigin = "verified-existing";
  } else if (caseFact.type === "same-person-recovery") {
    nextTarget.recoveryDestinationRef = caseFact.destinationRef;
  } else if (caseFact.type === "containment") {
    afterFixture.holds.push({ id: `hold:${caseFact.id}`, caseId: caseFact.id, companyId: caseFact.companyId, accountId: target.id,
      status: "active", reason: caseFact.reason, evidenceRevision: caseFact.evidenceRevision,
      affectedPaths: ["nextjs-session", "api-refresh", "reset-recovery"], pendingActivationReview: true,
      reviewDueAt: caseFact.reviewDueAt });
  } else if (caseFact.type === "hold-restore") {
    byId(afterFixture.holds, caseFact.holdId).status = "released";
  }
  nextCase.status = "executed";
  nextCase.revision += 1;
  nextTarget.revision += 1;
  if (["first-admin", "replacement-recovery"].includes(caseFact.type)) nextCompany.revision += 1;
  const before = effectState(fixture, target);
  const after = effectState(afterFixture, nextTarget);
  if (caseFact.type === "containment") { after.invalidationPaths = ["nextjs-session", "api-refresh", "reset-recovery"]; after.pendingActivationReview = true; }
  const sourceVersion = nextCase.revision;
  const audit = { commandId: command.id, caseId: caseFact.id, companyId: caseFact.companyId, actorAccountId: command.actorAccountId,
    targetAccountId: target.id, action: caseFact.type === "containment" ? "hold-contain" : actionFor(caseFact.type), reason: caseFact.reason,
    before, after, companyBeforeOrigin: company(fixture, caseFact.companyId).recordOrigin,
    companyAfterOrigin: nextCompany.recordOrigin, caseRevision: caseFact.revision, evidenceRevision: caseFact.evidenceRevision,
    sourceVersion, occurredAt: fixture.clock.now };
  const eventType = caseFact.type === "containment" ? "identity.security.hold.committed" : caseFact.type === "hold-restore" ? "identity.security.hold.released" : "identity.company-access.committed";
  const outbox = { eventId: `event:${command.id}`, commandId: command.id, type: eventType, version: 1,
    occurredAt: fixture.clock.now, companyId: caseFact.companyId, caseId: caseFact.id, sourceVersion };
  if (caseFact.type === "first-admin") outbox.companyOperation = result.effects.companyOperation;
  const receipt = { idempotencyKey: command.idempotencyKey, fingerprint: fingerprint(command), commandId: command.id,
    caseId: caseFact.id, companyId: caseFact.companyId, purpose: purpose(caseFact), outcome: { status: 201, body: result.body } };
  return { audit, outbox, receipt, afterFixture, expected: { caseRevision: caseFact.revision, snapshot: snapshot(fixture, caseFact) } };
}

// A pure synthetic CAS simulation. Runtime locking, SQL atomicity and worker
// delivery are separate gates; a failed commit returns the original facts.
export function commitDerivedEffect(fixture, effect) {
  const currentCase = caseById(fixture, effect?.receipt?.caseId);
  const command = fixture.commands.find((item) => item.id === effect?.receipt?.commandId);
  const fresh = command && deriveCommittedEffect(fixture, command);
  if (!effect?.expected || !currentCase || currentCase.revision !== effect.expected.caseRevision ||
    !isDeepStrictEqual(snapshot(fixture, currentCase), effect.expected.snapshot) ||
    !fresh || !isDeepStrictEqual(fresh.audit, effect.audit) || !isDeepStrictEqual(fresh.outbox, effect.outbox) ||
    !isDeepStrictEqual(fresh.receipt, effect.receipt) || !isDeepStrictEqual(fresh.afterFixture, effect.afterFixture) ||
    fixture.committedReceipts.some((item) => item.caseId === currentCase.id || item.idempotencyKey === effect.receipt.idempotencyKey)) return { committed: false, fixture };
  const next = effect.afterFixture;
  next.committedReceipts.push(effect.receipt);
  next.committedAudits = [...(fixture.committedAudits ?? []), effect.audit];
  next.outboxEvents = [...(fixture.outboxEvents ?? []), effect.outbox];
  return { committed: true, fixture: next };
}

// The approved effect is applied before projecting its actual membership and
// capabilities into the accepted ordinary-invitation predicate.
export function applyApprovedInvitationProof(caseId = "case-owner-new", recoveryFixture = readJson(fixturePath)) {
  const command = recoveryFixture.commands.find((item) => item.caseId === caseId);
  const effect = command && deriveCommittedEffect(recoveryFixture, command);
  const applied = effect && commitDerivedEffect(recoveryFixture, effect);
  if (!applied?.committed) return { activation: "denied", ordinaryInvitation: 403, unrelatedAuthority: false, unrelatedUnchanged: false };
  const caseFact = caseById(applied.fixture, caseId);
  const target = account(applied.fixture, caseFact.recipientAccountId);
  const oldTarget = account(recoveryFixture, target.id);
  const unrelatedUnchanged = isDeepStrictEqual(target.grants, oldTarget.grants) && isDeepStrictEqual(target.restrictions, oldTarget.restrictions) &&
    isDeepStrictEqual(target.historyRefs, oldTarget.historyRefs) && isDeepStrictEqual(recoveryFixture.accounts.filter((item) => item.id !== target.id), applied.fixture.accounts.filter((item) => item.id !== target.id));
  const ordinary = structuredClone(readJson(join(root, "fixtures", "access-delegation.fixture.json")));
  ordinary.accounts.push({ id: "account-proof", status: "active", recipientRef: "proof-recipient" });
  if (target.companyIds.includes(caseFact.companyId)) ordinary.memberships.push({ companyId: "company-owner", accountId: "account-proof", status: "active" });
  ordinary.accountCapabilities = ordinary.accountCapabilities.filter((item) => item.accountId !== "account-inviter");
  for (const capability of target.capabilities) ordinary.accountCapabilities.push({ accountId: "account-proof", companyId: "company-owner", capability, status: "active" });
  ordinary.invitations.find((item) => item.id === "invite-draft").inviterAccountId = "account-proof";
  const ordinaryInvitation = canUseAccount(applied.fixture, target.id) ? deriveOrdinaryInvitationCommand(ordinary, {
    id: `PROOF:${caseId}`, type: "invite-create", actorAccountId: "account-proof", companyId: "company-owner", invitationId: "invite-draft",
  }).status : 403;
  return { activation: "committed", ordinaryInvitation,
    unrelatedAuthority: target.capabilities.some((item) => item !== "invite-company-user"), unrelatedUnchanged };
}

export const applyApprovedBootstrapInvitationProof = (fixture = readJson(fixturePath)) => applyApprovedInvitationProof("case-owner-new", fixture);

let openApiDocument;
function bundledOpenApi() {
  if (openApiDocument) return openApiDocument;
  const directory = mkdtempSync(join(tmpdir(), "blueprint-company-case-openapi-"));
  const output = join(directory, "company-case.json");
  try {
    execFileSync(process.execPath, [redocly, "bundle", "openapi/company-verification-recovery.yaml", "--dereferenced", "--output", output, "--ext", "json"], { cwd: root, stdio: "pipe" });
    openApiDocument = readJson(output);
    return openApiDocument;
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

function checkOpenApiCases(fixture) {
  const errors = [];
  let document;
  try { document = bundledOpenApi(); } catch (error) { return [`openapi: cannot bundle company-case document: ${error.message}`]; }
  const operations = new Map();
  for (const [path, item] of Object.entries(document.paths ?? {})) for (const method of ["get", "post"]) {
    const operation = item[method];
    if (operation?.operationId) operations.set(operation.operationId, { path, method, operation });
  }
  const required = ["reportCompanyAccountCompromise", "requestCompanyVerificationCase", "getCompanyVerificationCase", "submitCompanyCaseEvidence",
    "getCompanyCaseEvidenceReferences", "acceptNamedCompanyCaseRecipient", "reviewCompanyVerificationCase",
    "decideCompanyVerificationCase", "applyApprovedCompanyVerificationCase", "containCompromisedCompanyAccount",
    "releaseApprovedCompanySecurityHold", "getCompanyVerificationCaseOutcome", "closeCompanyVerificationCase"];
  for (const id of required) if (!operations.has(id)) errors.push(`openapi: missing ${id}`);
  if (operations.size !== required.length) errors.push(`openapi: expected ${required.length} company-case operations, found ${operations.size}`);
  const apiAjv = new Ajv2020({ allErrors: true, strict: false }); addFormats(apiAjv);
  const checkBody = (operationId, status, body) => {
    const operation = operations.get(operationId)?.operation;
    const schema = operation?.responses?.[String(status)]?.content?.["application/json"]?.schema;
    if (!schema || !apiAjv.compile(schema)(body)) errors.push(`openapi/${operationId}: source-derived ${status} response violates schema`);
  };
  const checkExample = (operationId, name, expected) => {
    const operation = operations.get(operationId)?.operation;
    const media = operation?.requestBody?.content?.["application/json"];
    const actual = media?.examples?.[name]?.value;
    if (!actual || !isDeepStrictEqual(actual, expected) || !apiAjv.compile(media.schema)(actual)) errors.push(`openapi/${operationId}/${name}: request example differs from source facts or schema`);
  };
  for (const { operation } of operations.values()) {
    if (!isDeepStrictEqual(operation.security, [{ BearerAuth: [] }])) errors.push(`openapi/${operation.operationId}: missing exact bearer boundary`);
    const media = operation.requestBody?.content?.["application/json"];
    for (const [name, example] of Object.entries(media?.examples ?? {})) if (!apiAjv.compile(media.schema)(example.value)) errors.push(`openapi/${operation.operationId}/${name}: invalid request shape`);
  }
  const owner = caseById(fixture, "case-owner-new");
  const same = caseById(fixture, "case-same-person");
  const contain = caseById(fixture, "case-containment");
  const restore = caseById(fixture, "case-hold-restore");
  if (![owner, same, contain, restore].every(Boolean)) return [...errors, "openapi: missing linked source case"];
  const caseRequest = (item) => ({ case_type: item.type, company_reference: item.companyId, recipient_reference: item.recipientAccountId,
    destination_reference: item.destinationRef, requested_capabilities: item.requestedCapabilities,
    ...(item.holdId ? { hold_reference: item.holdId } : {}), reason: item.reason });
  const caseBody = (item, status = item.status, revision = item.revision) => ({ data: { case_id: item.id, status, case_revision: revision } });
  const command = (item) => fixture.commands.find((source) => source.caseId === item.id);
  checkExample("requestCompanyVerificationCase", "owner_first_admin", caseRequest(owner));
  checkExample("requestCompanyVerificationCase", "same_person", caseRequest(same));
  checkExample("requestCompanyVerificationCase", "restore_hold", caseRequest(restore));
  checkExample("reportCompanyAccountCompromise", "targeted_report", { company_reference: contain.companyId,
    target_reference: contain.recipientAccountId, reason: contain.reason });
  checkExample("submitCompanyCaseEvidence", "protected_handle", { evidence_submission_ref: owner.evidence[0].id, expected_case_revision: owner.revision });
  checkExample("acceptNamedCompanyCaseRecipient", "exact_recipient", { expected_case_revision: owner.revision });
  checkExample("reviewCompanyVerificationCase", "verified", { recommendation: owner.review.recommendation, expected_case_revision: owner.revision, reason: "claims-verified" });
  checkExample("decideCompanyVerificationCase", "approve", { decision: "approve", expected_case_revision: owner.revision, reason: "approve-exact-case" });
  for (const [operation, name, item] of [["applyApprovedCompanyVerificationCase", "owner_first_admin", owner],
    ["containCompromisedCompanyAccount", "targeted", contain], ["releaseApprovedCompanySecurityHold", "exact_hold", restore]])
    checkExample(operation, name, { idempotency_key: command(item)?.idempotencyKey });
  checkExample("closeCompanyVerificationCase", "close_review", { expected_case_revision: owner.revision + 1 });
  checkBody("requestCompanyVerificationCase", 202, caseBody(owner, "requested", 1));
  checkBody("reportCompanyAccountCompromise", 202, caseBody(contain, "requested", 1));
  checkBody("submitCompanyCaseEvidence", 202, caseBody(owner, "reviewing"));
  if (deriveDisclosure(fixture, { caseId: owner.id, actorAccountId: "approver" }).status !== 200) errors.push("openapi: case read lacks current disclosure authority");
  checkBody("getCompanyVerificationCase", 200, caseBody(owner));
  if (deriveDisclosure(fixture, { caseId: owner.id, actorAccountId: "verifier", kind: "evidence" }).status !== 200) errors.push("openapi: evidence read lacks current case-scoped authority");
  checkBody("getCompanyCaseEvidenceReferences", 200, { data: { case_id: owner.id, evidence_revision: owner.evidenceRevision,
    references: owner.evidence.map((item) => ({ evidence_ref: item.id, claim: item.claim, result: item.status })) } });
  if (!recipientAccepted(fixture, owner)) errors.push("openapi: named recipient acceptance missing");
  checkBody("acceptNamedCompanyCaseRecipient", 200, caseBody(owner));
  if (deriveReview(fixture, { caseId: owner.id, actorAccountId: owner.review.verifierAccountId }).status !== 200) errors.push("openapi: reviewer stage invalid");
  checkBody("reviewCompanyVerificationCase", 200, caseBody(owner, "reviewing"));
  if (deriveApproval(fixture, { caseId: owner.id, actorAccountId: owner.approval.approverAccountId }).status !== 200) errors.push("openapi: independent decision invalid");
  checkBody("decideCompanyVerificationCase", 200, caseBody(owner));
  for (const [operation, item] of [["applyApprovedCompanyVerificationCase", owner], ["containCompromisedCompanyAccount", contain],
    ["releaseApprovedCompanySecurityHold", restore]]) {
    const result = deriveCommand(fixture, command(item));
    if (result.status !== 201) errors.push(`openapi/${operation}: source command denied`);
    else checkBody(operation, 201, { data: { case_id: result.body.caseId, outcome: result.body.outcome, source_version: result.body.sourceVersion } });
  }
  const committed = deriveCommittedEffect(fixture, command(owner));
  const applied = committed && commitDerivedEffect(fixture, committed);
  if (!applied?.committed || deriveOutcomeRead(applied.fixture, { caseId: owner.id, actorAccountId: "executor" }).status !== 200) errors.push("openapi: outcome read lacks applied effect or current disclosure authority");
  else {
    checkBody("getCompanyVerificationCaseOutcome", 200, { data: { case_id: committed.receipt.outcome.body.caseId,
      outcome: committed.receipt.outcome.body.outcome, source_version: committed.receipt.outcome.body.sourceVersion } });
    checkBody("closeCompanyVerificationCase", 200, caseBody(owner, "closed", owner.revision + 2));
  }
  const publicKeys = JSON.stringify(document.components?.schemas ?? {});
  for (const forbidden of ['"objectVersion"', '"checksum"', '"humanId"', '"approval"', '"authority"', '"password"', '"token"', '"projectId"'])
    if (publicKeys.includes(forbidden)) errors.push(`openapi: public schema exposes ${forbidden}`);
  return errors;
}

function semanticErrors(fixture, ajv) {
  const errors = [];
  const unique = (items, key) => new Set(items.map((item) => item[key])).size === items.length;
  for (const [name, items, key] of [["companies", fixture.companies, "id"], ["legal identities", fixture.companies, "legalIdentityKey"],
    ["accounts", fixture.accounts, "id"], ["destinations", fixture.destinations, "ref"], ["cases", fixture.cases, "id"],
    ["holds", fixture.holds, "id"], ["commands", fixture.commands, "id"], ["acceptances", fixture.acceptances, "ref"]])
    if (!unique(items, key)) errors.push(`${name}: duplicate ${key}`);
  for (const target of fixture.accounts) if (target.companyIds.length > 1 || target.companyIds.some((id) => !company(fixture, id))) errors.push(`accounts/${target.id}: one existing company membership maximum`);
  for (const sourceCompany of fixture.companies) for (const adminId of sourceCompany.adminAccountIds) if (!account(fixture, adminId)?.companyIds.includes(sourceCompany.id)) errors.push(`companies/${sourceCompany.id}: administrator membership mismatch`);
  for (const caseFact of fixture.cases) {
    if (!company(fixture, caseFact.companyId) || !account(fixture, caseFact.requesterAccountId) || !account(fixture, caseFact.recipientAccountId) || !destination(fixture, caseFact.destinationRef)) errors.push(`cases/${caseFact.id}: unknown source reference`);
    if (caseFact.evidence.some((item) => item.revision !== caseFact.evidenceRevision || item.companyId !== caseFact.companyId)) errors.push(`cases/${caseFact.id}: changed evidence version or company`);
    if (caseFact.type !== "containment" && caseFact.status === "approved" && !approverReady(fixture, caseFact)) errors.push(`cases/${caseFact.id}: stale evidence, review, independent approval, destination or current scoped authority`);
    if (caseFact.type === "containment" && caseFact.status === "triaged" && !evidenceReady(fixture, caseFact)) errors.push(`cases/${caseFact.id}: triage lacks target-specific corroboration`);
  }
  const audit = ajv.getSchema(`${schemaId}#/$defs/auditRecord`);
  const event = ajv.getSchema(`${schemaId}#/$defs/companyEvent`);
  for (const command of fixture.commands) {
    const result = deriveCommand(fixture, command);
    const effect = deriveCommittedEffect(fixture, command);
    if (result.status !== 201 || !effect || !audit(effect.audit) || !event(effect.outbox) || effect.audit.sourceVersion !== effect.outbox.sourceVersion)
      errors.push(`commands/${command.id}: expected source-derived committed effect with correlated audit/outbox`);
  }
  for (const [id, expected] of [["case-owner-new", 201], ["case-consultant-new", 201], ["case-contractor-new", 201], ["case-owner-reuse", 201],
    ["case-replacement", 201], ["case-same-person", 403], ["case-hold-restore", 403]]) {
    const proof = applyApprovedInvitationProof(id, fixture);
    if (proof.ordinaryInvitation !== expected || proof.unrelatedAuthority || !proof.unrelatedUnchanged) errors.push(`connectedProof/${id}: applied change did not preserve narrow authority and current hold/restriction`);
  }
  errors.push(...checkOpenApiCases(fixture));
  for (const required of ["Synthetic facts do not select production evidence sources, retention, staffing, token or session settings.",
    "This contract defines revocation obligations but does not claim live Next.js, API refresh, reset-link or JWT invalidation.",
    "Company-event Communications consumption and delivery remain separate work."]) if (!fixture.unresolvedDependencies.includes(required)) errors.push(`unresolvedDependencies: missing ${required}`);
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
  else console.log("Company verification/recovery validation passed: source-derived case, authority and effects are coherent.");
}
