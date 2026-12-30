import { billPayable, fileRows, minorFrom, partsTotal, pounds } from "../src/lib/company/accounting-math.mjs";
import { createItem, sendItem } from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

// Spec 370: a contractor company's own books, parts 1 to 6.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const pages = "app/(main)/dashboard/company/accounting/";

test("a typed amount becomes whole piastres, with Arabic digits too, and nothing else passes", () => {
  assert.equal(minorFrom("1,250.50"), 125050);
  assert.equal(minorFrom("٥٠٠٫٢٥"), 50025);
  assert.equal(minorFrom("٥٠٬٠٠٠"), 5000000);
  assert.equal(minorFrom("0"), 0);
  assert.equal(minorFrom("0.00"), 0);
  for (const bad of ["", "-5", "1.234", "ten", "1e5", null]) assert.equal(minorFrom(bad), null, String(bad));
});

test("a bill and a certificate add up the way the server adds them", () => {
  assert.equal(billPayable([100000, 5000], 14700, 1050), 118650);
  assert.equal(
    partsTotal({ workMinor: 1000, vatMinor: 140, retentionMinor: 50, advanceMinor: 100, deductionMinor: 10 }),
    980,
  );
});

test("the Excel rows keep both sides of every entry, in pounds, and the same number joins one entry", () => {
  const file = {
    id: "f",
    number: 3,
    month: "2026-12",
    totalMinor: 14028014,
    entries: [
      {
        date: "2026-12-05",
        kind: "bill",
        reference: "2211",
        party: "Supplier",
        place: "Site",
        lines: [
          { code: "511", nameAr: "مواد", nameEn: "Materials", debitMinor: 14028014, creditMinor: 0 },
          { code: "221", nameAr: "الموردون", nameEn: "Suppliers", debitMinor: 0, creditMinor: 14028014 },
        ],
      },
    ],
  };
  const rows = fileRows(file, "en", { bill: "Supplier bill" });
  assert.deepEqual(rows[0], [
    "3-1",
    "2026-12-05",
    "Supplier bill",
    "511",
    "Materials",
    140280.14,
    null,
    "Site",
    "Supplier",
    "2211",
  ]);
  assert.deepEqual(rows[1].slice(0, 7), ["3-1", "2026-12-05", "Supplier bill", "221", "Suppliers", null, 140280.14]);
  assert.equal(fileRows(file, "ar", {})[0][4], "مواد");
  assert.equal(pounds(99999999999999), 999999999999.99);
});

test("a receipt kept on the phone sends the receipt first, then its photo", async () => {
  const sent = [];
  const item = createItem({
    id: "1",
    kind: "petty-receipt",
    contractId: null,
    label: "Nails",
    now: new Date(),
    steps: [
      { url: "/api/company/accounting/petty-cash/f/moves", json: { id: "m" } },
      { url: "/api/company/accounting/papers/petty/m", form: [["file", { blob: new Blob(["x"]), filename: "r.jpg" }]] },
    ],
  });
  await sendItem(item, {
    csrf: () => "token",
    now: () => new Date(),
    fetch: async (url) => {
      sent.push(url);
      return new Response(JSON.stringify({ status: "ok", data: { id: "m" } }), { status: 200 });
    },
  });
  assert.deepEqual(sent, ["/api/company/accounting/petty-cash/f/moves", "/api/company/accounting/papers/petty/m"]);
});

test("every word exists in English and Arabic, and no tax rate is written anywhere", async () => {
  const copy = await source("lib/i18n/accounting-copy.ts");
  const [en, ar] = copy.split("const ar: AccountingCopy");
  const keys = (text) => [...text.matchAll(/^\s+"?([A-Za-z_-]+)"?: /gm)].map((match) => match[1]);
  assert.ok(keys(ar).length > 250, `only ${keys(ar).length} words`);
  assert.doesNotMatch(en, /[\u0600-\u06FF]/);
  assert.doesNotMatch(copy, /\d+(\.\d+)?\s?%|٪/);
});

test("the Site Manager's cards are drawn from percentages only", async () => {
  const board = await source(`${pages}costs/costs-board.tsx`);
  const card = board.slice(board.indexOf("function ShareCard"), board.indexOf("export function CostsBoard"));
  assert.ok(card.length > 200);
  assert.doesNotMatch(card, /Money|Minor|egp/);
  const types = await source("lib/company/accounting.ts");
  const share = types.slice(types.indexOf("export type ProjectShare"), types.indexOf("export type Costs"));
  assert.doesNotMatch(share, /Minor/);
});

test("only listed addresses pass to the server, and each step maps to its command", async () => {
  const fields = await source("server/company-accounting-fields.ts");
  assert.match(fields, /replace\(\/\\\/\(\[a-z-\]\+\)\$\/, "\/commands:\$1"\)/);
  const route = await source("app/api/company/accounting/[...path]/route.ts");
  assert.match(route, /found \? sessionCommand\(.*\) : notFound\(\)/);
});

test("the menu, the bell and the role name know Accounting in both languages", async () => {
  assert.match(await source("navigation/sidebar/sidebar-items.ts"), /id: "accounting"/);
  const roles = await source("lib/i18n/onboarding-copy.ts");
  assert.match(roles, /"contractor-accountant": "Accountant"/);
  assert.match(roles, /"contractor-accountant": "المحاسب"/);
  const bell = await source("lib/notifications/bell-copy.ts");
  for (const code of [
    "approve-list",
    "approve-bills",
    "petty-waiting",
    "split-certificates",
    "confirm-bank",
    "bank-sent-back",
  ])
    assert.match(bell, new RegExp(`"${code}": \\{ en:`));
});

test("every page of the books says it is private", async () => {
  assert.match(await source(`${pages}accounting-page.tsx`), /copy\.private/);
  const folders = (await readdir(new URL(`../src/${pages}`, import.meta.url), { withFileTypes: true })).filter((one) =>
    one.isDirectory(),
  );
  assert.equal(folders.length, 7);
  for (const { name } of folders) assert.match(await source(`${pages}${name}/page.tsx`), /<AccountingPage/);
});

test("the bank file stays on the device, and the last look is what is confirmed", async () => {
  const upload = await source(`${pages}bank/statement-upload.tsx`);
  assert.doesNotMatch(upload, /FormData|chosen\.name|localStorage/);
  // The rows are sent only by the two buttons, and saving is offered only after a check without a problem.
  assert.match(upload, /checked && !checked\.problem \?/);
  const view = await source(`${pages}bank/statement-view.tsx`);
  assert.match(view, /step\("confirm", figures\.correctedBankMinor, null\)/);
  assert.match(view, /disabled=\{busy \|\| !even\}/);
  assert.match(await source("lib/notifications/bell-copy.ts"), /money-due\|bank\)\$/);
});

test("rules the accountant has not confirmed are shown as a question, before the start and beside the file", async () => {
  const copy = await source("lib/i18n/accounting-copy.ts");
  const lists = copy
    .split("\n  checks: {")
    .slice(1)
    .map((part) => part.slice(0, part.indexOf("\n  },")));
  assert.equal(lists.length, 2);
  for (const list of lists) assert.equal(list.match(/^ {6}"/gm)?.length, 4);
  const folder = "app/(main)/dashboard/company/accounting";
  for (const page of [`${folder}/accounting-home.tsx`, `${folder}/monthly-file/file-board.tsx`])
    assert.match(await source(page), /<AccountantChecks locale=\{locale\} \/>/, page);
});
