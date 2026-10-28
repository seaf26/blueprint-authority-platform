import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { validateApiContracts } from "./validate-api-contracts.mjs";
import { readAcceptedRouteOpenApiGaps, validateApiRouteOpenApiCoverage } from "./validate-api-route-openapi-coverage.mjs";
import { validateAccessDelegation } from "./validate-access-delegation.mjs";
import { validateAuditEventFixture } from "./validate-audit-event.mjs";
import { validateCompanyVerificationRecovery } from "./validate-company-verification-recovery.mjs";
import { validateCompanyEventNotification } from "./validate-company-event-notification.mjs";
import { validateFirstAdministrator } from "./validate-first-administrator.mjs";
import { validateCommunications } from "./validate-communications.mjs";
import { validateContractsPhase } from "./validate-contracts-phase.mjs";
import { validateControlledEvidence } from "./validate-controlled-evidence.mjs";
import { validateDesign } from "./validate-design.mjs";
import { validateGrantDiscipline } from "./validate-grant-discipline.mjs";
import { validatePaymentsCloseoutContracts } from "./validate-payments-closeout.mjs";
import { validatePhaseIntegration } from "./validate-phase-integration.mjs";
import { validatePl01CoverageForCi } from "./validate-pl-01-coverage.mjs";
import { validateSessionProtectedAdministration } from "./validate-session-protected-admin.mjs";
import { validateSiteContracts } from "./validate-site.mjs";
import { validateTenderContracts } from "./validate-tender.mjs";
import { validateWorkflowCommon } from "./validate-workflow-common.mjs";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const foundationFixturePath = join(contractRoot, "fixtures", "foundation-access.fixture.json");
const identityProjectFixturePath = join(contractRoot, "fixtures", "identity-project-access.fixture.json");
const schemaDirectory = join(contractRoot, "schemas");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/fixture-manifest/v1";
const identityProjectFixtureSchemaId = "https://blueprint-authority.local/contracts/identity-project-fixture/v1";
const requiredUnresolvedDependencies = [
  "JWT package, profile, session storage and refresh/revocation semantics",
  "All-five-phase transition and exact API coverage",
  "Identity and project lifecycle contracts required before the first user journey",
];

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schemas = readdirSync(schemaDirectory).filter((name) => name.endsWith(".json")).sort().map((file) => readJson(join(schemaDirectory, file)));
  const schemaIds = schemas.map((schema) => schema.$id).filter(Boolean);
  if (new Set(schemaIds).size !== schemaIds.length) throw new Error("Duplicate schema IDs discovered by flat schema scan");
  for (const schema of schemas) ajv.addSchema(schema);
  for (const schema of schemas) if (!ajv.getSchema(schema.$id)) throw new Error(`Missing compiled schema ${schema.$id}`);
  return ajv;
}

function checkReferences(fixture) {
  const errors = [];
  const seenIds = new Set();
  for (const collection of ["companies", "actors", "projects", "grants"]) {
    for (const item of fixture[collection]) {
      if (seenIds.has(item.id)) errors.push(`${collection}: duplicate id ${item.id}`);
      seenIds.add(item.id);
    }
  }

  const companies = new Set(fixture.companies.map((company) => company.id));
  const actors = new Map(fixture.actors.map((actor) => [actor.id, actor]));
  const projects = new Set(fixture.projects.map((project) => project.id));

  for (const actor of fixture.actors) {
    if (!companies.has(actor.companyId)) errors.push(`actors/${actor.id}/companyId: unknown company`);
  }
  for (const project of fixture.projects) {
    if (!companies.has(project.ownerCompanyId)) errors.push(`projects/${project.id}/ownerCompanyId: unknown company`);
  }
  for (const grant of fixture.grants) {
    const actor = actors.get(grant.actorId);
    if (!actor) errors.push(`grants/${grant.id}/actorId: unknown actor`);
    if (!companies.has(grant.companyId)) errors.push(`grants/${grant.id}/companyId: unknown company`);
    if (actor && actor.companyId !== grant.companyId) errors.push(`grants/${grant.id}/companyId: actor company mismatch`);
    if (!projects.has(grant.projectId)) errors.push(`grants/${grant.id}/projectId: unknown project`);
  }

  if (!fixture.provenance.tasks.includes("PL-00")) errors.push("provenance/tasks: PL-00 is required");
  if (!fixture.provenance.decisions.includes("DEC-24")) errors.push("provenance/decisions: DEC-24 is required");
  if (!fixture.grants.some((grant) => grant.status === "active")) errors.push("grants: active scope is required");
  if (!fixture.grants.some((grant) => grant.status === "revoked")) errors.push("grants: revoked scope is required");
  for (const dependency of requiredUnresolvedDependencies) {
    if (!fixture.unresolvedDependencies.includes(dependency)) {
      errors.push(`unresolvedDependencies: missing ${dependency}`);
    }
  }

  return errors;
}

