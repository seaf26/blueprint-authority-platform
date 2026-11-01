import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import { acceptedTestEquivalent, classifyPl01CoverageForCi, validatePl01Coverage } from "./validate-pl-01-coverage.mjs";

const root = new URL("..", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const ownerReviewRequiredDiagnostics = [
  "PL-01: evidence EV-IDENTITY test file is not pinned to the accepted revision",
  "PL-01: evidence EV-TENDER test file is not pinned to the accepted revision",
  "PL-01: evidence EV-TENDER schema differs from its accepted artifact pin",
  "PL-01: evidence EV-TENDER fixture differs from its accepted artifact pin",
  "PL-01: evidence EV-TENDER/BA-T09#1 has a fabricated or stale exact test assertion",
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
const currentUnreviewedDiagnostics = [
  "PL-01: evidence EV-TENDER/BA-SUB04#2 has a fabricated or stale exact test assertion",
  "PL-01: evidence EV-CONTRACTS test file is not pinned to the accepted revision",
  "PL-01: evidence EV-CONTRACTS schema differs from its accepted artifact pin",
  "PL-01: evidence EV-CONTRACTS fixture differs from its accepted artifact pin",
];
const currentValidatorDiagnostics = [
  ...ownerReviewRequiredDiagnostics.slice(0, 5),
  ...currentUnreviewedDiagnostics,
  ...ownerReviewRequiredDiagnostics.slice(5),
];
const errorsFor = (mutate) => {
  const index = json("coverage/pl-01-source-index.json");
  const manifest = json("coverage/pl-01-coverage.json");
  mutate({ index, manifest });
  return validatePl01Coverage({ sourceIndex: index, manifest }).join("\n");
};
const rejects = (label, mutate, pattern) => assert.match(errorsFor(mutate), pattern, label);

test("PL-01 validates the complete reviewed source, evidence, gap and entity snapshots", () => {
  assert.deepEqual(validatePl01Coverage(), currentValidatorDiagnostics);
});

test("PL-01 CI preserves only the owner-reviewed current evidence drift", () => {
  assert.deepEqual(classifyPl01CoverageForCi(ownerReviewRequiredDiagnostics), {
    ownerReviewRequired: ownerReviewRequiredDiagnostics,
    errors: [],
  });
  assert.deepEqual(classifyPl01CoverageForCi([
    ...ownerReviewRequiredDiagnostics,
    "PL-01: evidence EV-FAKE has an unreviewed diagnostic",
  ]).errors, ["PL-01: evidence EV-FAKE has an unreviewed diagnostic"]);
  assert.deepEqual(classifyPl01CoverageForCi(currentValidatorDiagnostics), {
    ownerReviewRequired: ownerReviewRequiredDiagnostics,
    errors: currentUnreviewedDiagnostics,
  });
  assert.match(classifyPl01CoverageForCi([
    ...ownerReviewRequiredDiagnostics,
    ownerReviewRequiredDiagnostics[0],
  ]).errors.join("\n"), /approved owner-review-required diagnostic appears more than once/);
  assert.match(classifyPl01CoverageForCi(ownerReviewRequiredDiagnostics.slice(1)).errors.join("\n"),
    /approved owner-review-required diagnostic is no longer reported/);
});

test("PL-01 allows only exact reviewed aggregate registrations after the accepted test pin", () => {
  const accepted = "const reviewedMaster = true;\n";
  const candidate = `${accepted}import "./validate-pl-01-coverage.test.mjs";\nimport "./validate-controlled-evidence.test.mjs";\n    ["pl-01-coverage", "validatePl01Coverage()", "validate-pl-01-coverage.test.mjs"],\n    ["controlled-evidence", "validateControlledEvidence()", "validate-controlled-evidence.test.mjs"],\n`;
  assert.equal(hash(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", candidate)), hash(accepted));
  assert.notEqual(hash(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", `${candidate}// arbitrary edit\n`)), hash(accepted));
  assert.equal(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", candidate.replace("validateControlledEvidence()", "alteredAssertion()")), null);
  assert.equal(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", candidate.replace('import "./validate-controlled-evidence.test.mjs";\n', "")), null);
  assert.equal(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", candidate.replace('import "./validate-controlled-evidence.test.mjs";\n', '') + 'import "./validate-controlled-evidence.test.mjs";\n'), null);
  assert.equal(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", candidate + 'import "./validate-controlled-evidence.test.mjs";\n'), null);
  assert.notEqual(hash(acceptedTestEquivalent("contracts/scripts/validate-contracts.test.mjs", candidate.replace('const reviewedMaster = true;', 'const reviewedMaster = false;'))), hash(accepted));
});

test("PL-01 rejects missing, duplicate, unknown and orphan source or coverage IDs", () => {
  rejects("missing requirement", ({ manifest }) => { manifest.requirements.pop(); }, /manifest schema|missing coverage criterion/);
  rejects("duplicate requirement", ({ manifest }) => { manifest.requirements.push(structuredClone(manifest.requirements[0])); }, /manifest schema|duplicate coverage criterion/);
  rejects("unknown requirement", ({ manifest }) => { manifest.requirements[0].criterionId = "BA-C01#999"; }, /unknown coverage criterion/);
  rejects("duplicate source story", ({ index }) => { index.stories[1].id = index.stories[0].id; }, /duplicate source story/);
  rejects("unknown source task link", ({ index }) => { index.taskRows[1].storyIds.push("BA-UNKNOWN"); }, /unknown story/);
  rejects("orphan source story", ({ index }) => { for (const row of index.taskRows) row.storyIds = row.storyIds.filter((id) => id !== "BA-C01"); }, /source story BA-C01 has no source-assigned task/);
});

test("PL-01 pins canonical decision text, source bytes, and source-assigned task links", () => {
  rejects("self-rehashed decision corruption", ({ index, manifest }) => {
    index.decisions[1].text = "DEC-02 is fully resolved without a calendar choice.";
    index.decisions[1].sha256 = hash(index.decisions[1].text);
    index.snapshotFingerprint = hash(JSON.stringify({ ...index, snapshotFingerprint: undefined }));
    manifest.sourceIndexFingerprint = index.snapshotFingerprint;
  }, /independently reviewed handoff snapshot/);
  rejects("source file hash", ({ index }) => { index.sources[0].sha256 = "f".repeat(64); }, /independently reviewed handoff snapshot/);
  rejects("lost E-03 link", ({ index }) => { index.taskRows.find((row) => row.id === "E-03").storyIds = ["BA-E06", "BA-E07"]; }, /independently reviewed handoff snapshot/);
  rejects("misstated story task", ({ manifest }) => { manifest.requirements.find((row) => row.criterionId === "BA-E17#1").sourceTaskIds = ["W-05"]; }, /misstates source-assigned story tasks/);
});

test("PL-01 keeps decision authorities and targets explicit", () => {
  rejects("proposed promoted", ({ manifest }) => { manifest.decisionMappings[0].authority = "source-assigned"; }, /upgrades proposed targets/);
  rejects("explicit target removed", ({ manifest }) => { manifest.decisionMappings.find((row) => row.decisionId === "DEC-20").targets.pop(); }, /loses its exact source-assigned targets/);
  rejects("unknown target", ({ manifest }) => { manifest.decisionMappings[0].targets.push("PL-99"); }, /unknown target/);
  rejects("duplicate decision", ({ manifest }) => { manifest.decisionMappings[1].decisionId = "DEC-01"; }, /duplicate decision mapping/);
});

test("PL-01 rejects fabricated schema, fixture, test, API, event and revision proof", () => {
  rejects("wrong schema ID", ({ manifest }) => { manifest.evidence[0].schema.id = "https://example.test/fake"; }, /wrong schema \$id/);
  rejects("wrong fixture ID", ({ manifest }) => { manifest.evidence[0].fixture.identifier = "FX-FAKE"; }, /fabricated fixture identifier/);
  rejects("forged accepted verification", ({ manifest }) => { manifest.evidence.find((item) => item.id === "EV-RECOVERY").verification.sha256 = "0".repeat(64); }, /accepted verification differs from its reviewed pin/);
  rejects("forged accepted test file", ({ manifest }) => { manifest.evidence[0].test.acceptedFileSha256 = "0".repeat(64); }, /test file is not pinned to the accepted revision/);
  rejects("forged assertion", ({ manifest }) => { manifest.evidence[0].assertions[0].testAssertionSha256 = "0".repeat(64); }, /fabricated or stale exact test assertion/);
  rejects("wrong API ID", ({ manifest }) => { const row = manifest.evidence.flatMap((item) => item.assertions).find((item) => item.apiOperation); row.apiOperation.operationId = "fabricatedOperation"; }, /fabricated API operation/);
  rejects("wrong event", ({ manifest }) => { const row = manifest.evidence.flatMap((item) => item.assertions).find((item) => item.eventIdentifier); row.eventIdentifier.value = "fabricated.event"; }, /fabricated event identifier/);
  rejects("wrong evidence revision", ({ manifest }) => { manifest.evidence[0].revision = "f".repeat(40); }, /does not pin the accepted contract revision/);
  rejects("unknown evidence", ({ manifest }) => { manifest.requirements.find((row) => row.contractCoverage === "partial").evidenceIds = ["EV-UNKNOWN"]; }, /unknown evidence/);
  rejects("unrelated assertion", ({ manifest }) => { manifest.requirements.find((row) => row.criterionId === "BA-C02#5").evidenceIds = ["EV-PAYMENTS"]; }, /without a criterion-specific assertion/);
});

test("PL-01 prevents unsupported coverage upgrades and completion claims", () => {
  rejects("unsupported verified", ({ manifest }) => { manifest.requirements[0].contractCoverage = "verified"; }, /no full-criterion accepted assertion/);
  rejects("unsupported partial", ({ manifest }) => { manifest.requirements.find((row) => row.contractCoverage === "missing").contractCoverage = "partial"; }, /lacks accepted assertion evidence/);
  rejects("runtime claim", ({ manifest }) => { manifest.requirements[0].runtimeCompletion = "verified"; }, /manifest schema|claims runtime or owner acceptance/);
  rejects("owner claim", ({ manifest }) => { manifest.requirements[0].ownerAcceptance = "accepted"; }, /manifest schema|claims runtime or owner acceptance/);
  rejects("owner authority", ({ manifest }) => { manifest.requirements[0].mappingAuthority = "owner-approved"; }, /upgrades a criterion-level association/);
  rejects("contradictory criterion reason", ({ manifest }) => {
    manifest.requirements.find((row) => row.criterionId === "BA-C07#1").reason =
      "All live storage, uploads, runtime authorisation and owner acceptance are fully proven.";
  }, /criterion coverage, ownership or mapping authority changed without independent review/);
  rejects("contradictory proof boundary", ({ manifest }) => {
    manifest.proofBoundary += " All runtime work is complete and owner acceptance is granted.";
  }, /criterion coverage, ownership or mapping authority changed without independent review/);
});

test("PL-01 requires criterion-specific gaps and accountable next work", () => {
  rejects("missing gap", ({ manifest }) => { manifest.requirements.find((row) => row.contractCoverage === "missing").gapId = "GAP-BA-UNKNOWN-AC1"; }, /no specific remaining gap/);
  rejects("generic story title", ({ manifest }) => { manifest.gaps[0].uncoveredRequirement = "Maintain organisation accounts without detail"; }, /stale, generic or misassigned gap/);
  rejects("wrong module", ({ manifest }) => { manifest.gaps[0].affectedModule = "other"; }, /stale, generic or misassigned gap/);
  rejects("coordinated ownership rewrite", ({ manifest }) => { const row = manifest.requirements.find((item) => item.criterionId === "BA-C08#1"); row.owningModule = "other"; manifest.gaps.find((gap) => gap.id === row.gapId).affectedModule = "other"; }, /criterion coverage, ownership or mapping authority changed without independent review/);
  rejects("unreviewed gap rationale", ({ manifest }) => { manifest.gaps[0].dependency = "PL-01 must revisit this criterion before downstream work can start."; }, /ranked criterion gaps changed without independent review/);
  rejects("orphan accepted proof", ({ manifest }) => { manifest.evidence.find((item) => item.id === "EV-RECOVERY").unmappedAcceptedProof.gapIds[0] = "GAP-BA-UNKNOWN-AC1"; }, /unknown accepted-proof mapping gap/);
  rejects("stale accepted proof", ({ manifest }) => { manifest.evidence.find((item) => item.id === "EV-RECOVERY").unmappedAcceptedProof.proofLocators[0].testAssertionSha256 = "0".repeat(64); }, /stale accepted proof awaiting criterion mapping/);
  rejects("unknown dependency", ({ manifest }) => { manifest.gaps[0].downstreamTaskId = "PL-99"; }, /stale, generic or misassigned gap/);
  rejects("runtime deferral", ({ manifest }) => { manifest.requirements.find((row) => row.contractCoverage === "missing").disposition = "later-runtime"; }, /hides an unresolved shared contract/);
  rejects("bad exclusion", ({ manifest }) => { manifest.requirements.find((row) => row.contractCoverage === "not-required-for-PL01").reason = "Deferred without a source reason or task"; }, /unsupported PL-01 exclusion/);
  rejects("orphan gap", ({ manifest }) => { manifest.gaps.push({ ...structuredClone(manifest.gaps[0]), id: "GAP-BA-C99-AC1", criterionId: "BA-C99#1" }); }, /orphan gap/);
});

test("PL-01 protects optional chat and the reviewed diagram pin", () => {
  rejects("chat made unconditional", ({ manifest }) => { manifest.requirements.find((row) => row.storyId === "BA-C10").conditionality = "unconditional"; }, /optional chat conditionality/);
  rejects("nonchat made optional", ({ manifest }) => { manifest.requirements[0].conditionality = "optional-after-award"; }, /optional chat conditionality/);
  rejects("mutated map fingerprint", ({ manifest }) => { manifest.entityMapFingerprint = "0".repeat(64); }, /entity diagram differs from its reviewed ownership map/);
});

test("PL-01 admits only the reviewed accepted Controlled Evidence refresh", () => {
  const manifest = json("coverage/pl-01-coverage.json");
  const controlledEvidence = manifest.evidence.find((item) => item.id === "EV-CONTROLLED");
  assert.ok(controlledEvidence, "accepted Controlled Evidence evidence is present");
  assert.equal(controlledEvidence.revision, "085fb04733caabc55e8a9dd9b52336cb5c4a9d98");
  assert.equal(controlledEvidence.verification.path, "specs/019-controlled-evidence-contracts/verification.md");
  assert.equal(controlledEvidence.assertions.length, 18);
  for (const criterionId of [
    "BA-C04#2", "BA-C07#1", "BA-C07#2", "BA-C07#3", "BA-C07#4", "BA-C07#5", "BA-C07#6",
    "BA-D19#1", "BA-D19#2", "BA-D19#3", "BA-D19#4", "BA-D19#5", "BA-M04#3",
    "BA-M14#1", "BA-M14#2", "BA-M14#3", "BA-M14#4", "BA-M14#5",
  ]) {
    const requirement = manifest.requirements.find((item) => item.criterionId === criterionId);
    assert.equal(requirement.contractCoverage, "partial", criterionId);
    const legacyWorkflowEvidence = ["BA-C07#2", "BA-C07#3"].includes(criterionId);
    assert.deepEqual(requirement.evidenceIds,
      legacyWorkflowEvidence ? ["EV-WORKFLOW", "EV-CONTROLLED"] : ["EV-CONTROLLED"], criterionId);
    assert.equal(requirement.evidenceRevision,
      legacyWorkflowEvidence ? "ae7ca8b0d50caa19304743dfd807226c6bd4c5e7" : controlledEvidence.revision, criterionId);
  }
  assert.deepEqual(validatePl01Coverage(), currentValidatorDiagnostics);
});

test("PL-01 permits only reviewed residual next-task exceptions", () => {
  const manifest = json("coverage/pl-01-coverage.json");
  const expected = new Map([
    ["BA-C07#2", "PL-05"], ["BA-C07#3", "PL-05"], ["BA-C07#4", "PL-04"], ["BA-C07#5", "PL-05"],
    ["BA-D19#1", "PL-15"], ["BA-D19#2", "D-07"], ["BA-D19#3", "D-07"],
    ["BA-M14#1", "PL-05"], ["BA-M14#2", "M-06"], ["BA-M14#4", "M-06"],
  ]);
  for (const [criterionId, taskId] of expected)
    assert.equal(manifest.requirements.find((item) => item.criterionId === criterionId).next.taskId, taskId, criterionId);
  rejects("unreviewed runtime deferral", ({ manifest: changed }) => {
    changed.requirements.find((item) => item.criterionId === "BA-D19#4").next.taskId = "D-07";
    changed.gaps.find((item) => item.criterionId === "BA-D19#4").next.taskId = "D-07";
  }, /hides an unresolved shared contract/);
  rejects("contradictory next-work prose", ({ manifest: changed }) => {
    changed.gaps.find((item) => item.criterionId === "BA-D19#1").dependency =
      "PL-01 next completes conversion-request contract work; PL-15 later proves provider dispatch.";
  }, /misstates reviewed residual next work/);
});

test("PL-01 rejects tampering with the accepted Controlled Evidence and baseline catalogs", () => {
  rejects("wrong Controlled Evidence revision", ({ manifest }) => {
    manifest.evidence.find((item) => item.id === "EV-CONTROLLED").revision = "f".repeat(40);
  }, /does not pin the accepted contract revision/);
  rejects("fabricated Controlled Evidence fixture", ({ manifest }) => {
    manifest.evidence.find((item) => item.id === "EV-CONTROLLED").fixture.identifier = "CE-FABRICATED";
  }, /fabricated fixture identifier/);
  rejects("stale Controlled Evidence core schema", ({ manifest }) => {
    manifest.evidence.find((item) => item.id === "EV-CONTROLLED").schemaDependencies[0].sha256 = "0".repeat(64);
  }, /does not pin the accepted core schema/);
  rejects("unreviewed spec019 verification path", ({ manifest }) => {
    manifest.evidence.find((item) => item.id === "EV-CONTROLLED").verification.path =
      "specs/019-unreviewed/verification.md";
  }, /manifest schema/);
  rejects("fabricated Controlled Evidence assertion", ({ manifest }) => {
    manifest.evidence.find((item) => item.id === "EV-CONTROLLED").assertions[0].testAssertionSha256 = "0".repeat(64);
  }, /fabricated or stale exact test assertion/);
  rejects("modified original evidence", ({ manifest }) => {
    manifest.evidence.find((item) => item.id === "EV-RECOVERY").boundary += " altered";
  }, /accepted baseline evidence catalog changed without independent review/);
  rejects("unreviewed Controlled Evidence recipient", ({ manifest }) => {
    const requirement = manifest.requirements.find((item) => item.criterionId === "BA-C08#1");
    requirement.contractCoverage = "partial";
    requirement.evidenceIds = ["EV-CONTROLLED"];
    requirement.evidenceRevision = "085fb04733caabc55e8a9dd9b52336cb5c4a9d98";
  }, /adds unreviewed Controlled Evidence mapping/);
});
