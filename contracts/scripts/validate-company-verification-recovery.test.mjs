import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyApprovedInvitationProof,
  canUseAccount,
  commitDerivedEffect,
  deriveApproval,
  deriveCommand,
  deriveCommittedEffect,
  deriveDisclosure,
  deriveOutcomeRead,
  deriveReview,
  validateCompanyVerificationRecovery,
} from "./validate-company-verification-recovery.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/company-verification-recovery.fixture.json", import.meta.url), "utf8"));
const sourceCase = (data, id = "case-owner-new") => data.cases.find((item) => item.id === id);
const command = (data, id = "case-owner-new") => data.commands.find((item) => item.caseId === id);
const authority = (data, actor, company = "company-owner-new", purpose = "bootstrap") => data.platformAuthorities.find((item) =>
  item.accountId === actor && item.companyId === company && item.purpose === purpose);

test("four first-administrator cases cover Owner, Consultant, Contractor and verified existing-company reuse", () => {
  const data = fixture();
  for (const id of ["case-owner-new", "case-consultant-new", "case-contractor-new", "case-owner-reuse"]) {
    const result = deriveCommand(data, command(data, id));
    assert.equal(result.status, 201, id);
    assert.deepEqual(result.effects.capabilities, ["invite-company-user"], id);
    assert.equal(result.effects.companyOperation, id === "case-owner-reuse" ? "matched" : "created", id);
    const effect = deriveCommittedEffect(data, command(data, id));
    assert.equal(effect.audit.caseId, id);
    assert.equal(effect.audit.companyId, sourceCase(data, id).companyId);
    assert.equal(effect.audit.sourceVersion, effect.outbox.sourceVersion);
    assert.equal(effect.outbox.companyOperation, result.effects.companyOperation);
    assert.equal(effect.audit.companyAfterOrigin, "verified-existing");
    const committed = commitDerivedEffect(data, effect);
    assert.equal(committed.committed, true, id);
    assert.deepEqual(committed.fixture.companies.find((item) => item.id === sourceCase(data, id).companyId).adminAccountIds, [sourceCase(data, id).recipientAccountId]);
    assert.equal(committed.fixture.companies.find((item) => item.id === sourceCase(data, id).companyId).recordOrigin, "verified-existing");
    assert.deepEqual(applyApprovedInvitationProof(id, data), { activation: "committed", ordinaryInvitation: 201, unrelatedAuthority: false, unrelatedUnchanged: true });
  }
});

test("company, named person, mandate and destination are separate version-bound proof", () => {
  const mutate = [
    (data) => { sourceCase(data).evidence = sourceCase(data).evidence.filter((item) => item.claim !== "company"); },
    (data) => { sourceCase(data).evidence = sourceCase(data).evidence.filter((item) => item.claim !== "mandate"); },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "person").subjectAccountId = "requester"; },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "mandate").mandate.recipientAccountId = "requester"; },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "company").independentlyCorroborated = false; },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "mandate").status = "insufficient"; },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "mandate").mandate.authorityChainVerified = false; },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "company").companyIdentityKey = "unmatched-legal-identity"; },
    (data) => { sourceCase(data).evidence.push({ ...sourceCase(data).evidence.find((item) => item.claim === "mandate"), id: "conflicting-mandate", status: "disputed" }); },
    (data) => { sourceCase(data).evidence.push({ ...sourceCase(data).evidence.find((item) => item.claim === "person"), id: "duplicate-person-proof" }); },
    (data) => { sourceCase(data).evidence.find((item) => item.claim === "person").objectVersion = "changed-without-new-review"; },
    (data) => { sourceCase(data).evidenceRevision += 1; },
    (data) => { data.destinations.find((item) => item.ref === sourceCase(data).destinationRef).verified = false; },
    (data) => { data.destinations.find((item) => item.ref === sourceCase(data).destinationRef).revision += 1; },
    (data) => { data.destinations.find((item) => item.ref === sourceCase(data).destinationRef).objectVersion = "silently-changed-channel"; },
  ];
  for (const [index, change] of mutate.entries()) {
    const data = fixture(); change(data);
    assert.notEqual(deriveCommand(data, command(data)).status, 201, `proof mutation ${index}`);
    assert.equal(deriveCommittedEffect(data, command(data)), null, `proof mutation ${index}`);
  }
});

