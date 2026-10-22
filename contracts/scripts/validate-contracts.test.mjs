import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as validator from "./validate-contracts.mjs";
import * as apiValidator from "./validate-api-contracts.mjs";

const { validateContracts } = validator;

function readIdentityProjectFixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/identity-project-access.fixture.json", import.meta.url), "utf8"));
}

function readIdentityProjectApiFixture() {
  return JSON.parse(readFileSync(new URL("../fixtures/identity-project-api.fixture.json", import.meta.url), "utf8"));
}

test("accepted synthetic foundation fixture validates", () => {
  assert.deepEqual(validateContracts(), []);
});

test("fixture validation rejects a non-synthetic fixture", () => {
  const errors = validateContracts({ overrideFixture: { synthetic: false } });

  assert.ok(errors.some((error) => error.includes("synthetic")), errors.join("\n"));
});

test("fixture validation enforces the manifest schema", () => {
  const errors = validateContracts({ overrideFixture: { projects: [] } });

  assert.ok(errors.some((error) => error.includes("projects")), errors.join("\n"));
});

test("fixture validation rejects a grant for an unknown actor", () => {
  const fixture = JSON.parse(readFileSync(new URL("../fixtures/foundation-access.fixture.json", import.meta.url), "utf8"));
  fixture.grants[0].actorId = "10000000-0000-0000-0000-000000000099";

  const errors = validateContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("actorId")), errors.join("\n"));
});

test("fixture validation rejects a non-deterministic clock", () => {
  const errors = validateContracts({ overrideFixture: { clock: { now: "tomorrow", timezone: "Africa/Cairo" } } });

  assert.ok(errors.some((error) => error.includes("clock/now")), errors.join("\n"));
});

test("fixture validation requires every unresolved foundation dependency", () => {
  const fixture = JSON.parse(readFileSync(new URL("../fixtures/foundation-access.fixture.json", import.meta.url), "utf8"));
  fixture.unresolvedDependencies = fixture.unresolvedDependencies.slice(0, -1);

  const errors = validateContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("unresolvedDependencies")), errors.join("\n"));
});

test("accepted identity and project access fixture validates", () => {
  assert.deepEqual(validator.validateIdentityProjectContracts(), []);
});

test("identity-project fixture rejects duplicate grant ids", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants[1].id = fixture.grants[0].id;

  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("grants: duplicate id")), errors.join("\n"));
});

test("identity-project fixture rejects an unknown customer company reference", () => {
  const fixture = readIdentityProjectFixture();
  fixture.customerUsers[0].companyId = "00000000-0000-0000-0000-000000000099";

  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("customerUsers") && error.includes("unknown company")), errors.join("\n"));
});

test("identity-project fixture rejects a contract scope with the wrong parent project", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants[2].scope.projectId = "20000000-0000-0000-0000-000000000002";

  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("contract parent project mismatch")), errors.join("\n"));
});

test("identity-project fixture rejects an incomplete discipline tuple", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants[1].restrictions.disciplines = [];

  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("disciplines")), errors.join("\n"));
});

test("identity-project fixture rejects a denied response that leaks a rival contract", () => {
  const fixture = readIdentityProjectFixture();
  const deniedScenario = fixture.scenarios.find((scenario) => scenario.id === "SC-CONTRACTOR-A-K2-DENIED");
  deniedScenario.expected.declaredResponse.contractIds = ["22000000-0000-0000-0000-000000000002"];

  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("contractIds") && error.includes("must NOT have more than 0 items")), errors.join("\n"));
});

test("identity-project fixture does not trust a flipped read outcome", () => {
  const fixture = readIdentityProjectFixture();
  fixture.scenarios.find((scenario) => scenario.id === "SC-CONTRACTOR-A-K2-DENIED").expected.outcome = "allowed";
  assert.ok(validator.validateIdentityProjectContracts({ overrideFixture: fixture }).some((error) => error.includes("derived outcome")));
});

test("identity-project fixture rejects tuple mixing even with two active grants", () => {
  const fixture = readIdentityProjectFixture();
  fixture.scenarios.find((scenario) => scenario.id === "SC-SCOPE-TUPLE-NOT-COMBINED-DENIED").expected.outcome = "allowed";
  assert.ok(validator.validateIdentityProjectContracts({ overrideFixture: fixture }).some((error) => error.includes("derived outcome")));
});

test("identity-project fixture rejects an allowed read after its matching grant is removed", () => {
  const fixture = readIdentityProjectFixture();
  fixture.accessSnapshots.find((snapshot) => snapshot.id === "SNAP-CURRENT-A-K1").grantIds = [];
  assert.ok(validator.validateIdentityProjectContracts({ overrideFixture: fixture }).some((error) => error.includes("derived outcome")));
});

