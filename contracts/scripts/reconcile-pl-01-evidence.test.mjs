import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const script = fileURLToPath(new URL("./reconcile-pl-01-evidence.mjs", import.meta.url));
const write = (root, path, value) => {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, value);
};

function createEvidenceFixture() {
  const root = mkdtempSync(join(tmpdir(), "pl-01-reconcile-"));
  const tenderTest = 'test("Tender proof", () => {});\n';
  const contractsTest = 'test("Contracts proof", () => {});\n';
  const siteTest = 'test("Site proof", () => {});\n';
  const tenderApi = [
    "openapi: 3.1.0",
    "paths:",
    "  /tenders/{tenderId}/commands:submit:",
    "    post:",
    "      operationId: submitTender",
    "",
  ].join("\n");
  const siteApi = [
    "openapi: 3.1.0",
    "paths:",
    "  /site/inspection-requests/{inspectionRequestId}/grades:",
    "    post:",
    "      operationId: recordInspectionGrade",
    "",
  ].join("\n");
  const artifacts = [
    ["contracts/schemas/tender.json", JSON.stringify({ $id: "schema:tender" })],
    ["contracts/fixtures/tender.json", JSON.stringify({ id: "FX-TENDER" })],
    ["contracts/scripts/tender.test.mjs", tenderTest],
    ["contracts/openapi/tender.yaml", tenderApi],
    ["contracts/schemas/contracts.json", JSON.stringify({ $id: "schema:contracts" })],
    ["contracts/fixtures/contracts.json", JSON.stringify({ id: "FX-CONTRACTS" })],
    ["contracts/scripts/contracts.test.mjs", contractsTest],
    ["contracts/schemas/site.json", JSON.stringify({ $id: "schema:site" })],
    ["contracts/fixtures/site.json", JSON.stringify({ id: "FX-SITE" })],
    ["contracts/scripts/site.test.mjs", siteTest],
    ["contracts/openapi/site.yaml", siteApi],
  ];
  for (const [path, value] of artifacts) write(root, path, value);
  const artifact = (path) => artifacts.find(([candidate]) => candidate === path)[1];
  const evidence = [
    ["EV-TENDER", "tender", "Tender", "contracts/schemas/tender.json", "contracts/fixtures/tender.json", "contracts/scripts/tender.test.mjs", tenderTest, "Tender proof", "contracts/openapi/tender.yaml", tenderApi, "/tenders/{tenderId}/commands:submit", "submitTender"],
    ["EV-CONTRACTS", "contracts", "Contracts", "contracts/schemas/contracts.json", "contracts/fixtures/contracts.json", "contracts/scripts/contracts.test.mjs", contractsTest, "Contracts proof"],
    ["EV-SITE", "site", "Site", "contracts/schemas/site.json", "contracts/fixtures/site.json", "contracts/scripts/site.test.mjs", siteTest, "Site proof", "contracts/openapi/site.yaml", siteApi, "/site/inspection-requests/{inspectionRequestId}/grades", "recordInspectionGrade"],
  ].map(([id, module, label, schemaPath, fixturePath, testPath, testText, testTitle, apiPath, apiText, route, operationId]) => ({
    id,
    module,
    schema: { path: schemaPath, id: `schema:${module}`, sha256: hash(artifact(schemaPath)) },
    fixture: { path: fixturePath, identifier: `FX-${label.toUpperCase()}`, sha256: hash(artifact(fixturePath)) },
    test: { path: testPath, acceptedFileSha256: hash(testText) },
    assertions: [{
      criterionId: `BA-${label}#1`,
      testTitle,
      testAssertionSha256: hash(testText),
      ...(apiPath ? { apiOperation: { path: apiPath, route, method: "post", operationId, sha256: hash(apiText) } } : {}),
    }],
  }));
  write(root, "contracts/coverage/pl-01-source-index.json", JSON.stringify({
    snapshotFingerprint: "accepted-source",
    stories: [],
    decisions: [],
    taskRows: [],
    gates: [],
  }));
  write(root, "contracts/schemas/pl-01-coverage.schema.json", JSON.stringify({ title: "PL-01 fixture schema" }));
  write(root, "contracts/coverage/pl-01-coverage.json", JSON.stringify({ evidence }));
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [script, "--repo-root", root], { encoding: "utf8" });
}

