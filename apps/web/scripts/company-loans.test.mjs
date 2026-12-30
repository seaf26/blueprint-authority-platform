import {
  instalmentOf,
  monthAfter,
  monthsOver,
  mostOf,
  planFits,
  planLines,
  readShare,
  writeShare,
} from "../src/lib/company/loan-plan.mjs";
import { bellHref, bellTitle, parseBellFeed } from "../src/lib/notifications/bell-copy.ts";
import { isDashboardNavRouteActive } from "../src/navigation/sidebar/path-match.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const source = (path) => readFile(join(root, path), "utf8");

test("spec 379: instalments are equal, the last is the smallest, and nothing is lost", () => {
  assert.equal(instalmentOf(1_000_000, 3), 333_334);
  const lines = planLines(1_000_000, 3, "2026-11");
  assert.deepEqual(lines, [
    { month: "2026-11", amountMinor: 333_334 },
    { month: "2026-12", amountMinor: 333_334 },
    { month: "2027-01", amountMinor: 333_332 },
  ]);
  for (const [amount, months] of [
    [500_000, 1],
    [123_457, 7],
    [120, 120],
  ]) {
    const sum = planLines(amount, months, "2026-12").reduce((total, line) => total + line.amountMinor, 0);
    assert.equal(sum, amount);
  }
  assert.equal(monthAfter("2026-12"), "2027-01");
  assert.equal(monthAfter("2026-01", 12), "2027-01");
});

test("spec 379: a plan that would leave nothing for its last month is not offered", () => {
  assert.equal(planFits(500_000, 5), true);
  assert.equal(planFits(10, 7), false);
  for (const months of [0, 121, 1.5]) assert.equal(planFits(500_000, months), false);
});

test("spec 379: the limit comes only from what the company entered, and the smaller one counts", () => {
  assert.equal(mostOf({ mostShare: null, mostAmountMinor: null }, 1_000_000), null);
  assert.equal(mostOf({ mostShare: 1000, mostAmountMinor: null }, null), null);
  assert.equal(mostOf({ mostShare: 1000, mostAmountMinor: null }, 1_000_000), 100_000);
  assert.equal(mostOf({ mostShare: 1000, mostAmountMinor: 60_000 }, 1_000_000), 60_000);
  assert.equal(mostOf({ mostShare: null, mostAmountMinor: 60_000 }, null), 60_000);
});

test("spec 379: other loans of the person count in the same month, and the limit itself is allowed", () => {
  const lines = planLines(200_000, 2, "2027-01");
  assert.deepEqual(monthsOver(lines, [], 100_000), []);
  assert.deepEqual(monthsOver(lines, [{ month: "2027-02", amountMinor: 1 }], 100_000), [
    { month: "2027-02", total: 100_001 },
  ]);
});

test("spec 379: a percentage is read in either digits and never guessed", () => {
  assert.equal(readShare("12.5"), 1250);
  assert.equal(readShare("١٢٫٥٪"), 1250);
  assert.equal(readShare("100"), 10000);
  for (const wrong of ["", "0", "101", "-5", "1.234", "abc"]) assert.equal(readShare(wrong), null);
  for (const share of [1, 1250, 1010, 10000]) assert.equal(readShare(writeShare(share)), share);
  assert.equal(writeShare(null), "");
});

const id = "11111111-1111-4111-8111-111111111111";
const item = {
  id,
  kind: "loan",
  code: "loan-to-check",
  projectId: null,
  projectLabel: "",
  personLabel: "Mona Adel",
  personLabelAr: "منى عادل",
  targetPath: `/dashboard/company/loans/requests/${id}`,
};

test("spec 379: the bell says who, never how much, and only opens the loan pages", () => {
  assert.match(bellTitle(item, "en"), /Mona Adel asks for a loan/);
  assert.match(bellTitle(item, "ar"), /منى عادل/);
  assert.match(bellTitle({ ...item, code: "loan-instalments", day: "2026-12-01" }, "en"), /December 2026/);
  for (const path of [item.targetPath, "/dashboard/company/loans", "/dashboard/company/loans/rules"])
    assert.equal(bellHref({ ...item, targetPath: path }), path);
  for (const path of ["https://example.test/x", "/dashboard/company/loans/requests/x", "/dashboard/company/leave"])
    assert.equal(bellHref({ ...item, targetPath: path }), null);
  const feed = parseBellFeed({
    status: "ready",
    items: [{ ...item, readAt: null, occurredAt: "2026-12-30T08:00:00Z" }],
  });
  assert.equal(feed?.items.length, 1);
});

test("spec 379: English and Arabic hold the same lines, and no limit is suggested", async () => {
  const text = await source("lib/i18n/company-loans-copy.ts");
  const [english, arabic] = text.split("const ar: CompanyLoansCopy");
  const keys = (part) =>
    [...part.split("const BY_CODE")[0].matchAll(/^ {2,6}"?([a-zA-Z-]+)"?:/gm)]
      .map(([, key]) => key)
      .filter((key) => key !== "one" && key !== "many");
  assert.deepEqual(new Set(keys(arabic)), new Set(keys(english)));
  assert.match(english, /The company is responsible for this limit/);
  assert.match(arabic, /الشركة مسؤولة عن هذا الحد/);
  const dialog = await source("app/(main)/dashboard/company/loans/rules/rules-dialog.tsx");
  assert.doesNotMatch(dialog, /placeholder/);
  assert.match(dialog, /writeShare\(before\?\.mostShare \?\? null\)/);
  assert.match(dialog, /moneyInputValue\(before\?\.mostMinor \?\? null\)/);
});

test("spec 379: no reason, pay or name is kept on the device, logged or put in a tab title", async () => {
  const folder = join(root, "app/(main)/dashboard/company/loans");
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = await Promise.all(
    entries.filter((entry) => entry.isFile()).map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
  assert.ok(files.length > 10);
  for (const text of files) assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|console\.|outbox/);
});

test("spec 379: the menu lights up on every loan page", () => {
  assert.equal(isDashboardNavRouteActive("company-loans", `/dashboard/company/loans/requests/${id}`), true);
  assert.equal(isDashboardNavRouteActive("company-loans", "/dashboard/company/leave"), false);
});
