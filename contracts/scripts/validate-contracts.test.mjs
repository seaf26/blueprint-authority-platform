import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import * as validator from "./validate-contracts.mjs";
import * as apiValidator from "./validate-api-contracts.mjs";
import "./validate-api-route-openapi-coverage.test.mjs";
import "./validate-access-delegation.test.mjs";
import "./validate-company-verification-recovery.test.mjs";
import "./validate-company-event-notification.test.mjs";
import "./validate-first-administrator.test.mjs";
import "./validate-contracts-phase.test.mjs";
import "./validate-communications.test.mjs";
import "./validate-design.test.mjs";
import "./validate-grant-discipline.test.mjs";
import "./validate-payments-closeout.test.mjs";
import "./validate-phase-integration.test.mjs";
import "./validate-pl-01-coverage.test.mjs";
import "./validate-controlled-evidence.test.mjs";
import "./validate-site.test.mjs";
import "./validate-session-protected-admin.test.mjs";
import "./validate-tender.test.mjs";
import "./validate-workflow-common.test.mjs";

const { validateContracts } = validator;

test("master entrypoints retain every independently executable contract suite", () => {
  const runner = readFileSync(new URL("./validate-contracts.mjs", import.meta.url), "utf8");
  const tests = readFileSync(new URL("./validate-contracts.test.mjs", import.meta.url), "utf8");
  for (const [name, call, testFile] of [
    ["access-delegation", "validateAccessDelegation()", "validate-access-delegation.test.mjs"],
    ["company-verification-recovery", "validateCompanyVerificationRecovery()", "validate-company-verification-recovery.test.mjs"],
    ["company-event-notification", "validateCompanyEventNotification()", "validate-company-event-notification.test.mjs"],
    ["first-administrator", "validateFirstAdministrator()", "validate-first-administrator.test.mjs"],
    ["session-protected-administration", "validateSessionProtectedAdministration()", "validate-session-protected-admin.test.mjs"],
    ["workflow-foundation", "validateWorkflowCommon()", "validate-workflow-common.test.mjs"],
    ["design", "validateDesign()", "validate-design.test.mjs"],
    ["grant-discipline", "validateGrantDiscipline()", "validate-grant-discipline.test.mjs"],
    ["tender", "validateTenderContracts()", "validate-tender.test.mjs"],
    ["contracts-phase", "validateContractsPhase()", "validate-contracts-phase.test.mjs"],
    ["site", "validateSiteContracts()", "validate-site.test.mjs"],
    ["payments-closeout", "validatePaymentsCloseoutContracts()", "validate-payments-closeout.test.mjs"],
    ["communications", "validateCommunications()", "validate-communications.test.mjs"],
    ["phase-integration", "validatePhaseIntegration()", "validate-phase-integration.test.mjs"],
    ["pl-01-coverage", "pl01Coverage.errors", "validate-pl-01-coverage.test.mjs"],
    ["controlled-evidence", "validateControlledEvidence()", "validate-controlled-evidence.test.mjs"],
    ["api-route-openapi-coverage", "validateApiRouteOpenApiCoverage({ acceptedGaps: readAcceptedRouteOpenApiGaps() })", "validate-api-route-openapi-coverage.test.mjs"],
  ]) {
    assert.ok(runner.includes(`["${name}", ${call}]`), `master validator omitted ${name}`);
    assert.ok(tests.includes(`import "./${testFile}";`), `master test omitted ${testFile}`);
  }
  assert.ok(runner.includes("const pl01Coverage = validatePl01CoverageForCi();"), "master validator must classify the exact PL-01 review-required set");
  assert.ok(runner.includes("PL-01 owner-review-required evidence drift (not accepted or resolved):"), "master validator must print the unresolved PL-01 diagnostics");
});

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

test("current-account grant inventory includes every active time-effective source grant", () => {
  const fixture = readIdentityProjectApiFixture();
  const inventory = fixture.cases.find((item) => item.id === "API-ME-ACCESS-GRANTS-OWNER");
  inventory.response.body.data.items = inventory.response.body.data.items.filter((item) => item.grantId !== "30000000-0000-0000-0000-000000000009");

  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("current access grant inventory differs")), errors.join("\n"));
});

test("current-user company types and project regional fields stay source-derived", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-ME-OWNER").response.body.data.company_types = ["Contractor"];
  fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").response.body.data.settings.country = "XX";
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("current user response: differs from source identity facts")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("project detail: response differs from current permitted regional settings")), errors.join("\n"));
});

test("API fixture rejects missing required project settings", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").response.body.data.settings = {};
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("must have required property 'settings_version'")), errors.join("\n"));
});

