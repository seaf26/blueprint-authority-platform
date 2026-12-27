import { certificateToDate, percentToBasisPoints, shareMinor } from "../src/lib/certificate-money.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const fixture = JSON.parse(
  await readFile(new URL("../../../contracts/fixtures/certificate-money.fixture.json", import.meta.url), "utf8"),
);

for (const item of fixture.cases) {
  test(`the example in the contract draft matches the API: ${item.name}`, () => {
    for (const expected of item.to_date) {
      const amounts = {
        contractValueMinor: item.contract_value_minor,
        advancePaidMinor: item.advance_paid_minor,
        boqMinor: expected.boq,
        variationsMinor: expected.variations,
      };
      assert.deepEqual(certificateToDate(item.rules, amounts), expected);
    }
  });
}

test("a share stays exact for amounts too large for floating point", () => {
  assert.equal(shareMinor(9_007_199_254_740_991, 9999), Number((9_007_199_254_740_991n * 9999n + 5000n) / 10000n));
});

test("a typed percentage is read exactly or refused, never taken as 0", () => {
  assert.equal(percentToBasisPoints("10"), 1000);
  assert.equal(percentToBasisPoints("1.15"), 115);
  assert.equal(percentToBasisPoints(" ٧٫٥ "), 750);
  assert.equal(percentToBasisPoints("0"), 0);
  assert.equal(percentToBasisPoints("100"), 10000);
  for (const bad of ["", "abc", "-1", "100.01", "1.234", "1,5", "10%"])
    assert.equal(percentToBasisPoints(bad), null, bad);
});
