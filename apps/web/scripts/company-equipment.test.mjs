import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Spec 367 (owner decisions 23 Dec 2026): a contractor's machines and papers on screen.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

/** Loads the plain functions of a TypeScript file; imports are types or browser helpers these functions do not use. */
async function load(path) {
  const { default: ts } = await import("typescript");
  const text = (await source(path))
    .replace(/^export \{[^}]*\} from "\.\/machine-papers\.mjs";$/m, "")
    .replace(/^import [\s\S]*?;$/gm, (line) =>
      line.includes("machine-papers.mjs")
        ? line.replace("./machine-papers.mjs", new URL("../src/lib/company/machine-papers.mjs", import.meta.url).href)
        : "",
    );
  const { outputText } = ts.transpileModule(text, { compilerOptions: { module: "ESNext", target: "ES2022" } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const keysOf = (value, path = "") =>
  Object.entries(value).flatMap(([key, item]) =>
    typeof item === "object" ? keysOf(item, `${path}${key}.`) : [`${path}${key}`],
  );
const at = (value, path) => path.split(".").reduce((item, key) => item[key], value);

test("every sentence is there in English and Arabic, with the same blanks to fill", async () => {
  const { equipmentCopy } = await load("lib/company/equipment.ts");
  const { bookingCopy } = await load("lib/company/equipment-bookings.ts");
  const { hoursCopy } = await load("lib/company/equipment-hours.ts");
  const { breakdownCopy, serviceCopy } = await load("lib/company/equipment-care.ts");
  for (const copy of [equipmentCopy, bookingCopy, hoursCopy, breakdownCopy, serviceCopy]) {
    const keys = keysOf(copy.en);
    assert.deepEqual(keysOf(copy.ar), keys);
    for (const key of keys) {
      const [en, ar] = [at(copy.en, key), at(copy.ar, key)];
      // A line that is only a blank to fill, such as "{from}", has no words of its own.
      if (en.replace(/\{\w+\}/g, "").trim() !== "" && !/^\{name\}: \{reason\}$/.test(en)) {
        assert.match(ar, /[\u0600-\u06FF]/, key);
      }
      assert.deepEqual((ar.match(/\{\w+\}/g) ?? []).sort(), (en.match(/\{\w+\}/g) ?? []).sort(), key);
    }
  }
});

test("days left are said the right way in both languages, and never by colour alone", async () => {
  const { daysText, paperTimeLeft } = await import("../src/lib/company/machine-papers.mjs");
  const { dayText } = await load("lib/company/equipment.ts");
  assert.equal(daysText(1, "en"), "1 day");
  assert.equal(daysText(-7, "en"), "7 days");
  assert.equal(daysText(1, "ar"), "يوم واحد");
  assert.equal(daysText(2, "ar"), "يومين");
  assert.equal(daysText(7, "ar"), "٧ أيام");
  assert.equal(daysText(30, "ar"), "٣٠ يومًا");
  assert.equal(daysText(100, "ar"), "١٠٠ يوم");
  assert.deepEqual(paperTimeLeft(-1, "en"), { status: "overdue", text: "Ended 1 day ago" });
  assert.deepEqual(paperTimeLeft(0, "en"), { status: "at-risk", text: "Last day today" });
  assert.deepEqual(paperTimeLeft(30, "en"), { status: "at-risk", text: "30 days left" });
  assert.deepEqual(paperTimeLeft(31, "en"), { status: "approved", text: "31 days left" });
  assert.equal(dayText("2027-01-04", "en"), "4 Jan 2027");
});

test("machines that need someone come first", async () => {
  const { byUrgency } = await load("lib/company/equipment.ts");
  const machine = (name, blocked, ...daysLeft) => ({
    name,
    code: name,
    blocked,
    papers: daysLeft.map((d) => ({ daysLeft: d })),
  });
  const list = [machine("A", false, 200), machine("B", false, 20), machine("C", true, -3), machine("D", false, 5, 300)];
  assert.deepEqual(
    list.sort(byUrgency).map(({ name }) => name),
    ["C", "D", "B", "A"],
  );
});

test("Equipment is in the contractor's menu only, in both languages", async () => {
  const menu = await source("navigation/sidebar/sidebar-items.ts");
  assert.match(
    menu,
    /id: "company-equipment",\s*title: "Equipment",\s*url: "\/dashboard\/company\/equipment",\s*icon: Truck,\s*visibleForCompanyTypes: \["Contractor"\],/,
  );
  const locale = await source("lib/i18n/dashboard-locale.ts");
  assert.match(locale, /companyEquipment: "Equipment",/);
  assert.match(locale, /companyEquipment: "المعدات",/);
});

test("Machine papers shows only to those the server lets in, and only consultants are asked about", async () => {
  const route = await source("navigation/sidebar/project-route.ts");
  assert.match(route, /showMachinePapers && contractId/);
  const nav = await source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx");
  assert.match(
    nav,
    /companyTypes\.includes\("Consultant"\) \? context\.contractId : undefined,\s*"shared-equipment-papers"/,
  );
  assert.match(nav, /showMachinePapers: canOpenMachinePapers === true/);
});

test("the Resident Engineer's page never reads the rent or the rental company", async () => {
  const page = await source("app/(main)/dashboard/site/machine-papers/page.tsx");
  assert.doesNotMatch(page, /rented|rentEnds|ownership/i);
});

test("no screen of this part asks for or shows money", async () => {
  const equipment = "app/(main)/dashboard/company/equipment";
  const site = "app/(main)/dashboard/site";
  for (const file of [
    `${equipment}/page.tsx`,
    `${equipment}/equipment-workspace.tsx`,
    `${equipment}/equipment-forms.tsx`,
    `${equipment}/bookings/booking-card.tsx`,
    `${equipment}/bookings/booking-dialog.tsx`,
    `${equipment}/bookings/booking-calendar.tsx`,
    `${equipment}/hours/page.tsx`,
    `${equipment}/breakdowns/page.tsx`,
    `${equipment}/breakdowns/breakdown-card.tsx`,
    `${equipment}/breakdowns/breakdown-dialog.tsx`,
    `${equipment}/breakdowns/breakdown-report-form.tsx`,
    `${equipment}/services/service-card.tsx`,
    `${equipment}/services/service-dialog.tsx`,
    `${site}/site-machine-breakdown-form.tsx`,
    `${site}/machines/site-machines-workspace.tsx`,
    `${site}/machine-day-fields.tsx`,
  ]) {
    assert.doesNotMatch(await source(file), /price|EGP|currency|amount/i, file);
  }
});

test("the bell says which machine, which paper and how long is left, in both languages", async () => {
  const { bellHref, bellTitle, parseBellFeed } = await import("../src/lib/notifications/bell-copy.ts");
  const item = {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "equipment-paper",
    code: "equipment-paper-inspection",
    projectId: "",
    projectLabel: "",
    machineLabel: "Excavator EX-01",
    paperTitle: null,
    daysLeft: 7,
    targetPath: "/dashboard/company/equipment",
    readAt: null,
    occurredAt: "2026-12-23 09:00:00",
  };
  const [read] = parseBellFeed({ status: "ready", unreadCount: 1, items: [item] }).items;
  assert.equal(bellTitle(read, "en"), "Excavator EX-01: Inspection certificate — 7 days left.");
  assert.equal(bellTitle(read, "ar"), "Excavator EX-01: شهادة الفحص — متبقٍ ٧ أيام.");
  assert.equal(bellHref(read), "/dashboard/company/equipment");
  assert.equal(bellHref({ ...read, targetPath: "https://example.test/" }), null);
});

test("the bell opens the Equipment page for a machine in the company yard, which has no project", async () => {
  const bell = await source("lib/notifications/bell-copy.ts");
  assert.ok(
    bell.indexOf('item.kind === "equipment-paper"', bell.indexOf("function bellHref")) <
      bell.indexOf("UUID.test(item.projectId)"),
  );
  assert.match(bell, /"blocker-help",\s*"equipment-paper",[^\]]*\]\.includes/);
  const row = await source("app/(main)/dashboard/_components/header/notifications-bell.tsx");
  assert.match(row, /item\.projectLabel \?/);
});