test("identity-project fixture rejects an allowed Design read after appointment ends", () => {
  const fixture = readIdentityProjectFixture();
  fixture.foreignReferences.designAppointments[0].status = "ended";
  assert.ok(validator.validateIdentityProjectContracts({ overrideFixture: fixture }).some((error) => error.includes("derived outcome")));
});

test("identity-project fixture rejects an unfiltered visible contract list or count", () => {
  const fixture = readIdentityProjectFixture();
  const scenario = fixture.scenarios.find((item) => item.id === "SC-CONTRACTOR-A-K1-LIST-FILTERED");
  assert.ok(scenario, "a filtered list example is required");
  scenario.expected.declaredResponse.counts.contracts = 2;
  assert.ok(validator.validateIdentityProjectContracts({ overrideFixture: fixture }).some((error) => error.includes("derived response")));
});

test("identity-project fixture rejects an unearned company-scope project read", () => {
  const fixture = readIdentityProjectFixture();
  const ownerGrant = fixture.grants[0];
  ownerGrant.scope = { kind: "company", companyId: ownerGrant.companyId };
  assert.ok(validator.validateIdentityProjectContracts({ overrideFixture: fixture }).some((error) => error.includes("derived outcome")));
});

test("canonical fixture rejects the legacy v1 grant shape", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants[0] = { id: fixture.grants[0].id, actorId: fixture.grants[0].customerUserId, companyId: fixture.grants[0].companyId, projectId: fixture.projects[0].id, role: "CEO", grantVersion: 1, status: "active" };
  assert.notDeepEqual(validator.validateIdentityProjectContracts({ overrideFixture: fixture }), []);
});

test("company grant can be represented without a project but grants no project read", () => {
  const fixture = readIdentityProjectFixture();
  const companyGrant = structuredClone(fixture.grants[0]);
  companyGrant.id = "30000000-0000-0000-0000-000000000099";
  companyGrant.scope = { kind: "company", companyId: companyGrant.companyId };
  fixture.grants.push(companyGrant);
  assert.deepEqual(validator.validateIdentityProjectContracts({ overrideFixture: fixture }), []);
});

test("changing a complete Structural grant to P1 changes the derived read result", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants.find((grant) => grant.id.endsWith("0007")).scope.projectId = fixture.projects[0].id;
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("SC-SCOPE-TUPLE-NOT-COMBINED-DENIED") && error.includes("derived outcome is allowed")), errors.join("\n"));
});

test("revoked G1 does not replace a removed independent G2", () => {
  const fixture = readIdentityProjectFixture();
  fixture.accessSnapshots.find((snapshot) => snapshot.id === "SNAP-CURRENT-A-REVOKED-PLUS-VALID").grantIds = [fixture.grants[5].id];
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("SC-REVOKED-WITH-INDEPENDENT-A-ALLOWED") && error.includes("derived outcome is denied")), errors.join("\n"));
});

test("requested contract cannot be paired with its rival parent project", () => {
  const fixture = readIdentityProjectFixture();
  fixture.scenarios.find((scenario) => scenario.id === "SC-CONTRACTOR-A-K1-ALLOWED").input.requestedProjectId = fixture.projects[1].id;
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("contract parent project mismatch")), errors.join("\n"));
});

test("a guessed source reference cannot appear in an allowed detail", () => {
  const fixture = readIdentityProjectFixture();
  fixture.scenarios.find((scenario) => scenario.id === "SC-CONTRACTOR-A-K1-ALLOWED").expected.declaredResponse.sourceReferences = ["contract:K2"];
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("derived response")), errors.join("\n"));
});

test("canonical grants require explicit record-state restriction", () => {
  const fixture = readIdentityProjectFixture();
  delete fixture.grants[0].restrictions.recordStates;
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("recordStates")), errors.join("\n"));
});

test("read examples declare both forbidden business effects", () => {
  const fixture = readIdentityProjectFixture();
  const scenario = fixture.scenarios.find((item) => item.id === "SC-CURRENT-MATCHING-GRANT-ALLOWED");
  scenario.expected.forbiddenEffects = ["no business transition"];
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("no committed business event")), errors.join("\n"));
});

test("unknown permission and role-permission mismatch fail reference checks", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants[0].permissionIds = ["unregistered.permission"];
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("unknown permission")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("permission is not in role")), errors.join("\n"));
});

test("Owner role cannot be assigned to a rival Owner project", () => {
  const fixture = readIdentityProjectFixture();
  fixture.grants[0].scope.projectId = fixture.projects[1].id;
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("Owner company mismatch")), errors.join("\n"));
});

