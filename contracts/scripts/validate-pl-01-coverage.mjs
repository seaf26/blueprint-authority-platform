import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const contractRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = resolve(contractRoot, "..");
const baseRevision = "ae7ca8b0d50caa19304743dfd807226c6bd4c5e7";
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const duplicateValues = (values) => values.filter((value, index) => values.indexOf(value) !== index);
const coveragePath = resolve(contractRoot, "coverage", "pl-01-coverage.json");
const indexPath = resolve(contractRoot, "coverage", "pl-01-source-index.json");

function defaultInputs() { return { sourceIndex: readJson(indexPath), manifest: readJson(coveragePath) }; }
function expectedCriterionIds(index) { return index.stories.flatMap((story) => story.acceptanceCriteria.map((criterion) => criterion.id)); }
function sourceFingerprint(index) { const copy = { ...index, snapshotFingerprint: undefined }; return hash(JSON.stringify(copy)); }
function error(errors, message) { errors.push(`PL-01: ${message}`); }

export function validatePl01Coverage({ sourceIndex, manifest } = {}) {
  ({ sourceIndex, manifest } = sourceIndex && manifest ? { sourceIndex, manifest } : defaultInputs());
  const errors = [];
  const storyIds = sourceIndex.stories?.map((story) => story.id) ?? [];
  const criteria = expectedCriterionIds(sourceIndex);
  const decisionIds = sourceIndex.decisions?.map((decision) => decision.id) ?? [];
  const taskIds = sourceIndex.taskRows?.map((task) => task.id) ?? [];
  const gateIds = sourceIndex.gates?.map((gate) => gate.id) ?? [];
  const expectedTotals = { stories: 105, criteria: 436, decisions: 26, tasks: 75, gates: 10 };

  for (const [label, values, expected] of [["story", storyIds, expectedTotals.stories], ["criterion", criteria, expectedTotals.criteria], ["decision", decisionIds, expectedTotals.decisions], ["task", taskIds, expectedTotals.tasks], ["gate", gateIds, expectedTotals.gates]]) {
    if (values.length !== expected) error(errors, `source ${label} count ${values.length} does not equal ${expected}`);
    for (const value of duplicateValues(values)) error(errors, `duplicate source ${label} ${value}`);
  }
  for (const [key, value] of Object.entries(expectedTotals)) if (sourceIndex.totals?.[key] !== value) error(errors, `source totals/${key} is stale`);
  if (sourceFingerprint(sourceIndex) !== sourceIndex.snapshotFingerprint) error(errors, "source snapshot fingerprint is stale or broken");
  for (const story of sourceIndex.stories ?? []) for (const criterion of story.acceptanceCriteria ?? []) {
    if (!criterion.text || !criterion.sourceRef || hash(criterion.text) !== criterion.sha256) error(errors, `source criterion ${criterion.id} has broken canonical content or fingerprint`);
  }
  for (const storyId of storyIds) if (!(sourceIndex.taskRows ?? []).some((task) => task.storyIds?.includes(storyId))) error(errors, `source story ${storyId} has no source-assigned task link`);
  for (const taskId of ["PL-00", "PL-10"]) if ((sourceIndex.taskRows?.find((task) => task.id === taskId)?.storyIds ?? []).length !== 0) error(errors, `${taskId} must remain infrastructure without story links`);

  if (manifest.sourceIndexFingerprint !== sourceIndex.snapshotFingerprint) error(errors, "coverage manifest has a stale source-index fingerprint");
  if (manifest.evidenceRevision !== baseRevision) error(errors, "coverage evidence revision is not the accepted baseline");
  if (manifest.entityMapPath !== "docs/contracts/shared-entity-map.mmd" || !existsSync(resolve(repoRoot, manifest.entityMapPath ?? ""))) error(errors, "entity map path is broken");
  else if (hash(readFileSync(resolve(repoRoot, manifest.entityMapPath), "utf8")) !== manifest.entityMapFingerprint) error(errors, "entity map and manifest drifted");
  if (!manifest.proofBoundary?.includes("does not infer runtime completion")) error(errors, "proof boundary must deny runtime inference");

  const coverageIds = manifest.requirements?.map((entry) => entry.criterionId) ?? [];
  for (const id of duplicateValues(coverageIds)) error(errors, `duplicate coverage criterion ${id}`);
  for (const id of criteria) if (!coverageIds.includes(id)) error(errors, `missing coverage criterion ${id}`);
  for (const id of coverageIds) if (!criteria.includes(id)) error(errors, `unknown coverage criterion ${id}`);
  const sourceCriteria = new Map(sourceIndex.stories.flatMap((story) => story.acceptanceCriteria.map((criterion) => [criterion.id, { ...criterion, storyId: story.id }])));
  const evidence = new Map((manifest.evidence ?? []).map((item) => [item.id, item]));
  for (const item of manifest.evidence ?? []) {
    for (const path of [item.schema, item.fixture, item.test?.path]) if (!path || !existsSync(resolve(repoRoot, path))) error(errors, `evidence ${item.id} has broken artifact reference ${path}`);
    if (item.test?.path && !readFileSync(resolve(repoRoot, item.test.path), "utf8").includes(item.test.contains)) error(errors, `evidence ${item.id} has broken assertion locator`);
    if (item.revision !== baseRevision || item.kind !== "accepted-contract" || !/(not|no )/.test(item.boundary ?? "")) error(errors, `evidence ${item.id} overstates accepted proof`);
  }
  const gaps = new Map((manifest.gaps ?? []).map((gap) => [gap.id, gap]));
  for (const entry of manifest.requirements ?? []) {
    const source = sourceCriteria.get(entry.criterionId);
    if (!source) continue;
    if (entry.storyId !== source.storyId || entry.sourceRef !== source.sourceRef || entry.sourceFingerprint !== source.sha256) error(errors, `coverage ${entry.criterionId} has stale source reference`);
    if (!taskIds.includes(entry.next?.taskId) && !gateIds.includes(entry.next?.gateId)) error(errors, `coverage ${entry.criterionId} has no existing next task or gate`);
    if (!Array.isArray(entry.sourceTaskIds) || entry.sourceTaskIds.some((id) => !taskIds.includes(id))) error(errors, `coverage ${entry.criterionId} has broken owning task reference`);
    if (!['source-assigned','owner-approved','proposed'].includes(entry.mappingAuthority)) error(errors, `coverage ${entry.criterionId} has invalid mapping authority`);
    if (entry.runtimeCompletion !== "not-assessed" || entry.ownerAcceptance !== "not-assessed") error(errors, `coverage ${entry.criterionId} improperly claims runtime or owner acceptance`);
    if (entry.evidenceRevision !== baseRevision) error(errors, `coverage ${entry.criterionId} has stale evidence revision`);
    for (const evidenceId of entry.evidenceIds ?? []) if (!evidence.has(evidenceId)) error(errors, `coverage ${entry.criterionId} has unknown evidence ${evidenceId}`);
    if (["verified", "partial"].includes(entry.contractCoverage) && !(entry.evidenceIds?.length)) error(errors, `coverage ${entry.criterionId} lacks exact accepted evidence`);
    if (["partial", "missing", "unresolved"].includes(entry.contractCoverage) && (!entry.gapId || !gaps.has(entry.gapId))) error(errors, `coverage ${entry.criterionId} has no specific remaining gap`);
    if (entry.contractCoverage === "not-required-for-PL01" && (entry.disposition !== "external-validation" || !entry.reason?.includes("PL-01"))) error(errors, `coverage ${entry.criterionId} has dishonest PL-01 exclusion`);
    if (entry.storyId === "BA-C10" && (entry.conditionality !== "optional-after-award" || entry.next?.taskId !== "PL-17")) error(errors, `coverage ${entry.criterionId} loses optional chat conditionality`);
  }
  const mapByDecision = new Map((manifest.decisionMappings ?? []).map((mapping) => [mapping.decisionId, mapping]));
  for (const id of decisionIds) {
    const mapping = mapByDecision.get(id); if (!mapping) { error(errors, `missing decision mapping ${id}`); continue; }
    const sourceAssigned = sourceIndex.sourceAssignedDecisionTaskLinks?.[id];
    if (sourceAssigned && (mapping.authority !== "source-assigned" || JSON.stringify(mapping.targets) !== JSON.stringify(sourceAssigned))) error(errors, `decision ${id} loses explicit source-assigned mapping`);
    if (!sourceAssigned && mapping.authority === "source-assigned") error(errors, `decision ${id} incorrectly upgrades proposed mapping`);
    if ((mapping.targets ?? []).some((target) => !taskIds.includes(target) && !gateIds.includes(target))) error(errors, `decision ${id} has unknown target`);
  }
  for (const gap of manifest.gaps ?? []) if (!storyIds.includes(gap.storyId) || (!taskIds.includes(gap.next?.taskId) && !gateIds.includes(gap.next?.gateId))) error(errors, `gap ${gap.id} has broken story or next target`);
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validatePl01Coverage();
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; } else console.log("PL-01 coverage inventory valid");
}
