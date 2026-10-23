import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  deriveCommand,
  deriveCommittedEffect,
  applyApprovedBootstrapInvitationProof,
  validateCompanyVerificationRecovery,
} from "./validate-company-verification-recovery.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/company-verification-recovery.fixture.json", import.meta.url), "utf8"));
const command = (data, id) => data.commands.find((item) => item.id === id);

test("exact independently approved first-admin activation commits one narrow effect", () => {
  const data = fixture();
  const result = deriveCommand(data, command(data, "FIRST-ADMIN-ACTIVATE"));
  assert.equal(result.status, 201);
  assert.deepEqual(result.effects.capabilities, ["invite-company-user"]);
  const effect = deriveCommittedEffect(data, command(data, "FIRST-ADMIN-ACTIVATE"));
  assert.equal(effect.audit.caseId, "case-first-admin");
  assert.equal(effect.outbox.companyId, "company-new");
  assert.equal(Object.hasOwn(effect.outbox, "evidence"), false);
});

test("independence, case bindings, and current platform authority deny sensitive execution", () => {
  const data = fixture();
  for (const id of [
    "FIRST-ADMIN-SELF-APPROVAL",
    "FIRST-ADMIN-SAME-HUMAN-TWO-ACCOUNTS",
    "FIRST-ADMIN-CHANGED-DESTINATION",
    "FIRST-ADMIN-EXPIRED-AUTHORITY",
    "FIRST-ADMIN-EXISTING-ADMIN",
  ]) assert.equal(deriveCommand(data, command(data, id)).status, 403, id);
});

test("same-person recovery and named replacement remain distinct and containment is not restoration", () => {
  const data = fixture();
  assert.equal(deriveCommand(data, command(data, "RECOVER-SAME-PERSON")).status, 201);
  assert.equal(deriveCommand(data, command(data, "RECOVER-REPLACEMENT")).status, 201);
  assert.equal(deriveCommand(data, command(data, "CONTAIN-CREDIBLE-SOLE-ADMIN")).status, 201);
  assert.equal(deriveCommand(data, command(data, "CONTAIN-UNCERTAIN-ALLEGATION")).status, 422);
  assert.equal(deriveCommand(data, command(data, "RESTORE-WITHOUT-INDEPENDENT-APPROVAL")).status, 403);
});

test("completed retry discloses only to a currently authorised reader without a second mutation", () => {
  const data = fixture();
  const initial = command(data, "FIRST-ADMIN-ACTIVATE");
  const effect = deriveCommittedEffect(data, initial);
  data.committedReceipts = [effect.receipt];
  assert.deepEqual(deriveCommand(data, initial), { status: 200, replay: "stored-outcome", effects: { capabilities: [], audit: false, outbox: false } });
  data.disclosureAuthorities = [];
  assert.equal(deriveCommand(data, initial).status, 403);
  assert.equal(deriveCommittedEffect(data, initial), null);
});

test("approved bootstrap contributes only its narrow capability to the accepted ordinary invitation evaluator", () => {
  const proof = applyApprovedBootstrapInvitationProof();
  assert.deepEqual(proof, { activation: "committed", ordinaryInvitation: 201, unrelatedAuthority: false });
});

test("fixture facts validate instead of trusting expected labels", () => {
  const data = fixture();
  assert.deepEqual(validateCompanyVerificationRecovery(), []);
  data.cases.find((item) => item.id === "case-first-admin").approved.capabilities = ["invite-company-user", "unrelated-payment-authority"];
  assert.match(validateCompanyVerificationRecovery({ overrideFixture: data }).join("\n"), /capabilities|approved/);
});
