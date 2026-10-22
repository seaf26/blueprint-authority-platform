import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("authentication examples do not echo submitted credentials", () => {
  assert.doesNotMatch(read("src/app/(main)/auth/_components/login-form.tsx"), /JSON\.stringify\(data/);
  assert.doesNotMatch(read("src/app/(main)/auth/_components/register-form.tsx"), /JSON\.stringify\(data/);
});

test("analytics dashboard routes are not advertised", () => {
  assert.doesNotMatch(read("src/navigation/sidebar/sidebar-items.ts"), /dashboard\/analytics/);
  assert.doesNotMatch(read("src/app/sitemap.ts"), /dashboard\/analytics/);
});