test("API fixture rejects invalid regional settings and leaked internal project fields", () => {
  const fixture = readIdentityProjectApiFixture();
  const project = fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").response.body.data;
  project.settings.settings_version = 0;
  let errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("must be >= 1")), errors.join("\n"));

  const leakedFixture = readIdentityProjectApiFixture();
  leakedFixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").response.body.data.internal_project_id = "internal-42";
  errors = apiValidator.validateApiContracts({ overrideFixture: leakedFixture });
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

test("API project predicate checks Owner parent and Consultant appointment facts", () => {
  const fixture = readIdentityProjectFixture();
  const owner = { principalKind: "customer-user", principalId: fixture.customerUsers[0].id, snapshotId: "SNAP-CURRENT-OWNER-P1" };
  const consultant = { principalKind: "customer-user", principalId: fixture.customerUsers[1].id, snapshotId: "SNAP-CURRENT-C1-P1" };
  fixture.projects[0].ownerCompanyId = fixture.projects[1].ownerCompanyId;
  assert.deepEqual(apiValidator.derivePermittedProjectIds(fixture, owner, {}), []);
  assert.deepEqual(apiValidator.derivePermittedProjectIds(fixture, consultant, { phase: "Design", discipline: "Architectural" }), [fixture.projects[0].id]);
  fixture.foreignReferences.designAppointments[0].status = "ended";
  assert.deepEqual(apiValidator.derivePermittedProjectIds(fixture, consultant, { phase: "Design", discipline: "Architectural" }), []);
});

test("API cursor binds actor and context and does not preserve revoked authority", () => {
  const fixture = readIdentityProjectFixture();
  const owner = { principalKind: "customer-user", principalId: fixture.customerUsers[0].id, snapshotId: "SNAP-CURRENT-OWNER-P1" };
  const cursor = apiValidator.cursorFor(owner.principalId, { page_size: 1 }, 1, fixture.projects[0].id);
  assert.deepEqual(apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, cursor }).data, []);
  assert.ok(apiValidator.derivePermittedPage(fixture, { ...owner, principalId: fixture.customerUsers[1].id }, { page_size: 1, cursor }).error);
  assert.ok(apiValidator.derivePermittedPage(fixture, owner, { page_size: 2, cursor }).error);
  assert.ok(apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, phase: "Design", cursor }).error);
  assert.ok(apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, cursor: "invalid" }).error);
  fixture.accessSnapshots.find((item) => item.id === owner.snapshotId).grantIds = [];
  assert.deepEqual(apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, cursor }).data, []);
});

test("API pagination filters and deduplicates before slicing and counts only page items", () => {
  const fixture = readIdentityProjectFixture();
  const owner = { principalKind: "customer-user", principalId: fixture.customerUsers[0].id, snapshotId: "SNAP-CURRENT-OWNER-P1" };
  const second = structuredClone(fixture.projects[0]);
  second.id = "20000000-0000-0000-0000-000000000003";
  second.label = "Synthetic Project P3";
  fixture.projects.push(second);
  const grant = structuredClone(fixture.grants[0]);
  grant.id = "30000000-0000-0000-0000-000000000099";
  grant.scope.projectId = second.id;
  fixture.grants.push(grant);
  fixture.accessSnapshots.find((item) => item.id === owner.snapshotId).grantIds.push(grant.id, grant.id);
  const first = apiValidator.derivePermittedPage(fixture, owner, { page_size: 1 });
  assert.deepEqual(first.data.map((item) => item.id), [fixture.projects[0].id]);
  assert.equal(first.page.item_count, 1);
  assert.ok(first.page.next_cursor);
  const secondPage = apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, cursor: first.page.next_cursor });
  assert.deepEqual(secondPage.data.map((item) => item.id), [second.id]);
  assert.deepEqual(secondPage.page, { item_count: 1, next_cursor: null });
  fixture.accessSnapshots.find((item) => item.id === owner.snapshotId).grantIds = [grant.id];
  assert.deepEqual(apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, cursor: first.page.next_cursor }).data.map((item) => item.id), [second.id]);
  fixture.accessSnapshots.find((item) => item.id === owner.snapshotId).grantIds = [];
  assert.deepEqual(apiValidator.derivePermittedPage(fixture, owner, { page_size: 1, cursor: first.page.next_cursor }).page, { item_count: 0, next_cursor: null });
});

test("API document guard rejects missing route security and duplicate operation ids", () => {
  const errors = apiValidator.validateApiContracts({ overrideDocument: (document) => {
    document.paths["/api/v1/projects"].get.security = [];
    document.paths["/api/v1/projects/{projectId}"].get.operationId = "listPermittedProjects";
    return document;
  } });
  assert.ok(errors.some((error) => error.includes("sole BearerAuth")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("duplicate operationId")), errors.join("\n"));
});

