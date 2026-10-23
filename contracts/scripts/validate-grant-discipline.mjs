import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractRoot, "schemas");
const fixturePath = join(contractRoot, "fixtures", "grant-discipline.fixture.json");
const fixtureSchemaId = "https://blueprint-authority.local/contracts/grant-discipline-fixture/v1";
export const designDisciplines = Object.freeze(readJson(join(schemaDirectory, "design-discipline.schema.json")).$defs.DesignDiscipline.enum);
const convertibleDisciplines = new Map([["Architectural", "architectural"], ["Structural", "structural"]]);
const legacyAjv = new Ajv2020({ allErrors: true, strict: true });
addFormats(legacyAjv);
const validLegacyGrant = legacyAjv.compile(readJson(join(schemaDirectory, "scope-grant.schema.json")));

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of readdirSync(schemaDirectory).filter((item) => item.endsWith(".json")).sort()) ajv.addSchema(readJson(join(schemaDirectory, name)));
  return ajv;
}

function inEffectiveRange(record, now) {
  return Date.parse(record.effectiveFrom) < now && now < Date.parse(record.effectiveUntil);
}

function includesRecordState(recordStates, recordState) {
  return recordStates.includes("ALL_RECORD_STATES") || recordStates.includes(recordState);
}

// This helper is deliberately shared by direct Design reads and permitted-project
// evaluation. It accepts one complete v3 grant only; it never assembles fields
// from separate grants or infers a child discipline from MEP metadata.
export function matchesCompleteDesignGrant(fixture, { principal, project, grant, request }) {
  const now = Date.parse(fixture.clock.now);
  const role = fixture.roles.find((item) => item.id === grant?.roleId);
  if (!principal || principal.status !== "active" || !project || !grant || !role) return false;
  if (grant.customerUserId !== principal.id || grant.companyId !== principal.companyId || grant.status !== "active") return false;
  if (!inEffectiveRange(grant, now) || !grant.permissionIds.includes(request.action) || !role.permissionIds.includes(request.action)) return false;
  if (grant.scope.kind !== "project" || grant.scope.projectId !== project.id) return false;
  if (grant.context.phase !== "Design" || !grant.context.designDisciplines.includes(request.discipline)) return false;
  if (!includesRecordState(grant.restrictions.recordStates, request.recordState)) return false;
  if (role.roleFamily === "Owner") return principal.companyId === project.ownerCompanyId;
  if (role.roleFamily !== "Consultant") return false;
  return fixture.designAppointments.some((appointment) =>
    appointment.projectId === project.id && appointment.consultantCompanyId === principal.companyId &&
    appointment.authorisedRoleIds.includes(grant.roleId) && appointment.status === "effective" && inEffectiveRange(appointment, now));
}

export function findCompleteDesignGrant(fixture, authority, request) {
  const snapshot = fixture.snapshots.find((item) => item.id === authority.snapshotId);
  const principal = fixture.principals.find((item) => item.id === authority.principalId);
  const project = fixture.projects.find((item) => item.id === request.projectId);
  if (!snapshot || !principal || !project || snapshot.principalId !== principal.id || snapshot.authorityState !== "current" || snapshot.projectionGeneration !== fixture.projectionGeneration) return undefined;
  return snapshot.grantIds
    .map((id) => fixture.grants.find((item) => item.id === id))
    .find((grant) => matchesCompleteDesignGrant(fixture, { principal, project, grant, request }));
}

export function deriveDesignReadOutcome(fixture, scenario) {
  return findCompleteDesignGrant(fixture, scenario.authority, scenario.request) ? "allowed" : "denied";
}

// V2 remains authoritative for legacy reads. This is an explicit opt-in data
// conversion proposal for the two vocabulary values whose meaning is unchanged.
export function convertLegacyDesignGrant(legacyGrant) {
  if (!validLegacyGrant(legacyGrant)) return { ok: false, reason: "unsupported-legacy-design-grant" };
  const restrictions = legacyGrant?.restrictions;
  const legacyDiscipline = restrictions?.disciplines;
  if (!Array.isArray(restrictions?.phases) || restrictions.phases.length !== 1 || restrictions.phases[0] !== "Design" || !Array.isArray(legacyDiscipline) || legacyDiscipline.length === 0 || !legacyDiscipline.every((discipline) => convertibleDisciplines.has(discipline))) {
    return { ok: false, reason: "unsupported-legacy-design-grant" };
  }
  const { restrictions: ignoredRestrictions, ...preserved } = legacyGrant;
  return {
    ok: true,
    grant: {
      ...preserved,
      context: { phase: "Design", designDisciplines: legacyDiscipline.map((discipline) => convertibleDisciplines.get(discipline)) },
      restrictions: { recordStates: [...restrictions.recordStates] },
    },
  };
}