export function validateContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(foundationFixturePath), ...overrideFixture };

  try {
    const ajv = createValidator();
    const validateFixture = ajv.getSchema(fixtureSchemaId);
    if (!validateFixture) return [`Missing schema ${fixtureSchemaId}`];
    if (!validateFixture(fixture)) {
      return validateFixture.errors.map((error) => `fixture${error.instancePath || "/"}: ${error.message}`);
    }
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }

  return checkReferences(fixture);
}

function appendDuplicateIdErrors(errors, label, records, key = "id") {
  const seen = new Set();
  for (const record of records) {
    const value = record[key];
    if (seen.has(value)) errors.push(`${label}: duplicate ${key} ${value}`);
    seen.add(value);
  }
}

function entityMap(records, key = "id") {
  return new Map(records.map((record) => [record[key], record]));
}

const requiredIdentityProjectScenarioIds = [
  "SC-CURRENT-MATCHING-GRANT-ALLOWED",
  "SC-ABSENT-GRANT-DENIED",
  "SC-EXPIRED-GRANT-DENIED",
  "SC-REVOKED-GRANT-DENIED",
  "SC-MISMATCHED-GRANT-DENIED",
  "SC-CONTRACTOR-A-K1-ALLOWED",
  "SC-CONTRACTOR-A-K2-DENIED",
  "SC-CONTRACTOR-A-K1-LIST-FILTERED",
  "SC-OWNER-CROSS-COMPANY-ALLOWED",
  "SC-OWNER-K1-K2-LIST-ALLOWED",
  "SC-CONSULTANT-CROSS-COMPANY-ALLOWED",
  "SC-EXECUTION-CONSULTANT-CROSS-COMPANY-K1-ALLOWED",
  "SC-DESIGN-APPOINTMENT-MISSING-DENIED",
  "SC-DESIGN-GRANT-MISSING-DENIED",
  "SC-SCOPE-TUPLE-NOT-COMBINED-DENIED",
  "SC-BILLING-ONLY-DENIED",
  "SC-BILLING-ONLY-PROJECT-READ-DENIED",
  "SC-PLATFORM-ONLY-DENIED",
  "SC-STALE-GRANT-REVOKED-DENIED",
  "SC-REVOKED-WITH-INDEPENDENT-A-ALLOWED",
  "SC-INDEPENDENT-GRANT-ALLOWED",
  "SC-OWN-RECOMMENDATION-DUTY-DENIED",
];

const readActions = new Set(["project.read", "contract.read", "contract.list", "design.workspace.read"]);
const emptyReadResponse = () => ({ projectIds: [], contractIds: [], sourceReferences: [], counts: {} });
const containsRestriction = (items, value, allToken) => items.includes(allToken) || (value !== undefined && items.includes(value));