test("API document guard requires the active delegated grant-issuance operation", () => {
  const errors = apiValidator.validateApiContracts({ overrideDocument: (document) => {
    delete document.paths["/api/v1/access-grants"];
    return document;
  } });
  assert.ok(errors.some((error) => error.includes("POST /api/v1/access-grants issueScopedAccessGrant")), errors.join("\n"));
});

test("API fixture rejects a valid request mislabeled as invalid", () => {
  const fixture = readIdentityProjectApiFixture();
  const item = fixture.cases.find((entry) => entry.id === "API-LIST-MALFORMED-PAGINATION");
  item.request.query.page_size = 25;
  assert.ok(apiValidator.validateApiContracts({ overrideFixture: fixture }).some((error) => error.includes("400 example does not contain invalid request input")));
});

test("API examples reject malformed public IDs, versions, errors, and page counts", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-ME-OWNER").response.body.data.id = "not-a-uuid";
  fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").response.body.data.record_version = 0;
  fixture.cases.find((item) => item.id === "API-DETAIL-RIVAL-P2").response.body.error.message = "Rival project exists";
  fixture.cases.find((item) => item.id === "API-LIST-OWNER-P1").response.body.page.item_count = 2;
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("must match format \"uuid\"")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("must be >= 1")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("safe error mapping")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("deduplicated, filtered permitted page")), errors.join("\n"));
});

test("API examples reject leaked nested metadata and caller-selected authority", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-ME-OWNER").response.body.meta.grants = [];
  fixture.cases.find((item) => item.id === "API-DETAIL-OWNER-P1").request.query.company_id = fixture.cases[0].response.body.data.company_id;
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("must NOT have additional properties")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("undeclared query parameter")), errors.join("\n"));
});

test("API authentication is distinct from having a project grant", () => {
  const fixture = readIdentityProjectApiFixture();
  fixture.cases.find((item) => item.id === "API-ME-UNAUTHENTICATED").authority.authenticationState = "valid";
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("valid current authentication must not receive 401")), errors.join("\n"));
});

test("API dependency outage cannot be labeled as an empty successful read", () => {
  const fixture = readIdentityProjectApiFixture();
  const outage = fixture.cases.find((item) => item.id === "API-LIST-SOURCE-UNAVAILABLE");
  outage.authority.sourceAvailable = true;
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.some((error) => error.includes("available fixture facts cannot claim 503")), errors.join("\n"));
});

test("API caller cannot select ALL_PHASES or ALL_DISCIPLINES", () => {
  const fixture = readIdentityProjectApiFixture();
  const item = fixture.cases.find((entry) => entry.id === "API-DETAIL-CONSULTANT-MATCH");
  item.request.query.phase = "ALL_PHASES";
  item.request.query.discipline = "ALL_DISCIPLINES";
  const errors = apiValidator.validateApiContracts({ overrideFixture: fixture });
  assert.ok(errors.filter((error) => error.includes("must be equal to one of the allowed values")).length >= 2, errors.join("\n"));
});

test("API document guard rejects removed status, JSON media type, GET body, and dialect", () => {
  const errors = apiValidator.validateApiContracts({ overrideDocument: (document) => {
    delete document.paths["/api/v1/projects/{projectId}"].get.responses["404"];
    delete document.paths["/api/v1/me"].get.responses["200"].content["application/json"];
    document.paths["/api/v1/projects"].get.requestBody = { content: {} };
    document.jsonSchemaDialect = "https://json-schema.org/draft/2019-09/schema";
    return document;
  } });
  assert.ok(errors.some((error) => error.includes("2020-12 dialect")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes("GET body")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes(" 404 needs JSON schema")), errors.join("\n"));
  assert.ok(errors.some((error) => error.includes(" 200 needs JSON schema")), errors.join("\n"));
});

test("Redocly dereferenced bundle fails on a broken canonical reference", () => {
  const temporary = mkdtempSync(join(tmpdir(), "blueprint-broken-ref-"));
  try {
    mkdirSync(join(temporary, "openapi"));
    cpSync(new URL("../schemas/", import.meta.url), join(temporary, "schemas"), { recursive: true });
    const source = readFileSync(new URL("../openapi/v1.yaml", import.meta.url), "utf8");
    writeFileSync(join(temporary, "openapi", "v1.yaml"), source.replace("../schemas/project.schema.json#/$defs/Project/properties/id", "../schemas/missing-project.schema.json#/$defs/Project/properties/id"));
    const cli = fileURLToPath(new URL("../node_modules/@redocly/cli/bin/cli.js", import.meta.url));
    assert.throws(() => execFileSync(process.execPath, [cli, "bundle", "openapi/v1.yaml", "--dereferenced", "--output", join(temporary, "bundle.json"), "--ext", "json"], { cwd: temporary, stdio: "pipe" }), (error) => `${error.stdout}${error.stderr}`.includes("missing-project.schema.json"));
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
