import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  isRetryableFontLoaderParseFailure,
  runProductionBuildWithFontRetry,
} from "./build-with-font-retry.mjs";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const fontRegistry = readFileSync(new URL("../src/lib/fonts/registry.ts", import.meta.url), "utf8");
const buildRetry = readFileSync(new URL("./build-with-font-retry.mjs", import.meta.url), "utf8");

test("production build uses Webpack and retries only the known Google Font loader URL parse failure", () => {
  assert.equal(packageJson.scripts.build, "node scripts/build-with-font-retry.mjs");
  assert.match(buildRetry, /"build", "--webpack"/);
  assert.match(buildRetry, /Next\.js Google Font loader parse failure detected; retrying the production build once/);
  assert.match(buildRetry, /runProductionBuildWithFontRetry/);
  assert.match(fontRegistry, /from "next\/font\/google"/);
  assert.equal(
    isRetryableFontLoaderParseFailure(
      "An error occurred in `next/font`. TypeError: Cannot read properties of null (reading '1')",
    ),
    true,
  );
  assert.equal(isRetryableFontLoaderParseFailure("Module not found: Can't resolve '@/missing'"), false);
});

test("production build retries the matching font parse failure once and preserves the retry exit status", async () => {
  const matchingFailure = {
    status: 1,
    output: "An error occurred in `next/font`. TypeError: Cannot read properties of null (reading '1')",
  };
  let calls = 0;
  let waits = 0;
  const result = await runProductionBuildWithFontRetry(
    () => (++calls === 1 ? matchingFailure : { status: 0, output: "" }),
    async () => { waits += 1; },
  );
  assert.equal(result, 0);
  assert.equal(calls, 2);
  assert.equal(waits, 1);

  calls = 0;
  const unrelated = await runProductionBuildWithFontRetry(
    () => { calls += 1; return { status: 7, output: "Module not found" }; },
    async () => { throw new Error("An unrelated failure must not retry."); },
  );
  assert.equal(unrelated, 7);
  assert.equal(calls, 1);

  calls = 0;
  const repeated = await runProductionBuildWithFontRetry(
    () => { calls += 1; return matchingFailure; },
    async () => undefined,
  );
  assert.equal(repeated, 1);
  assert.equal(calls, 2);
});
