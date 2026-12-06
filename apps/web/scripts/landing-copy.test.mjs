import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

// The Arabic object is typed against the English one, so this guards the list lengths and the new fields in source.
test("every landing stage and role carries its extra line in English and Arabic", async () => {
  const copy = await read("lib/i18n/landing-copy.ts");
  assert.equal((copy.match(/kept: "/g) ?? []).length, 12, "six stages in each language have a kept line");
  assert.equal((copy.match(/works: \[/g) ?? []).length, 6, "three roles in each language list where they work");
  assert.equal((copy.match(/keptLabel: "/g) ?? []).length, 2);
  assert.equal((copy.match(/worksInLabel: "/g) ?? []).length, 2);
});

test("landing stages and roles render the extra lines", async () => {
  const stages = await read("app/(external)/_components/stages.tsx");
  const roles = await read("app/(external)/_components/roles.tsx");
  assert.match(stages, /\{stage\.kept\}/);
  assert.match(stages, /copy\.keptLabel/);
  assert.match(roles, /role\.works\.map/);
  assert.match(roles, /copy\.worksInLabel/);
});