// This derives only fixture read examples from explicit reference facts. It is not an API policy.
function deriveReadScenario(fixture, scenario, context) {
  const { customerUsers, projects, contracts, grants, snapshots } = context;
  const input = scenario.input;
  const snapshot = snapshots.get(input.snapshotId);
  const principal = customerUsers.get(input.principalId);
  const now = Date.parse(fixture.clock.now);
  const denied = { outcome: "denied", declaredResponse: emptyReadResponse() };
  if (!snapshot || !principal || principal.status !== "active" || input.principalKind !== "customer-user" || snapshot.authorityState !== "current" || snapshot.projectionGeneration !== fixture.projectionGeneration) return denied;
  const project = projects.get(input.requestedProjectId);
  if (!project) return denied;
  const matchingGrants = snapshot.grantIds.map((id) => grants.get(id)).filter((grant) => {
    if (!grant || grant.customerUserId !== principal.id || grant.companyId !== principal.companyId || grant.status !== "active") return false;
    if (!(Date.parse(grant.effectiveFrom) < now && now < Date.parse(grant.effectiveUntil))) return false;
    if (!grant.permissionIds.includes(input.action)) return false;
    if (!containsRestriction(grant.restrictions.phases, input.phase, "ALL_PHASES")) return false;
    if (!containsRestriction(grant.restrictions.disciplines, input.discipline, "ALL_DISCIPLINES")) return false;
    if (!containsRestriction(grant.restrictions.recordStates, input.recordState, "ALL_RECORD_STATES")) return false;
    return true;
  });
  const roleById = new Map(fixture.roles.map((role) => [role.id, role]));
  const grantCovers = (grant, contract) => {
    const role = roleById.get(grant.roleId);
    if (!role) return false;
    if (grant.scope.kind === "company") return false;
    if (grant.scope.projectId !== project.id) return false;
    if (input.action === "project.read" || input.action === "design.workspace.read") return grant.scope.kind === "project";
    if (!contract || contract.projectId !== project.id) return false;
    if (role.roleFamily === "Owner") return principal.companyId === project.ownerCompanyId && grant.scope.kind === "project";
    if (role.roleFamily === "Contractor") return principal.companyId === contract.contractorCompanyId && grant.scope.kind === "contract" && grant.scope.contractId === contract.id;
    if (role.roleFamily === "Consultant") return grant.scope.kind === "contract" && grant.scope.contractId === contract.id && fixture.foreignReferences.executionAppointments.some((appointment) => appointment.projectId === project.id && appointment.contractId === contract.id && appointment.consultantCompanyId === principal.companyId && appointment.status === "effective" && Date.parse(appointment.effectiveFrom) < now && now < Date.parse(appointment.effectiveUntil));
    return false;
  };
  if (input.action === "project.read") {
    if (!matchingGrants.some((grant) => grantCovers(grant))) return denied;
    return { outcome: "allowed", declaredResponse: { ...emptyReadResponse(), projectIds: [project.id] } };
  }
  if (input.action === "design.workspace.read") {
    const appointedGrant = matchingGrants.find((grant) => {
      if (!grantCovers(grant)) return false;
      const role = roleById.get(grant.roleId);
      if (role?.roleFamily !== "Consultant") return false;
      return fixture.foreignReferences.designAppointments.some((appointment) => appointment.projectId === project.id && appointment.consultantCompanyId === principal.companyId && appointment.status === "effective" && appointment.authorisedRoleIds.includes(grant.roleId) && Date.parse(appointment.effectiveFrom) < now && now < Date.parse(appointment.effectiveUntil));
    });
    if (!appointedGrant) return denied;
    const appointment = fixture.foreignReferences.designAppointments.find((item) => item.projectId === project.id && item.consultantCompanyId === principal.companyId && item.status === "effective" && item.authorisedRoleIds.includes(appointedGrant.roleId) && Date.parse(item.effectiveFrom) < now && now < Date.parse(item.effectiveUntil));
    return { outcome: "allowed", declaredResponse: { ...emptyReadResponse(), projectIds: [project.id], sourceReferences: [appointment.sourceRef] } };
  }
  if (input.action === "contract.read") {
    const contract = contracts.get(input.requestedContractId);
    if (!contract || !matchingGrants.some((grant) => grantCovers(grant, contract))) return denied;
    return { outcome: "allowed", declaredResponse: { ...emptyReadResponse(), contractIds: [contract.id], sourceReferences: [contract.sourceRef] } };
  }
  if (input.action === "contract.list") {
    const visible = fixture.foreignReferences.contracts.filter((contract) => matchingGrants.some((grant) => grantCovers(grant, contract)));
    if (visible.length === 0) return denied;
    return { outcome: "allowed", declaredResponse: { ...emptyReadResponse(), contractIds: visible.map((contract) => contract.id), sourceReferences: visible.map((contract) => contract.sourceRef), counts: { contracts: visible.length } } };
  }
  return denied;
}

const requiredIdentityProjectUnresolvedDependencies = [
  "Effective-time equality semantics are unresolved.",
  "Unspecified inheritance and broad-scope policy remain unresolved.",
  "Ambiguous historical access and lifecycle/reassignment policy remain unresolved.",
  "This fixture does not define JWT, session token, SQL policy, command, API, or UI enforcement.",
];

