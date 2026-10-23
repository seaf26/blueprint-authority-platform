import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validatePl01Coverage } from "./validate-pl-01-coverage.mjs";

const root = new URL("..", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const sourceIndex = () => json("coverage/pl-01-source-index.json");
const coverage = () => json("coverage/pl-01-coverage.json");
const errorsFor = (mutate) => {
  const index = sourceIndex();
  const manifest = coverage();
  mutate({ index, manifest });
  return validatePl01Coverage({ sourceIndex: index, manifest });
};

test("PL-01 source inventory and coverage manifest validate their complete committed source snapshot", () => {
  assert.deepEqual(validatePl01Coverage(), []);
});

test("PL-01 detects missing, duplicate, unknown, and orphan requirement identifiers", () => {
  for (const [label, mutate] of [
    ["missing criterion", ({ manifest }) => { manifest.requirements.pop(); }],
    ["duplicate criterion", ({ manifest }) => { manifest.requirements.push(structuredClone(manifest.requirements[0])); }],
    ["unknown criterion", ({ manifest }) => { manifest.requirements[0].criterionId = "BA-C01#999"; }],
    ["orphan story", ({ index }) => { index.taskRows.forEach((task) => { task.storyIds = task.storyIds.filter((id) => id !== "BA-C01"); }); }],
  ]) assert.match(errorsFor(mutate).join("\n"), /PL-01/, label);
});

test("PL-01 rejects stale source/evidence pins and unresolved runtime or owner-acceptance claims", () => {
  for (const [label, mutate] of [
    ["source fingerprint", ({ index }) => { index.sources[0].sha256 = "f".repeat(64); }],
    ["evidence revision", ({ manifest }) => { manifest.evidenceRevision = "f".repeat(40); }],
    ["runtime assertion", ({ manifest }) => { manifest.requirements[0].runtimeCompletion = "verified"; }],
    ["owner assertion", ({ manifest }) => { manifest.requirements[0].ownerAcceptance = "accepted"; }],
  ]) assert.match(errorsFor(mutate).join("\n"), /PL-01/, label);
});

test("PL-01 rejects dishonest exclusions and gaps that do not name a next task or gate", () => {
  for (const [label, mutate] of [
    ["unreasoned exclusion", ({ manifest }) => { const item = manifest.requirements.find((entry) => entry.contractCoverage === "not-required-for-PL01"); item.reason = "deferred"; }],
    ["missing gap", ({ manifest }) => { const item = manifest.requirements.find((entry) => ["partial", "missing", "unresolved"].includes(entry.contractCoverage)); delete item.gapId; }],
    ["unknown gap target", ({ manifest }) => { const item = manifest.requirements.find((entry) => itemHasGap(entry)); item.next = { taskId: "PL-999" }; }],
  ]) assert.match(errorsFor(mutate).join("\n"), /PL-01/, label);
});

function itemHasGap(item) { return ["partial", "missing", "unresolved"].includes(item.contractCoverage); }

test("PL-01 protects optional chat conditionality and diagram/manifest drift", () => {
  assert.match(errorsFor(({ manifest }) => { manifest.requirements.find((entry) => entry.storyId === "BA-C10").conditionality = "enabled"; }).join("\n"), /PL-01/);
  assert.match(errorsFor(({ manifest }) => { manifest.entityMapFingerprint = "0".repeat(64); }).join("\n"), /PL-01/);
});
