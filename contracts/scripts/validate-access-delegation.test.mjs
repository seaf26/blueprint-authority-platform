import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyDesignGrantChange,
  deriveCommand,
  validateAccessDelegation,
} from "./validate-access-delegation.mjs";

const fixture = () => JSON.parse(readFileSync(new URL("../fixtures/access-delegation.fixture.json", import.meta.url), "utf8"));

test("accepted invitation and delegation facts derive commands instead of trusting labels", () => {
  const data = fixture();
  assert.deepEqual(validateAccessDelegation(), []);
  for (const command of data.commands) assert.deepEqual(deriveCommand(data, command), command.expected, command.id);
});

test("ordinary invitation acceptance creates one membership and no business grant", () => {
  const data = fixture();
  const result = deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-VALID"));
  assert.equal(result.status, 201);
  assert.deepEqual(result.effects.membership, { companyId: "company-owner", accountId: "account-new", operation: "created" });
  assert.deepEqual(result.effects.grants, []);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-WRONG-RECIPIENT")).status, 403);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "INVITATION-ACCEPT-OTHER-COMPANY-CONFLICT")).status, 409);
  for (const id of ["INVITATION-ACCEPT-REVOKED", "INVITATION-ACCEPT-SUPERSEDED", "INVITATION-ACCEPT-EXPIRED"]) {
    assert.equal(deriveCommand(data, data.commands.find((item) => item.id === id)).status, 422, id);
  }
});

test("delegation requires one current complete authority tuple and source relationships", () => {
  const data = fixture();
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-DESIGN-VALID")).status, 201);
  for (const id of ["GRANT-ISSUE-SELF-DENIED", "GRANT-ISSUE-INCOMPLETE-TUPLE-DENIED", "GRANT-ISSUE-MISSING-NOMINATION-DENIED", "GRANT-ISSUE-WRONG-ROLE-DENIED"]) {
    assert.equal(deriveCommand(data, data.commands.find((item) => item.id === id)).status, 403, id);
  }
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-TENDER-PARTICIPATION-VALID")).status, 201);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-ISSUE-DRAFT-CONTRACT-SIGNING-VALID")).status, 201);
});

test("grant narrowing and removal preserve history and re-evaluate the accepted Design read helper", () => {
  const data = fixture();
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-NARROW-VALID")).status, 201);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-NARROW-EXPANSION-DENIED")).status, 422);
  assert.equal(deriveCommand(data, data.commands.find((item) => item.id === "GRANT-REVOKE-INACTIVE-TARGET-VALID")).status, 201);
  for (const proof of data.designReadProofs) assert.equal(applyDesignGrantChange(proof).outcome, proof.expectedOutcome, proof.id);
});