function checkIdentityProjectReferences(fixture) {
  const errors = [];
  const references = fixture.foreignReferences;
  const collections = [
    ["companies", fixture.companies],
    ["customerUsers", fixture.customerUsers],
    ["platformPrincipals", fixture.platformPrincipals],
    ["roles", fixture.roles],
    ["permissions", fixture.permissions],
    ["projects", fixture.projects],
    ["foreignReferences/tenders", references.tenders],
    ["foreignReferences/contracts", references.contracts],
    ["foreignReferences/designAppointments", references.designAppointments],
    ["foreignReferences/executionAppointments", references.executionAppointments],
    ["grants", fixture.grants],
    ["accessSnapshots", fixture.accessSnapshots],
    ["scenarios", fixture.scenarios],
  ];
  for (const [label, records] of collections) appendDuplicateIdErrors(errors, label, records);
  appendDuplicateIdErrors(errors, "sessions", fixture.sessions, "opaqueReference");

  const companies = entityMap(fixture.companies);
  const customerUsers = entityMap(fixture.customerUsers);
  const platformPrincipals = entityMap(fixture.platformPrincipals);
  const roles = entityMap(fixture.roles);
  const permissions = entityMap(fixture.permissions);
  const projects = entityMap(fixture.projects);
  const tenders = entityMap(references.tenders);
  const contracts = entityMap(references.contracts);
  const grants = entityMap(fixture.grants);
  const snapshots = entityMap(fixture.accessSnapshots);
  const context = { customerUsers, projects, contracts, grants, snapshots };
  const sourceRefs = [...references.contracts, ...references.designAppointments].map((record) => record.sourceRef);
  if (new Set(sourceRefs).size !== sourceRefs.length) errors.push("foreignReferences: duplicate source reference");

  for (const user of fixture.customerUsers) {
    if (!companies.has(user.companyId)) errors.push(`customerUsers/${user.id}/companyId: unknown company`);
  }
  for (const role of fixture.roles) {
    for (const permissionId of role.permissionIds) {
      if (!permissions.has(permissionId)) errors.push(`roles/${role.id}/permissionIds: unknown permission ${permissionId}`);
    }
  }
  const allEntityIds = new Set();
  for (const [label, records] of collections.filter(([label]) => !["roles", "permissions", "accessSnapshots", "scenarios"].includes(label))) {
    for (const record of records) {
      if (allEntityIds.has(record.id)) errors.push(`${label}: duplicate entity id ${record.id}`);
      allEntityIds.add(record.id);
    }
  }
  for (const session of fixture.sessions) {
    const principals = session.principalKind === "customer-user" ? customerUsers : platformPrincipals;
    if (!principals.has(session.principalId)) errors.push(`sessions/${session.opaqueReference}/principalId: unknown ${session.principalKind}`);
  }
  for (const project of fixture.projects) {
    if (!companies.has(project.ownerCompanyId)) errors.push(`projects/${project.id}/ownerCompanyId: unknown company`);
    const creator = customerUsers.get(project.creatorCustomerUserId);
    if (!creator) errors.push(`projects/${project.id}/creatorCustomerUserId: unknown customer user`);
    else if (creator.companyId !== project.ownerCompanyId) errors.push(`projects/${project.id}/creatorCustomerUserId: creator is not in owner company`);
  }
  for (const tender of references.tenders) {
    if (!projects.has(tender.projectId)) errors.push(`foreignReferences/tenders/${tender.id}/projectId: unknown project`);
    if (tender.awardRecommendationSubmitterCustomerUserId && !customerUsers.has(tender.awardRecommendationSubmitterCustomerUserId)) errors.push(`foreignReferences/tenders/${tender.id}/awardRecommendationSubmitterCustomerUserId: unknown customer user`);
  }
  for (const contract of references.contracts) {
    if (!projects.has(contract.projectId)) errors.push(`foreignReferences/contracts/${contract.id}/projectId: unknown project`);
    if (!companies.has(contract.contractorCompanyId)) errors.push(`foreignReferences/contracts/${contract.id}/contractorCompanyId: unknown company`);
  }
  for (const appointment of references.designAppointments) {
    if (!projects.has(appointment.projectId)) errors.push(`foreignReferences/designAppointments/${appointment.id}/projectId: unknown project`);
    if (!companies.has(appointment.consultantCompanyId)) errors.push(`foreignReferences/designAppointments/${appointment.id}/consultantCompanyId: unknown company`);
    for (const roleId of appointment.authorisedRoleIds) if (!roles.has(roleId)) errors.push(`foreignReferences/designAppointments/${appointment.id}/authorisedRoleIds: unknown role ${roleId}`);
    if (Date.parse(appointment.effectiveFrom) >= Date.parse(appointment.effectiveUntil)) errors.push(`foreignReferences/designAppointments/${appointment.id}: effective range must be safely ordered`);
  }
  for (const appointment of references.executionAppointments) {
    if (!projects.has(appointment.projectId)) errors.push(`foreignReferences/executionAppointments/${appointment.id}/projectId: unknown project`);
    const appointedContract = contracts.get(appointment.contractId);
    if (!appointedContract) errors.push(`foreignReferences/executionAppointments/${appointment.id}/contractId: unknown contract`);
    else if (appointedContract.projectId !== appointment.projectId) errors.push(`foreignReferences/executionAppointments/${appointment.id}: contract parent project mismatch`);
    if (!companies.has(appointment.consultantCompanyId)) errors.push(`foreignReferences/executionAppointments/${appointment.id}/consultantCompanyId: unknown company`);
    if (Date.parse(appointment.effectiveFrom) >= Date.parse(appointment.effectiveUntil)) errors.push(`foreignReferences/executionAppointments/${appointment.id}: effective range must be safely ordered`);
  }
  for (const grant of fixture.grants) {
    const user = customerUsers.get(grant.customerUserId);
    if (!user) errors.push(`grants/${grant.id}/customerUserId: unknown customer user`);
    else if (user.companyId !== grant.companyId) errors.push(`grants/${grant.id}/companyId: customer user's home company mismatch`);
    if (!companies.has(grant.companyId)) errors.push(`grants/${grant.id}/companyId: unknown company`);
    if (!customerUsers.has(grant.grantorCustomerUserId)) errors.push(`grants/${grant.id}/grantorCustomerUserId: unknown customer user`);
    const role = roles.get(grant.roleId);
    if (!role) errors.push(`grants/${grant.id}/roleId: unknown role`);
    else if (companies.has(grant.companyId) && !companies.get(grant.companyId).companyTypes.includes(role.roleFamily)) errors.push(`grants/${grant.id}/roleId: incompatible company type`);
    for (const permissionId of grant.permissionIds) {
      if (!permissions.has(permissionId)) errors.push(`grants/${grant.id}/permissionIds: unknown permission ${permissionId}`);
      if (role && !role.permissionIds.includes(permissionId)) errors.push(`grants/${grant.id}/permissionIds: permission is not in role ${grant.roleId}`);
    }
    if (Date.parse(grant.effectiveFrom) >= Date.parse(grant.effectiveUntil)) errors.push(`grants/${grant.id}: effective range must be safely ordered`);
    if (grant.status === "revoked" && !grant.revokedAt) errors.push(`grants/${grant.id}/revokedAt: revoked grant must remain traceable`);
    if (grant.status === "active" && grant.revokedAt) errors.push(`grants/${grant.id}/revokedAt: active grant cannot declare revocation`);
    const scope = grant.scope;
    if (scope.kind === "company") {
      if (!companies.has(scope.companyId)) errors.push(`grants/${grant.id}/scope/companyId: unknown company`);
      if (scope.companyId !== grant.companyId) errors.push(`grants/${grant.id}/scope/companyId: must match grant company`);
    }
    if (scope.kind === "project" && !projects.has(scope.projectId)) errors.push(`grants/${grant.id}/scope/projectId: unknown project`);
    if (scope.kind === "tender") {
      const tender = tenders.get(scope.tenderId);
      if (!tender) errors.push(`grants/${grant.id}/scope/tenderId: unknown tender`);
      else if (tender.projectId !== scope.projectId) errors.push(`grants/${grant.id}/scope: tender parent project mismatch`);
      if (!projects.has(scope.projectId)) errors.push(`grants/${grant.id}/scope/projectId: unknown project`);
    }
    if (scope.kind === "contract") {
      const contract = contracts.get(scope.contractId);
      if (!contract) errors.push(`grants/${grant.id}/scope/contractId: unknown contract`);
      else if (contract.projectId !== scope.projectId) errors.push(`grants/${grant.id}/scope: contract parent project mismatch`);
      if (!projects.has(scope.projectId)) errors.push(`grants/${grant.id}/scope/projectId: unknown project`);
      if (contract && role?.roleFamily === "Contractor" && contract.contractorCompanyId !== grant.companyId) errors.push(`grants/${grant.id}/scope/contractId: contractor company mismatch`);
    }
    if (role?.roleFamily === "Owner" && scope.projectId && projects.has(scope.projectId) && projects.get(scope.projectId).ownerCompanyId !== grant.companyId) errors.push(`grants/${grant.id}/scope/projectId: Owner company mismatch`);
  }
  for (const snapshot of fixture.accessSnapshots) {
    const principals = snapshot.principalKind === "customer-user" ? customerUsers : platformPrincipals;
    if (!principals.has(snapshot.principalId)) errors.push(`accessSnapshots/${snapshot.id}/principalId: unknown ${snapshot.principalKind}`);
    if (snapshot.authorityState === "current" && snapshot.projectionGeneration !== fixture.projectionGeneration) errors.push(`accessSnapshots/${snapshot.id}/projectionGeneration: current snapshot must match fixture generation`);
    if (snapshot.authorityState === "stale" && snapshot.projectionGeneration >= fixture.projectionGeneration) errors.push(`accessSnapshots/${snapshot.id}/projectionGeneration: stale snapshot must predate fixture generation`);
    for (const grantId of snapshot.grantIds) {
      const grant = grants.get(grantId);
      if (!grant) errors.push(`accessSnapshots/${snapshot.id}/grantIds: unknown grant ${grantId}`);
      else if (snapshot.principalKind !== "customer-user" || grant.customerUserId !== snapshot.principalId) errors.push(`accessSnapshots/${snapshot.id}/grantIds: grant does not belong to snapshot principal`);
    }
  }
  const allowedSourceReferences = new Set([...references.contracts.map((item) => item.sourceRef), ...references.designAppointments.map((item) => item.sourceRef)]);
  for (const scenario of fixture.scenarios) {
    if (!snapshots.has(scenario.input.snapshotId)) errors.push(`scenarios/${scenario.id}/input/snapshotId: unknown snapshot`);
    else {
      const snapshot = snapshots.get(scenario.input.snapshotId);
      if (snapshot.principalKind !== scenario.input.principalKind || snapshot.principalId !== scenario.input.principalId) errors.push(`scenarios/${scenario.id}/input: principal does not match snapshot`);
      if (snapshot.authorityState === "stale" && scenario.expected.outcome !== "denied") errors.push(`scenarios/${scenario.id}/expected: stale snapshot cannot be declared authoritative`);
    }
    if (!projects.has(scenario.input.requestedProjectId)) errors.push(`scenarios/${scenario.id}/input/requestedProjectId: unknown project`);
    if (scenario.input.requestedTenderId) {
      const tender = tenders.get(scenario.input.requestedTenderId);
      if (!tender) errors.push(`scenarios/${scenario.id}/input/requestedTenderId: unknown tender`);
      else if (tender.projectId !== scenario.input.requestedProjectId) errors.push(`scenarios/${scenario.id}/input: tender parent project mismatch`);
    }
    if (scenario.input.requestedContractId) {
      const contract = contracts.get(scenario.input.requestedContractId);
      if (!contract) errors.push(`scenarios/${scenario.id}/input/requestedContractId: unknown contract`);
      else if (contract.projectId !== scenario.input.requestedProjectId) errors.push(`scenarios/${scenario.id}/input: contract parent project mismatch`);
    }
    const response = scenario.expected.declaredResponse;
    for (const projectId of response.projectIds) {
      if (!projects.has(projectId)) errors.push(`scenarios/${scenario.id}/expected/declaredResponse/projectIds: unknown project`);
      else if (projectId !== scenario.input.requestedProjectId) errors.push(`scenarios/${scenario.id}/expected/declaredResponse/projectIds: unsafe project disclosure`);
    }
    for (const contractId of response.contractIds) {
      const contract = contracts.get(contractId);
      if (!contract) errors.push(`scenarios/${scenario.id}/expected/declaredResponse/contractIds: unknown contract`);
      else if (contract.projectId !== scenario.input.requestedProjectId || (scenario.input.requestedContractId && contract.id !== scenario.input.requestedContractId)) errors.push(`scenarios/${scenario.id}/expected/declaredResponse/contractIds: unsafe contract disclosure`);
    }
    for (const sourceReference of response.sourceReferences) if (!allowedSourceReferences.has(sourceReference)) errors.push(`scenarios/${scenario.id}/expected/declaredResponse/sourceReferences: unknown source reference`);
    if (readActions.has(scenario.input.action)) {
      if (scenario.exampleKind !== "checked-reference-read") errors.push(`scenarios/${scenario.id}/exampleKind: read must be checked`);
      const derived = deriveReadScenario(fixture, scenario, context);
      if (scenario.expected.outcome !== derived.outcome) errors.push(`scenarios/${scenario.id}/expected: derived outcome is ${derived.outcome}`);
      if (JSON.stringify(response) !== JSON.stringify(derived.declaredResponse)) errors.push(`scenarios/${scenario.id}/expected/declaredResponse: derived response differs from reference facts`);
      for (const effect of ["no business transition", "no committed business event"]) if (!scenario.expected.forbiddenEffects.includes(effect)) errors.push(`scenarios/${scenario.id}/expected/forbiddenEffects: read must declare ${effect}`);
    } else if (scenario.exampleKind !== "mutation-contract-only") errors.push(`scenarios/${scenario.id}/exampleKind: mutation expectation is outside read evaluator`);
  }
  const scenarioIds = new Set(fixture.scenarios.map((scenario) => scenario.id));
  for (const scenarioId of requiredIdentityProjectScenarioIds) if (!scenarioIds.has(scenarioId)) errors.push(`scenarios: missing required coverage ${scenarioId}`);
  for (const dependency of requiredIdentityProjectUnresolvedDependencies) if (!fixture.unresolvedDependencies.includes(dependency)) errors.push(`unresolvedDependencies: missing ${dependency}`);
  if (!fixture.provenance.decisions.includes("DEC-24")) errors.push("provenance/decisions: DEC-24 is required");
  return errors;
}

