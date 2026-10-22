import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractRoot, "schemas");
const sourceFixturePath = join(contractRoot, "fixtures", "identity-project-access.fixture.json");
const apiFixturePath = join(contractRoot, "fixtures", "identity-project-api.fixture.json");
const apiFixtureSchemaId = "https://blueprint-authority.local/contracts/identity-project-api-fixture/v1";
const redoclyCliPath = join(contractRoot, "node_modules", "@redocly", "cli", "bin", "cli.js");
const errorByStatus = {
  400: ["INVALID_REQUEST", "Request is invalid.", false],
  401: ["UNAUTHENTICATED", "Authentication is required.", false],
  403: ["UNSUPPORTED_PRINCIPAL", "This principal is not supported.", false],
  404: ["PROJECT_NOT_FOUND", "Project not found.", false],
  503: ["SOURCE_UNAVAILABLE", "Required source is unavailable.", true],
};

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function createFixtureValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const schemas = readdirSync(schemaDirectory).filter((name) => name.endsWith(".json")).sort().map((name) => readJson(join(schemaDirectory, name)));
  for (const schema of schemas) ajv.addSchema(schema);
  return ajv;
}

function bundleOpenApi() {
  const bundleDirectory = mkdtempSync(join(tmpdir(), "blueprint-authority-openapi-"));
  const bundlePath = join(bundleDirectory, "v1.bundle.json");
  try {
    execFileSync(process.execPath, [redoclyCliPath, "bundle", "openapi/v1.yaml", "--dereferenced", "--output", bundlePath, "--ext", "json"], {
      cwd: contractRoot,
      stdio: "pipe",
    });
    return readJson(bundlePath);
  } finally {
    rmSync(bundleDirectory, { recursive: true, force: true });
  }
}

function operationById(document, operationId) {
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      if (pathItem[method]?.operationId === operationId) return { path, pathItem, operation: pathItem[method] };
    }
  }
  return undefined;
}

function validateResponseBody(document, operation, response, body) {
  const responseDefinition = operation.responses[String(response.status)];
  const schema = responseDefinition?.content?.["application/json"]?.schema;
  if (!schema) return [`response ${response.status}: application/json schema is absent`];
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  return validate(body) ? [] : validate.errors.map((error) => `response${error.instancePath || "/"}: ${error.message}`);
}

function validateRequest(operationRecord, request) {
  const errors = [];
  const { pathItem, operation } = operationRecord;
  const parameters = [...(pathItem.parameters || []), ...(operation.parameters || [])];
  const allowedPath = new Set(parameters.filter((parameter) => parameter.in === "path").map((parameter) => parameter.name));
  const allowedQuery = new Set(parameters.filter((parameter) => parameter.in === "query").map((parameter) => parameter.name));
  for (const field of Object.keys(request.path)) if (!allowedPath.has(field)) errors.push(`request/path/${field}: undeclared path parameter`);
  for (const field of Object.keys(request.query)) if (!allowedQuery.has(field)) errors.push(`request/query/${field}: undeclared query parameter`);
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const parameter of parameters) {
    const values = parameter.in === "path" ? request.path : request.query;
    const value = values[parameter.name];
    if (value === undefined) {
      if (parameter.required) errors.push(`request/${parameter.in}/${parameter.name}: required parameter is absent`);
      continue;
    }
    const validate = ajv.compile(parameter.schema);
    if (!validate(value)) errors.push(...validate.errors.map((error) => `request/${parameter.in}/${parameter.name}${error.instancePath}: ${error.message}`));
  }
  return errors;
}

function containsRestriction(values, value, allToken) {
  return values.includes(allToken) || (value !== undefined && values.includes(value));
}

export function derivePermittedProjectIds(sourceFixture, authority, query) {
  const snapshot = sourceFixture.accessSnapshots.find((item) => item.id === authority.snapshotId);
  const principal = sourceFixture.customerUsers.find((item) => item.id === authority.principalId);
  if (!snapshot || !principal || authority.principalKind !== "customer-user" || snapshot.principalKind !== authority.principalKind || snapshot.principalId !== principal.id || principal.status !== "active" || snapshot.authorityState !== "current" || snapshot.projectionGeneration !== sourceFixture.projectionGeneration) return [];
  const now = Date.parse(sourceFixture.clock.now);
  const overrideFor = (grant) => authority.restrictionOverrides?.[grant.id] || {};
  const visible = new Set();
  for (const grantId of snapshot.grantIds) {
    const grant = sourceFixture.grants.find((item) => item.id === grantId);
    if (!grant || grant.customerUserId !== principal.id || grant.companyId !== principal.companyId || grant.status !== "active" || !grant.permissionIds.includes("project.read") || grant.scope.kind !== "project") continue;
    if (!(Date.parse(grant.effectiveFrom) < now && now < Date.parse(grant.effectiveUntil))) continue;
    const restrictions = { ...grant.restrictions, ...overrideFor(grant) };
    if (!containsRestriction(restrictions.phases, query.phase, "ALL_PHASES")) continue;
    if (!containsRestriction(restrictions.disciplines, query.discipline, "ALL_DISCIPLINES")) continue;
    if (!containsRestriction(restrictions.recordStates, authority.recordState, "ALL_RECORD_STATES")) continue;
    visible.add(grant.scope.projectId);
  }
  return [...visible].sort();
}

function projectReference(project) {
  return { id: project.id, label: project.label, record_version: project.recordVersion };
}