test("material case and current-state changes invalidate the exact approval", () => {
  const mutate = [
    (data) => { sourceCase(data).revision += 1; },
    (data) => { sourceCase(data).recipientAccountId = "beneficiary-reuse"; },
    (data) => { sourceCase(data).destinationRef = "destination:case-owner-reuse"; },
    (data) => { sourceCase(data).requestedCapabilities = []; },
    (data) => { sourceCase(data).companyId = "company-owner-reuse"; },
    (data) => { sourceCase(data).requesterAccountId = "beneficiary-owner"; },
    (data) => { sourceCase(data).reason = "changed mandate purpose"; },
    (data) => { data.companies.find((item) => item.id === "company-owner-new").adminAccountIds.push("beneficiary-owner"); },
    (data) => { data.companies.find((item) => item.id === "company-owner-new").status = "conflict"; },
    (data) => { data.companies.find((item) => item.id === "company-owner-new").legalIdentityKey = "different-company-identity"; },
    (data) => { data.companies.find((item) => item.id === "company-owner-new").recordOrigin = "verified-existing"; },
    (data) => { data.accounts.find((item) => item.id === "beneficiary-owner").companyIds = ["company-existing"]; },
    (data) => { data.accounts.find((item) => item.id === "beneficiary-owner").humanId = "different-human"; },
    (data) => { data.accounts.find((item) => item.id === "beneficiary-owner").restrictions.push("separate-security-suspension"); },
    (data) => { data.acceptances = []; },
    (data) => { data.acceptances.push({ ...data.acceptances.find((item) => item.caseId === "case-owner-new"), ref: "conflicting-acceptance", status: "revoked" }); },
  ];
  for (const [index, change] of mutate.entries()) {
    const data = fixture(); change(data);
    assert.notEqual(deriveCommand(data, command(data)).status, 201, `state mutation ${index}`);
  }
  const duplicate = fixture();
  duplicate.companies.push({ ...duplicate.companies[0], id: "duplicate-company" });
  assert.equal(deriveCommand(duplicate, command(duplicate)).status, 409);
});

test("human independence is sourced from trusted relationships, not account IDs", () => {
  for (const [actor, human] of [["verifier", "human:beneficiary-owner"], ["approver", "human:verifier"], ["approver", "human:requester"]]) {
    const data = fixture();
    data.accounts.find((item) => item.id === actor).humanId = human;
    assert.equal(deriveCommand(data, command(data)).status, 403, `${actor}/${human}`);
  }
  const noThirdHuman = fixture();
  noThirdHuman.accounts.find((item) => item.id === "executor").humanId = "human:approver";
  assert.equal(deriveCommand(noThirdHuman, command(noThirdHuman)).status, 201);
});