export function validateIdentityProjectContracts({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(identityProjectFixturePath), ...overrideFixture };
  try {
    const ajv = createValidator();
    const validateFixture = ajv.getSchema(identityProjectFixtureSchemaId);
    if (!validateFixture) return [`Missing schema ${identityProjectFixtureSchemaId}`];
    if (!validateFixture(fixture)) return validateFixture.errors.map((error) => `identity-project fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return checkIdentityProjectReferences(fixture);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const pl01Coverage = validatePl01CoverageForCi();
  if (pl01Coverage.ownerReviewRequired.length) {
    console.warn(`PL-01 owner-review-required evidence drift (not accepted or resolved):\n${pl01Coverage.ownerReviewRequired.map((diagnostic) => `- ${diagnostic}`).join("\n")}`);
  }
  const suites = [
    ["foundation", validateContracts()],
    ["audit-event", validateAuditEventFixture()],
    ["access-delegation", validateAccessDelegation()],
    ["company-verification-recovery", validateCompanyVerificationRecovery()],
    ["company-event-notification", validateCompanyEventNotification()],
    ["first-administrator", validateFirstAdministrator()],
    ["session-protected-administration", validateSessionProtectedAdministration()],
    ["identity-project", validateIdentityProjectContracts()],
    ["identity-project-api", validateApiContracts()],
    ["api-route-openapi-coverage", validateApiRouteOpenApiCoverage({ acceptedGaps: readAcceptedRouteOpenApiGaps() })],
    ["grant-discipline", validateGrantDiscipline()],
    ["workflow-foundation", validateWorkflowCommon()],
    ["design", validateDesign()],
    ["tender", validateTenderContracts()],
    ["contracts-phase", validateContractsPhase()],
    ["site", validateSiteContracts()],
    ["payments-closeout", validatePaymentsCloseoutContracts()],
    ["communications", validateCommunications()],
    ["phase-integration", validatePhaseIntegration()],
    ["pl-01-coverage", pl01Coverage.errors],
    ["controlled-evidence", validateControlledEvidence()],
  ];
  const failures = suites.filter(([, errors]) => errors.length > 0);
  if (failures.length > 0) {
    console.error(`Contract validation failed:\n${failures.map(([name, errors]) => `- ${name}: ${errors.join(`\n- ${name}: `)}`).join("\n")}`);
    process.exitCode = 1;
  } else {
    console.log("Contract validation passed: foundation, access delegation, company verification/recovery, company-event notification, first-administrator, session/protected administration, identity-project, v3 grant discipline, API, workflow, every phase, Communications, and the all-five integration fixture are coherent.");
  }
}
