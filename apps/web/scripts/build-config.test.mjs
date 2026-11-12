import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const fontRegistry = readFileSync(new URL("../src/lib/fonts/registry.ts", import.meta.url), "utf8");

test("production build uses the Next.js Webpack path for Google Font URL compatibility", () => {
  assert.equal(packageJson.scripts.build, "next build --webpack");
  assert.match(fontRegistry, /from "next\/font\/google"/);
});
