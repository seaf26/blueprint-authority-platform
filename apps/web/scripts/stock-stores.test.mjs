import { askSuggestion, linkSuggestion, overPlan, quantityFrom } from "../src/lib/company/stock-math.mjs";
import { createItem, sendItem } from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const pages = "app/(main)/dashboard/company/stock/";

test("a typed quantity may use Arabic digits and commas, and never more than three places", () => {
  assert.equal(quantityFrom("19,800"), 19800);
  assert.equal(quantityFrom(" 2.125 "), 2.125);
  assert.equal(quantityFrom("\u0661\u0662\u066b\u0665"), 12.5);
  for (const bad of ["", "-3", "1.2345", "ten", "1e5", "99999999999"]) assert.equal(quantityFrom(bad), null, bad);
});

test("over the plan starts just above the planned quantity", () => {
  const work = [
    {
      id: "w",
      uses: [
        { materialId: "m", planned: 0.3, given: 0.1 },
        { materialId: "n", planned: null, given: 9 },
      ],
    },
  ];
  assert.equal(overPlan(work, "w", "m", 0.2), null);
  assert.deepEqual(overPlan(work, "w", "m", 0.201), { planned: 0.3, given: 0.1 });
  assert.equal(overPlan(work, "w", "n", 50), null);
  assert.equal(overPlan(work, "other", "m", 50), null);
});

test("asking another store fills up to the lowest level and two weeks of use, never more than it holds", () => {
  const row = { quantity: 120, lowest: 150, usedPerDay: 30, onRoad: 0, others: [] };
  assert.equal(askSuggestion(row, 600), 450);
  assert.equal(askSuggestion(row, 200), 200);
  assert.equal(askSuggestion(row, null), 450);
  assert.equal(askSuggestion({ ...row, onRoad: 100, others: [{ asked: { quantity: 50 } }] }, 600), 300);
  assert.equal(askSuggestion({ ...row, usedPerDay: null }, 600), 30);
  assert.equal(askSuggestion({ ...row, usedPerDay: null, quantity: 149.5 }, 600), 1);
  assert.equal(askSuggestion({ ...row, onRoad: 900 }, 600), null);
});

test("a library material finds its store material by name, and of two by unit, never one that is no longer used", () => {
  const materials = [
    { id: "kg", nameEn: "Cement", nameAr: null, unitKey: "kg", active: true },
    { id: "bag", nameEn: " cement ", nameAr: "أسمنت", unitKey: "bag", active: true },
    { id: "old", nameEn: "Sand", nameAr: null, unitKey: "m3", active: false },
  ];
  assert.equal(linkSuggestion({ name: "CEMENT", unitKey: "bag" }, materials), "bag");
  assert.equal(linkSuggestion({ name: "أسمنت", unitKey: "kg" }, materials), "bag");
  assert.equal(linkSuggestion({ name: "Cement", unitKey: "ton" }, materials), "kg");
  assert.equal(linkSuggestion({ name: "Sand", unitKey: "m3" }, materials), null);
  assert.equal(linkSuggestion({ name: "", unitKey: "bag" }, materials), null);
});

test("a daily report line keeps its BOQ item, and a line saved before it existed is still sent", async () => {
  const sheet = await source("lib/site/daily-report-sheet.ts");
  assert.match(sheet, /itemCode\?: string \| null/);
  assert.match(sheet, /key: "itemCode", kind: "boqItem"/);
  const form = await source("app/(main)/dashboard/site/daily-progress-report-form.tsx");
  assert.match(form, /key !== "rateItemId" && key !== "itemCode"/);
  assert.match(form, /itemCode: \(activity && links\.get\(activity\)\?\.itemCode\) \|\| null/);
});

test("the planned page says so when nothing was built yet, and never compares with nothing", async () => {
  const board = await source(`${pages}planned-use/[contractId]/planned-use-board.tsx`);
  assert.match(board, /item\.built === null \? copy\.notBuilt/);
  assert.match(board, /use\.planned === null \? "\\u2013"/);
});

test("a use-by date and a request are extra keys, so work a phone kept before them is still accepted", async () => {
  const fields = await source("server/company-stock-fields.ts");
  assert.match(fields, /const useBy = \{[\s\S]*?optional: true,?\s*\};/);
  assert.match(fields, /requestId: \{ check: orNull\(isUuid\), optional: true \}/);
  const forms = await source(`${pages}[storeId]/store-forms.tsx`);
  assert.match(forms, /\.\.\.\(useBy && !direct \? \{ useBy \} : \{\}\)/);
});

test("the low-stock page says so when it cannot work out the days, and offers no button to buy", async () => {
  const page = await source(`${pages}[storeId]/store-warnings.tsx`);
  assert.match(page, /row\.useUnknown\) lasts = copy\.useUnknown\[row\.useUnknown\]/);
  const copy = await source("lib/i18n/stock-copy.ts");
  assert.doesNotMatch(page + copy, /purchasing|المشتريات/i);
});

test("a delivery kept on the phone sends the delivery first, then its photo", async () => {
  const sent = [];
  const item = createItem({
    id: "1",
    kind: "stock-receive",
    contractId: null,
    label: "Cement",
    now: new Date(),
    steps: [
      { url: "/api/company/stock/stores/s/receipts", json: { id: "r" } },
      { url: "/api/company/stock/receipts/r/photo", form: [["file", { blob: new Blob(["x"]), filename: "note.jpg" }]] },
    ],
  });
  const done = await sendItem(item, {
    csrf: () => "token",
    now: () => new Date(),
    fetch: async (url, init) => {
      sent.push([url, init.body instanceof FormData]);
      return Response.json({ status: "ok", data: {} });
    },
  });
  assert.equal(done.status, "sent");
  assert.deepEqual(sent, [
    ["/api/company/stock/stores/s/receipts", false],
    ["/api/company/stock/receipts/r/photo", true],
  ]);
});