test("review proves historical verifier authority; decision and first execution recheck current approver and executor", () => {
  const data = fixture();
  assert.equal(deriveReview(data, { caseId: "case-owner-new", actorAccountId: "verifier" }).status, 200);
  assert.equal(deriveApproval(data, { caseId: "case-owner-new", actorAccountId: "approver" }).status, 200);
  const formerVerifier = fixture();
  Object.assign(authority(formerVerifier, "verifier"), { status: "revoked", revokedAt: "2026-10-23T09:00:00Z" });
  assert.equal(deriveReview(formerVerifier, { caseId: "case-owner-new", actorAccountId: "verifier" }).status, 403);
  assert.equal(deriveCommand(formerVerifier, command(formerVerifier)).status, 201);
  const revokedBeforeReview = fixture();
  Object.assign(authority(revokedBeforeReview, "verifier"), { status: "revoked", revokedAt: "2026-10-22T09:00:00Z" });
  assert.equal(deriveCommand(revokedBeforeReview, command(revokedBeforeReview)).status, 403);
  for (const actor of ["approver", "executor"]) {
    const revoked = fixture(); authority(revoked, actor).status = "revoked";
    assert.equal(deriveCommand(revoked, command(revoked)).status, 403, actor);
    const expired = fixture(); authority(expired, actor).until = "2026-10-23T09:00:00Z";
    assert.equal(deriveCommand(expired, command(expired)).status, 403, `${actor} expired`);
  }
  const wrongPurpose = fixture(); authority(wrongPurpose, "executor").purpose = "recovery";
  assert.equal(deriveCommand(wrongPurpose, command(wrongPurpose)).status, 403);
  const wrongCompany = fixture(); authority(wrongCompany, "executor").companyId = "company-existing";
  assert.equal(deriveCommand(wrongCompany, command(wrongCompany)).status, 403);
  const ordinaryOperator = fixture(); command(ordinaryOperator).actorAccountId = "requester";
  assert.equal(deriveCommand(ordinaryOperator, command(ordinaryOperator)).status, 403);
});

test("review, needs-evidence, rejection, approval and closed-case guards are explicit", () => {
  const data = fixture();
  sourceCase(data).status = "reviewing";
  assert.equal(deriveReview(data, { caseId: "case-owner-new", actorAccountId: "verifier" }).status, 200);
  assert.equal(deriveApproval(data, { caseId: "case-owner-new", actorAccountId: "approver" }).status, 200);
  sourceCase(data).evidence.find((item) => item.claim === "mandate").status = "insufficient";
  assert.equal(deriveReview(data, { caseId: "case-owner-new", actorAccountId: "verifier" }).status, 422);
  assert.equal(deriveApproval(data, { caseId: "case-owner-new", actorAccountId: "approver" }).status, 403);
  const rejected = fixture(); sourceCase(rejected).status = "rejected";
  assert.equal(deriveApproval(rejected, { caseId: "case-owner-new", actorAccountId: "approver" }).status, 403);
  assert.equal(deriveCommand(rejected, command(rejected)).status, 403);
  const closed = fixture(); sourceCase(closed).status = "closed";
  assert.equal(deriveReview(closed, { caseId: "case-owner-new", actorAccountId: "verifier" }).status, 403);
  assert.equal(deriveCommand(closed, command(closed)).status, 403);
});

test("same-person recovery needs established-person proof and preserves membership, powers, holds and history", () => {
  const data = fixture();
  const item = sourceCase(data, "case-same-person");
  assert.deepEqual(item.evidence.map((evidence) => evidence.claim), ["person"]);
  const before = structuredClone(data.accounts.find((actor) => actor.id === item.recipientAccountId));
  const holds = structuredClone(data.holds);
  const effect = deriveCommittedEffect(data, command(data, item.id));
  assert.ok(effect);
  const next = commitDerivedEffect(data, effect).fixture;
  const after = next.accounts.find((actor) => actor.id === item.recipientAccountId);
  assert.deepEqual(after.companyIds, before.companyIds);
  assert.deepEqual(after.capabilities, before.capabilities);
  assert.deepEqual(after.grants, before.grants);
  assert.deepEqual(after.restrictions, before.restrictions);
  assert.deepEqual(after.historyRefs, before.historyRefs);
  assert.deepEqual(next.holds, holds);
  assert.equal(after.recoveryDestinationRef, item.destinationRef);
  assert.equal(canUseAccount(next, after.id), false);
  assert.equal(applyApprovedInvitationProof(item.id, data).ordinaryInvitation, 403);
  const changedIdentity = fixture(); sourceCase(changedIdentity, item.id).recipientAccountId = "replacement";
  assert.equal(deriveCommand(changedIdentity, command(changedIdentity, item.id)).status, 403);
  const onBehalf = fixture();
  const reviewed = sourceCase(onBehalf, item.id);
  reviewed.requesterAccountId = "requester";
  reviewed.revision += 1;
  reviewed.review.caseRevision = reviewed.revision;
  reviewed.approval.caseRevision = reviewed.revision;
  onBehalf.acceptances.find((acceptance) => acceptance.caseId === item.id).caseRevision = reviewed.revision;
  const caseSource = { id: reviewed.id, type: reviewed.type, companyId: reviewed.companyId,
    requesterAccountId: reviewed.requesterAccountId, recipientAccountId: reviewed.recipientAccountId,
    destinationRef: reviewed.destinationRef, requestedCapabilities: reviewed.requestedCapabilities,
    reason: reviewed.reason, replacedAccountId: reviewed.replacedAccountId, holdId: reviewed.holdId,
    revision: reviewed.revision, evidenceRevision: reviewed.evidenceRevision };
  const renewedFingerprint = createHash("sha256").update(JSON.stringify(caseSource)).digest("hex");
  reviewed.review.caseFingerprint = renewedFingerprint;
  reviewed.approval.caseFingerprint = renewedFingerprint;
  assert.equal(deriveCommand(onBehalf, command(onBehalf, item.id)).status, 201);
});

