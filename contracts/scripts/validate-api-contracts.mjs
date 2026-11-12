import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { designDisciplines, findCompleteDesignGrant, validateGrantDiscipline } from "./validate-grant-discipline.mjs";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const schemaDirectory = join(contractRoot, "schemas");
const sourceFixturePath = join(contractRoot, "fixtures", "identity-project-access.fixture.json");
const apiFixturePath = join(contractRoot, "fixtures", "identity-project-api.fixture.json");
const designFixturePath = join(contractRoot, "fixtures", "grant-discipline.fixture.json");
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

function checkDocument(document) {
  const errors = [];
  if (document.openapi !== "3.1.0" || document.jsonSchemaDialect !== "https://json-schema.org/draft/2020-12/schema") errors.push("OpenAPI: expected 3.1 with JSON Schema 2020-12 dialect");
  if (document.servers?.some((server) => /\/api\/v1\/?$/.test(server.url))) errors.push("OpenAPI: API prefix is duplicated in server URL");
  const required = [
    ["/api/v1/me", "getCurrentUser", ["200", "400", "401", "403", "503"]],
    ["/api/v1/me/access-grants", "listCurrentAccountAccessGrantRecords", ["200", "401", "403", "503"]],
    ["/api/v1/projects", "listPermittedProjects", ["200", "400", "401", "403", "503"]],
    ["/api/v1/projects/{projectId}", "getPermittedProject", ["200", "400", "401", "403", "404", "503"]],
  ];
  const ids = new Set();
  for (const [path, item] of Object.entries(document.paths || {})) {
    for (const [method, operation] of Object.entries(item)) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
      if (!operation.operationId || ids.has(operation.operationId)) errors.push(`OpenAPI: missing or duplicate operationId at ${path}`);
      ids.add(operation.operationId);
      if (method === "get" && operation.requestBody) errors.push(`OpenAPI: GET body at ${path}`);
    }
  }
  for (const [path, id, statuses] of required) {
    const operation = document.paths?.[path]?.get;
    if (!operation || operation.operationId !== id) { errors.push(`OpenAPI: missing required GET ${path}`); continue; }
    if (JSON.stringify(operation.security) !== JSON.stringify([{ BearerAuth: [] }])) errors.push(`OpenAPI: ${path} must require sole BearerAuth`);
    for (const status of statuses) if (!operation.responses?.[status]?.content?.["application/json"]?.schema) errors.push(`OpenAPI: ${path} ${status} needs JSON schema`);
    const successName = id === "getCurrentUser" ? "CurrentUserEnvelope"
      : id === "listCurrentAccountAccessGrantRecords" ? "CurrentAccountAccessGrantsEnvelope"
        : id === "listPermittedProjects" ? "PermittedProjectListEnvelope" : "PermittedProjectEnvelope";
    for (const status of statuses) {
      const expectedName = status === "200" ? successName : "ApiErrorEnvelope";
      const actual = operation.responses?.[status]?.content?.["application/json"]?.schema;
      if (actual && !isDeepStrictEqual(actual, document.components?.schemas?.[expectedName])) errors.push(`OpenAPI: ${path} ${status} must use ${expectedName}`);
    }
  }
  const issueGrant = document.paths?.["/api/v1/access-grants"]?.post;
  if (!issueGrant || issueGrant.operationId !== "issueScopedAccessGrant") {
    errors.push("OpenAPI: missing required POST /api/v1/access-grants issueScopedAccessGrant");
  } else {
    if (JSON.stringify(issueGrant.security) !== JSON.stringify([{ BearerAuth: [] }])) errors.push("OpenAPI: scoped grant issuance must require sole BearerAuth");
    if (!issueGrant.requestBody?.content?.["application/json"]?.schema) errors.push("OpenAPI: scoped grant issuance needs a JSON request schema");
    if (!issueGrant.responses?.["201"]?.content?.["application/json"]?.schema) errors.push("OpenAPI: scoped grant issuance needs a JSON 201 response schema");
    if (!issueGrant.responses?.["409"]?.content?.["application/json"]?.schema) errors.push("OpenAPI: scoped grant issuance needs a JSON 409 idempotency-conflict schema");
  }
  for (const path of ["/api/v1/projects", "/api/v1/projects/{projectId}"]) {
    const parameters = [...(document.paths?.[path]?.parameters || []), ...(document.paths?.[path]?.get?.parameters || [])];
    const designDiscipline = parameters.find((parameter) => parameter.in === "query" && parameter.name === "design_discipline");
    if (!designDiscipline || !isDeepStrictEqual(designDiscipline.schema?.enum, designDisciplines)) errors.push(`OpenAPI: ${path} must expose the closed Design discipline selector`);
  }
  if (!document.components?.schemas?.ApiFieldError?.properties?.field?.enum?.includes("design_discipline")) errors.push("OpenAPI: invalid Design selector needs a safe field error");
  for (const [name, fields] of [
    ["CurrentCustomerUser", ["id", "label", "company_id", "company_types", "record_version"]],
    ["ProjectReadReference", ["id", "label", "record_version"]],
    ["ProjectRegionalSettings", ["settings_version", "timezone", "currency", "country", "ui_locale", "can_manage"]],
    ["PermittedProjectDetail", ["id", "label", "record_version", "settings"]],
    ["RequestMetadata", ["correlation_id", "data_as_of", "source_version"]],
    ["PermittedProjectPage", ["item_count"]],
    ["ApiFieldError", ["field", "code"]],
    ["ApiError", ["code", "message", "retryable"]],
    ["CurrentUserEnvelope", ["data", "meta"]],
    ["PermittedProjectEnvelope", ["data", "meta"]],
    ["PermittedProjectListEnvelope", ["data", "page", "meta"]],
    ["ApiErrorEnvelope", ["error", "meta"]],
  ]) {
    const schema = document.components?.schemas?.[name];
    if (schema?.additionalProperties !== false || !fields.every((field) => schema.required?.includes(field)) || Object.keys(schema.properties || {}).some((field) => !fields.includes(field) && !(name === "PermittedProjectPage" && field === "next_cursor") && !(name === "ApiError" && field === "field_errors"))) errors.push(`OpenAPI: ${name} public schema must remain closed and minimal`);
  }
  const health = document.paths?.["/api/v1/health"]?.get;
  if (health?.operationId !== "getHealth" || JSON.stringify(health.security) !== "[]" || !health.responses?.["200"] || !health.responses?.["503"]) errors.push("OpenAPI: public health operation changed");
  if (document.components?.securitySchemes?.BearerAuth?.scheme !== "bearer") errors.push("OpenAPI: bearer scheme missing");
  return errors;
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

