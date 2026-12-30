import {
  orderGroup,
  orderQuantity,
  orderStage,
  orderTotal,
  percentInput,
  percentText,
  vatShape,
} from "../src/lib/purchasing/order-math.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const folder = "app/(main)/dashboard/site/purchase-orders";
const TODAY = "2026-12-30";
const order = (change) => ({
  status: "sent",
  open: null,
  sent: { deliverBy: TODAY },
  deliveries: 0,
  complete: false,
  ...change,
});

test("an order has one stage, and what waits for a person comes first", () => {
  const cases = [
    [{ status: "draft", sent: null, open: { state: "ready" } }, "to-send", "act"],
    [{ open: { state: "waiting-director" } }, "waiting-director", "act"],
    [{ open: { state: "sent-back" }, deliveries: 1 }, "sent-back", "act"],
    [{}, "sent", "coming"],
    [{ deliveries: 1 }, "part", "coming"],
    [{ sent: { deliverBy: "2026-12-29" } }, "late", "coming"],
    [{ sent: { deliverBy: "2026-12-29" }, complete: true, deliveries: 2 }, "complete", "done"],
    [{ status: "closed", deliveries: 1 }, "closed", "done"],
    [{ status: "cancelled" }, "cancelled", "cancelled"],
  ];
  for (const [change, stage, group] of cases) {
    assert.equal(orderStage(order(change), TODAY), stage);
    assert.equal(orderGroup(order(change), TODAY), group);
  }
});

test("a changed order: zero leaves a material out, but an order for nothing has no total", () => {
  assert.equal(orderQuantity("0"), "0");
  assert.equal(orderQuantity("٠"), "0");
  assert.equal(orderQuantity("١٢٫٥"), "12.5");
  assert.equal(orderQuantity("-1"), null);
  assert.equal(orderQuantity(""), null);
  const line = (quantity, unitPriceMinor) => ({ quantity, unitPriceMinor });
  assert.equal(orderTotal([line("20", 4_000_000), line("0", 100)], 2_000_000), 82_000_000);
  assert.equal(orderTotal([line("0", 100)], 50), null);
  assert.equal(orderTotal([line("20", null)], 0), null);
  assert.equal(orderTotal([line("20", 100)], null), null);
});

test("VAT: the company types its rate; empty stays 'not set yet'", () => {
  assert.equal(percentInput(""), null);
  assert.equal(percentInput(" ٥٫٢٥٪ "), "5.25");
  assert.equal(percentInput("100"), "100");
  for (const wrong of ["100.5", "-1", "5.123", "five"]) assert.equal(percentInput(wrong), undefined, wrong);
  assert.equal(percentText("5.25", "en"), "5.25%");
  assert.equal(percentText(null, "ar"), null);
  const version = (deliveryMinor, materialsPercent, deliveryPercent, amountMinor) => ({
    deliveryMinor,
    vat: { materialsPercent, deliveryPercent, amountMinor },
  });
  assert.equal(vatShape(version(0, null, null, null)), "not-set");
  assert.equal(vatShape(version(5, "5", null, null)), "not-set");
  assert.equal(vatShape(version(0, "5", null, 1)), "one");
  assert.equal(vatShape(version(5, "5", "5", 1)), "one");
  assert.equal(vatShape(version(5, "5", "0", 1)), "two");
});

test("no VAT rate is written or suggested anywhere on the web side", async () => {
  const files = (await readdir(new URL(`../src/${folder}`, import.meta.url), { recursive: true }))
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => `${folder}/${name.replaceAll("\\", "/")}`);
  assert.ok(files.length >= 7);
  for (const path of [
    ...files,
    "lib/purchasing/purchase-orders.ts",
    "lib/purchasing/purchasing.ts",
    "lib/purchasing/order-math.mjs",
  ])
    assert.doesNotMatch(await source(path), /0\.14|\b14 ?%|١٤|٪ ?١٤|\b5 ?%/, path);
  const rules = await source("app/(main)/dashboard/company/purchasing/purchasing-workspace.tsx");
  assert.match(rules, /rules\.vatMaterialsPercent \?\? ""/);
  // The only two hints in empty boxes are about suppliers; the VAT boxes have none.
  assert.deepEqual(rules.match(/placeholder=\{[^}]+\}/g), [
    "placeholder={copy.find}",
    'placeholder={field.key === "sells" ? copy.sellsHint : undefined}',
  ]);
});

test("the printed order names no BOQ line, no request and no approval, and an unapproved one says so", async () => {
  const print = await source(`${folder}/print/page.tsx`);
  assert.doesNotMatch(
    print,
    /itemCode|itemDescription|materialRequestNumber|priceRequestNumber|choice|decision|approvedTotal/,
  );
  assert.match(print, /version\.state === "waiting-director" \|\| version\.state === "sent-back"/);
  assert.match(print, /copy\.notFinal/);
});

test("English and Arabic say the same things, and every step and error has words", async () => {
  const copy = await source("lib/purchasing/purchase-orders.ts");
  assert.match(copy, /const ar: typeof en/);
  for (const code of [
    "OWN_CHANGE",
    "HAS_ORDER",
    "EMAILED_TODAY",
    "NO_EMAIL",
    "NO_CHANGE",
    "CHANGE_REASON",
    "BELOW_ARRIVED",
    "HAS_DELIVERIES",
  ])
    assert.match(copy, new RegExp(`"${code}"`), code);
});

test("the bell opens the orders page, and names no supplier or amount", async () => {
  const bell = await source("lib/notifications/bell-copy.ts");
  const start = bell.indexOf("const PURCHASE_ORDER");
  const words = bell.slice(start, bell.indexOf("};", start));
  assert.deepEqual([...new Set(words.match(/\{(\w+)\}/g))], ["{number}"]);
  for (const code of [
    "order-change-waiting",
    "order-change-approved",
    "order-change-sent-back",
    "delivery-expected",
    "delivery-arrived",
    "delivery-problem",
    "delivery-refused",
    "delivery-inspection",
  ])
    assert.match(words, new RegExp(`"${code}"`), code);
});
