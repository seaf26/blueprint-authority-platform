import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = resolve(contractRoot, "..");
const acceptedBaselineRevision = "ae7ca8b0d50caa19304743dfd807226c6bd4c5e7";
const controlledEvidenceRevision = "085fb04733caabc55e8a9dd9b52336cb5c4a9d98";
const controlledEvidenceId = "EV-CONTROLLED";
const controlledCoreSchema = {
  path: "contracts/schemas/controlled-evidence.schema.json",
  id: "https://blueprint-authority.local/contracts/controlled-evidence/v1",
  sha256: "13d600bacd29b4088a59097f96859fee82598d0c729dc13963e31d59eb8d3159",
};
const controlledEvidenceCriteria = new Set([
  "BA-C04#2", "BA-C07#1", "BA-C07#2", "BA-C07#3", "BA-C07#4", "BA-C07#5", "BA-C07#6",
  "BA-D19#1", "BA-D19#2", "BA-D19#3", "BA-D19#4", "BA-D19#5", "BA-M04#3",
  "BA-M14#1", "BA-M14#2", "BA-M14#3", "BA-M14#4", "BA-M14#5",
]);
const reviewedResidualNextTasks = new Map([
  ["BA-C07#2", "PL-05"], ["BA-C07#3", "PL-05"], ["BA-C07#4", "PL-04"], ["BA-C07#5", "PL-05"],
  ["BA-D19#1", "PL-15"], ["BA-D19#2", "D-07"], ["BA-D19#3", "D-07"],
  ["BA-M14#1", "PL-05"], ["BA-M14#2", "M-06"], ["BA-M14#4", "M-06"],
]);
const reviewed = {
  source: "dddadea350d11486b21e5bbcceca8e7de221f12258dc88cab26705fc7b1f03b4",
  diagram: "5b53402f5e3242cb9541d7dd25f7beee9f2636a03a38963763b8570d0949178e",
  evidence: "c6b7901555a45f34a17b5fce7e4d216e56b94151896055445366fe4920fd1878",
  catalog: "71a6cb2588287974677f455fe9f896f1fd639162a451903eb69b58d2ffcc5366",
  decisions: "8946d3a68ff812d99fd5a9d0673e83871c22390dbef15f4740716606626eb776",
  coverage: "a2d1b34324f7afe4fe51d16dce76d8e61852b799eb0779c171e44e74967bc2ec",
  gaps: "7f5651ec8be87c729c1550ed7dae57fd10371d01eb4c451d0c79f03400f63fac",
};
const hash = (value) => createHash("sha256").update(value).digest("hex");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const indexPath = resolve(contractRoot, "coverage/pl-01-source-index.json");
const coveragePath = resolve(contractRoot, "coverage/pl-01-coverage.json");
const schemaPath = resolve(contractRoot, "schemas/pl-01-coverage.schema.json");
const ajv = new Ajv2020({ allErrors: true, strict: true });
const validateManifestSchema = ajv.compile(readJson(schemaPath));
const error = (errors, message) => errors.push(`PL-01: ${message}`);
const ownerReviewRequiredDiagnostics = [
  "PL-01: evidence EV-IDENTITY test file is not pinned to the accepted revision",
  "PL-01: evidence EV-TENDER test file is not pinned to the accepted revision",
  "PL-01: evidence EV-TENDER schema differs from its accepted artifact pin",
  "PL-01: evidence EV-TENDER fixture differs from its accepted artifact pin",
  "PL-01: evidence EV-TENDER/BA-T09#1 has a fabricated or stale exact test assertion",
  "PL-01: evidence EV-TENDER/BA-T09#1 has a stale or fabricated API operation",
  "PL-01: evidence EV-TENDER/BA-T09#3 has a stale or fabricated API operation",
  "PL-01: evidence EV-TENDER/BA-T09#4 has a stale or fabricated API operation",
  "PL-01: evidence EV-CONTRACTS/BA-M12#1 has a stale or fabricated API operation",
  "PL-01: evidence EV-CONTRACTS/BA-M12#2 has a stale or fabricated API operation",
  "PL-01: evidence EV-CONTRACTS/BA-M12#4 has a stale or fabricated API operation",
  "PL-01: evidence EV-SITE test file is not pinned to the accepted revision",
  "PL-01: evidence EV-SITE schema differs from its accepted artifact pin",
  "PL-01: evidence EV-SITE fixture differs from its accepted artifact pin",
  "PL-01: evidence EV-SITE/BA-E06#1 has a stale or fabricated API operation",
  "PL-01: evidence EV-SITE/BA-E06#3 has a stale or fabricated API operation",
  "PL-01: evidence EV-SITE/BA-E07#1 has a stale or fabricated API operation",
  "PL-01: evidence EV-PAYMENTS test file is not pinned to the accepted revision",
  "PL-01: evidence EV-PAYMENTS/BA-F09#1 has a stale or fabricated API operation",
  "PL-01: evidence EV-PAYMENTS/BA-F09#2 has a stale or fabricated API operation",
  "PL-01: evidence EV-PAYMENTS/BA-F09#3 has a stale or fabricated API operation",
  "PL-01: evidence EV-PAYMENTS/BA-F09#4 has a stale or fabricated API operation",
];
const duplicates = (values) => values.filter((value, index) => values.indexOf(value) !== index);
const equalSet = (left, right) => left.length === right.length && left.every((value) => right.includes(value));
const exactSourceFingerprint = (index) => hash(JSON.stringify({ ...index, snapshotFingerprint: undefined }));
const coverageState = (manifest) => ({
  proofBoundary: manifest.proofBoundary,
  requirements: (manifest.requirements ?? []).map(({ criterionId, owningModule, disposition, contractCoverage, reason, evidenceIds, mappingAuthority, conditionality }) => ({ criterionId, owningModule, disposition, contractCoverage, reason, evidenceIds, mappingAuthority, conditionality })),
});

