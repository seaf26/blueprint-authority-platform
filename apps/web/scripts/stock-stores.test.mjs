import { overPlan, quantityFrom } from "../src/lib/company/stock-math.mjs";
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
  for (const kind of ["stock-receive", "stock-give", "stock-ask", "stock-confirm"]) {
    assert.equal(outbox.split(`"${kind}":`).length - 1, 2, kind);
  }
  const bell = await source("lib/notifications/bell-copy.ts");
  for (const code of ["asked", "confirm", "questioned", "over-plan", "inspect", "settle"]) {
    assert.match(bell, new RegExp(`"stock-${code}": \\{[\\s\\S]*?ar: "[^"]*[\\u0600-\\u06FF]`), code);
  }
});

test("the service worker still keeps only the Site page (owner decision 9 Dec 2026)", async () => {
  const files = await readdir(new URL("../public/", import.meta.url));
  const worker = files.find((name) => /^sw.*\.js$/.test(name));
  if (worker)
    assert.doesNotMatch(await readFile(new URL(`../public/${worker}`, import.meta.url), "utf8"), /company\/stock/);
});
