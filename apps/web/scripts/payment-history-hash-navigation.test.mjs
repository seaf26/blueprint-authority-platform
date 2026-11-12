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
  const id = "11111111-1111-4111-8111-111111111111";

  assert.match(claimHistory, /lang=\{locale\} dir=\{direction\}/);
  assert.match(qsHistory, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(ownerHistory, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);

  for (const locale of ["en", "ar"]) {
    for (const prefix of ["ipc-claim", "ipc-owner-dispute"]) {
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

test("payment history resolver ignores fragments outside the fixed notice target forms", () => {
  const browser = fakeBrowser("#anything-you-want");
  observePaymentHistoryHash(browser.window, browser.document);
  assert.deepEqual(browser.observedOptions, []);
  assert.equal(browser.observerDisconnected, false);
});