function checkCaseSemantics(sourceFixture, fixtureCase) {
  const errors = [];
  const { authority, request, response } = fixtureCase;
  if ("recordState" in request.query || "record_state" in request.query) errors.push("request/query: caller-supplied record state is forbidden");
  if (response.status in errorByStatus) {
    const [code, message, retryable] = errorByStatus[response.status];
    if (response.body.error?.code !== code || response.body.error?.message !== message || response.body.error?.retryable !== retryable) errors.push(`response ${response.status}: safe error mapping differs from contract`);
    if (response.status !== 400 && "field_errors" in (response.body.error || {})) errors.push(`response ${response.status}: field errors are only permitted for 400`);
    if (response.status === 400 && !response.body.error?.field_errors?.length) errors.push("response 400: bounded field errors are required");
  }
  if (response.body.meta?.data_as_of !== sourceFixture.clock.now || response.body.meta?.source_version !== sourceFixture.projectionGeneration) errors.push("response meta: source timestamp or version differs from fixture facts");
  if (request.operationId === "getCurrentUser" && response.status !== 401 && response.status !== 503) {
    const user = sourceFixture.customerUsers.find((item) => item.id === authority.principalId);
    if (authority.principalKind === "platform-principal") {
      if (response.status !== 403) errors.push("platform principal: customer /me must be unsupported");
    } else if (user && response.status === 200) {
      const expected = { id: user.id, label: user.label, company_id: user.companyId, record_version: user.recordVersion };
      if (JSON.stringify(response.body.data) !== JSON.stringify(expected)) errors.push("current user response: differs from source identity facts");
    }
    return errors;
  }
  if (!request.operationId.includes("PermittedProject") || response.status === 400 || response.status === 401 || response.status === 403 || response.status === 503) return errors;
  const visibleIds = derivePermittedProjectIds(sourceFixture, authority, request.query);
  const visibleProjects = visibleIds.map((id) => sourceFixture.projects.find((project) => project.id === id)).filter(Boolean).map(projectReference);
  if (request.operationId === "listPermittedProjects") {
    if (response.status !== 200) errors.push("project list: an authorized customer must receive a permitted page");
    const requestedPageSize = request.query.page_size ?? 25;
    if (response.status === 200 && (response.body.page?.item_count !== response.body.data?.length || response.body.data?.length > requestedPageSize || JSON.stringify(response.body.data) !== JSON.stringify(visibleProjects))) errors.push("project list: response is not the deduplicated, filtered permitted page");
  } else {
    const projectId = request.path.projectId;
    const allowed = visibleIds.includes(projectId);
    if (allowed && response.status !== 200) errors.push("project detail: permitted record was not returned");
    if (!allowed && response.status !== 404) errors.push("project detail: inaccessible record must use safe not-found response");
    if (allowed && JSON.stringify(response.body.data) !== JSON.stringify(projectReference(sourceFixture.projects.find((project) => project.id === projectId)))) errors.push("project detail: response differs from minimal permitted vocabulary");
  }
  return errors;
}

export function validateApiContracts({ overrideFixture = {} } = {}) {
  const apiFixture = { ...readJson(apiFixturePath), ...overrideFixture };
  const errors = [];
  try {
    const validateFixture = createFixtureValidator().getSchema(apiFixtureSchemaId);
    if (!validateFixture) return [`Missing schema ${apiFixtureSchemaId}`];
    if (!validateFixture(apiFixture)) return validateFixture.errors.map((error) => `api fixture${error.instancePath || "/"}: ${error.message}`);
  } catch (error) {
    return [`API fixture schema compilation failed: ${error.message}`];
  }
  const sourceFixture = readJson(sourceFixturePath);
  const sourceScenarios = new Set(sourceFixture.scenarios.map((scenario) => scenario.id));
  for (const required of ["BA-C01", "BA-C02", "BA-C03", "BA-C08", "BA-C09", "DEC-24"]) if (!apiFixture.provenance.criteria.includes(required)) errors.push(`provenance/criteria: ${required} is required`);
  let document;
  try {
    document = bundleOpenApi();
  } catch (error) {
    return [`OpenAPI bundle failed: ${error.message}`];
  }
  const operationIds = new Set();
  for (const fixtureCase of apiFixture.cases) {
    if (operationIds.has(fixtureCase.id)) errors.push(`cases: duplicate id ${fixtureCase.id}`);
    operationIds.add(fixtureCase.id);
    for (const scenarioId of fixtureCase.sourceScenarioIds) if (!sourceScenarios.has(scenarioId)) errors.push(`cases/${fixtureCase.id}/sourceScenarioIds: unknown ${scenarioId}`);
    const operation = operationById(document, fixtureCase.request.operationId);
    if (!operation) {
      errors.push(`cases/${fixtureCase.id}: unknown operation ${fixtureCase.request.operationId}`);
      continue;
    }
    if (JSON.stringify(operation.operation.security) !== JSON.stringify([{ BearerAuth: [] }])) errors.push(`cases/${fixtureCase.id}: operation must require the sole BearerAuth scheme`);
    const requestErrors = validateRequest(operation, fixtureCase.request);
    if (fixtureCase.response.status === 400) {
      if (requestErrors.length === 0) errors.push(`cases/${fixtureCase.id}: 400 example does not contain invalid request input`);
    } else {
      errors.push(...requestErrors.map((error) => `cases/${fixtureCase.id}/${error}`));
    }
    errors.push(...validateResponseBody(document, operation.operation, fixtureCase.response, fixtureCase.response.body).map((error) => `cases/${fixtureCase.id}/${error}`));
    errors.push(...checkCaseSemantics(sourceFixture, fixtureCase).map((error) => `cases/${fixtureCase.id}/${error}`));
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateApiContracts();
  if (errors.length > 0) {
    console.error(`API contract validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log("API contract validation passed: bundled OpenAPI, exact HTTP examples, and derived permitted-project visibility are coherent.");
  }
}
