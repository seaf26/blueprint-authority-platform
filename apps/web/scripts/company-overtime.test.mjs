import {
  endsNextDay,
  limitLines,
  overtimeMinutes,
  readHours,
  readWhole,
  stageOf,
  writeHours,
} from "../src/lib/company/overtime-hours.mjs";
import { bellHref, bellTitle, parseBellFeed } from "../src/lib/notifications/bell-copy.ts";
import { isDashboardNavRouteActive } from "../src/navigation/sidebar/path-match.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const source = (path) => readFile(join(root, path), "utf8");

test("spec 378: an end before the start is on the next day", () => {
  assert.equal(overtimeMinutes("17:00", "20:30"), 210);
  assert.equal(overtimeMinutes("22:00", "01:15"), 195);
  assert.equal(overtimeMinutes("17:00", "17:00"), 0);
  assert.equal(overtimeMinutes("", "17:00"), 0);
  assert.equal(endsNextDay("22:00", "01:15"), true);
  assert.equal(endsNextDay("17:00", "20:30"), false);
  assert.equal(endsNextDay("17:00", ""), false);
});

test("spec 378: hours HR types are read in either digits and never guessed", () => {
  assert.equal(readHours("2"), 120);
  assert.equal(readHours("٢٫٥"), 150);
  assert.equal(readHours("2:10"), 130);
  assert.equal(readHours("0.5"), 30);
  for (const wrong of ["", "0", "abc", "-2", "2.33", "2:75", "1e3"]) assert.equal(readHours(wrong), null);
  for (const minutes of [30, 130, 2400, 45]) assert.equal(readHours(writeHours(minutes)), minutes);
  assert.equal(writeHours(null), "");
  assert.equal(readWhole("١٥"), 15);
  assert.equal(readWhole("1.5"), null);
});

test("spec 378: only the limits the company entered are shown, and one is passed only above it", () => {
  const used = { day: 60, month: 600, year: 6000 };
  assert.deepEqual(limitLines(used, 60, { day: null, month: null, year: null }), []);
  assert.deepEqual(limitLines(used, 60, { day: 120, month: 650, year: null }), [
    { period: "day", total: 120, most: 120, passes: false },
    { period: "month", total: 660, most: 650, passes: true },
  ]);
});

test("spec 378: a card says what an agreed entry still needs", () => {
  const stage = (status, extraState = null) => stageOf({ state: "agreed", hours: { status, extraState } });
  assert.equal(stage("planned"), "agreed");
  assert.equal(stage("no-mark"), "missing");
  assert.equal(stage("no-leaving-time"), "missing");
  assert.equal(stage("done", "waiting"), "extra");
  assert.equal(stage("done", "refused"), "counted");
  assert.equal(stageOf({ state: "refused", hours: { status: "done", extraState: null } }), "refused");
});

const item = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "overtime",
  code: "overtime-to-agree",
  projectId: null,
  projectLabel: "",
  personLabel: "Mona Adel",
  personLabelAr: "منى عادل",
  day: "2027-01-05",
  targetPath: "/dashboard/company/overtime/requests/11111111-1111-4111-8111-111111111111",
};

test("spec 378: the bell says who and which day, and only opens the overtime pages", () => {
  assert.match(bellTitle(item, "en"), /Mona Adel asks for overtime on 5 Jan 2027/);
  assert.match(bellTitle(item, "ar"), /منى عادل/);
  assert.match(bellTitle({ ...item, code: "overtime-month", day: "2026-12-01" }, "en"), /December 2026/);
  assert.equal(bellHref(item), item.targetPath);
  for (const path of ["/dashboard/company/overtime/rules", "/dashboard/company/overtime/months/2026-12"])
    assert.equal(bellHref({ ...item, targetPath: path }), path);
  for (const path of ["https://example.test/x", "/dashboard/company/overtime/months/x", "/dashboard/company/leave"])
    assert.equal(bellHref({ ...item, targetPath: path }), null);
  const feed = parseBellFeed({
    status: "ready",
    items: [{ ...item, readAt: null, occurredAt: "2026-12-30T08:00:00Z" }],
  });
  assert.equal(feed?.items.length, 1);
});

test("spec 378: English and Arabic hold the same lines, and no rate or limit is suggested", async () => {
  const text = await source("lib/i18n/company-overtime-copy.ts");
  const [english, arabic] = text.split("const ar: CompanyOvertimeCopy");
  const keys = (part) =>
    [...part.split("const BY_CODE")[0].matchAll(/^ {2,6}"?([a-zA-Z-]+)"?:/gm)]
      .map(([, key]) => key)
      // The two forms of a counted line; whether they stand on lines of their own is only layout.
      .filter((key) => key !== "one" && key !== "many");
  assert.deepEqual(new Set(keys(arabic)), new Set(keys(english)));
  assert.match(english, /The company is responsible for these rules/);
  assert.match(arabic, /الشركة مسؤولة عن هذه القواعد/);
  const dialog = await source("app/(main)/dashboard/company/overtime/rules/rules-dialog.tsx");
  assert.doesNotMatch(dialog, /placeholder/);
  assert.match(dialog, /before\?\.dayRate == null \? "" :/);
  assert.match(dialog, /writeHours\(before\?\.mostDay \?\? null\)/);
});

test("spec 378: no reason or name is kept on the device, logged or put in a tab title", async () => {
  const folder = join(root, "app/(main)/dashboard/company/overtime");
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = await Promise.all(
    entries.filter((entry) => entry.isFile()).map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
  assert.ok(files.length > 12);
  for (const text of files) assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|console\.|outbox/);
});

test("spec 378: the menu lights up on every overtime page", () => {
  assert.equal(isDashboardNavRouteActive("company-overtime", "/dashboard/company/overtime/months/2026-12"), true);
  assert.equal(isDashboardNavRouteActive("company-overtime", "/dashboard/company/leave"), false);
});