// A cursor locates an ID in the ordered collection; it never proves access.
// The API implementation may use a different opaque encoding, but it must bind
// the same actor, selectors and page size and recheck grants on every request.
export function cursorFor(principalId, query, pageSize, lastProjectId) {
  const context = query.design_discipline === undefined
    ? JSON.stringify([principalId, query.phase ?? null, query.discipline ?? null, pageSize, lastProjectId])
    : JSON.stringify([principalId, query.phase ?? null, query.discipline ?? null, query.design_discipline, pageSize, lastProjectId]);
  return `c1_${createHash("sha256").update(context).digest("base64url")}`;
}

function cursorMarker(sourceFixture, principalId, query, pageSize) {
  if (query.cursor === undefined) return { marker: undefined };
  if (!/^c1_[A-Za-z0-9_-]{43}$/.test(query.cursor)) return { error: "malformed cursor" };
  const marker = sourceFixture.projects.find((project) => cursorFor(principalId, query, pageSize, project.id) === query.cursor)?.id;
  return marker ? { marker } : { error: "foreign or context-mismatched cursor" };
}

export function derivePermittedProjectIds(sourceFixture, authority, query) {
  if (query.design_discipline !== undefined) {
    if (validateDesignSelector(query).length > 0 || !Array.isArray(sourceFixture.snapshots)) return [];
    return derivePermittedDesignProjectIds(sourceFixture, authority, query);
  }
  const snapshot = sourceFixture.accessSnapshots.find((item) => item.id === authority.snapshotId);
  const principal = sourceFixture.customerUsers.find((item) => item.id === authority.principalId);
  if (!snapshot || !principal || authority.principalKind !== "customer-user" || snapshot.principalKind !== authority.principalKind || snapshot.principalId !== principal.id || principal.status !== "active" || snapshot.authorityState !== "current" || snapshot.projectionGeneration !== sourceFixture.projectionGeneration) return [];
  const now = Date.parse(sourceFixture.clock.now);
  const roles = new Map(sourceFixture.roles.map((role) => [role.id, role]));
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
    const project = sourceFixture.projects.find((item) => item.id === grant.scope.projectId);
    const role = roles.get(grant.roleId);
    if (!project || !role || !role.permissionIds.includes("project.read")) continue;
    if (role.roleFamily === "Owner" && principal.companyId !== project.ownerCompanyId) continue;
    if (role.roleFamily === "Consultant" && !sourceFixture.foreignReferences.designAppointments.some((appointment) =>
      appointment.projectId === project.id && appointment.consultantCompanyId === principal.companyId &&
      appointment.authorisedRoleIds.includes(grant.roleId) && appointment.status === "effective" &&
      Date.parse(appointment.effectiveFrom) < now && now < Date.parse(appointment.effectiveUntil))) continue;
    if (role.roleFamily !== "Owner" && role.roleFamily !== "Consultant") continue;
    visible.add(grant.scope.projectId);
  }
  return [...visible].sort();
}

