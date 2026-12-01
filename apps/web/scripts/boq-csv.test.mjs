import assert from "node:assert/strict";
import test from "node:test";

import { parseBoqCsv, parseCsv, toMinorUnits } from "../src/lib/boq-csv.mjs";

const header = "item_code,description,discipline,unit,quantity,unit_rate,location";

test("money strings become exact minor units and reject more than two decimals", () => {
  assert.equal(toMinorUnits("1250.5"), 125050);
  assert.equal(toMinorUnits("1,250.50"), 125050);
  assert.equal(toMinorUnits("0.07"), 7);
  assert.equal(toMinorUnits("10"), 1000);
  assert.equal(toMinorUnits("1.234"), null);
  assert.equal(toMinorUnits("-1"), null);
  assert.equal(toMinorUnits("abc"), null);
});

test("csv fields may be quoted, contain commas and doubled quotes, and use CRLF", () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi"""\r\nd,e,f\r\n'), [["a", "b, c", 'say "hi"'], ["d", "e", "f"]]);
});

test("a valid bill of quantities becomes priced lines", () => {
  const result = parseBoqCsv(`${header}\nA-01,"Concrete, C30",structural,m3,12.5,1500.75,Level 1\nB-02,Paint,architectural,m2,100,12,\n`);
  assert.equal(result.ok, true);
  assert.deepEqual(result.items[0], {
    item_code: "A-01", description: "Concrete, C30", discipline: "structural", unit: "m3", quantity: "12.5", unit_rate_minor: 150075, location: "Level 1",
  });
  assert.equal(result.items[1].location, null);
  assert.equal(result.items[1].unit_rate_minor, 1200);
});

test("the first bad line is reported with the failing column", () => {
  assert.deepEqual(parseBoqCsv("only,a,header\n1,2,3"), { ok: false, line: 1, reason: "header" });
  assert.deepEqual(parseBoqCsv(`${header}\nA,x,structural,m,1,1,\nA,y,structural,m,1,1,`), { ok: false, line: 3, reason: "item_code" });
  assert.deepEqual(parseBoqCsv(`${header}\nA,x,plumbing,m,1,1,`), { ok: false, line: 2, reason: "discipline" });
  assert.deepEqual(parseBoqCsv(`${header}\nA,x,civil,m,0,1,`), { ok: false, line: 2, reason: "quantity" });
  assert.deepEqual(parseBoqCsv(`${header}\nA,x,civil,m,1,1.999,`), { ok: false, line: 2, reason: "unit_rate" });
  assert.deepEqual(parseBoqCsv(header), { ok: false, line: 1, reason: "empty" });
});
