import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep, win32 } from "node:path";
import { fileURLToPath } from "node:url";

const scopedEvidenceIds = ["EV-TENDER", "EV-CONTRACTS", "EV-SITE"];
const reviewChoices = ["retain-prior-proof", "propose-current-evidence-for-owner-review", "record-new-gap"];
const defaultRepoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const hash = (value) => createHash("sha256").update(value).digest("hex");

export class ReconciliationError extends Error {}

function fail(message) {
  throw new ReconciliationError(message);
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requireString(value, label) {
  if (typeof value !== "string" || !value) fail(`${label} must be a non-empty string`);
  return value;
}

function safePath(repoRoot, path, label) {
  requireString(path, label);
  let root;
  try {
    root = realpathSync(resolve(repoRoot));
  } catch {
    fail("repository root must resolve to an existing directory");
  }
  if (isAbsolute(path) || win32.isAbsolute(path)) {
    fail(`${label} must be a safe repository-relative path`);
  }
  const target = resolve(root, path);
  const outsideRoot = relative(root, target);
  if (outsideRoot === ".." || outsideRoot.startsWith(`..${sep}`)) fail(`${label} must be a safe repository-relative path`);

  let existingAncestor = target;
  while (!existsSync(existingAncestor)) {
    const parent = dirname(existingAncestor);
    if (parent === existingAncestor) fail(`${label} must resolve within repository root`);
    existingAncestor = parent;
  }
  let canonicalAncestor;
  try {
    canonicalAncestor = realpathSync(existingAncestor);
  } catch {
    fail(`${label} must resolve within repository root`);
  }
  const outsideCanonicalRoot = relative(root, canonicalAncestor);
  if (outsideCanonicalRoot === ".." || outsideCanonicalRoot.startsWith(`..${sep}`)) {
    fail(`${label} must resolve within repository root`);
  }
  return target;
}

function readJson(repoRoot, path, label) {
  const target = safePath(repoRoot, path, label);
  if (!existsSync(target)) fail(`${label} is missing at ${path}`);
  try {
    const text = readFileSync(target, "utf8");
    const value = JSON.parse(text);
    if (!isRecord(value)) fail(`${label} must contain a JSON object`);
    return { value, text };
  } catch (error) {
    if (error instanceof ReconciliationError) throw error;
    fail(`${label} is not valid JSON at ${path}`);
  }
}

function readArtifact(repoRoot, path, label) {
  const target = safePath(repoRoot, path, label);
  if (!existsSync(target)) return { text: null, sha256: null, status: "missing" };
  const text = readFileSync(target, "utf8");
  return { text, sha256: hash(text), status: "present" };
}

function hasObjectId(value, target) {
  if (Array.isArray(value)) return value.some((item) => hasObjectId(item, target));
  if (!isRecord(value)) return false;
  return value.id === target || value.fixtureId === target || Object.values(value).some((item) => hasObjectId(item, target));
}

function testBlock(source, title) {
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const marker = new RegExp(`\\btest\\(\\s*["']${escapedTitle}["']`, "g");
  const matches = [...source.matchAll(marker)];
  if (matches.length !== 1) return null;
  const at = matches[0].index;
  const after = source.slice(at);
  const next = after.slice(matches[0][0].length).search(/\n[ \t]*test\(\s*["']/);
  return next < 0 ? after : after.slice(0, matches[0][0].length + next);
}

function hasOperation(source, { route, method, operationId }) {
  let currentRoute = "";
  let currentMethod = "";
  for (const line of source.split(/\r?\n/)) {
    const path = line.match(/^  (\/.*):\s*$/);
    if (path) { currentRoute = path[1]; currentMethod = ""; continue; }
    const verb = line.match(/^    (get|post|put|patch|delete):\s*$/);
    if (verb) { currentMethod = verb[1]; continue; }
    const operation = line.match(/^      operationId:\s*([^\s#]+)/);
    if (operation && currentRoute === route && currentMethod === method && operation[1] === operationId) return true;
  }
  return false;
}

function statusFor(acceptedSha256, artifact) {
  if (artifact.status === "missing") return "missing";
  return artifact.sha256 === acceptedSha256 ? "unchanged" : "changed";
}

function baseEntry({ evidenceId, kind, criterionId = null, path, locator, acceptedSha256, currentSha256, status }) {
  return {
    evidenceId,
    kind,
    criterionId,
    path,
    locator,
    acceptedSha256,
    currentSha256,
    status,
    review: { decision: "owner-review-required", choices: reviewChoices },
  };
}

function validateEvidence(item) {
  if (!isRecord(item)) fail("scoped evidence record must be an object");
  requireString(item.id, "evidence id");
  requireString(item.module, `evidence ${item.id} module`);
  for (const [label, field, hashField] of [["schema", item.schema, "sha256"], ["fixture", item.fixture, "sha256"], ["test", item.test, "acceptedFileSha256"]]) {
    if (!isRecord(field)) fail(`evidence ${item.id} ${label} must be an object`);
    requireString(field.path, `evidence ${item.id} ${label} path`);
    requireString(field[hashField], `evidence ${item.id} ${label} accepted fingerprint`);
  }
  requireString(item.schema.id, `evidence ${item.id} schema id`);
  requireString(item.fixture.identifier, `evidence ${item.id} fixture identifier`);
  if (!Array.isArray(item.assertions)) fail(`evidence ${item.id} assertions must be an array`);
  for (const assertion of item.assertions) {
    if (!isRecord(assertion)) fail(`evidence ${item.id} assertion must be an object`);
    requireString(assertion.criterionId, `evidence ${item.id} assertion criterion id`);
    requireString(assertion.testTitle, `evidence ${item.id} assertion test title`);
    requireString(assertion.testAssertionSha256, `evidence ${item.id} assertion accepted fingerprint`);
    if (assertion.apiOperation !== undefined) {
      if (!isRecord(assertion.apiOperation)) fail(`evidence ${item.id}/${assertion.criterionId} API operation must be an object`);
      for (const field of ["path", "route", "method", "operationId", "sha256"]) requireString(assertion.apiOperation[field], `evidence ${item.id}/${assertion.criterionId} API operation ${field}`);
      if (!/^(get|post|put|patch|delete)$/.test(assertion.apiOperation.method)) fail(`evidence ${item.id}/${assertion.criterionId} API operation method is unsupported`);
    }
  }
}

function validateSourceIndex(sourceIndex) {
  requireString(sourceIndex.snapshotFingerprint, "PL-01 source index snapshot fingerprint");
  for (const field of ["stories", "decisions", "taskRows", "gates"]) {
    if (!Array.isArray(sourceIndex[field])) fail(`PL-01 source index ${field} must be an array`);
  }
}

function reconcileJsonArtifact({ evidenceId, kind, path, acceptedSha256, locator, repoRoot, validates }) {
  const artifact = readArtifact(repoRoot, path, `evidence ${evidenceId} ${kind}`);
  let status = statusFor(acceptedSha256, artifact);
  let currentLocator = null;
  if (artifact.text !== null) {
    try {
      const parsed = JSON.parse(artifact.text);
      currentLocator = validates.currentLocator(parsed);
      if (!validates.isValid(parsed)) status = "malformed";
    } catch {
      status = "malformed";
    }
  }
  return baseEntry({ evidenceId, kind, path, locator: { expected: locator, current: currentLocator }, acceptedSha256, currentSha256: artifact.sha256, status });
}

export function reconcilePl01Evidence({ repoRoot = defaultRepoRoot } = {}) {
  const resolvedRoot = resolve(repoRoot);
  const sourceIndex = readJson(resolvedRoot, "contracts/coverage/pl-01-source-index.json", "PL-01 source index");
  const coverageSchema = readJson(resolvedRoot, "contracts/schemas/pl-01-coverage.schema.json", "PL-01 coverage schema");
  const manifest = readJson(resolvedRoot, "contracts/coverage/pl-01-coverage.json", "PL-01 coverage manifest");
  validateSourceIndex(sourceIndex.value);
  if (!Array.isArray(manifest.value.evidence)) fail("PL-01 coverage manifest evidence must be an array");
  const evidenceById = new Map(manifest.value.evidence.filter((item) => isRecord(item)).map((item) => [item.id, item]));
  if (evidenceById.size !== manifest.value.evidence.length) fail("PL-01 coverage manifest has malformed evidence records");
  const scopedEvidence = scopedEvidenceIds.map((id) => {
    const item = evidenceById.get(id);
    if (!item) fail(`PL-01 coverage manifest is missing scoped evidence ${id}`);
    validateEvidence(item);
    return item;
  });
  const entries = [];
  for (const item of scopedEvidence) {
    entries.push(reconcileJsonArtifact({ evidenceId: item.id, kind: "schema", path: item.schema.path, acceptedSha256: item.schema.sha256, locator: item.schema.id, repoRoot: resolvedRoot, validates: {
      currentLocator: (schema) => isRecord(schema) ? schema.$id ?? null : null,
      isValid: (schema) => isRecord(schema) && schema.$id === item.schema.id,
    } }));
    entries.push(reconcileJsonArtifact({ evidenceId: item.id, kind: "fixture", path: item.fixture.path, acceptedSha256: item.fixture.sha256, locator: item.fixture.identifier, repoRoot: resolvedRoot, validates: {
      currentLocator: (fixture) => hasObjectId(fixture, item.fixture.identifier) ? item.fixture.identifier : null,
      isValid: (fixture) => isRecord(fixture) && hasObjectId(fixture, item.fixture.identifier),
    } }));
    const testArtifact = readArtifact(resolvedRoot, item.test.path, `evidence ${item.id} test`);
    entries.push(baseEntry({ evidenceId: item.id, kind: "test-file", path: item.test.path, locator: item.test.path, acceptedSha256: item.test.acceptedFileSha256, currentSha256: testArtifact.sha256, status: statusFor(item.test.acceptedFileSha256, testArtifact) }));
    for (const assertion of item.assertions) {
      const block = testArtifact.text === null ? null : testBlock(testArtifact.text, assertion.testTitle);
      entries.push(baseEntry({
        evidenceId: item.id, kind: "test-assertion", criterionId: assertion.criterionId, path: item.test.path, locator: assertion.testTitle,
        acceptedSha256: assertion.testAssertionSha256, currentSha256: block === null ? null : hash(block),
        status: testArtifact.status === "missing" || block === null ? "missing" : hash(block) === assertion.testAssertionSha256 ? "unchanged" : "changed",
      }));
      if (assertion.apiOperation) {
        const api = assertion.apiOperation;
        const apiArtifact = readArtifact(resolvedRoot, api.path, `evidence ${item.id}/${assertion.criterionId} API operation`);
        entries.push(baseEntry({
          evidenceId: item.id, kind: "api-operation", criterionId: assertion.criterionId, path: api.path,
          locator: { route: api.route, method: api.method, operationId: api.operationId }, acceptedSha256: api.sha256, currentSha256: apiArtifact.sha256,
          status: apiArtifact.status === "missing" || !hasOperation(apiArtifact.text ?? "", api) ? "missing" : apiArtifact.sha256 === api.sha256 ? "unchanged" : "changed",
        }));
      }
    }
  }
  entries.sort((left, right) => {
    const leftKey = [left.evidenceId, left.path, left.criterionId ?? "", JSON.stringify(left.locator)].join("\u0000");
    const rightKey = [right.evidenceId, right.path, right.criterionId ?? "", JSON.stringify(right.locator)].join("\u0000");
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
  });
  return {
    reportVersion: 1,
    advisory: true,
    decisionBoundary: "This report does not accept, replace, or rewrite PL-01 evidence; owner review remains required.",
    inputs: {
      sourceIndex: { path: "contracts/coverage/pl-01-source-index.json", sha256: hash(sourceIndex.text) },
      coverageSchema: { path: "contracts/schemas/pl-01-coverage.schema.json", sha256: hash(coverageSchema.text) },
      manifest: { path: "contracts/coverage/pl-01-coverage.json", sha256: hash(manifest.text) },
    },
    entries,
  };
}

function parseArguments(argv) {
  if (argv.length === 0) return { repoRoot: defaultRepoRoot };
  if (argv.length === 2 && argv[0] === "--repo-root") return { repoRoot: argv[1] };
  fail("usage: node scripts/reconcile-pl-01-evidence.mjs [--repo-root <path>]");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const report = reconcilePl01Evidence(parseArguments(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`PL-01 reconciliation: ${message}\n`);
    process.exitCode = 1;
  }
}
