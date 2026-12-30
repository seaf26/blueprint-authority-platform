import { materialRequestOutboxItem } from "../src/app/(main)/dashboard/site/site-offline-items.mjs";
import { memoryStore, runOutbox } from "../src/lib/offline/outbox.mjs";
import { checkNeed, materialKey, quantityInput } from "../src/lib/purchasing/material-need.mjs";
import { projectEntryHref } from "../src/navigation/sidebar/project-reach.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const steel = {
  materials: [{ name: "Steel bars", unit: "ton", need: "126.000" }],
  askedBefore: [{ name: "Steel bars", unit: "ton", quantity: "80.000" }],
};
const line = (quantity, material = "Steel bars", unit = "ton") => ({ material, unit, quantity });

test("a typed quantity is read in both languages, and nothing else passes", () => {
  for (const [typed, read] of [
    ["20", "20"],
    ["1,250.5", "1250.5"],
    ["٢٠", "20"],
    ["١٬٢٥٠٫٥", "1250.5"],
    ["۴", "4"],
    [" 0.001 ", "0.001"],
  ])
    assert.equal(quantityInput(typed), read, typed);
  for (const typed of ["", "0", "0.000", "-1", "1.2345", "1e3", "twenty", "1234567890"])
    assert.equal(quantityInput(typed), null, typed);
});

test("the need counts what was asked before and adds lines of the same material together", () => {
  assert.equal(checkNeed(steel, [line("46")]).over, false);
  assert.equal(checkNeed(steel, [line("46.001")]).over, true);
  assert.equal(checkNeed(steel, [line("40"), line("6.1", " steel  BARS ", "Ton")]).over, true);
  assert.equal(materialKey(" steel  BARS ", "Ton"), materialKey("Steel bars", "ton"));
});

test("a material the linked item does not list is above the need; an unknown need is never above", () => {
  assert.deepEqual(checkNeed(steel, [line("1", "Tie wire", "kg")]), {
    known: true,
    over: true,
    unlisted: ["Tie wire"],
  });
  assert.equal(checkNeed({ materials: null, askedBefore: [] }, [line("9999")]).over, false);
  assert.equal(checkNeed(undefined, [line("9999")]).known, false);
});

test("a request kept on the phone is sent once, with its own id and the time it was written", async () => {
  const now = new Date("2026-12-23T06:30:00Z");
  const item = materialRequestOutboxItem({
    contractId: "c-1",
    command: { requestId: "r-1", place: "Block A" },
    label: "C-06",
    now,
  });
  assert.equal(item.id, "r-1");
  const store = memoryStore();
  await store.put(item);
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ status: "ok" }), { status: 201 });
  };
  const result = await runOutbox({ store, fetch, csrf: () => "token", now: () => now });
  assert.equal(result.sent.length, 1);
  assert.deepEqual(calls, [
    {
      url: "/api/contracts/c-1/material-requests",
      body: { requestId: "r-1", place: "Block A", savedOnPhoneAt: "2026-12-23T06:30:00.000Z" },
    },
  ]);
});

test("a Buyer's project opens on its material requests; other contract people keep their page", () => {
  const reach = { kind: "contract", contractId: "c-1" };
  const grant = (...permissionIds) => ({ scope: { kind: "contract", contractId: "c-1" }, permissionIds });
  assert.match(
    projectEntryHref("p-1", reach, [grant("purchasing.read")]),
    /^\/dashboard\/site\/material-requests\?contractId=c-1&projectId=p-1$/,
  );
  assert.match(projectEntryHref("p-1", reach, [grant("purchasing.read"), grant("contract.read")]), /\/contracts\/c-1$/);
  assert.match(projectEntryHref("p-1", reach, [grant("site.rfi.read")]), /^\/dashboard\/site\?/);
});

test("site screens carry no price, supplier or limit, and English and Arabic say the same things", async () => {
  const words = await source("lib/purchasing/material-requests.ts");
  for (const file of [
    "app/(main)/dashboard/site/material-requests/material-request-form.tsx",
    "app/(main)/dashboard/site/material-requests/material-requests-workspace.tsx",
    "app/(main)/dashboard/site/material-requests/boq-links.tsx",
    "app/(main)/dashboard/site/site-material-request.tsx",
  ]) {
    const text = await source(file);
    assert.doesNotMatch(text, /unitCost|formatMoney|buyerLimit|\bEGP\b/, file);
  }
  assert.match(words, /const ar: typeof en/);
  // What the phone keeps is the form's lists, never the company's requests.
  const site = await source("app/(main)/dashboard/site/site-material-request.tsx");
  assert.match(site, /keepSiteList\(listKey, fresh\)/);
  assert.match(site, /const optionsOf = \(\{ canAsk, canLink, today, workItems \}/);
});

test("people read Request to buy everywhere, and never the old name", async () => {
  const files = [
    "lib/purchasing/material-requests.ts",
    "lib/purchasing/price-requests.ts",
    "lib/purchasing/purchase-orders.ts",
    "lib/purchasing/purchasing.ts",
    "lib/purchasing/deliveries.ts",
    "lib/help/guides.ts",
    "lib/i18n/dashboard-locale.ts",
    "lib/i18n/quick-create-copy.ts",
    "lib/i18n/site-create-copy.ts",
    "app/(main)/dashboard/site/site-outbox-copy.ts",
  ];
  for (const file of files)
    assert.doesNotMatch(
      await source(file),
      /"[^"\n]*(Material requests?\b|material requests?\b|طلبات المواد|طلب المواد|طلب مواد)/,
      file,
    );
  const words = await source("lib/purchasing/material-requests.ts");
  assert.match(words, /pageTitle: "Requests to buy"/);
  assert.match(words, /pageTitle: "طلبات الشراء"/);
  assert.match(words, /`PR-\$\{/);
  // Stock has its own "Ask for material" button on the same Site page.
  const stock = await source("lib/i18n/stock-copy.ts");
  const ask = (text) => [...text.matchAll(/^ {2}ask: "([^"]+)"/gm)].map((found) => found[1]);
  assert.equal(ask(words).length, 2);
  for (const label of ask(words)) assert.ok(!ask(stock).includes(label), label);
  const bell = await source("lib/notifications/bell-copy.ts");
  const mine = bell.slice(bell.indexOf("const MATERIAL_REQUEST"), bell.indexOf("const PRICE_REQUEST"));
  assert.equal([...mine.matchAll(/equest to buy \{number\}/g)].length, 4);
  assert.equal([...mine.matchAll(/طلب الشراء \{number\}/g)].length, 4);
});
