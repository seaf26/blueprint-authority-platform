import { choiceNeeds, inPriceOrder, lineAmount, offerTotal, plainDigits } from "../src/lib/purchasing/offer-math.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const page = (file) => source(`app/(main)/dashboard/site/price-requests/${file}`);

test("a line is quantity times price in whole piastres, rounded half up", () => {
  assert.equal(lineAmount("20.000", 4_100_000), 82_000_000);
  assert.equal(lineAmount("0.001", 500), 1); // 0.5 piastre
  assert.equal(lineAmount("0.001", 499), 0);
  assert.equal(lineAmount("1250.5", 33), 41_267); // 41,266.5
  assert.equal(lineAmount("999999.999", 100_000), 99_999_999_900);
});

test("an offer has a total only when every material has a price; delivery counts", () => {
  const lines = [
    { id: "a", quantity: "20" },
    { id: "b", quantity: "2.5" },
  ];
  assert.equal(offerTotal(lines, { a: 100, b: 200 }, 50), 2_550);
  assert.equal(offerTotal(lines, { a: 100, b: 200 }, null), 2_500);
  assert.equal(offerTotal(lines, { a: 100, b: null }, 50), null);
  assert.equal(offerTotal(lines, { a: 100 }, 50), null);
});

test("choosing asks for a Director and for reasons only when the rules say so", () => {
  const request = { chosenBeforeMinor: 0, lowestTotalMinor: 900, offers: [{}, {}] };
  const rules = { buyerLimitMinor: 1_000, suppliersToAsk: 3 };
  assert.deepEqual(choiceNeeds(request, { totalMinor: 900 }, rules), {
    toDirector: false,
    notLowest: false,
    fewSuppliers: false,
  });
  assert.equal(choiceNeeds(request, { totalMinor: 1_000 }, rules).toDirector, false, "the limit itself is within");
  assert.deepEqual(choiceNeeds(request, { totalMinor: 1_001 }, rules), {
    toDirector: true,
    notLowest: true,
    fewSuppliers: true,
  });
  // Splitting one material request does not slip under the limit.
  assert.equal(choiceNeeds({ ...request, chosenBeforeMinor: 101 }, { totalMinor: 900 }, rules).toDirector, true);
  // No limit set: a Director approves every choice.
  assert.equal(choiceNeeds(request, { totalMinor: 900 }, { ...rules, buyerLimitMinor: null }).toDirector, true);
});

test("offers go cheapest first; incomplete, silent and refused ones follow", () => {
  const offer = (supplierName, state, totalMinor = null) => ({ supplierName, state, totalMinor });
  const order = inPriceOrder([
    offer("Refused", "declined"),
    offer("Silent", "asked"),
    offer("Part", "priced"),
    offer("Dear", "priced", 9),
    offer("Cheap", "priced", 5),
  ]).map((entry) => entry.supplierName);
  assert.deepEqual(order, ["Cheap", "Dear", "Part", "Silent", "Refused"]);
});

test("Arabic digits are read as numbers", () => {
  assert.equal(plainDigits("٤١٠٠٠٫٥"), "41000.5");
  assert.equal(plainDigits("۳۰"), "30");
});

test("the printed request shows a supplier no cost, contract, BOQ line or other supplier", async () => {
  const print = await page("print/page.tsx");
  assert.doesNotMatch(
    print,
    /planned|itemCode|itemDescription|materialRequestNumber|offers|buyerLimit|lowest|board\.suppliers|suppliersToAsk/,
  );
});

test("no tax is added anywhere, and English and Arabic say the same things", async () => {
  assert.match(await source("lib/purchasing/price-requests.ts"), /const ar: typeof en/);
  for (const text of [await source("lib/purchasing/offer-math.mjs"), await page("offer-step.tsx")])
    assert.doesNotMatch(text, /vat|0\.14|14 ?%/i);
});

test("the bell opens the price page, and names no supplier or amount", async () => {
  const bell = await source("lib/notifications/bell-copy.ts");
  assert.match(bell, /case "price-request":/);
  const words = bell.slice(
    bell.indexOf("const PRICE_REQUEST"),
    bell.indexOf("};", bell.indexOf("const PRICE_REQUEST")),
  );
  assert.deepEqual([...new Set(words.match(/\{(\w+)\}/g))], ["{number}"]);
});
