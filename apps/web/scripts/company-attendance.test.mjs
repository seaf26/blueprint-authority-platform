import {
  clockInEgypt,
  dayInEgypt,
  isComplete,
  leavesNextDay,
  mergeEntries,
  rollCallEntries,
  sameMark,
  shiftDay,
  shiftMonth,
  stampSaved,
  waitingEntries,
} from "../src/lib/company/attendance-marks.mjs";
import {
  dayOrder,
  decodeText,
  guessColumns,
  parseText,
  readCode,
  readDay,
  readDays,
  readTime,
} from "../src/lib/company/machine-file.mjs";
import { createItem } from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const source = (path) => readFile(join(root, path), "utf8");
const pages = "app/(main)/dashboard/company/attendance/";

async function files(folder) {
  const entries = await readdir(join(root, folder), { recursive: true, withFileTypes: true });
  return Promise.all(
    entries.filter((entry) => entry.isFile()).map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
}

const present = (cameAt, leftAt = null) => ({ status: "present", cameAt, leftAt });
const person = (id, recordVersion) => ({
  id,
  nameEn: "Karim Adel",
  nameAr: "كريم عادل",
  jobEn: "Engineer",
  mark: recordVersion ? { ...present("08:00"), recordVersion } : null,
});

test("spec 371: the clock and the day are Egypt's, whatever the phone is set to", () => {
  assert.equal(clockInEgypt(new Date("2026-12-23T22:05:00Z")), "00:05");
  assert.equal(dayInEgypt(new Date("2026-12-23T22:05:00Z")), "2026-12-24");
  // Summer time.
  assert.equal(clockInEgypt(new Date("2026-07-01T05:00:00Z")), "08:00");
  assert.equal(shiftDay("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});

test("spec 371: a time out before the time in is the next day, and equal times are a slip", () => {
  assert.equal(leavesNextDay(present("20:00", "05:00")), true);
  assert.equal(leavesNextDay(present("08:00", "17:00")), false);
  assert.equal(isComplete(present("08:00", "08:00")), false);
  assert.equal(isComplete(present(null)), false);
  assert.equal(isComplete({ status: "leave", cameAt: null, leftAt: null }), true);
  assert.equal(sameMark(present("08:00"), { ...present("08:00", ""), leftAt: null }), true);
  assert.equal(sameMark(null, present("08:00")), false);
});

test("spec 371: what the phone keeps holds no name and no job", () => {
  const entries = rollCallEntries([person("a", 0), person("b", 3), person("c", 1)], {
    a: present("08:00"),
    b: { status: "absent", cameAt: null, leftAt: null },
  });
  assert.deepEqual(
    entries.map(({ personId, recordVersion }) => [personId, recordVersion]),
    [
      ["a", 0],
      ["b", 3],
    ],
  );
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry), ["personId", "status", "cameAt", "leftAt", "savedOnPhoneAt", "recordVersion"]);
  }
  assert.doesNotMatch(JSON.stringify(stampSaved(entries, new Date())), /Karim|كريم|Engineer/);
});

test("spec 371: an evening save without signal keeps the time the morning was marked", () => {
  const morning = new Date("2026-12-23T06:00:00Z");
  const evening = new Date("2026-12-23T15:00:00Z");
  const first = stampSaved(
    rollCallEntries([person("a"), person("b")], { a: present("08:00"), b: present("08:01") }),
    morning,
  );
  const later = rollCallEntries([person("a"), person("b")], { b: present("08:01", "17:00") });
  const all = stampSaved(mergeEntries(first, later), evening);
  assert.deepEqual(
    all.map(({ personId, leftAt, savedOnPhoneAt }) => [personId, leftAt, savedOnPhoneAt]),
    [
      ["a", null, morning.toISOString()],
      ["b", "17:00", evening.toISOString()],
    ],
  );
});

test("spec 371: marks waiting on the phone are found by place and day, newest last, without refused ones", () => {
  const url = "/api/company/attendance/places/office/days/2026-12-23/marks";
  const item = (id, kind, to, marks, at) =>
    createItem({ id, kind, label: "", now: new Date(at), steps: [{ url: to, method: "PUT", json: { marks } }] });
  const mark = (personId, cameAt) => ({ personId, ...present(cameAt), savedOnPhoneAt: null, recordVersion: 0 });
  const items = [
    item("2", "attendance", url, [mark("a", "09:00")], "2026-12-23T08:00:00Z"),
    item("1", "attendance", url, [mark("a", "08:00"), mark("b", "08:00")], "2026-12-23T07:00:00Z"),
    item("3", "attendance", url.replace("23", "22"), [mark("z", "08:00")], "2026-12-23T09:00:00Z"),
    { ...item("4", "attendance", url, [mark("x", "08:00")], "2026-12-23T09:00:00Z"), status: "refused" },
  ];
  assert.deepEqual(
    waitingEntries(items, url).map(({ personId, cameAt }) => [personId, cameAt]),
    [
      ["b", "08:00"],
      ["a", "09:00"],
    ],
  );
});

test("spec 371: a machine file with one line per press gives the first and last time of each day", () => {
  const text = [
    "AC-No.,Name,Date/Time",
    '12,"Adel, Karim",21/12/2026 08:02',
    "12,Karim,21/12/2026 13:00",
    "12,Karim,21/12/2026 17:31",
    "7,Sara,21/12/2026 07:55 ",
  ].join("\r\n");
  const rows = parseText(text);
  const columns = guessColumns(rows);
  assert.deepEqual([columns.code, columns.day, columns.time, columns.name], [0, 2, 2, 1]);
  assert.deepEqual(dayOrder(rows, columns.day), { order: "dmy", sure: true });
  const { days, people, unread } = readDays(rows, columns);
  assert.deepEqual(days, [
    { code: "12", day: "2026-12-21", cameAt: "08:02", leftAt: "17:31" },
    { code: "7", day: "2026-12-21", cameAt: "07:55", leftAt: null },
  ]);
  assert.equal(people[0].name, "Adel, Karim");
  assert.equal(unread, 1);
});

test("spec 371: the text file of a ZKTeco machine reads without a header", () => {
  const rows = parseText("    1\t2026-12-20 08:00:11\t1\t0\t1\t0\n    1\t2026-12-20 16:40:59\t1\t1\t1\t0\n");
  const { days } = readDays(rows, guessColumns(rows));
  assert.deepEqual(days, [{ code: "1", day: "2026-12-20", cameAt: "08:00", leftAt: "16:40" }]);
});

test("spec 371: one line per day with two times, Arabic digits and Arabic halves of the day", () => {
  const rows = parseText("رقم الموظف;الاسم;التاريخ;حضور;انصراف\n٠١٢;كريم;٢٠/١٢/٢٠٢٦;٨:٠٥ ص;٥:١٠ م");
  const columns = guessColumns(rows);
  assert.deepEqual(columns, { code: 0, day: 2, time: 3, secondTime: 4, name: 1 });
  assert.deepEqual(readDays(rows, columns).days, [
    { code: "012", day: "2026-12-20", cameAt: "08:05", leftAt: "17:10" },
  ]);
});

test("spec 371: dates and times from Excel cells", () => {
  assert.equal(readDay(new Date("2026-12-20T00:00:00Z")), "2026-12-20");
  assert.equal(readDay(46376), "2026-12-20");
  assert.equal(readDay(12), null);
  assert.equal(readTime(new Date("2026-12-20T07:59:59.999Z")), "08:00");
  assert.equal(readTime(0.3333333333), "08:00");
  assert.equal(readTime(new Date("2026-12-20T00:00:00Z")), null);
  const day = new Date("2026-12-20T00:00:00Z");
  const rows = [
    ["No.", "Name", "Date", "Clock In", "Clock Out"],
    [12, "Heba", day, new Date("1899-12-30T08:05:00Z"), new Date("1899-12-30T16:40:00Z")],
    [7, "Mahmoud", day, 0.375, null],
  ];
  assert.deepEqual(guessColumns(rows), { code: 0, day: 2, time: 3, secondTime: 4, name: 1 });
  assert.deepEqual(
    readDays(rows, guessColumns(rows)).days.map(({ cameAt, leftAt }) => [cameAt, leftAt]),
    [
      ["08:05", "16:40"],
      ["09:00", null],
    ],
  );
  assert.equal(readTime(46376), null);
  assert.equal(readTime("12:10 AM"), "00:10");
  assert.equal(readTime("25:00"), null);
  assert.equal(readCode(12), "12");
  assert.equal(readCode("0012"), "0012");
  assert.equal(readCode("a b"), null);
});

test("spec 371: day first unless a date can only be month first, and doubt is said", () => {
  assert.deepEqual(dayOrder([["05/06/2026"]], 0), { order: "dmy", sure: false });
  assert.deepEqual(dayOrder([["05/06/2026"], ["12/21/2026"]], 0), { order: "mdy", sure: true });
  assert.deepEqual(dayOrder([["2026-12-21"]], 0), { order: "dmy", sure: true });
  assert.equal(readDay("12/21/2026", "mdy"), "2026-12-21");
  assert.equal(readDay("31/02/2026"), null);
});

test("spec 371: an old Arabic Windows file is read as Arabic", () => {
  assert.equal(decodeText(new Uint8Array([0xe3])), "م");
  assert.equal(decodeText(new TextEncoder().encode("كريم")), "كريم");
});

test("spec 371: every phrase exists in both languages, with the same blanks", async () => {
  const text = await source("lib/i18n/company-attendance-copy.ts");
  const read = (from, to) => {
    const block = text.slice(text.indexOf(from), text.indexOf(to));
    return [...block.matchAll(/(["\w-]+):\s*(?:\n\s*)?"((?:[^"\\]|\\.)*)"/g)].map(([, key, value]) => ({
      key,
      value,
      blanks: [...value.matchAll(/\{\w+\}/g)].map(String).sort(),
    }));
  };
  const en = read("const en = {", "export type CompanyAttendanceCopy");
  const ar = read("const ar:", "export const companyAttendanceCopy");
  assert.ok(en.length > 100);
  assert.deepEqual(
    ar.map(({ key, blanks }) => [key, blanks]),
    en.map(({ key, blanks }) => [key, blanks]),
  );
  for (const { key, value } of ar) assert.match(value, /\p{Script=Arabic}/u, key);
});

test("spec 371: no location is asked for, names stay off the device, and no form is kept as a draft", async () => {
  const all = [
    ...(await files(pages)),
    await source("lib/company/attendance.ts"),
    await source("lib/company/attendance-marks.mjs"),
  ].join("\n");
  assert.doesNotMatch(all, /geolocation|latitude|keepSiteList|localStorage|sessionStorage/);
  assert.doesNotMatch(all, /<form\b/);
  // The one thing written to the phone carries the day as its label.
  assert.match(
    await source(`${pages}roll-call.tsx`),
    /rollCallEntries\(data\.people, drafts\),\s*dayText\(data\.day, locale\)/,
  );
});

test("spec 371: the menu shows Attendance only with the marker the layout adds", async () => {
  assert.match(
    await source("navigation/sidebar/sidebar-items.ts"),
    /id: "company-attendance"[\s\S]*?roleId: "company-attendance", permissionId: "company\.attendance\.open"/,
  );
  assert.match(await source("app/(main)/dashboard/layout.tsx"), /people\?\.attendance === true/);
});

test("spec 371: bell lines name the day and place, and open only the attendance pages", async () => {
  const { bellHref, bellTitle, parseBellFeed } = await import("../src/lib/notifications/bell-copy.ts");
  const id = "0b9a2f1c-1111-4222-8333-444455556666";
  const read = (change) =>
    parseBellFeed({
      status: "ready",
      unreadCount: 1,
      items: [
        {
          id,
          kind: "attendance",
          code: "attendance-site-open",
          projectId: null,
          projectLabel: "New Cairo Tower",
          targetPath: `/dashboard/company/attendance?place=${id}&day=2026-12-22`,
          readAt: null,
          occurredAt: "2026-12-22T22:00:00Z",
          day: "2026-12-22",
          ...change,
        },
      ],
    }).items[0];
  assert.equal(bellTitle(read({}), "en"), "New Cairo Tower: attendance of 22 Dec 2026 is not closed yet.");
  assert.match(bellTitle(read({}), "ar"), /٢٢/);
  assert.equal(bellHref(read({})), `/dashboard/company/attendance?place=${id}&day=2026-12-22`);
  const month = `/dashboard/company/attendance/${id}?month=2026-12`;
  assert.equal(bellHref(read({ code: "attendance-absent", targetPath: month })), month);
  assert.equal(bellHref(read({ targetPath: "//evil.example/dashboard/company/attendance" })), null);
  assert.equal(bellHref(read({ targetPath: `${month}&next=//evil.example` })), null);
});