test("reconciliation emits a byte-stable, read-only report for all scoped evidence", () => {
  const root = createEvidenceFixture();
  try {
    const protectedInputs = [
      "contracts/coverage/pl-01-source-index.json",
      "contracts/coverage/pl-01-coverage.json",
      "contracts/schemas/pl-01-coverage.schema.json",
    ].map((path) => [path, readFileSync(join(root, path), "utf8")]);
    const first = run(root);
    const second = run(root);

    assert.equal(first.status, 0, first.stderr);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(first.stdout, second.stdout);
    assert.deepEqual(protectedInputs.map(([path]) => [path, readFileSync(join(root, path), "utf8")]), protectedInputs);

    const report = JSON.parse(first.stdout);
    assert.equal(report.advisory, true);
    assert.deepEqual(report.entries.map((entry) => entry.status), [
      "unchanged", "unchanged", "unchanged", "unchanged",
      "unchanged", "unchanged", "unchanged", "unchanged",
      "unchanged", "unchanged", "unchanged", "unchanged",
      "unchanged", "unchanged",
    ]);
    assert.deepEqual(report.entries.filter((entry) => entry.kind === "api-operation").map((entry) => entry.locator), [
      { route: "/site/inspection-requests/{inspectionRequestId}/grades", method: "post", operationId: "recordInspectionGrade" },
      { route: "/tenders/{tenderId}/commands:submit", method: "post", operationId: "submitTender" },
    ]);
    assert.ok(report.entries.every((entry) => entry.review.decision === "owner-review-required"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("reconciliation distinguishes changed test assertions from missing OpenAPI operations", () => {
  const root = createEvidenceFixture();
  try {
    write(root, "contracts/scripts/tender.test.mjs", "test('Tender proof', () => { /* changed */ });\n");
    write(root, "contracts/openapi/site.yaml", [
      "openapi: 3.1.0",
      "paths:",
      "  /site/inspection-requests/{inspectionRequestId}/grades:",
      "    post:",
      "      operationId: recordAnotherGrade",
      "",
    ].join("\n"));

    const result = run(root);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    const changedAssertion = report.entries.find((entry) => entry.evidenceId === "EV-TENDER" && entry.kind === "test-assertion");
    const missingOperation = report.entries.find((entry) => entry.evidenceId === "EV-SITE" && entry.kind === "api-operation");

    assert.equal(changedAssertion.status, "changed");
    assert.equal(changedAssertion.currentSha256, hash("test('Tender proof', () => { /* changed */ });\n"));
    assert.equal(missingOperation.status, "missing");
    assert.deepEqual(missingOperation.locator, {
      route: "/site/inspection-requests/{inspectionRequestId}/grades",
      method: "post",
      operationId: "recordInspectionGrade",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("reconciliation fails closed for malformed manifests and traversal paths", () => {
  const malformedRoot = createEvidenceFixture();
  const malformedSourceRoot = createEvidenceFixture();
  const traversalRoot = createEvidenceFixture();
  try {
    write(malformedRoot, "contracts/coverage/pl-01-coverage.json", JSON.stringify({ evidence: {} }));
    const malformed = run(malformedRoot);
    assert.equal(malformed.status, 1);
    assert.match(malformed.stderr, /coverage manifest evidence must be an array/);

    write(malformedSourceRoot, "contracts/coverage/pl-01-source-index.json", JSON.stringify({ snapshotFingerprint: "accepted-source" }));
    const malformedSource = run(malformedSourceRoot);
    assert.equal(malformedSource.status, 1);
    assert.match(malformedSource.stderr, /source index stories must be an array/);

    const manifestPath = "contracts/coverage/pl-01-coverage.json";
    const manifest = JSON.parse(readFileSync(join(traversalRoot, manifestPath), "utf8"));
    manifest.evidence.find((entry) => entry.id === "EV-TENDER").schema.path = "../outside.json";
    write(traversalRoot, manifestPath, JSON.stringify(manifest));
    const traversal = run(traversalRoot);
    assert.equal(traversal.status, 1);
    assert.match(traversal.stderr, /safe repository-relative path/);
  } finally {
    rmSync(malformedRoot, { recursive: true, force: true });
    rmSync(malformedSourceRoot, { recursive: true, force: true });
    rmSync(traversalRoot, { recursive: true, force: true });
  }
});

test("reconciliation rejects artifact paths that escape through an in-repository symlink", () => {
  const root = createEvidenceFixture();
  const externalRoot = mkdtempSync(join(tmpdir(), "pl-01-reconcile-external-"));
  try {
    const fixturePath = join(root, "contracts/fixtures/tender.json");
    const externalFixturePath = join(externalRoot, "tender.json");
    writeFileSync(externalFixturePath, JSON.stringify({ id: "FX-TENDER" }));
    rmSync(fixturePath);
    symlinkSync(externalFixturePath, fixturePath);

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /must resolve within repository root/);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(externalRoot, { recursive: true, force: true });
  }
});