test("replacement creates a new named account while the former identity and signatures remain unchanged", () => {
  const data = fixture();
  const former = structuredClone(data.accounts.find((item) => item.id === "established-admin"));
  const effect = deriveCommittedEffect(data, command(data, "case-replacement"));
  assert.ok(effect);
  const next = commitDerivedEffect(data, effect).fixture;
  assert.deepEqual(next.accounts.find((item) => item.id === former.id), former);
  assert.deepEqual(next.accounts.find((item) => item.id === "replacement").companyIds, ["company-existing"]);
  assert.deepEqual(next.accounts.find((item) => item.id === "replacement").capabilities, ["invite-company-user"]);
  assert.deepEqual(next.companies.find((item) => item.id === "company-existing").adminAccountIds, ["established-admin", "replacement"]);
  const alias = fixture(); alias.accounts.find((item) => item.id === "replacement").humanId = former.humanId;
  assert.equal(deriveCommand(alias, command(alias, "case-replacement")).status, 403);
  const changedFormer = fixture(); sourceCase(changedFormer, "case-replacement").replacedAccountId = "compromised-admin";
  assert.equal(deriveCommand(changedFormer, command(changedFormer, "case-replacement")).status, 403);
  const crossCompany = fixture(); crossCompany.accounts.find((item) => item.id === "replacement").companyIds = ["company-owner-new"];
  assert.equal(deriveCommand(crossCompany, command(crossCompany, "case-replacement")).status, 403);
});

test("uncertain report is triage only; targeted containment works before approver availability", () => {
  const data = fixture();
  const caseId = "case-containment";
  const commandFact = command(data, caseId);
  assert.equal(deriveCommand(data, commandFact).status, 201);
  authority(data, "approver", "company-existing", "recovery").status = "revoked";
  data.destinations.find((item) => item.ref === sourceCase(data, caseId).destinationRef).verified = false;
  assert.equal(deriveCommand(data, commandFact).status, 201);
  const uncertain = fixture(); sourceCase(uncertain, caseId).evidence[0].independentlyCorroborated = false;
  assert.equal(deriveCommand(uncertain, command(uncertain, caseId)).status, 422);
  assert.equal(deriveCommittedEffect(uncertain, command(uncertain, caseId)), null);
  const wrongResponder = fixture(); command(wrongResponder, caseId).actorAccountId = "requester";
  assert.equal(deriveCommand(wrongResponder, command(wrongResponder, caseId)).status, 403);
  const effect = deriveCommittedEffect(data, commandFact);
  assert.deepEqual(effect.audit.after.invalidationPaths, ["nextjs-session", "api-refresh", "reset-recovery"]);
  assert.equal(effect.audit.after.pendingActivationReview, true);
  assert.deepEqual(effect.outbox, { eventId: `event:${commandFact.id}`, commandId: commandFact.id, type: "identity.security.hold.committed", version: 1,
    occurredAt: data.clock.now, companyId: "company-containment", caseId, sourceVersion: 2 });
  const next = commitDerivedEffect(data, effect).fixture;
  assert.equal(canUseAccount(next, "compromised-admin"), false);
  assert.deepEqual(next.companies.find((item) => item.id === "company-containment").adminAccountIds, ["compromised-admin"]);
  assert.deepEqual(next.accounts.find((item) => item.id === "compromised-admin").capabilities, ["invite-company-user"]);
  next.clock.now = "2026-10-25T00:00:00Z";
  sourceCase(next, caseId).status = "closed";
  assert.equal(next.holds.find((item) => item.caseId === caseId).status, "active");
  assert.equal(canUseAccount(next, "compromised-admin"), false);
});

