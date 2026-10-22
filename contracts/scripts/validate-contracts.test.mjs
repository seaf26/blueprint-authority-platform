import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { validateContracts } from "./validate-contracts.mjs";

test("accepted synthetic foundation fixture validates", () => {
  assert.deepEqual(validateContracts(), []);
});

test("fixture validation rejects a non-synthetic fixture", () => {
  const errors = validateContracts({ overrideFixture: { synthetic: false } });

  assert.ok(errors.some((error) => error.includes("synthetic")), errors.join("\n"));
});

test("fixture validation enforces the manifest schema", () => {
  const errors = validateContracts({ overrideFixture: { projects: [] } });

  assert.ok(errors.some((error) => error.includes("projects")), errors.join("\n"));
});

test("fixture validation rejects a grant for an unknown actor", () => {
  const fixture = JSON.parse(readFileSync(new URL("../fixtures/foundation-access.fixture.json", import.meta.url), "utf8"));
  fixture.grants[0].actorId = "10000000-0000-0000-0000-000000000099";

  const errors = validateContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("actorId")), errors.join("\n"));
});

test("fixture validation rejects a non-deterministic clock", () => {
  const errors = validateContracts({ overrideFixture: { clock: { now: "tomorrow", timezone: "Africa/Cairo" } } });

  assert.ok(errors.some((error) => error.includes("clock/now")), errors.join("\n"));
});

test("fixture validation requires every unresolved foundation dependency", () => {
  const fixture = JSON.parse(readFileSync(new URL("../fixtures/foundation-access.fixture.json", import.meta.url), "utf8"));
  fixture.unresolvedDependencies = fixture.unresolvedDependencies.slice(0, -1);

  const errors = validateContracts({ overrideFixture: fixture });

  assert.ok(errors.some((error) => error.includes("unresolvedDependencies")), errors.join("\n"));
});
