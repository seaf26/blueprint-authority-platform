import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const redocly = join(contractRoot, "node_modules", "@redocly", "cli", "bin", "cli.js");
const approvedContractFiles = [
  "openapi/phases/identity-access.yaml",
  "openapi/access-delegation.yaml",
  "openapi/company-onboarding.yaml",
  "openapi/contract-signing.yaml",
  "openapi/contract-team-chat.yaml",
  "openapi/site-assistant.yaml",
  "openapi/site-voice-notes.yaml",
  "openapi/site-saved-on-site.yaml",
  "openapi/site-staff-tasks.yaml",
  "openapi/site-inspection-send.yaml",
  "openapi/site-drawing-markups.yaml",
  "openapi/two-step-sign-in.yaml",
  "openapi/site-forms.yaml",
  "openapi/payments-approved-payable.yaml",
  "openapi/payments-money.yaml",
  "openapi/project-activity.yaml",
  "openapi/tender-award.yaml",
  "openapi/tender-prequalification-questionnaire.yaml",
  "openapi/company-attendance.yaml",
  "openapi/company-workers.yaml",
  "openapi/company-leave.yaml",
  "openapi/company-overtime.yaml",
  "openapi/company-loans.yaml",
  "openapi/company-people.yaml",
  "openapi/company-rate-library.yaml",
  "openapi/purchasing.yaml",
  "openapi/equipment.yaml",
  "openapi/stock.yaml",
  "openapi/accounting.yaml",
  "openapi/phases/design.yaml",
  "openapi/phases/tender.yaml",
  "openapi/phases/contracts-phase.yaml",
  "openapi/phases/site.yaml",
  "openapi/phases/payments-closeout.yaml",
];
const unresolvedGapPath = join(contractRoot, "fixtures", "api-route-openapi-unresolved.fixture.json");
const routeInventoryPath = join(contractRoot, "fixtures", "api-route-inventory.fixture.json");
const httpMethods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

function bundledOpenApi(file) {
  const directory = mkdtempSync(join(tmpdir(), "blueprint-route-openapi-"));
  const output = join(directory, "openapi.json");
  try {
    execFileSync(process.execPath, [redocly, "bundle", file, "--dereferenced", "--output", output, "--ext", "json"], {
      cwd: contractRoot,
      stdio: "pipe",
    });
    return JSON.parse(readFileSync(output, "utf8"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function operationAt(document, method, path) {
  return document?.paths?.[path]?.[method.toLowerCase()];
}

function phaseOperationAt(document, method, publicPath) {
  return operationAt(document, method, publicPath)
    ?? (publicPath.startsWith("/api/v1/")
      ? operationAt(document, method, publicPath.slice("/api/v1".length))
      : undefined);
}

function routeIsPublicApi(route) {
  if (typeof route?.uri !== "string" || !route.uri.startsWith("api/v1/")) return false;
  return !/(^|\/)(?:oauth|bff|storage)(?:\/|$)/.test(route.uri);
}

export function filterPublicApiRouteOperations(routeList) {
  return routeList
    .filter(routeIsPublicApi)
    .flatMap((route) => String(route.method ?? "").split("|")
      .filter((method) => httpMethods.has(method))
      .map((method) => ({ method, path: `/${route.uri}`, name: route.name ?? "unnamed" })))
    .sort((left, right) => `${left.method} ${left.path}`.localeCompare(`${right.method} ${right.path}`));
}

export function readCommittedRouteInventory() {
  const inventory = JSON.parse(readFileSync(routeInventoryPath, "utf8"));
  if (inventory.version !== 1 || !Array.isArray(inventory.routes)) {
    throw new Error("route inventory fixture must be version 1 with routes");
  }
  return inventory.routes;
}

function issueKey(issue) {
  return [issue.method, issue.path, issue.name, issue.code].join(" ");
}

function issueMessage(issue) {
  return `${issue.method} ${issue.path} [${issue.name}]: ${issue.code}`;
}

function isCompleteGapEntry(gap) {
  return typeof gap?.method === "string"
    && httpMethods.has(gap.method)
    && typeof gap.path === "string"
    && gap.path.startsWith("/api/v1/")
    && typeof gap.name === "string"
    && gap.name.length > 0
    && typeof gap.code === "string"
    && gap.code.length > 0
    && typeof gap.reason === "string"
    && gap.reason.trim().length > 0;
}

export function readAcceptedRouteOpenApiGaps() {
  const registry = JSON.parse(readFileSync(unresolvedGapPath, "utf8"));
  if (registry.version !== 1 || !Array.isArray(registry.exceptions)) {
    throw new Error("route/OpenAPI unresolved-gap registry must be version 1 with exceptions");
  }
  return registry.exceptions;
}

export function auditApiRouteOpenApiCoverage({
  routeList = readCommittedRouteInventory(),
  aggregateDocument = bundledOpenApi("openapi/v1.yaml"),
  approvedContractDocuments = new Map(approvedContractFiles.map((file) => [file, bundledOpenApi(file)])),
} = {}) {
  const issues = [];
  for (const route of filterPublicApiRouteOperations(routeList)) {
    const aggregateOperation = operationAt(aggregateDocument, route.method, route.path);
    if (!aggregateOperation) issues.push({ ...route, code: "missing from aggregate OpenAPI" });

    const phaseMatches = [...approvedContractDocuments.entries()]
      .map(([file, document]) => ({ file, operation: phaseOperationAt(document, route.method, route.path) }))
      .filter((match) => match.operation);
    if (phaseMatches.length === 0) {
      // The unresolved-gap registry keys this legacy diagnostic; keep its stable value.
      issues.push({ ...route, code: "no matching operation in an approved phase document" });
      continue;
    }
    if (aggregateOperation && !phaseMatches.some((match) => match.operation.operationId === aggregateOperation.operationId)) {
      issues.push({ ...route, code: `aggregate operationId ${aggregateOperation.operationId ?? "<missing>"} does not resolve to its approved phase operation` });
    }
  }
  return issues;
}

export function validateApiRouteOpenApiCoverage({
  acceptedGaps = [],
  ...options
} = {}) {
  const issues = auditApiRouteOpenApiCoverage(options);
  const errors = [];
  const accepted = new Map();
  const seenKeys = new Set();
  for (const gap of acceptedGaps) {
    const key = issueKey(gap);
    if (!isCompleteGapEntry(gap)) errors.push(`unresolved-gap registry entry is malformed: ${key}`);
    if (seenKeys.has(key)) {
      errors.push(`unresolved-gap registry entry is duplicated: ${key}`);
      continue;
    }
    seenKeys.add(key);
    if (isCompleteGapEntry(gap)) accepted.set(key, gap);
  }
  errors.push(...issues.filter((issue) => !accepted.has(issueKey(issue))).map(issueMessage));
  for (const gap of acceptedGaps) {
    if (!issues.some((issue) => issueKey(issue) === issueKey(gap))) {
      errors.push(`unresolved-gap registry entry is stale or malformed: ${issueKey(gap)}`);
    }
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateApiRouteOpenApiCoverage({ acceptedGaps: readAcceptedRouteOpenApiGaps() });
  if (errors.length > 0) {
    console.error(`API route/OpenAPI coverage validation failed:\n- ${errors.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log("API route/OpenAPI coverage validation passed.");
  }
}
