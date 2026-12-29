import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { observePaymentHistoryHash } from "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-history-hash-navigation.mjs";

const payments = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/", import.meta.url);

function fakeBrowser(hash) {
  let observerCallback;
  let observerDisconnected = false;
  let target = null;
  const observedOptions = [];
  const document = {
    body: {},
    getElementById(id) {
      return target?.id === id ? target : null;
    },
  };
  const window = {
    location: { hash },
    MutationObserver: class {
      constructor(callback) { observerCallback = callback; }
      observe(_element, options) { observedOptions.push(options); }
      disconnect() { observerDisconnected = true; }
    },
  };

  return {
    document,
    window,
    observedOptions,
    get observerDisconnected() { return observerDisconnected; },
    addTarget(element) {
      target = element;
      observerCallback();
    },
  };
}

test("payment notice fragments resolve and focus history cards added after initial page load in English and Arabic", async () => {
  const claimHistory = await readFile(new URL("contractor-ipc-claim-history.tsx", payments), "utf8");
  const qsHistory = await readFile(new URL("qs-ipc-decision-history.tsx", payments), "utf8");
  const ownerHistory = await readFile(new URL("owner-ipc-dispute-history.tsx", payments), "utf8");
  const variationOrders = await readFile(new URL("variation-orders.tsx", payments), "utf8");
  const id = "11111111-1111-4111-8111-111111111111";

  assert.match(claimHistory, /lang=\{locale\} dir=\{direction\}/);
  assert.match(qsHistory, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(ownerHistory, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(variationOrders, /id=\{`variation-order-\$\{item\.variationOrderId\}`\} key=\{item\.variationOrderId\} tabIndex=\{-1\}/);

  for (const locale of ["en", "ar"]) {
    for (const prefix of ["ipc-claim", "ipc-owner-dispute", "variation-order", "variation-payment", "payment"]) {
      const browser = fakeBrowser(`#${prefix}-${id}`);
      const cleanup = observePaymentHistoryHash(browser.window, browser.document);
      let focused = false;
      let scrolled = false;
      const card = {
        id: `${prefix}-${id}`,
        lang: locale,
        dir: locale === "ar" ? "rtl" : "ltr",
        focus(options) {
          focused = true;
          assert.deepEqual(options, { preventScroll: true });
        },
        scrollIntoView(options) {
          scrolled = true;
          assert.deepEqual(options, { block: "start" });
        },
      };

      assert.deepEqual(browser.observedOptions, [{ childList: true, subtree: true }]);
      assert.equal(browser.observerDisconnected, false);
      browser.addTarget(card);
      assert.equal(focused, true);
      assert.equal(scrolled, true);
      assert.equal(browser.observerDisconnected, true);
      cleanup();
    }
  }
});

test("contractor claim fragments advance bounded history pages until the exact card resolves, then focus it", async () => {
  const claimHistory = await readFile(new URL("contractor-ipc-claim-history.tsx", payments), "utf8");
  const resolver = await readFile(new URL("payment-history-hash-navigation.mjs", payments), "utf8");
  const locale = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

  assert.match(claimHistory, /window\.location\.hash\.match\(\/\^#ipc-claim-/);
  assert.match(claimHistory, /!targetClaimId \|\| state !== "ready"/);
  assert.match(claimHistory, /state !== "ready"/);
  assert.match(claimHistory, /document\.getElementById\(`ipc-claim-\$\{targetClaimId\}`\)/);
  assert.match(claimHistory, /MAX_AUTOMATIC_TARGET_SEARCH_PAGE = 20/);
  assert.match(claimHistory, /!hasNext \|\| page >= MAX_AUTOMATIC_TARGET_SEARCH_PAGE/);
  assert.match(claimHistory, /setPage\(\(current\) => Math\.min\(MAX_AUTOMATIC_TARGET_SEARCH_PAGE, current \+ 1\)\)/);
  assert.match(claimHistory, /requestedPage === MAX_HISTORY_PAGE && body\.hasNext/);
  assert.match(claimHistory, /body\.hasNext && body\.items\.length !== 50/);
  assert.match(claimHistory, /catch \{[\s\S]*?setState\("unavailable"\)/);
  assert.match(claimHistory, /targetSearchLimitReached/);
  assert.match(claimHistory, /targetNotFound/);
  assert.match(locale, /targetSearchLimitReached: "The linked claim was not found in the latest 1,000 claims\. Use Next to continue searching older claims\."/);
  assert.match(locale, /targetSearchLimitReached: "لم نعثر على المطالبة المرتبطة ضمن أحدث ١٬٠٠٠ مطالبة\./);

  const targetGuard = claimHistory.indexOf('state !== "ready"');
  const unresolvedTarget = claimHistory.indexOf("document.getElementById", targetGuard);
  const advanceGuard = claimHistory.indexOf("!hasNext || page >= MAX_AUTOMATIC_TARGET_SEARCH_PAGE", unresolvedTarget);
  const advancePage = claimHistory.indexOf("setPage((current) => Math.min(MAX_AUTOMATIC_TARGET_SEARCH_PAGE, current + 1))", advanceGuard);
  assert.ok(targetGuard >= 0 && unresolvedTarget > targetGuard && advanceGuard > unresolvedTarget && advancePage > advanceGuard);

  const targetLookup = resolver.indexOf("const target = targetDocument.getElementById(targetId)");
  const focus = resolver.indexOf("target.focus({ preventScroll: true })", targetLookup);
  const scroll = resolver.indexOf('target.scrollIntoView({ block: "start" })', focus);
  assert.ok(targetLookup >= 0 && focus > targetLookup && scroll > focus);
});

test("payment history resolver ignores fragments outside the fixed notice target forms", () => {
  const browser = fakeBrowser("#anything-you-want");
  observePaymentHistoryHash(browser.window, browser.document);
  assert.deepEqual(browser.observedOptions, []);
  assert.equal(browser.observerDisconnected, false);
});