test("foreign records cannot reuse the same source reference", () => {
  const fixture = readIdentityProjectFixture();
  fixture.foreignReferences.contracts[1].sourceRef = fixture.foreignReferences.contracts[0].sourceRef;
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("duplicate source reference")), errors.join("\n"));
});

test("Billing capability alone cannot make a project read allowed", () => {
  const fixture = readIdentityProjectFixture();
  fixture.scenarios.find((item) => item.id === "SC-BILLING-ONLY-PROJECT-READ-DENIED").expected.outcome = "allowed";
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("derived outcome is denied")), errors.join("\n"));
});

test("Execution Consultant K1 access depends on its separate appointment", () => {
  const fixture = readIdentityProjectFixture();
  fixture.foreignReferences.executionAppointments[0].status = "ended";
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("SC-EXECUTION-CONSULTANT-CROSS-COMPANY-K1-ALLOWED") && error.includes("derived outcome is denied")), errors.join("\n"));
});

test("Execution appointment for K2 cannot authorise the K1 grant", () => {
  const fixture = readIdentityProjectFixture();
  fixture.foreignReferences.executionAppointments[0].contractId = fixture.foreignReferences.contracts[1].id;
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("SC-EXECUTION-CONSULTANT-CROSS-COMPANY-K1-ALLOWED") && error.includes("derived outcome is denied")), errors.join("\n"));
});

test("Owner portfolio list derives both authorised contracts", () => {
  const fixture = readIdentityProjectFixture();
  fixture.scenarios.find((item) => item.id === "SC-OWNER-K1-K2-LIST-ALLOWED").expected.declaredResponse.contractIds.pop();
  const errors = validator.validateIdentityProjectContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("SC-OWNER-K1-K2-LIST-ALLOWED") && error.includes("derived response")), errors.join("\n"));
});

test("accepted current-user and permitted-project API fixture validates", () => {
  assert.deepEqual(apiValidator.validateApiContracts(), []);
});

test("API fixture rejects a leaked internal project field", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").response.body.data.settings = {};
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("must NOT have additional properties")), errors.join("\n"));
});

test("API fixture rejects caller-supplied authority state", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").request.query.record_state = "SYNTHETIC_STATE_A";
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("caller-supplied record state")), errors.join("\n"));
});

test("API fixture rejects an extra unauthorized list project", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-LIST-OWNER-P1").response.body.data.push({ id: "20000000-0000-0000-0000-000000000002", label: "Synthetic Project P2", record_version: 1 });
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("deduplicated, filtered permitted page")), errors.join("\n"));
});

test("project visibility deduplicates grants and requires all omitted restrictions", () => {
  const fixture = readIdentityProjectFixture();
  const duplicate = structuredClone(fixture.grants[0]);
  duplicate.id = "30000000-0000-0000-0000-000000000099";
  fixture.grants.push(duplicate);
  fixture.accessSnapshots.find((item) => item.id === "SNAP-CURRENT-OWNER-P1").grantIds.push(duplicate.id);
  const authority = { principalKind: "customer-user", principalId: "10000000-0000-0000-0000-000000000001", snapshotId: "SNAP-CURRENT-OWNER-P1" };
  assert.deepEqual(apiValidator.derivePermittedProjectIds(fixture, authority, {}), ["20000000-0000-0000-0000-000000000001"]);
  fixture.grants[0].restrictions.phases = ["Design"];
  fixture.grants[0].restrictions.disciplines = ["Architectural"];
  duplicate.restrictions.phases = ["Design"];
  duplicate.restrictions.disciplines = ["Architectural"];
  assert.deepEqual(apiValidator.derivePermittedProjectIds(fixture, authority, {}), []);
});

test("company, tender, and contract grants do not discover a project", () => {
  const authority = { principalKind: "customer-user", principalId: "10000000-0000-0000-0000-000000000001", snapshotId: "SNAP-CURRENT-OWNER-P1" };
  for (const scope of [
    { kind: "company", companyId: "00000000-0000-0000-0000-000000000001" },
    { kind: "tender", projectId: "20000000-0000-0000-0000-000000000001", tenderId: "21000000-0000-0000-0000-000000000001" },
    { kind: "contract", projectId: "20000000-0000-0000-0000-000000000001", contractId: "22000000-0000-0000-0000-000000000001" },
  ]) {
    const fixture = readIdentityProjectFixture();
    fixture.grants[0].scope = scope;
    assert.deepEqual(apiValidator.derivePermittedProjectIds(fixture, authority, {}), [], scope.kind);
  }
});
