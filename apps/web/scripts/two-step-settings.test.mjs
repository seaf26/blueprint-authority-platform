import { parseTwoStepStatus, twoStepForced } from "../src/app/(main)/dashboard/account/_components/two-step.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const good = {
  enabled: false,
  requiredByCompany: false,
  requiredAsPlatform: false,
  canManageCompany: true,
  companyRequired: false,
};

test("two-step status is read only when the API sends exactly the promised yes/no facts", () => {
  assert.deepEqual(parseTwoStepStatus(good), good);
  assert.equal(parseTwoStepStatus({ ...good, enabled: "yes" }), null);
  assert.equal(parseTwoStepStatus(null), null);
  const { companyRequired, ...missing } = good;
  assert.equal(companyRequired, false);
  assert.equal(parseTwoStepStatus(missing), null);
});

test("a company or platform rule keeps two-step on whatever the person chooses", () => {
  assert.equal(twoStepForced(good), false);
  assert.equal(twoStepForced({ ...good, requiredByCompany: true }), true);
  assert.equal(twoStepForced({ ...good, requiredAsPlatform: true }), true);
});

test("the account page shows the card only when the API answers, and every string exists in English and Arabic", () => {
  const page = readFileSync(new URL("../src/app/(main)/dashboard/account/page.tsx", import.meta.url), "utf8");
  assert.match(page, /twoStep \? \(/);
  const copy = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  const keys = [
    ...readFileSync(
      new URL("../src/app/(main)/dashboard/account/_components/two-step-settings.tsx", import.meta.url),
      "utf8",
    ).matchAll(/copy\.(twoStep\w+)/g),
  ].map((m) => m[1]);
  assert.ok(keys.length > 10);
  for (const key of new Set(keys))
    assert.equal(copy.split(`      ${key}:`).length - 1, 2, `${key} must exist in both languages`);
});