export function validateDesignSelector(query) {
  if (query.design_discipline === undefined) return [];
  if (query.phase !== "Design") return ["design_discipline requires phase=Design"];
  if (query.discipline !== undefined) return ["design_discipline cannot be combined with discipline"];
  if (!designDisciplines.includes(query.design_discipline)) return ["design_discipline must be an approved Design discipline"];
  return [];
}

// The v3 list/detail predicate delegates its grant, timing, role, project, and
// appointment match to the same helper as direct Design reads. Legacy queries
// continue to use derivePermittedProjectIds unchanged.
export function derivePermittedDesignProjectIds(sourceFixture, authority, query) {
  if (validateDesignSelector(query).length > 0) return [];
  const request = { action: "project.read", discipline: query.design_discipline, recordState: authority.recordState ?? "project-read" };
  return sourceFixture.projects
    .filter((project) => findCompleteDesignGrant(sourceFixture, authority, { ...request, projectId: project.id }))
    .map((project) => project.id)
    .sort();
}

export function derivePermittedDesignPage(sourceFixture, authority, query) {
  const selectorErrors = validateDesignSelector(query);
  if (selectorErrors.length > 0) return { error: selectorErrors[0] };
  const pageSize = query.page_size ?? 25;
  const cursor = cursorMarker(sourceFixture, authority.principalId, query, pageSize);
  if (cursor.error) return { error: cursor.error };
  const visible = derivePermittedDesignProjectIds(sourceFixture, authority, query)
    .map((id) => sourceFixture.projects.find((project) => project.id === id)).filter(Boolean).map(projectReference)
    .filter((project) => cursor.marker === undefined || project.id > cursor.marker);
  const data = visible.slice(0, pageSize);
  return { data, page: { item_count: data.length, next_cursor: visible.length > pageSize ? cursorFor(authority.principalId, query, pageSize, data.at(-1).id) : null } };
}

function projectReference(project) {
  return { id: project.id, label: project.label, record_version: project.recordVersion };
}

function permittedProjectDetail(project) {
  return {
    ...projectReference(project),
    settings: {
      settings_version: project.settings.settingsVersion,
      timezone: project.settings.timezone,
      currency: project.settings.currency,
      country: project.settings.country ?? null,
      ui_locale: project.settings.uiLocale ?? null,
      can_manage: false,
    },
  };
}

export function derivePermittedPage(sourceFixture, authority, query) {
  const pageSize = query.page_size ?? 25;
  const cursor = cursorMarker(sourceFixture, authority.principalId, query, pageSize);
  if (cursor.error) return { error: cursor.error };
  const visible = derivePermittedProjectIds(sourceFixture, authority, query)
    .map((id) => sourceFixture.projects.find((project) => project.id === id)).filter(Boolean).map(projectReference)
    .filter((project) => cursor.marker === undefined || project.id > cursor.marker);
  const data = visible.slice(0, pageSize);
  return { data, page: { item_count: data.length, next_cursor: visible.length > pageSize ? cursorFor(authority.principalId, query, pageSize, data.at(-1).id) : null } };
}

