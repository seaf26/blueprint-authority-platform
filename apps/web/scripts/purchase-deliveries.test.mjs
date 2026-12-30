import { purchaseDeliveryOutboxItem } from "../src/app/(main)/dashboard/site/site-offline-items.mjs";
import { deliveryLine, isOnTruck, sameUnit } from "../src/lib/purchasing/delivery-math.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const folder = "app/(main)/dashboard/site/deliveries";
const typed = (note, counted, refused = "") => ({ note, counted, refused });

test("the gate sees at once what is missing, refused or too much", () => {
  const short = deliveryLine(typed("10", "9"), "20.000");
  assert.deepEqual([short.ready, short.missing, short.extra, short.good], [true, "1", "0", "9"]);
  const refused = deliveryLine(typed("10", "10", "0.5"), "20");
  assert.deepEqual([refused.missing, refused.good], ["0", "9.5"]);
  // Only what is kept counts against the order.
  assert.equal(deliveryLine(typed("21", "21", "1"), "20").extra, "0");
  assert.equal(deliveryLine(typed("21", "21"), "20").extra, "1");
  assert.equal(deliveryLine(typed("10", "9", "10"), "20").tooMuchRefused, true);
  assert.equal(deliveryLine(typed("١٠٫٥", "١٠"), "20").missing, "0.5");
});

test("nothing counted is allowed, an empty box or an empty note is not", () => {
  assert.equal(deliveryLine(typed("10", "0"), "20").ready, true);
  assert.equal(deliveryLine(typed("10", ""), "20").ready, false);
  assert.equal(deliveryLine(typed("0", "10"), "20").ready, false);
  assert.equal(isOnTruck(typed("", "  ")), false);
  assert.equal(isOnTruck(typed("", "1")), true);
  assert.equal(sameUnit("Bag ", "bag"), true);
  assert.equal(sameUnit("t", "ton"), false);
});

test("with no signal the delivery and its photo wait on the phone, in order, under the delivery's own id", () => {
  const command = { deliveryId: "55555555-5555-4555-8555-555555555555", orderId: "o", noteNumber: "77", lines: [] };
  const now = new Date("2026-12-30T09:00:00Z");
  const photo = new File(["x"], "note.jpg", { type: "image/jpeg" });
  const item = purchaseDeliveryOutboxItem({ contractId: "c", command, photo, label: "PO-001", now });
  assert.equal(item.id, command.deliveryId);
  assert.equal(item.kind, "purchase-delivery");
  assert.deepEqual(
    item.steps.map((step) => step.url),
    ["/api/contracts/c/deliveries", `/api/contracts/c/deliveries/${command.deliveryId}/photo`],
  );
  assert.equal(item.steps[0].json.savedOnSiteAt, now.toISOString());
  assert.equal(purchaseDeliveryOutboxItem({ contractId: "c", command, photo: null, label: "", now }).steps.length, 1);
});

test("no price, total, tax or payment term is on the delivery pages or in their shapes", async () => {
  const files = (await readdir(new URL(`../src/${folder}`, import.meta.url))).map((name) => `${folder}/${name}`);
  assert.ok(files.length >= 6);
  for (const path of [...files, "lib/purchasing/deliveries.ts"])
    assert.doesNotMatch(await source(path), /Minor\b|formatMoney|currency|\bvat\b|paymentDays|totalMinor/i, path);
});

test("the words exist in both languages for every state, and for the list of waiting work", async () => {
  const copy = await source("lib/purchasing/deliveries.ts");
  assert.match(copy, /const ar: typeof en/);
  for (const code of [
    "OWN_ORDER",
    "ORDER_STOPPED",
    "SAME_NOTE",
    "STORE_REFUSED",
    "MORE_THAN_ORDERED",
    "STORE_UNITS_DIFFER",
  ])
    assert.match(copy, new RegExp(`"${code}"`), code);
  const outbox = await source("app/(main)/dashboard/site/site-outbox-copy.ts");
  assert.equal(outbox.match(/"purchase-delivery":/g)?.length, 2);
});

test("a storekeeper reaches the page from their store, and only when the server allows it", async () => {
  const link = await source("app/(main)/dashboard/company/stock/[storeId]/order-deliveries-link.tsx");
  assert.match(link, /useContractAccess\(contractId, "deliveries"\) !== true\) return null/);
  const workspace = await source(`${folder}/deliveries-workspace.tsx`);
  assert.match(workspace, /useContractAccess\(contractId, "purchase-orders"\)/);
});
