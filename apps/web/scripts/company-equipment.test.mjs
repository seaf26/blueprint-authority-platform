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
  const keys = keysOf(equipmentCopy.en);
  assert.deepEqual(keysOf(equipmentCopy.ar), keys);
  for (const key of keys) {
    const [en, ar] = [at(equipmentCopy.en, key), at(equipmentCopy.ar, key)];
    assert.match(ar, /[\u0600-\u06FF]/, key);
    assert.deepEqual((ar.match(/\{\w+\}/g) ?? []).sort(), (en.match(/\{\w+\}/g) ?? []).sort(), key);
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
  for (const file of ["page.tsx", "equipment-workspace.tsx", "equipment-forms.tsx"]) {
    assert.doesNotMatch(
      await source(`app/(main)/dashboard/company/equipment/${file}`),
      /price|EGP|currency|amount/i,
      file,
    );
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