test("changes are sent with the page's safety token and files are limited", async () => {
  const lib = await source("lib/company/equipment.ts");
  assert.match(lib, /"X-CSRF-Token": csrfToken\(\)/);
  const upload = await source("app/api/company/equipment/[machineId]/papers/route.ts");
  assert.match(upload, /sessionMultipartCommand\(/);
  assert.match(upload, /MAX_PAPER_BYTES/);
  for (const part of ["route.ts", "[machineId]/route.ts"]) {
    assert.match(await source(`app/api/company/equipment/${part}`), /sessionCommand\(/);
  }
});

// Spec 375: bookings, and hours with the daily report.
const booking = (changes) => ({
  id: "b1",
  machineId: "m1",
  fromOn: "2026-12-10",
  untilOn: "2026-12-14",
  state: "approved",
  ...changes,
});

test("a machine is taken on every day of its booking, and until it comes back when it is late", async () => {
  const { takenBy, lastDay } = await import("../src/lib/company/equipment-use.mjs");
  const today = "2026-12-20";
  const taken = (list, from, until, except) => takenBy(list, "m1", from, until, today, except)?.id;
  assert.equal(taken([booking()], "2026-12-14", "2026-12-18"), "b1");
  assert.equal(taken([booking()], "2026-12-15", "2026-12-18"), undefined);
  assert.equal(taken([booking({ state: "arrived" })], "2026-12-20", "2026-12-22"), "b1");
  assert.equal(taken([booking({ state: "arrived" })], "2026-12-21", "2026-12-22"), undefined);
  for (const state of ["asked", "refused", "cancelled", "returned"]) {
    assert.equal(taken([booking({ state })], "2026-12-10", "2026-12-14"), undefined, state);
  }
  assert.equal(taken([booking()], "2026-12-10", "2026-12-14", "b1"), undefined);
  assert.equal(lastDay(booking(), today), "2026-12-14");
});

test("a booking is drawn only inside the four weeks shown", async () => {
  const { addDays, calendarSpan } = await import("../src/lib/company/equipment-use.mjs");
  assert.equal(addDays("2026-12-23", 28), "2027-01-20");
  assert.equal(addDays("2027-04-29", 2), "2027-05-01");
  assert.deepEqual(calendarSpan("2026-12-23", "2026-12-23", "2026-12-23", 28), { first: 1, last: 1 });
  assert.deepEqual(calendarSpan("2026-12-01", "2027-03-01", "2026-12-23", 28), { first: 1, last: 28 });
  assert.equal(calendarSpan("2026-12-01", "2026-12-22", "2026-12-23", 28), null);
  assert.equal(calendarSpan("2027-01-20", "2027-01-25", "2026-12-23", 28), null);
});

test("only machines someone filled in are recorded, and impossible figures are named", async () => {
  const { dayEntries, emptyDayRow } = await import("../src/lib/company/equipment-use.mjs");
  const row = (changes) => ({ ...emptyDayRow(), ...changes });
  const operators = [{ name: "Sayed Ali", nameAr: "سيد علي", personId: "p1" }];
  const { machines, wrong } = dayEntries(
    { a: row({ worked: "7.5", fuel: "120", operator: "سيد علي" }), b: row({}), c: row({ worked: "20", idle: "5" }) },
    operators,
  );
  assert.deepEqual(wrong, ["c"]);
  assert.deepEqual(machines, [
    {
      machineId: "a",
      workedHours: 7.5,
      idleHours: 0,
      fuelLitres: 120,
      operatorName: "سيد علي",
      operatorPersonId: "p1",
      note: null,
    },
  ]);
  assert.equal(
    dayEntries({ a: row({ idle: "8", operator: "Someone else" }) }, operators).machines[0].operatorPersonId,
    null,
  );
});

test("fuel is pointed out only when it is clearly above the machine's usual use", async () => {
  const { emptyDayRow, highFuel } = await import("../src/lib/company/equipment-use.mjs");
  const row = (worked, fuel) => ({ ...emptyDayRow(), worked, fuel });
  assert.equal(highFuel(row("8", "144"), 14), 18);
  assert.equal(highFuel(row("8", "120"), 14), null);
  assert.equal(highFuel(row("8", "144"), null), null);
  assert.equal(highFuel(row("", "144"), 14), null);
});

test("Machines in the Site menu shows to the contractor's people on the contract, and to nobody else", async () => {
  assert.match(await source("navigation/sidebar/project-route.ts"), /showSiteMachines && contractId/);
  const nav = await source("app/(main)/dashboard/_components/sidebar/project-route-nav.tsx");
  assert.match(
    nav,
    /companyTypes\.includes\("Contractor"\) \? context\.contractId : undefined,\s*"site-machine-breakdowns"/,
  );
  assert.match(nav, /showSiteMachines: canOpenSiteMachines === true/);
});

test("the bell follows a booking only to the two pages about bookings", async () => {
  const { bellHref, bellTitle, parseBellFeed } = await import("../src/lib/notifications/bell-copy.ts");
  const projectId = "22222222-2222-4222-8222-222222222222";
  const contractId = "33333333-3333-4333-8333-333333333333";
  const site = `/dashboard/site/machines?projectId=${projectId}&contractId=${contractId}`;
  const [read] = parseBellFeed({
    status: "ready",
    unreadCount: 1,
    items: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        kind: "equipment-booking",
        code: "equipment-booking-sent",
        projectId,
        projectLabel: "New Cairo Offices",
        machineLabel: "Excavator EX-01",
        targetPath: site,
        readAt: null,
        occurredAt: "2026-12-23 09:00:00",
      },
    ],
  }).items;
  assert.equal(bellTitle(read, "en"), "On the way to your site: Excavator EX-01. Confirm when it arrives.");
  assert.match(bellTitle(read, "ar"), /^في الطريق إلى موقعك: Excavator EX-01/);
  assert.equal(bellHref(read), site);
  const office = "/dashboard/company/equipment/bookings";
  assert.equal(bellHref({ ...read, targetPath: office }), office);
  assert.equal(bellHref({ ...read, targetPath: `${site}&next=//example.test` }), null);
  assert.equal(bellHref({ ...read, targetPath: "https://example.test/" }), null);
});