function checkReferences(fixture) {
  const errors = [];
  const companies = new Set(fixture.companies.map((item) => item.id));
  const principals = new Map(fixture.principals.map((item) => [item.id, item]));
  const projects = new Set(fixture.projects.map((item) => item.id));
  const roles = new Map(fixture.roles.map((item) => [item.id, item]));
  const grants = new Map(fixture.grants.map((item) => [item.id, item]));
  for (const [name, items] of [["projects", fixture.projects], ["grants", fixture.grants], ["snapshots", fixture.snapshots]]) {
    if (new Set(items.map((item) => item.id)).size !== items.length) errors.push(`${name}: duplicate id`);
  }
  for (const principal of fixture.principals) if (!companies.has(principal.companyId)) errors.push(`principals/${principal.id}: unknown company`);
  for (const project of fixture.projects) if (!companies.has(project.ownerCompanyId)) errors.push(`projects/${project.id}: unknown Owner company`);
  for (const appointment of fixture.designAppointments) {
    if (!projects.has(appointment.projectId)) errors.push(`designAppointments/${appointment.id}: unknown project`);
    if (!companies.has(appointment.consultantCompanyId)) errors.push(`designAppointments/${appointment.id}: unknown company`);
    if (!inEffectiveRange(appointment, Date.parse(fixture.clock.now))) errors.push(`designAppointments/${appointment.id}: appointment is not current`);
    for (const roleId of appointment.authorisedRoleIds) if (!roles.has(roleId)) errors.push(`designAppointments/${appointment.id}: unknown role ${roleId}`);
  }
  for (const grant of fixture.grants) {
    const principal = principals.get(grant.customerUserId);
    if (!principal || principal.companyId !== grant.companyId) errors.push(`grants/${grant.id}: principal/company mismatch`);
    if (!companies.has(grant.companyId)) errors.push(`grants/${grant.id}: unknown company`);
    if (!principals.has(grant.grantorCustomerUserId)) errors.push(`grants/${grant.id}: unknown grantor`);
    if (!roles.has(grant.roleId)) errors.push(`grants/${grant.id}: unknown role`);
    if (grant.scope.kind === "project" && !projects.has(grant.scope.projectId)) errors.push(`grants/${grant.id}: unknown project`);
  }
  for (const snapshot of fixture.snapshots) {
    if (!principals.has(snapshot.principalId)) errors.push(`snapshots/${snapshot.id}: unknown principal`);
    if (snapshot.projectionGeneration !== fixture.projectionGeneration) errors.push(`snapshots/${snapshot.id}: stale projection generation`);
    for (const grantId of snapshot.grantIds) if (!grants.has(grantId)) errors.push(`snapshots/${snapshot.id}: unknown grant ${grantId}`);
  }
  for (const apiCase of fixture.apiCases) {
    const snapshot = fixture.snapshots.find((item) => item.id === apiCase.authority.snapshotId);
    if (!principals.has(apiCase.authority.principalId) || !snapshot || snapshot.principalId !== apiCase.authority.principalId) errors.push(`apiCases/${apiCase.id}: principal/snapshot mismatch`);
    if (apiCase.sourceChange && (!snapshot?.grantIds.includes(apiCase.sourceChange.revokeGrantId) || grants.get(apiCase.sourceChange.revokeGrantId)?.status !== "active" || apiCase.sourceChange.projectionGeneration <= fixture.projectionGeneration)) errors.push(`apiCases/${apiCase.id}: invalid current-grant revocation source change`);
  }
  for (const scenario of fixture.scenarios) {
    const derived = deriveDesignReadOutcome(fixture, scenario);
    if (derived !== scenario.expected.outcome) errors.push(`scenarios/${scenario.id}: derived outcome is ${derived}`);
  }
  for (const id of ["DESIGN-ARCHITECTURAL-ALLOWED", "DESIGN-STRUCTURAL-ALLOWED", "DESIGN-MEP-ALLOWED", "DESIGN-LOW-CURRENT-ALLOWED", "DESIGN-CIVIL-ALLOWED", "DESIGN-OWNER-MEP-ALLOWED", "DESIGN-SECOND-PROJECT-ALLOWED", "DESIGN-WRONG-DISCIPLINE-DENIED", "DESIGN-WRONG-PROJECT-DENIED", "DESIGN-ABSENT-GRANT-DENIED", "DESIGN-EXPIRED-GRANT-DENIED", "DESIGN-REVOKED-GRANT-DENIED", "DESIGN-MISSING-APPOINTMENT-DENIED", "DESIGN-WRONG-COMPANY-DENIED"]) {
    if (!fixture.scenarios.some((scenario) => scenario.id === id)) errors.push(`scenarios: missing ${id}`);
  }
  for (const legacyCase of fixture.legacyConversionCases) {
    const converted = convertLegacyDesignGrant(legacyCase.legacyGrant);
    if (["LEGACY-ARCHITECTURAL", "LEGACY-STRUCTURAL", "LEGACY-BOTH"].includes(legacyCase.id) && !converted.ok) errors.push(`legacyConversionCases/${legacyCase.id}: compatible conversion rejected`);
    if (!["LEGACY-ARCHITECTURAL", "LEGACY-STRUCTURAL", "LEGACY-BOTH"].includes(legacyCase.id) && converted.ok) errors.push(`legacyConversionCases/${legacyCase.id}: unsupported conversion accepted`);
  }
  for (const id of ["LEGACY-ARCHITECTURAL", "LEGACY-STRUCTURAL", "LEGACY-BOTH", "LEGACY-MECHANICAL", "LEGACY-ELECTRICAL", "LEGACY-PLUMBING", "LEGACY-WILDCARD", "LEGACY-MIXED"]) {
    if (!fixture.legacyConversionCases.some((legacyCase) => legacyCase.id === id)) errors.push(`legacyConversionCases: missing ${id}`);
  }
  return errors;
}

export function validateGrantDiscipline({ overrideFixture = {} } = {}) {
  const fixture = { ...readJson(fixturePath), ...overrideFixture };
  try {
    const validate = createValidator().getSchema(fixtureSchemaId);
    if (!validate) return [`Missing schema ${fixtureSchemaId}`];
    if (!validate(fixture)) return validate.errors.map((error) => `grant-discipline fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`Schema compilation failed: ${error.message}`];
  }
  return checkReferences(fixture);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateGrantDiscipline();
  if (errors.length > 0) {
    console.error(`Grant discipline validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log("Grant discipline validation passed: v3 Design vocabulary, complete grants, appointments, and conversion boundaries are coherent.");
  }
}