test("no stock screen shows a price, and the owner and consultant never get the menu entry", async () => {
  for (const file of [
    `${pages}stock-overview.tsx`,
    `${pages}[storeId]/store-records.tsx`,
    `${pages}[storeId]/store-forms.tsx`,
    `${pages}[storeId]/store-control-forms.tsx`,
    `${pages}[storeId]/store-control-records.tsx`,
    `${pages}[storeId]/store-warnings.tsx`,
    `${pages}[storeId]/store-warning-settings.tsx`,
    `${pages}[storeId]/store-use-questions.tsx`,
    `${pages}planned-use/[contractId]/planned-use-board.tsx`,
    `${pages}planned-use/[contractId]/link-form.tsx`,
    "lib/company/stock.ts",
  ]) {
    assert.doesNotMatch(await source(file), /unitCost|EGP|price\b(?!s? are read)(?=.*:)/i, file);
  }
  const menu = await source("navigation/sidebar/sidebar-items.ts");
  const entry = menu.slice(menu.indexOf('id: "stock"'), menu.indexOf('id: "stock"') + 900);
  assert.match(entry, /visibleForCompanyTypes: \["Contractor"\]/);
  assert.match(entry, /roleId: "contractor-storekeeper", permissionId: "stock\.store\.keep"/);
});

test("storekeepers get no Library in the menu once the server closes the prices to them", async () => {
  const menu = await source("navigation/sidebar/sidebar-items.ts");
  const library = menu.slice(menu.indexOf('id: "library"'), menu.indexOf('id: "stock"'));
  assert.match(library, /hiddenForGrant: \{ roleId: "company-prices", permissionId: "company\.prices\.closed" \}/);
  const layout = await source("app/(main)/dashboard/layout.tsx");
  assert.match(layout, /roleId === "contractor-storekeeper"\) &&\s+\(await priceBuildups\(sessionHandle\)\) === null/);
  assert.match(
    layout,
    /pricesClosed \? \[\{ roleId: "company-prices", permissionIds: \["company\.prices\.closed"\] \}\]/,
  );
});

test("every kind kept on the phone, and every bell message, has English and Arabic words", async () => {
  const outbox = await source("app/(main)/dashboard/site/site-outbox-copy.ts");
  for (const kind of [
    "stock-receive",
    "stock-give",
    "stock-ask",
    "stock-confirm",
    "stock-return",
    "stock-send",
    "stock-arrive",
    "stock-count",
    "stock-waste",
  ]) {
    assert.equal(outbox.split(`"${kind}":`).length - 1, 2, kind);
  }
  const bell = await source("lib/notifications/bell-copy.ts");
  for (const code of [
    "asked",
    "confirm",
    "questioned",
    "over-plan",
    "inspect",
    "settle",
    "move-arrive",
    "move-settle",
    "move-director",
    "count-explain",
    "count-approve",
    "count-again",
    "waste-photo",
    "waste-approve",
    "low",
    "request-asked",
    "request-declined",
    "use-asked",
    "use-answered",
  ]) {
    assert.match(bell, new RegExp(`"stock-${code}": \\{[\\s\\S]*?ar: "[^"]*[\\u0600-\\u06FF]`), code);
  }
});

test("the count sheet never shows what the app expects", async () => {
  const forms = await source(`${pages}[storeId]/store-control-forms.tsx`);
  const sheet = forms.slice(forms.indexOf("export function CountSheet"));
  assert.ok(sheet.length > 500);
  assert.doesNotMatch(sheet, /\.quantity\b(?! === null)|copy\.inStore|appQuantity/);
});

test("a main store has no project, and its bell message still opens the store", async () => {
  const bell = await source("lib/notifications/bell-copy.ts");
  const href = bell.slice(bell.indexOf("export function bellHref"));
  assert.ok(href.indexOf('item.kind === "site-store"') < href.indexOf("item.projectId === null"));
  assert.match(bell, /item\.projectId === null &&\s*\[[^\]]*"site-store"[^\]]*\]\.includes/);
});

test("the bell calls a request by the name on its own form, not by Purchasing's name", async () => {
  const bell = await source("lib/notifications/bell-copy.ts");
  const form = await source("app/(main)/dashboard/site/site-outbox-copy.ts");
  const line = bell.slice(bell.indexOf('"stock-asked": {'), bell.indexOf('"stock-confirm": {'));
  for (const name of ["Request for material", "طلب مادة"]) {
    assert.ok(form.includes(`"stock-ask": "${name}"`), name);
    assert.match(line, new RegExp(`"${name} [^"]*\\{number\\}`), name);
  }
});

test("every step the store pages send is one the web server passes on", async () => {
  const fields = await source("server/company-stock-fields.ts");
  const steps = fields.slice(fields.indexOf("export const CONTROL_STEPS"));
  for (const step of [
    "receive",
    "settle",
    "approve",
    "reopen",
    "submit",
    "explain",
    "recount",
    "cancel",
    "refuse",
    "close",
    "decline",
  ])
    assert.match(steps, new RegExp(`\\b${step}: `), step);
});

test("the service worker still keeps only the Site page (owner decision 9 Dec 2026)", async () => {
  const files = await readdir(new URL("../public/", import.meta.url));
  const worker = files.find((name) => /^sw.*\.js$/.test(name));
  if (worker)
    assert.doesNotMatch(await readFile(new URL(`../public/${worker}`, import.meta.url), "utf8"), /company\/stock/);
});