test("hold release needs its own independent remediation approval and leaves unrelated restrictions intact", () => {
  const data = fixture();
  const caseId = "case-hold-restore";
  const effect = deriveCommittedEffect(data, command(data, caseId));
  assert.ok(effect);
  const next = commitDerivedEffect(data, effect).fixture;
  assert.equal(next.holds.find((item) => item.id === "hold-established").status, "released");
  assert.deepEqual(next.accounts.find((item) => item.id === "established-admin").restrictions, ["unrelated-suspension"]);
  assert.equal(canUseAccount(next, "established-admin"), false);
  const noRemediation = fixture(); sourceCase(noRemediation, caseId).evidence.find((item) => item.claim === "remediation").status = "insufficient";
  assert.equal(deriveCommand(noRemediation, command(noRemediation, caseId)).status, 403);
  const selfApproval = fixture(); selfApproval.accounts.find((item) => item.id === "approver").humanId = "human:established-admin";
  assert.equal(deriveCommand(selfApproval, command(selfApproval, caseId)).status, 403);
  const closedCase = fixture(); sourceCase(closedCase, caseId).status = "closed";
  assert.equal(deriveCommand(closedCase, command(closedCase, caseId)).status, 403);
  assert.equal(closedCase.holds.find((item) => item.id === "hold-established").status, "active");
  const differentHold = fixture(); sourceCase(differentHold, caseId).holdId = "hold-different";
  assert.equal(deriveCommand(differentHold, command(differentHold, caseId)).status, 403);
});

test("completed retry returns the stored outcome after disclosure check despite consumed first-execution preconditions", () => {
  const data = fixture();
  const initial = command(data);
  const effect = deriveCommittedEffect(data, initial);
  const applied = commitDerivedEffect(data, effect);
  assert.equal(applied.committed, true);
  const next = applied.fixture;
  next.clock.now = "2026-10-31T00:00:00Z"; // approval expired; disclosure authority is still current
  sourceCase(next).status = "closed";
  const replay = deriveCommand(next, initial);
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body, effect.receipt.outcome.body);
  assert.deepEqual(replay.effects, { capabilities: [], audit: false, outbox: false });
  assert.equal(deriveCommittedEffect(next, initial), null);
  assert.equal(next.committedAudits.length, 1);
  assert.equal(next.outboxEvents.length, 1);
  assert.deepEqual(deriveOutcomeRead(next, { caseId: "case-owner-new", actorAccountId: "executor" }), { status: 200, body: effect.receipt.outcome.body });
  assert.deepEqual(deriveOutcomeRead(next, { caseId: "case-owner-new", actorAccountId: "requester" }), { status: 403 });
  assert.deepEqual(deriveOutcomeRead(data, { caseId: "case-owner-new", actorAccountId: "executor" }), { status: 404 });
  const newKey = { ...initial, idempotencyKey: "different-key" };
  assert.equal(deriveCommand(next, newKey).status, 409);
  const changedPayload = { ...initial, caseId: "case-consultant-new" };
  assert.equal(deriveCommand(next, changedPayload).status, 409);
  const unauthorised = { ...initial, actorAccountId: "requester" };
  assert.deepEqual(deriveCommand(next, unauthorised), { status: 403, effects: { capabilities: [], audit: false, outbox: false } });
  authority(next, "executor").status = "revoked";
  assert.equal(deriveCommand(next, initial).status, 403);
});

