import assert from "node:assert/strict";
import test from "node:test";

import { validateContracts } from "./validate-contracts.mjs";

test("accepted synthetic foundation fixture validates", () => {
  assert.deepEqual(validateContracts(), []);
});

test("fixture validation rejects a non-synthetic fixture", () => {
  const errors = validateContracts({ overrideFixture: { synthetic: false } });

  assert.ok(errors.includes("fixture.synthetic must be true"));
});