function safePath(path) {
  if (typeof path !== "string" || !path || path.startsWith("/") || path.includes("..")) return null;
  const absolute = resolve(repoRoot, path);
  return relative(repoRoot, absolute).startsWith(`..${sep}`) || !absolute.startsWith(`${repoRoot}${sep}`) ? null : absolute;
}
function artifactText(path, errors, label) {
  const absolute = safePath(path);
  if (!absolute || !existsSync(absolute)) { error(errors, `${label} has missing or unsafe path ${path}`); return null; }
  return readFileSync(absolute, "utf8");
}
export function acceptedTestEquivalent(path, source) {
  if (path !== "contracts/scripts/validate-contracts.test.mjs") return source;
  // Only the existing spec018 registration and the adjacent candidate spec019
  // registration may differ from the accepted master test's exact file hash.
  const imports = 'import "./validate-pl-01-coverage.test.mjs";\n' +
    'import "./validate-controlled-evidence.test.mjs";\n';
  const entries = '    ["pl-01-coverage", "validatePl01Coverage()", "validate-pl-01-coverage.test.mjs"],\n' +
    '    ["controlled-evidence", "validateControlledEvidence()", "validate-controlled-evidence.test.mjs"],\n';
  const exactLines = [...imports.matchAll(/[^\n]+\n/g), ...entries.matchAll(/[^\n]+\n/g)].map(([line]) => line);
  if (source.split(imports).length !== 2 || source.split(entries).length !== 2 ||
    exactLines.some((line) => source.split(line).length !== 2)) return null;
  return source.replace(imports, "").replace(entries, "");
}
function hasObjectId(value, target) {
  if (Array.isArray(value)) return value.some((item) => hasObjectId(item, target));
  if (!value || typeof value !== "object") return false;
  return value.id === target || value.fixtureId === target || Object.values(value).some((item) => hasObjectId(item, target));
}
function hasFieldValue(value, field, target) {
  if (Array.isArray(value)) return value.some((item) => hasFieldValue(item, field, target));
  if (!value || typeof value !== "object") return false;
  return value[field] === target || Object.values(value).some((item) => hasFieldValue(item, field, target));
}
function testBlock(source, title) {
  const marker = `test("${title}"`;
  const at = source.indexOf(marker);
  if (at < 0 || source.indexOf(marker, at + marker.length) >= 0) return null;
  const after = source.slice(at);
  const next = after.slice(marker.length).search(/\n[ \t]*test\("/);
  return next < 0 ? after : after.slice(0, marker.length + next);
}
function hasOperation(source, { route, method, operationId }) {
  let currentRoute = "", currentMethod = "";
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
function validateEvidence(item, errors, criterionIds) {
  const expectedRevision = item.id === controlledEvidenceId ? controlledEvidenceRevision : acceptedBaselineRevision;
  if (item.revision !== expectedRevision || item.kind !== "accepted-contract") error(errors, `evidence ${item.id} does not pin the accepted contract revision`);
  if (!item.boundary.includes("do not prove live API") || !item.boundary.includes("owner acceptance")) error(errors, `evidence ${item.id} overstates proof`);
  const schemaText = artifactText(item.schema.path, errors, `evidence ${item.id} schema`);
  const fixtureText = artifactText(item.fixture.path, errors, `evidence ${item.id} fixture`);
  const testText = artifactText(item.test.path, errors, `evidence ${item.id} test`);
  if (item.id === controlledEvidenceId) {
    const [core] = item.schemaDependencies ?? [];
    if (item.schemaDependencies?.length !== 1 || core.path !== controlledCoreSchema.path ||
      core.id !== controlledCoreSchema.id || core.sha256 !== controlledCoreSchema.sha256)
      error(errors, `evidence ${item.id} does not pin the accepted core schema`);
  }
  for (const dependency of item.schemaDependencies ?? []) {
    const source = artifactText(dependency.path, errors, `evidence ${item.id} schema dependency`);
    if (source && hash(source) !== dependency.sha256) error(errors, `evidence ${item.id} schema dependency differs from its accepted artifact pin`);
    if (source) {
      try {
        if (JSON.parse(source).$id !== dependency.id) error(errors, `evidence ${item.id} has wrong schema dependency $id`);
      } catch { error(errors, `evidence ${item.id} schema dependency is not JSON`); }
    }
  }
  if (item.verification) {
    const verificationText = artifactText(item.verification.path, errors, `evidence ${item.id} accepted verification`);
    if (verificationText && hash(verificationText) !== item.verification.sha256) error(errors, `evidence ${item.id} accepted verification differs from its reviewed pin`);
  }
  let schema, fixture;
  if (testText && hash(acceptedTestEquivalent(item.test.path, testText) ?? "") !== item.test.acceptedFileSha256) error(errors, `evidence ${item.id} test file is not pinned to the accepted revision`);
  if (schemaText) {
    if (hash(schemaText) !== item.schema.sha256) error(errors, `evidence ${item.id} schema differs from its accepted artifact pin`);
    try { schema = JSON.parse(schemaText); } catch { error(errors, `evidence ${item.id} schema is not JSON`); }
    if (schema?.$id !== item.schema.id) error(errors, `evidence ${item.id} has wrong schema $id`);
  }
  if (fixtureText) {
    if (hash(fixtureText) !== item.fixture.sha256) error(errors, `evidence ${item.id} fixture differs from its accepted artifact pin`);
    try { fixture = JSON.parse(fixtureText); } catch { error(errors, `evidence ${item.id} fixture is not JSON`); }
    if (fixture && !hasObjectId(fixture, item.fixture.identifier)) error(errors, `evidence ${item.id} has a fabricated fixture identifier`);
  }
  for (const locator of item.unmappedAcceptedProof?.proofLocators ?? []) {
    const block = testText && testBlock(testText, locator.testTitle);
    if (!block || hash(block) !== locator.testAssertionSha256) error(errors, `evidence ${item.id} has stale accepted proof awaiting criterion mapping`);
  }
  const assertionIds = item.assertions.map((assertion) => assertion.criterionId);
  for (const id of duplicates(assertionIds)) error(errors, `evidence ${item.id} repeats assertion for ${id}`);
  for (const assertion of item.assertions) {
    if (!criterionIds.includes(assertion.criterionId)) error(errors, `evidence ${item.id} asserts unknown criterion ${assertion.criterionId}`);
    const block = testText && testBlock(testText, assertion.testTitle);
    if (!block || hash(block) !== assertion.testAssertionSha256) error(errors, `evidence ${item.id}/${assertion.criterionId} has a fabricated or stale exact test assertion`);
    if (fixture && !hasObjectId(fixture, assertion.fixtureAnchor)) error(errors, `evidence ${item.id}/${assertion.criterionId} has a fabricated fixture anchor`);
    if (assertion.apiOperation) {
      const api = assertion.apiOperation;
      const text = artifactText(api.path, errors, `evidence ${item.id}/${assertion.criterionId} API`);
      if (text && (hash(text) !== api.sha256 || !hasOperation(text, api))) error(errors, `evidence ${item.id}/${assertion.criterionId} has a stale or fabricated API operation`);
    }
    if (assertion.eventIdentifier && fixture && !hasFieldValue(fixture, assertion.eventIdentifier.field, assertion.eventIdentifier.value)) error(errors, `evidence ${item.id}/${assertion.criterionId} has a fabricated event identifier`);
  }
}

export function validatePl01Coverage({ sourceIndex, manifest } = {}) {
  if (sourceIndex === undefined && manifest === undefined) { sourceIndex = readJson(indexPath); manifest = readJson(coveragePath); }
  const errors = [];
  if (!sourceIndex || !manifest) return ["PL-01: both sourceIndex and manifest are required"];
  if (!validateManifestSchema(manifest)) {
    for (const problem of validateManifestSchema.errors.slice(0, 30)) error(errors, `manifest schema ${problem.instancePath || "/"}: ${problem.message}`);
    return errors;
  }
  const stories = Array.isArray(sourceIndex.stories) ? sourceIndex.stories : [];
  const decisions = Array.isArray(sourceIndex.decisions) ? sourceIndex.decisions : [];
  const tasks = Array.isArray(sourceIndex.taskRows) ? sourceIndex.taskRows : [];
  const gates = Array.isArray(sourceIndex.gates) ? sourceIndex.gates : [];
  const storyIds = stories.map((item) => item.id);
  const criteria = stories.flatMap((story) => Array.isArray(story.acceptanceCriteria) ? story.acceptanceCriteria.map((criterion) => criterion.id) : []);
  const decisionIds = decisions.map((item) => item.id), taskIds = tasks.map((item) => item.id), gateIds = gates.map((item) => item.id);
  const totals = { stories: 105, criteria: 436, decisions: 26, tasks: 75, gates: 10 };
  for (const [label, values, expected] of [["story", storyIds, 105], ["criterion", criteria, 436], ["decision", decisionIds, 26], ["task", taskIds, 75], ["gate", gateIds, 10]]) {
    if (values.length !== expected) error(errors, `source ${label} count ${values.length} does not equal ${expected}`);
    for (const id of duplicates(values)) error(errors, `duplicate source ${label} ${id}`);
  }
  for (const [label, expected] of Object.entries(totals)) if (sourceIndex.totals?.[label] !== expected) error(errors, `source ${label} total is stale`);
  if (exactSourceFingerprint(sourceIndex) !== sourceIndex.snapshotFingerprint || sourceIndex.snapshotFingerprint !== reviewed.source) error(errors, "source content differs from the independently reviewed handoff snapshot");
  for (const story of stories) for (const criterion of story.acceptanceCriteria ?? []) {
    if (!criterion.text || !criterion.sourceRef || hash(criterion.text) !== criterion.sha256 || !criterion.id.startsWith(`${story.id}#`)) error(errors, `source criterion ${criterion.id} has broken text, ownership or fingerprint`);
  }
  for (const decision of decisions) if (!decision.text || hash(decision.text) !== decision.sha256 || !decision.sourceRef.endsWith(`#${decision.id}`)) error(errors, `source decision ${decision.id} has broken canonical text, reference or fingerprint`);
  for (const task of tasks) {
    for (const id of task.storyIds ?? []) if (!storyIds.includes(id)) error(errors, `source task ${task.id} links unknown story ${id}`);
    for (const id of duplicates(task.storyIds ?? [])) error(errors, `source task ${task.id} repeats story ${id}`);
  }
  for (const id of storyIds) if (!tasks.some((task) => task.storyIds?.includes(id))) error(errors, `source story ${id} has no source-assigned task`);
  for (const id of ["PL-00", "PL-10"]) if (tasks.find((task) => task.id === id)?.storyIds?.length) error(errors, `${id} is infrastructure, not a source-assigned story task`);
  if (manifest.sourceIndexFingerprint !== reviewed.source) error(errors, "manifest is not pinned to the reviewed source index");
  if (manifest.evidenceRevision !== acceptedBaselineRevision) error(errors, "manifest evidence revision is not the accepted baseline");
  const mapText = artifactText(manifest.entityMapPath, errors, "entity map");
  if (mapText && (hash(mapText) !== reviewed.diagram || manifest.entityMapFingerprint !== reviewed.diagram)) error(errors, "entity diagram differs from its reviewed ownership map");
  if (!manifest.proofBoundary?.includes("does not infer runtime completion") || !manifest.proofBoundary.includes("owner acceptance")) error(errors, "proof boundary claims unsupported completion");
  const legacyEvidence = manifest.evidence.filter((item) => item.id !== controlledEvidenceId);
  const controlledEvidence = manifest.evidence.find((item) => item.id === controlledEvidenceId);
  if (hash(JSON.stringify(legacyEvidence)) !== reviewed.evidence) error(errors, "accepted baseline evidence catalog changed without independent review");
  if (!controlledEvidence || controlledEvidence.revision !== controlledEvidenceRevision ||
    hash(JSON.stringify(manifest.evidence)) !== reviewed.catalog) error(errors, "accepted Controlled Evidence catalog changed without independent review");
  if (hash(JSON.stringify(manifest.decisionMappings)) !== reviewed.decisions) error(errors, "decision mapping authority or targets changed without independent review");
  if (hash(JSON.stringify(coverageState(manifest))) !== reviewed.coverage) error(errors, "criterion coverage, ownership or mapping authority changed without independent review");
  if (hash(JSON.stringify(manifest.gaps)) !== reviewed.gaps) error(errors, "ranked criterion gaps changed without independent review");

  const sourceCriteria = new Map(stories.flatMap((story) => (story.acceptanceCriteria ?? []).map((criterion) => [criterion.id, { ...criterion, storyId: story.id }])));
  const requirementIds = (manifest.requirements ?? []).map((item) => item.criterionId);
  for (const id of duplicates(requirementIds)) error(errors, `duplicate coverage criterion ${id}`);
  for (const id of criteria) if (!requirementIds.includes(id)) error(errors, `missing coverage criterion ${id}`);
  for (const id of requirementIds) if (!sourceCriteria.has(id)) error(errors, `unknown coverage criterion ${id}`);
  const evidenceIds = (manifest.evidence ?? []).map((item) => item.id);
  for (const id of duplicates(evidenceIds)) error(errors, `duplicate evidence ID ${id}`);
  const evidenceById = new Map((manifest.evidence ?? []).map((item) => [item.id, item]));
  for (const item of manifest.evidence ?? []) validateEvidence(item, errors, criteria);
  const gapIds = (manifest.gaps ?? []).map((item) => item.id);
  for (const id of duplicates(gapIds)) error(errors, `duplicate gap ID ${id}`);
  for (const item of manifest.evidence ?? []) for (const id of item.unmappedAcceptedProof?.gapIds ?? []) if (!gapIds.includes(id)) error(errors, `evidence ${item.id} has unknown accepted-proof mapping gap ${id}`);
  const gaps = new Map((manifest.gaps ?? []).map((item) => [item.id, item]));
  for (const entry of manifest.requirements ?? []) {
    const source = sourceCriteria.get(entry.criterionId);
    if (!source) continue;
    if (entry.storyId !== source.storyId || entry.sourceRef !== source.sourceRef || entry.sourceFingerprint !== source.sha256) error(errors, `coverage ${entry.criterionId} has stale source reference`);
    const assignedTasks = tasks.filter((task) => task.storyIds?.includes(entry.storyId)).map((task) => task.id);
    if (!equalSet(entry.sourceTaskIds ?? [], assignedTasks)) error(errors, `coverage ${entry.criterionId} misstates source-assigned story tasks`);
    if (entry.mappingAuthority !== "proposed") error(errors, `coverage ${entry.criterionId} upgrades a criterion-level association without owner evidence`);
    if (entry.runtimeCompletion !== "not-assessed" || entry.ownerAcceptance !== "not-assessed") error(errors, `coverage ${entry.criterionId} claims runtime or owner acceptance`);
    if (!taskIds.includes(entry.next?.taskId) && !gateIds.includes(entry.next?.gateId)) error(errors, `coverage ${entry.criterionId} has no existing next task or gate`);
    if (entry.contractCoverage === "verified") error(errors, `coverage ${entry.criterionId} has no full-criterion accepted assertion in this snapshot`);
    if (["partial", "missing", "unresolved"].includes(entry.contractCoverage)) {
      const gap = gaps.get(entry.gapId);
      const expectedNextTask = reviewedResidualNextTasks.get(entry.criterionId) ?? "PL-01";
      if (!gap) error(errors, `coverage ${entry.criterionId} has no specific remaining gap`);
      else {
        const specificResidual = controlledEvidenceCriteria.has(entry.criterionId);
        const sourceAnchor = specificResidual
          ? gap.uncoveredRequirement.startsWith("Remaining after accepted synthetic proof:")
          : gap.uncoveredRequirement.includes(source.text);
        if (gap.criterionId !== entry.criterionId || gap.storyId !== entry.storyId || gap.affectedModule !== entry.owningModule ||
          !sourceAnchor || gap.next?.taskId !== entry.next?.taskId || !gap.dependency.includes("PL-01") ||
          (!taskIds.includes(gap.downstreamTaskId) && !gateIds.includes(gap.downstreamTaskId)))
          error(errors, `coverage ${entry.criterionId} has stale, generic or misassigned gap/dependency`);
        if (specificResidual && (!gap.dependency.includes(`${expectedNextTask} next`) ||
          (expectedNextTask !== "PL-01" && gap.dependency.includes("PL-01 next"))))
          error(errors, `coverage ${entry.criterionId} misstates reviewed residual next work`);
      }
      if (entry.disposition !== "PL01-contract" || entry.next?.taskId !== expectedNextTask) error(errors, `coverage ${entry.criterionId} hides an unresolved shared contract behind runtime deferral`);
    } else if (entry.contractCoverage === "not-required-for-PL01" && (entry.disposition !== "external-validation" || entry.gapId || !entry.reason.includes("PL-01"))) error(errors, `coverage ${entry.criterionId} has unsupported PL-01 exclusion`);
    const refs = entry.evidenceIds ?? [];
    const referencedRevisions = new Set(refs.map((id) => evidenceById.get(id)?.revision));
    const expectedEntryRevision = refs.length === 1 ? [...referencedRevisions][0] : acceptedBaselineRevision;
    if (referencedRevisions.has(undefined) || entry.evidenceRevision !== expectedEntryRevision)
      error(errors, "coverage " + entry.criterionId + " has stale evidence revision");
    if (entry.contractCoverage === "partial" && refs.length === 0) error(errors, `coverage ${entry.criterionId} lacks accepted assertion evidence`);
    if (["missing", "unresolved", "not-required-for-PL01"].includes(entry.contractCoverage) && refs.length) error(errors, `coverage ${entry.criterionId} claims evidence without a reviewed partial classification`);
    for (const id of refs) {
      const item = evidenceById.get(id);
      if (!item) error(errors, `coverage ${entry.criterionId} refers to unknown evidence ${id}`);
      else if (!item.assertions.some((assertion) => assertion.criterionId === entry.criterionId)) error(errors, `coverage ${entry.criterionId} cites evidence without a criterion-specific assertion`);
    }
    const expectsControlledEvidence = controlledEvidenceCriteria.has(entry.criterionId);
    if (expectsControlledEvidence && (entry.contractCoverage !== "partial" || !refs.includes(controlledEvidenceId) ||
      (refs.length === 1 && entry.evidenceRevision !== controlledEvidenceRevision)))
      error(errors, `coverage ${entry.criterionId} loses its reviewed Controlled Evidence mapping`);
    if (!expectsControlledEvidence && refs.includes(controlledEvidenceId)) error(errors, `coverage ${entry.criterionId} adds unreviewed Controlled Evidence mapping`);
    const chat = entry.storyId === "BA-C10";
    if ((chat && entry.conditionality !== "optional-after-award") || (!chat && entry.conditionality !== "unconditional")) error(errors, `coverage ${entry.criterionId} changes optional chat conditionality`);
  }
  for (const gap of manifest.gaps ?? []) if (!(manifest.requirements ?? []).some((entry) => entry.gapId === gap.id)) error(errors, `orphan gap ${gap.id}`);
  for (const item of manifest.evidence ?? []) for (const assertion of item.assertions) if (!(manifest.requirements ?? []).some((entry) => entry.criterionId === assertion.criterionId && entry.evidenceIds?.includes(item.id))) error(errors, `orphan evidence assertion ${item.id}/${assertion.criterionId}`);
  if (!controlledEvidence || controlledEvidence.assertions.length !== controlledEvidenceCriteria.size ||
    !equalSet(controlledEvidence.assertions.map((assertion) => assertion.criterionId), [...controlledEvidenceCriteria]))
    error(errors, "accepted Controlled Evidence assertions do not match the reviewed criterion set");
  const mappingIds = (manifest.decisionMappings ?? []).map((item) => item.decisionId);
  for (const id of duplicates(mappingIds)) error(errors, `duplicate decision mapping ${id}`);
  for (const id of decisionIds) if (!mappingIds.includes(id)) error(errors, `missing decision mapping ${id}`);
  for (const id of mappingIds) if (!decisionIds.includes(id)) error(errors, `unknown decision mapping ${id}`);
  for (const mapping of manifest.decisionMappings ?? []) {
    const exact = sourceIndex.sourceAssignedDecisionTaskLinks?.[mapping.decisionId];
    if (exact && (mapping.authority !== "source-assigned" || !equalSet(mapping.targets, exact))) error(errors, `decision ${mapping.decisionId} loses its exact source-assigned targets`);
    if (!exact && mapping.authority !== "proposed") error(errors, `decision ${mapping.decisionId} upgrades proposed targets without owner approval`);
    for (const target of mapping.targets) if (!taskIds.includes(target) && !gateIds.includes(target)) error(errors, `decision ${mapping.decisionId} has unknown target ${target}`);
  }
  return errors;
}

export function classifyPl01CoverageForCi(diagnostics) {
  const approved = new Set(ownerReviewRequiredDiagnostics);
  const actual = new Set(diagnostics);
  const counts = new Map(diagnostics.map((diagnostic) => [diagnostic, 0]));
  for (const diagnostic of diagnostics) counts.set(diagnostic, counts.get(diagnostic) + 1);
  return {
    ownerReviewRequired: diagnostics.filter((diagnostic) => approved.has(diagnostic)),
    errors: [
      ...diagnostics.filter((diagnostic) => !approved.has(diagnostic)),
      ...ownerReviewRequiredDiagnostics
        .filter((diagnostic) => counts.get(diagnostic) > 1)
        .map((diagnostic) => `PL-01: approved owner-review-required diagnostic appears more than once: ${diagnostic}`),
      ...ownerReviewRequiredDiagnostics
        .filter((diagnostic) => !actual.has(diagnostic))
        .map((diagnostic) => `PL-01: approved owner-review-required diagnostic is no longer reported: ${diagnostic}`),
    ],
  };
}

export function validatePl01CoverageForCi(options) {
  return classifyPl01CoverageForCi(validatePl01Coverage(options));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validatePl01Coverage();
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("PL-01 source-pinned coverage inventory valid");
}
