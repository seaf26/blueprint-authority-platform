import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// A UUID has five groups (8-4-4-4-12). A four-group pattern rejected every real id on the contract team, inspection
// settings, claim status history, contractor drawing and tender deadline screens (found in the 2026-12-03 walk-through).
const FOUR_GROUP = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|mjs)$/.test(name) ? [path] : [];
  });
}

test("no source file validates ids with a four-group UUID pattern", () => {
  const offenders = sourceFiles("src").filter((path) => readFileSync(path, "utf8").includes(FOUR_GROUP));
  assert.deepEqual(offenders, []);
});

test("the contract team id check in the BFF accepts a real UUID", () => {
  const source = readFileSync("src/server/auth/bff.ts", "utf8");
  const match = /const SITE_TEAM_UUID = \/(.+)\/i;/.exec(source);
  assert.ok(match);
  const pattern = new RegExp(match[1], "i");
  assert.ok(pattern.test("4d26dc2b-5b2f-45b7-b41f-f6f7f385ed89"));
  assert.ok(!pattern.test("4d26dc2b-5b2f-45b7-f6f7f385ed89"));
});