function checkDesignApiCase(sourceFixture, fixtureCase, operationRecord) {
  const errors = [];
  const { authority, request, response } = fixtureCase;
  const requestErrors = validateRequest(operationRecord, request);
  const selectorErrors = validateDesignSelector(request.query);
  const cursorError = request.operationId === "listPermittedProjects" && request.query.cursor !== undefined
    ? cursorMarker(sourceFixture, authority.principalId, request.query, request.query.page_size ?? 25).error : undefined;
  const invalid = requestErrors.length > 0 || selectorErrors.length > 0 || Boolean(cursorError);
  if (request.query.design_discipline === undefined) errors.push("new Design API case must use design_discipline");
  if (response.body.meta?.data_as_of !== sourceFixture.clock.now || response.body.meta?.source_version !== sourceFixture.projectionGeneration) errors.push("response meta differs from current Design source facts");
  if (invalid) {
    const requestField = requestErrors[0]?.match(/^request\/(?:query|path)\/([^:]+)/)?.[1];
    const field = requestErrors.length > 0
      ? (["projectId", "phase", "discipline", "design_discipline", "cursor", "page_size"].includes(requestField) ? requestField : "request")
      : selectorErrors.length > 0 ? "design_discipline" : "cursor";
    const code = field === "cursor" ? "MALFORMED_CURSOR" : field === "page_size" ? "OUT_OF_RANGE" : "INVALID_VALUE";
    if (response.status !== 400) errors.push("invalid Design request must receive 400");
    if (!response.body.error?.field_errors?.some((item) => item.field === field && item.code === code)) errors.push(`invalid Design request must identify ${field}/${code}`);
  } else if (request.operationId === "listPermittedProjects") {
    const expected = derivePermittedDesignPage(sourceFixture, authority, request.query);
    if (expected.error || response.status !== 200 || !isDeepStrictEqual(response.body.data, expected.data) || !isDeepStrictEqual(response.body.page, expected.page)) errors.push("Design project list differs from current complete-grant predicate");
  } else {
    const projectId = request.path.projectId;
    const allowed = derivePermittedDesignProjectIds(sourceFixture, authority, request.query).includes(projectId);
    const project = sourceFixture.projects.find((item) => item.id === projectId);
    if (allowed && (response.status !== 200 || !isDeepStrictEqual(response.body.data, permittedProjectDetail(project)))) errors.push("permitted Design detail differs from current project facts");
    if (!allowed && response.status !== 404) errors.push("inaccessible Design detail must use safe 404");
  }
  if (response.status !== 200) {
    const [code, message, retryable] = errorByStatus[response.status] || [];
    if (response.body.error?.code !== code || response.body.error?.message !== message || response.body.error?.retryable !== retryable || (response.status !== 400 && "field_errors" in (response.body.error || {}))) errors.push("Design error response differs from safe mapping");
  }
  return errors;
}

function sourceForDesignApiCase(fixture, fixtureCase) {
  if (!fixtureCase.sourceChange) return fixture;
  const current = structuredClone(fixture);
  const { revokeGrantId, projectionGeneration } = fixtureCase.sourceChange;
  const grant = current.grants.find((item) => item.id === revokeGrantId);
  const snapshot = current.snapshots.find((item) => item.id === fixtureCase.authority.snapshotId);
  grant.status = "revoked";
  grant.revokedAt = current.clock.now;
  current.projectionGeneration = projectionGeneration;
  snapshot.projectionGeneration = projectionGeneration;
  return current;
}

