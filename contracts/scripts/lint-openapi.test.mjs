import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./lint-openapi.mjs", import.meta.url));
const cwd = fileURLToPath(new URL("..", import.meta.url));

test("Tender bid-bond conditional properties are declared in their constrained schemas", () => {
  const result = spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const output = `${result.stdout}\n${result.stderr}`;
  assert.doesNotMatch(output, /Required property '(?:bid_bond_requirement_text|bidBond)' is not defined/);
});
