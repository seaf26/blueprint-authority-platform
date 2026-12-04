import assert from "node:assert/strict";
import test from "node:test";

import { canonicalQuantity, formatQuantity, trimQuantity } from "../src/lib/i18n/quantity.mjs";

test("API quantities drop their trailing zeros without rounding", () => {
  assert.equal(trimQuantity("50.000000000"), "50");
  assert.equal(trimQuantity("12.500000000"), "12.5");
  assert.equal(trimQuantity("0.000000001"), "0.000000001");
  assert.equal(trimQuantity("0.000000000"), "0");
  assert.equal(trimQuantity("123456789012345678901.123456789"), "123456789012345678901.123456789");
  assert.equal(trimQuantity("not a number"), "not a number");
});

test("displayed quantities are grouped and use the screen's digits", () => {
  assert.equal(formatQuantity("50.000000000", "en"), "50");
  assert.equal(formatQuantity("1250.750000000", "en"), "1,250.75");
  assert.equal(formatQuantity("50.000000000", "ar"), "٥٠");
  assert.equal(formatQuantity("1250.750000000", "ar"), "١٬٢٥٠٫٧٥");
  // Exact beyond floating-point precision.
  assert.equal(formatQuantity("9007199254740993.000000001", "en"), "9,007,199,254,740,993.000000001");
});

test("typed quantities become the exact nine-decimal text the API expects", () => {
  assert.equal(canonicalQuantity("50"), "50.000000000");
  assert.equal(canonicalQuantity(" 12.5 "), "12.500000000");
  assert.equal(canonicalQuantity("50.000000000"), "50.000000000");
  assert.equal(canonicalQuantity("0.000000001"), "0.000000001");
  // Anything else is left for the caller's exact-format check to reject.
  assert.equal(canonicalQuantity("12.5000000001"), "12.5000000001");
  assert.equal(canonicalQuantity("-3"), "-3");
  assert.equal(canonicalQuantity("012"), "012");
  assert.equal(canonicalQuantity("1,250"), "1,250");
});