function checkCaseSemantics(sourceFixture, fixtureCase) {
  const errors = [];
  const { authority, request, response } = fixtureCase;
  if (authority.authenticationState === "missing" || authority.authenticationState === "invalid") {
    if (response.status !== 401) errors.push("authentication: missing or invalid current authentication must receive 401");
  } else if (response.status === 401) errors.push("authentication: valid current authentication must not receive 401");
  if (authority.authenticationState !== "missing" && authority.authenticationState !== "invalid" && authority.principalKind === "platform-principal" && response.status !== 403 && response.status !== 503 && response.status !== 400) errors.push("platform principal: customer API must be unsupported");
  if (authority.principalKind === "customer-user" && response.status === 403) errors.push("customer principal: unsupported-principal response is not applicable");
  if (authority.sourceAvailable === false && response.status !== 503) errors.push("required source: unavailable must receive 503, never an empty success");
  if (authority.sourceAvailable !== false && response.status === 503) errors.push("required source: available fixture facts cannot claim 503");
  if ("recordState" in request.query || "record_state" in request.query) errors.push("request/query: caller-supplied record state is forbidden");
  if (response.status in errorByStatus) {
    const [code, message, retryable] = errorByStatus[response.status];
    if (response.body.error?.code !== code || response.body.error?.message !== message || response.body.error?.retryable !== retryable) errors.push(`response ${response.status}: safe error mapping differs from contract`);
    if (response.status !== 400 && "field_errors" in (response.body.error || {})) errors.push(`response ${response.status}: field errors are only permitted for 400`);
    if (response.status === 400 && !response.body.error?.field_errors?.length) errors.push("response 400: bounded field errors are required");
  }
  const metaSourceVersion = request.operationId === "listCurrentAccountAccessGrantRecords"
    ? sourceFixture.customerUsers.find((item) => item.id === authority.principalId)?.recordVersion
    : sourceFixture.projectionGeneration;
  if (response.body.meta?.data_as_of !== sourceFixture.clock.now || response.body.meta?.source_version !== metaSourceVersion) errors.push("response meta: source timestamp or version differs from fixture facts");
  if (request.operationId === "getCurrentUser" && response.status !== 400 && response.status !== 401 && response.status !== 503) {
    const user = sourceFixture.customerUsers.find((item) => item.id === authority.principalId);
    if (authority.principalKind === "platform-principal") {
      if (response.status !== 403) errors.push("platform principal: customer /me must be unsupported");
    } else if (user && response.status === 200) {
      const company = sourceFixture.companies.find((item) => item.id === user.companyId);
      const expected = { id: user.id, label: user.label, company_id: user.companyId, company_types: company?.companyTypes ?? [], record_version: user.recordVersion };
      if (JSON.stringify(response.body.data) !== JSON.stringify(expected)) errors.push("current user response: differs from source identity facts");
    }
    return errors;
  }
  if (request.operationId === "listCurrentAccountAccessGrantRecords" && ![400, 401, 403, 503].includes(response.status)) {
    const now = Date.parse(sourceFixture.clock.now);
    const expected = sourceFixture.grants
      .filter((grant) => grant.customerUserId === authority.principalId && grant.status === "active"
        && Date.parse(grant.effectiveFrom) <= now && Date.parse(grant.effectiveUntil) > now)
      .map((grant) => ({
        grantId: grant.id,
        roleId: grant.roleId,
        permissionIds: grant.permissionIds,
        scope: {
          kind: grant.scope.kind,
          companyId: grant.scope.companyId ?? null,
          projectId: grant.scope.projectId ?? null,
          tenderId: grant.scope.tenderId ?? null,
          contractId: grant.scope.contractId ?? null,
        },
        context: grant.context ?? {},
        restrictions: grant.restrictions ?? {},
        effectiveFrom: new Date(grant.effectiveFrom).toISOString(),
        effectiveUntil: new Date(grant.effectiveUntil).toISOString(),
        recordVersion: grant.recordVersion,
      }));
    if (response.status !== 200 || !isDeepStrictEqual(response.body.data?.items, expected)) errors.push("current access grant inventory differs from authenticated account's time-effective source records");
    return errors;
  }
  if (!request.operationId.includes("PermittedProject") || response.status === 401 || response.status === 403 || response.status === 503) return errors;
  if (response.status === 400) {
    if (request.operationId === "listPermittedProjects" && request.query.cursor !== undefined && cursorMarker(sourceFixture, authority.principalId, request.query, request.query.page_size ?? 25).error && !response.body.error?.field_errors?.some((item) => item.field === "cursor" && item.code === "MALFORMED_CURSOR")) errors.push("project list: invalid cursor must receive safe 400");
    return errors;
  }
  const visibleIds = derivePermittedProjectIds(sourceFixture, authority, request.query);
  if (request.operationId === "listPermittedProjects") {
    const expected = derivePermittedPage(sourceFixture, authority, request.query);
    if (expected.error) {
      errors.push("project list: invalid cursor must receive safe 400");
      return errors;
    }
    if (response.status !== 200) errors.push("project list: an authorized customer must receive a permitted page");
    if (response.status === 200 && (JSON.stringify(response.body.data) !== JSON.stringify(expected.data) || JSON.stringify(response.body.page) !== JSON.stringify(expected.page))) errors.push("project list: response is not the deduplicated, filtered permitted page");
  } else {
    const projectId = request.path.projectId;
    const allowed = visibleIds.includes(projectId);
    if (allowed && response.status !== 200) errors.push("project detail: permitted record was not returned");
    if (!allowed && response.status !== 404) errors.push("project detail: inaccessible record must use safe not-found response");
    if (allowed && JSON.stringify(response.body.data) !== JSON.stringify(permittedProjectDetail(sourceFixture.projects.find((project) => project.id === projectId)))) errors.push("project detail: response differs from current permitted regional settings");
  }
  return errors;
}