test("machine hours are saved before the report is sent and are never written into the report", async () => {
  const form = await source("app/(main)/dashboard/site/daily-progress-report-form.tsx");
  const submit = form.slice(form.indexOf("async function submit("), form.indexOf("async function revise("));
  assert.ok(submit.indexOf("saveMachineHours(") > 0);
  assert.ok(submit.indexOf("saveMachineHours(") < submit.lastIndexOf("/daily-reports/submit"));
  const revise = form.slice(form.indexOf("async function revise("));
  assert.match(revise, /saveMachineHours\(/);
  const add = form.slice(form.indexOf("function addMachinesToReport"), form.indexOf("async function submit("));
  assert.doesNotMatch(add, /worked|idle|fuel|operator/);
});

// Spec 376: breakdowns and planned maintenance.
test("time lost is said in days and hours, and a moment is shown in Egypt's time", async () => {
  const { cairoInput, durationText, unitText } = await load("lib/company/equipment-care.ts");
  assert.equal(durationText(12, "en"), "12 minutes");
  assert.equal(durationText(60, "en"), "1 hour");
  assert.equal(durationText(1440 * 3 + 250, "en"), "3 days, 4 hours");
  assert.equal(durationText(1440, "en"), "1 day");
  assert.match(durationText(1440 * 3 + 250, "ar"), /٣.* و٤/);
  assert.equal(unitText(1, "month", "en"), "1 month");
  assert.equal(cairoInput("2026-12-29T22:30:00Z"), "2026-12-30T00:30");
});

test("machines whose service is due come first, and machines without a plan last", async () => {
  const { byServiceUrgency } = await load("lib/company/equipment-care.ts");
  const machine = (name, state) => ({ name, code: name, count: state ? { state } : null });
  const list = [machine("A", null), machine("B", "ok"), machine("C", "due"), machine("D", "soon")];
  assert.deepEqual(
    list.sort(byServiceUrgency).map(({ name }) => name),
    ["C", "D", "B", "A"],
  );
});

test("the bell says what happened to a machine and follows it only to the pages about it", async () => {
  const { bellHref, bellTitle, parseBellFeed } = await import("../src/lib/notifications/bell-copy.ts");
  const projectId = "22222222-2222-4222-8222-222222222222";
  const site = `/dashboard/site/machines?projectId=${projectId}&contractId=33333333-3333-4333-8333-333333333333`;
  const base = {
    id: "11111111-1111-4111-8111-111111111111",
    projectId,
    projectLabel: "New Cairo Offices",
    machineLabel: "Excavator EX-01",
    readAt: null,
    occurredAt: "2026-12-29 09:00:00",
  };
  const words = {
    "equipment-breakdown": ["reported", "repair", "swap", "rental-company", "fixed", "at-risk"],
    "equipment-service": ["soon", "due", "rented-soon", "rented-due", "planned", "missed"],
  };
  for (const [kind, codes] of Object.entries(words)) {
    const page = `/dashboard/company/equipment/${kind === "equipment-service" ? "services" : "breakdowns"}`;
    for (const code of codes) {
      const [read] = parseBellFeed({
        status: "ready",
        unreadCount: 1,
        items: [{ ...base, kind, code: `${kind}-${code}`, serviceOn: "2027-01-04", targetPath: page }],
      }).items;
      for (const locale of ["en", "ar"]) {
        const title = bellTitle(read, locale);
        assert.match(title, /Excavator EX-01/, code);
        assert.doesNotMatch(title, /[{}]/, code);
      }
      assert.match(bellTitle(read, "ar"), /[\u0600-\u06FF]/, code);
      // A machine in the yard belongs to no project.
      assert.equal(bellHref({ ...read, projectId: "" }), page);
      assert.equal(bellHref({ ...read, targetPath: site }), site);
      assert.equal(bellHref({ ...read, targetPath: "https://example.test/" }), null);
      assert.equal(bellHref({ ...read, targetPath: `${site}&next=//example.test` }), null);
    }
  }
});

test("a stopped machine is reported from the Site page, which also opens with no signal", async () => {
  assert.match(await source("app/(main)/dashboard/site/page.tsx"), /<SiteMachineBreakdownForm locale=\{locale\} \/>/);
  const copy = await source("lib/i18n/site-create-copy.ts");
  assert.match(copy, /"site-machine-breakdown": "A machine has stopped"/);
  assert.match(copy, /"site-machine-breakdown": "توقفت معدة"/);
  // What is wrong with each machine is not kept on the phone, only the names to choose from.
  assert.match(await source("app/(main)/dashboard/site/site-machine-breakdown-form.tsx"), /breakdowns: \[\]/);
});