test("stale or forged synthetic commits cannot duplicate one effect or create rollback success", () => {
  const data = fixture();
  const effect = deriveCommittedEffect(data, command(data));
  const first = commitDerivedEffect(data, effect);
  assert.equal(first.committed, true);
  const second = commitDerivedEffect(first.fixture, effect);
  assert.equal(second.committed, false);
  assert.strictEqual(second.fixture, first.fixture);
  assert.equal(first.fixture.committedAudits.length, 1);
  assert.equal(first.fixture.outboxEvents.length, 1);
  const forged = structuredClone(effect);
  forged.afterFixture.accounts.find((item) => item.id === "beneficiary-owner").capabilities.push("invented-payment-authority");
  const rejected = commitDerivedEffect(data, forged);
  assert.equal(rejected.committed, false);
  assert.strictEqual(rejected.fixture, data);
  const stale = fixture(); sourceCase(stale).revision += 1;
  assert.equal(commitDerivedEffect(stale, effect).committed, false);
  const denied = fixture(); denied.acceptances = [];
  const before = JSON.stringify(denied);
  assert.equal(deriveCommittedEffect(denied, command(denied)), null);
  assert.equal(JSON.stringify(denied), before);
});

test("case-scoped evidence and stored outcomes require current purpose-specific disclosure authority", () => {
  const data = fixture();
  assert.equal(deriveDisclosure(data, { caseId: "case-owner-new", actorAccountId: "verifier", kind: "evidence" }).status, 200);
  assert.equal(deriveDisclosure(data, { caseId: "case-owner-new", actorAccountId: "executor", kind: "evidence" }).status, 403);
  assert.equal(deriveDisclosure(data, { caseId: "case-owner-new", actorAccountId: "executor" }).status, 200);
  authority(data, "verifier").status = "revoked";
  assert.equal(deriveDisclosure(data, { caseId: "case-owner-new", actorAccountId: "verifier", kind: "evidence" }).status, 403);
  const wrongCompany = fixture(); authority(wrongCompany, "executor").companyId = "company-existing";
  assert.equal(deriveDisclosure(wrongCompany, { caseId: "case-owner-new", actorAccountId: "executor" }).status, 403);
  const heldActor = fixture(); heldActor.holds.push({ id: "hold-executor", caseId: "case-containment", companyId: "company-owner-new", accountId: "executor", status: "active",
    reason: "synthetic compromised operator", evidenceRevision: 1, affectedPaths: ["nextjs-session", "api-refresh", "reset-recovery"], pendingActivationReview: true, reviewDueAt: "2026-10-24T00:00:00Z" });
  assert.equal(deriveDisclosure(heldActor, { caseId: "case-owner-new", actorAccountId: "executor" }).status, 403);
});

test("audit, outbox and public cases carry no original evidence or secrets", () => {
  const data = fixture();
  for (const item of data.commands) {
    const effect = deriveCommittedEffect(data, item);
    assert.ok(effect);
    const payload = JSON.stringify({ audit: effect.audit, outbox: effect.outbox });
    for (const forbidden of ["objectVersion", "checksum", "secret", "password", "token", "projectId", "synthetic-independent-person"])
      assert.equal(payload.includes(forbidden), false, `${item.id}: ${forbidden}`);
    assert.equal(effect.audit.caseRevision + 1, effect.outbox.sourceVersion);
  }
  assert.deepEqual(validateCompanyVerificationRecovery(), []);
  const invalidShape = fixture(); invalidShape.cases[0].evidence[0].privateOriginal = "should-be-rejected";
  assert.match(validateCompanyVerificationRecovery({ overrideFixture: invalidShape }).join("\n"), /additional properties/);
  const changedSource = fixture(); sourceCase(changedSource).evidence[0].objectVersion = "new-version";
  assert.match(validateCompanyVerificationRecovery({ overrideFixture: changedSource }).join("\n"), /stale evidence|correlated|connectedProof/);
});