export function validateApiContracts({ overrideFixture = {}, overrideDesignFixture = {}, overrideDocument } = {}) {
  const apiFixture = { ...readJson(apiFixturePath), ...overrideFixture };
  const designFixture = { ...readJson(designFixturePath), ...overrideDesignFixture };
  const errors = [];
  const designFixtureErrors = validateGrantDiscipline({ overrideFixture: overrideDesignFixture });
  if (designFixtureErrors.length > 0) return designFixtureErrors.map((error) => `Design source: ${error}`);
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
    if (overrideDocument) document = overrideDocument(document);
  } catch (error) {
    return [`OpenAPI bundle failed: ${error.message}`];
  }
  errors.push(...checkDocument(document));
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
    const cursorError = fixtureCase.request.operationId === "listPermittedProjects" && fixtureCase.request.query.cursor !== undefined && cursorMarker(sourceFixture, fixtureCase.authority.principalId, fixtureCase.request.query, fixtureCase.request.query.page_size ?? 25).error;
    if (fixtureCase.response.status === 400) {
      if (requestErrors.length === 0 && !cursorError) errors.push(`cases/${fixtureCase.id}: 400 example does not contain invalid request input`);
    } else {
      errors.push(...requestErrors.map((error) => `cases/${fixtureCase.id}/${error}`));
    }
    errors.push(...validateResponseBody(document, operation.operation, fixtureCase.response, fixtureCase.response.body).map((error) => `cases/${fixtureCase.id}/${error}`));
    errors.push(...checkCaseSemantics(sourceFixture, fixtureCase).map((error) => `cases/${fixtureCase.id}/${error}`));
  }
  const designCaseIds = new Set();
  for (const fixtureCase of designFixture.apiCases) {
    if (designCaseIds.has(fixtureCase.id)) errors.push(`Design API cases: duplicate ${fixtureCase.id}`);
    designCaseIds.add(fixtureCase.id);
    const operation = operationById(document, fixtureCase.request.operationId);
    if (!operation) { errors.push(`Design API cases/${fixtureCase.id}: unknown operation`); continue; }
    errors.push(...validateResponseBody(document, operation.operation, fixtureCase.response, fixtureCase.response.body).map((error) => `Design API cases/${fixtureCase.id}/${error}`));
    errors.push(...checkDesignApiCase(sourceForDesignApiCase(designFixture, fixtureCase), fixtureCase, operation).map((error) => `Design API cases/${fixtureCase.id}/${error}`));
  }
  for (const id of ["API-DESIGN-LIST-CONSULTANT-FIRST", "API-DESIGN-LIST-CONSULTANT-SECOND", "API-DESIGN-LIST-REVOKED-NEXT", "API-DESIGN-DETAIL-CONSULTANT", "API-DESIGN-DETAIL-OWNER", "API-DESIGN-DETAIL-WRONG-DISCIPLINE", "API-DESIGN-DETAIL-NO-APPOINTMENT", "API-DESIGN-LIST-WRONG-PHASE", "API-DESIGN-DETAIL-CONFLICT", "API-DESIGN-LIST-WILDCARD", "API-DESIGN-LIST-FOREIGN-CURSOR", "API-DESIGN-LIST-CALLER-AUTHORITY"]) {
    if (!designCaseIds.has(id)) errors.push(`Design API cases: missing ${id}`);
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
