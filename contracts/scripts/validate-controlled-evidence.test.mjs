import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));

test("Controlled Evidence publishes closed schemas and a connected synthetic fixture", () => {
  for (const path of [
    "schemas/controlled-evidence.schema.json",
    "schemas/controlled-evidence-fixture.schema.json",
    "fixtures/controlled-evidence.fixture.json",
  ]) assert.equal(existsSync(new URL(path, root)), true, `${path} is required`);
  const fixture = json("fixtures/controlled-evidence.fixture.json");
  assert.equal(fixture.synthetic, true);
  assert.ok(fixture.issuedManifests.some((manifest) => manifest.kind === "transmittal"));
  assert.ok(fixture.accessScenarios.some((scenario) => scenario.id === "CE-CURRENT-EXACT-SOURCE-ALLOWED"));
});

test("Controlled Evidence validates accepted facts and rejects immutable, authority, conversion and disclosure mutations", async () => {
  const { evaluatePrivateAccess, validateControlledEvidence } = await import("./validate-controlled-evidence.mjs");
  const fixture = json("fixtures/controlled-evidence.fixture.json");

  assert.deepEqual(validateControlledEvidence({ overrideFixture: fixture }), []);
  assert.deepEqual(evaluatePrivateAccess(fixture, fixture.accessScenarios.find((scenario) => scenario.id === "CE-CURRENT-EXACT-SOURCE-ALLOWED")), {
    outcome: "allowed",
    code: "available",
    assetId: "asset:source-design-r1",
    fileVersionId: "19000000-0000-4000-8000-000000000001",
    requestedView: "source",
  });

  const mutated = structuredClone(fixture);
  mutated.fileVersions[0].evidenceRef.checksumSha256 = "f".repeat(64);
  assert.match(validateControlledEvidence({ overrideFixture: mutated }).join("\n"), /immutable|checksum/i);

  const stale = structuredClone(fixture);
  stale.accessScenarios.find((scenario) => scenario.id === "CE-CURRENT-EXACT-SOURCE-ALLOWED").trustedFactSetId = "facts:stale";
  assert.equal(evaluatePrivateAccess(stale, stale.accessScenarios.find((scenario) => scenario.id === "CE-CURRENT-EXACT-SOURCE-ALLOWED")).outcome, "denied");

  const wrongSource = structuredClone(fixture);
  wrongSource.conversions[0].sourceEvidenceRef.fileVersionId = "19000000-0000-4000-8000-000000000002";
  assert.match(validateControlledEvidence({ overrideFixture: wrongSource }).join("\n"), /conversion|source/i);

  const disclosed = structuredClone(fixture);
  disclosed.accessScenarios.find((scenario) => scenario.id === "CE-RIVAL-CONTRACTOR-DENIED").expectedResponse = { outcome: "denied", code: "forbidden", storageKey: "private/object" };
  assert.match(validateControlledEvidence({ overrideFixture: disclosed }).join("\n"), /response|storage/i);
});
