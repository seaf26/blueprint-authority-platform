import assert from "node:assert/strict";
import test from "node:test";

import { currencyDecimals, formatMoneyMinor, minorToInput, parseMoneyToMinor } from "../src/lib/i18n/money.mjs";

test("currencies keep their own number of decimal places", () => {
  assert.equal(currencyDecimals("EGP"), 2);
  assert.equal(currencyDecimals("JPY"), 0);
  assert.equal(currencyDecimals("KWD"), 3);
  assert.equal(currencyDecimals("bad"), 2);
});

test("exact minor units are shown in the currency's main unit", () => {
  assert.equal(formatMoneyMinor(14250000, "EGP", "en"), "EGP 142,500.00");
  assert.equal(formatMoneyMinor(5, "EGP", "en"), "EGP 0.05");
  assert.equal(formatMoneyMinor(0, "EGP", "en"), "EGP 0.00");
  assert.equal(formatMoneyMinor(1500, "JPY", "en"), "JPY 1,500");
  assert.equal(formatMoneyMinor(14250000, "EGP", "ar"), "EGP ١٤٢٬٥٠٠٫٠٠");
  assert.equal(formatMoneyMinor(99999999999999, "EGP", "en"), "EGP 999,999,999,999.99");
  assert.equal(formatMoneyMinor(null, "EGP", "en"), "—");
});

test("the net amount fills the box in the main unit", () => {
  assert.equal(minorToInput(14250000, "EGP"), "142500");
  assert.equal(minorToInput(14250050, "EGP"), "142500.50");
  assert.equal(minorToInput(1500, "JPY"), "1500");
});

test("typed amounts become exact minor units, never rounded", () => {
  assert.equal(parseMoneyToMinor("142500", "EGP"), 14250000);
  assert.equal(parseMoneyToMinor("142,500.5", "EGP"), 14250050);
  assert.equal(parseMoneyToMinor(" 142 500.50 ", "EGP"), 14250050);
  assert.equal(parseMoneyToMinor("0.01", "EGP"), 1);
  assert.equal(parseMoneyToMinor("1500", "JPY"), 1500);
  assert.equal(parseMoneyToMinor("1.234", "KWD"), 1234);
  // Rejected rather than rounded or guessed.
  assert.equal(parseMoneyToMinor("142500.555", "EGP"), null);
  assert.equal(parseMoneyToMinor("1.5", "JPY"), null);
  assert.equal(parseMoneyToMinor("0", "EGP"), null);
  assert.equal(parseMoneyToMinor("-5", "EGP"), null);
  assert.equal(parseMoneyToMinor("1e5", "EGP"), null);
  assert.equal(parseMoneyToMinor("", "EGP"), null);
  assert.equal(parseMoneyToMinor("999999999999999999999", "EGP"), null);
});
