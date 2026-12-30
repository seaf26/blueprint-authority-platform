import { countLeaveDays, leftAfter, readDays } from "../src/lib/company/leave-days.mjs";
import { bellHref, bellTitle, parseBellFeed } from "../src/lib/notifications/bell-copy.ts";
import { isDashboardNavRouteActive } from "../src/navigation/sidebar/path-match.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const source = (path) => readFile(join(root, path), "utf8");

test("spec 377: days are counted without the weekdays the company leaves out", () => {
  // 1 January 2026 is a Thursday.
  assert.equal(countLeaveDays("2026-01-01", "2026-01-07", []), 7);
  assert.equal(countLeaveDays("2026-01-01", "2026-01-07", [5, 6]), 5);
  assert.equal(countLeaveDays("2026-01-02", "2026-01-02", [5]), 0);
  assert.equal(countLeaveDays("2026-01-03", "2026-01-02", []), 0);
  assert.equal(countLeaveDays("", "", []), 0);
  assert.equal(countLeaveDays("2028-02-28", "2028-03-01", []), 3);
});

test("spec 377: days HR types are whole or half, in either digits, and never a guess", () => {
  assert.equal(readDays("12"), 12);
  assert.equal(readDays("٢٫٥"), 2.5);
  assert.equal(readDays("-2"), -2);
  for (const wrong of ["", "2.3", "abc", "1e3", "400", "--1"]) assert.equal(readDays(wrong), null);
  assert.equal(leftAfter({ left: null, waiting: 0 }, 3), null);
  assert.equal(leftAfter({ left: 5, waiting: 1 }, 3), 1);
});

const item = {
  id: "leave:11111111-1111-4111-8111-111111111111",
  kind: "leave",
  code: "leave-to-agree",
  projectId: null,
  projectLabel: "",
  personLabel: "Mona Adel",
  personLabelAr: "منى عادل",
  day: "2027-01-05",
  untilDay: "2027-01-07",
  targetPath: "/dashboard/company/leave/requests/11111111-1111-4111-8111-111111111111",
};

test("spec 377: the bell says who and when, never which leave, and only opens the leave pages", () => {
  const title = bellTitle(item, "en");
  assert.match(title, /Mona Adel asks for leave: 5 Jan 2027 to 7 Jan 2027/);
  assert.match(bellTitle(item, "ar"), /منى عادل/);
  assert.equal(bellHref(item), item.targetPath);
  assert.equal(bellHref({ ...item, targetPath: "/dashboard/company/leave/types" }), "/dashboard/company/leave/types");
  assert.equal(bellHref({ ...item, targetPath: "https://example.test/x" }), null);
  // Whoever covers is not told that it is leave.
  assert.doesNotMatch(bellTitle({ ...item, code: "leave-cover" }, "en"), /leave/i);
  assert.doesNotMatch(bellTitle({ ...item, code: "leave-cover" }, "ar"), /إجاز/);
  // An item without a project is kept, not dropped.
  const feed = parseBellFeed({
    status: "ready",
    items: [{ ...item, readAt: null, occurredAt: "2026-12-30T08:00:00Z" }],
  });
  assert.equal(feed?.items.length, 1);
});

test("spec 377: English and Arabic hold the same lines, and no number of days is suggested", async () => {
  const text = await source("lib/i18n/company-leave-copy.ts");
  const [english, arabic] = text.split("const ar: CompanyLeaveCopy");
  const keys = (part) =>
    [...part.split("const BY_CODE")[0].matchAll(/^ {2,6}"?([a-zA-Z-]+)"?:/gm)].map(([, key]) => key);
  assert.deepEqual(new Set(keys(arabic)), new Set(keys(english)));
  assert.match(english, /The company is responsible for these types and days/);
  assert.match(arabic, /الشركة مسؤولة عن هذه الأنواع والأيام/);
  const dialog = await source("app/(main)/dashboard/company/leave/types/type-dialog.tsx");
  assert.doesNotMatch(dialog, /placeholder/);
  assert.match(dialog, /before\?\.daysPerYear == null \? "" :/);
});

test("spec 377: no reason, paper or name is kept on the device, logged or put in a tab title", async () => {
  const folder = join(root, "app/(main)/dashboard/company/leave");
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = await Promise.all(
    entries.filter((entry) => entry.isFile()).map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
  assert.ok(files.length > 12);
  for (const text of files) assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB|console\.|outbox/);
});

test("spec 377: the menu lights up on every leave page", () => {
  assert.equal(isDashboardNavRouteActive("company-leave", "/dashboard/company/leave/people"), true);
  assert.equal(isDashboardNavRouteActive("company-leave", "/dashboard/company/people"), false);
});
