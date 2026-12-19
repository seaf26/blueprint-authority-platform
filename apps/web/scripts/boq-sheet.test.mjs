import readExcelFile from "read-excel-file/node";

import {
  categoryRows,
  comparisonMarks,
  comparisonToXlsx,
  guessColumns,
  lineAmount,
  lowBidWarning,
  newLine,
  newSection,
  pastedRows,
  pricedTotals,
  readDecimal,
  readPricedRows,
  rowsToSections,
  sheetCounts,
  sheetForApi,
  sheetToXlsx,
  sheetWarnings,
} from "../src/lib/boq-sheet.mjs";
import assert from "node:assert/strict";
import test from "node:test";

test("quantities typed the Egyptian way are read exactly", () => {
  assert.equal(readDecimal("1,250.500", 3), "1250.5");
  assert.equal(readDecimal("١٬٢٥٠٫٥", 3), "1250.5");
  assert.equal(readDecimal("٣٧٠", 3), "370");
  assert.equal(readDecimal(" 0.070 ", 3), "0.07");
  assert.equal(readDecimal(12.300000000001, 3), "12.3");
  assert.equal(readDecimal("12.3456", 3), false);
  assert.equal(readDecimal("-4", 3), false);
  assert.equal(readDecimal("abc", 3), false);
  assert.equal(readDecimal("", 3), null);
  assert.equal(readDecimal(null, 3), null);
});

test("Arabic headings are found even below a title row", () => {
  const rows = [
    ["مقايسة تطوير المركز الطبي"],
    [],
    ["م", "بيــــــــان", "الوحدة ", "الكمية المقايسة الاصلية", "سعرمقايسة"],
    ["1", "تكسير بلاط", "م2", 1900, 10],
  ];
  const guess = guessColumns(rows);
  assert.equal(guess.headerRow, 2);
  assert.deepEqual(guess.columns, { ref: 0, description: 1, unit: 2, quantity: 3 });
});

test("English headings and headings with no match fall back to content", () => {
  assert.deepEqual(guessColumns([["Item No.", "Description", "Unit", "Qty", "Rate", "Amount"]]).columns, {
    ref: 0,
    description: 1,
    unit: 2,
    quantity: 3,
  });
  const guess = guessColumns([
    ["1", "Excavation in any soil to formation level", "m3", "1250"],
    ["2", "Backfilling with approved sand", "m3", "820"],
  ]);
  assert.equal(guess.headerRow, -1);
  assert.deepEqual(guess.columns, { ref: 0, description: 1, unit: 2, quantity: 3 });
});

test("rows become sections and lines; totals and blank rows are skipped", () => {
  const rows = [
    ["م", "البيان", "الوحدة", "الكمية"],
    ["", "أعمال الحفر", "", ""],
    ["1", "حفر في أي نوع تربة", "م3", "1,250"],
    ["2", "ردم برمال نظيفة", "م3", 820],
    ["", "إجمالي أعمال الحفر", "", ""],
    [],
    ["", "الخرسانات", "", ""],
    ["3", "خرسانة عادية", "م3", "95"],
    ["4", "حديد تسليح", "طن", "كثير"],
    ["5", "", "م3", "4"],
  ];
  const result = rowsToSections(rows, { ref: 0, description: 1, unit: 2, quantity: 3 }, 1, "Works");
  assert.equal(result.sections.length, 2);
  assert.equal(result.sections[0].title, "أعمال الحفر");
  assert.deepEqual(
    result.sections[0].lines.map((line) => [line.ref, line.unit, line.quantity]),
    [
      ["1", "م3", "1250"],
      ["2", "م3", "820"],
    ],
  );
  assert.equal(result.sections[1].lines.length, 2);
  assert.equal(result.sections[1].lines[1].quantity, null);
  assert.deepEqual(result.skipped, [
    { row: 9, reason: "quantity-unreadable" },
    { row: 10, reason: "no-description" },
  ]);
  assert.equal(result.lineCount, 4);
});

test("item text on one row and the quantity on the next become one line; a shared lead-in serves several lines", () => {
  const rows = [
    ["", "أعمال المباني", "", ""],
    ["1", "بالمتر المسطح: توريد وعمل مباني بالطوب الطفلي المثقب سمك 12 سم طبقا للرسومات", "", ""],
    ["", "مما جميعه بالمتر المسطح", "م2", "2100"],
    ["2", "خرسانة نظافة", "م3", "40"],
    ["", "بالمتر الطولي توريد وتركيب مواسير", "", ""],
    ["3", "قطر 2 بوصة", "م.ط", "10"],
    ["4", "قطر 4 بوصة", "م.ط", "80"],
  ];
  const result = rowsToSections(rows, { ref: 0, description: 1, unit: 2, quantity: 3 }, 0, "Works");
  assert.equal(result.sections.length, 1);
  const lines = result.sections[0].lines;
  assert.match(lines[0].description, /^بالمتر المسطح: توريد .* مما جميعه بالمتر المسطح$/);
  assert.equal(lines[0].quantity, "2100");
  assert.equal(lines[1].description, "خرسانة نظافة");
  assert.equal(lines[2].description, "بالمتر الطولي توريد وتركيب مواسير قطر 2 بوصة");
  assert.equal(lines[3].description, "بالمتر الطولي توريد وتركيب مواسير قطر 4 بوصة");
});

test("lines before any section title go into the fallback section", () => {
  const result = rowsToSections(
    [["1", "Paint", "m2", "40"]],
    { ref: 0, description: 1, unit: 2, quantity: 3 },
    0,
    "General",
  );
  assert.equal(result.sections[0].title, "General");
});

test("pasted Excel rows split on tabs and line ends", () => {
  assert.deepEqual(pastedRows("1\tPaint\tm2\t40\r\n2\tTiles\tm2\t10\r\n"), [
    ["1", "Paint", "m2", "40"],
    ["2", "Tiles", "m2", "10"],
  ]);
});

test("warnings point at lines but never block, and counts add provisional sums exactly", () => {
  const sheet = {
    title: "BOQ",
    currency: "EGP",
    sections: [
      newSection("A", [
        newLine({ description: "Paint", quantity: "0" }),
        newLine({ description: "paint", quantity: "5" }),
        newLine({ description: "", quantity: "1" }),
        newLine({ description: "Connections", kind: "provisional", amount: "450000.5", quantity: "1" }),
        newLine({ description: "Day work", kind: "rateOnly", quantity: "4" }),
      ]),
    ],
  };
  const kinds = sheetWarnings(sheet).map((warning) => warning.kind);
  assert.deepEqual(kinds, ["no-quantity", "repeated", "no-description"]);
  assert.equal(sheetCounts(sheet).provisionalMinor, 45000050n);
  const api = sheetForApi(sheet);
  assert.equal(api.sections[0].lines[4].quantity, null);
  assert.equal(api.sections[0].lines[0].amount, null);
});

test("the Excel file opens with the right rows, a formula per line and hidden line ids", async () => {
  const line = newLine({ ref: "1.01", description: "حفر & ردم <عميق>", unit: "م3", quantity: "1250.5" });
  const provisional = newLine({
    ref: "2.01",
    description: "Connections",
    unit: "LS",
    quantity: "1",
    kind: "provisional",
    amount: "450000.5",
  });
  const sheet = {
    title: "مقايسة",
    currency: "EGP",
    sections: [newSection("أعمال الحفر", [line]), newSection("Provisional", [provisional])],
  };
  const labels = {
    sheetName: "BOQ",
    currency: "Currency",
    no: "No.",
    description: "Description",
    unit: "Unit",
    quantity: "Quantity",
    rate: "Rate",
    amount: "Amount",
    lineId: "Line id",
    subtotal: "Subtotal",
    grandTotal: "Grand total",
    provisional: "provisional sum",
    rateOnly: "rate only",
  };
  const bytes = sheetToXlsx(sheet, labels, true);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const sheets = await readExcelFile(Buffer.from(bytes));
  const rows = sheets[0].data;
  assert.equal(rows[0][0], "مقايسة");
  assert.deepEqual(rows[2].slice(0, 7), ["No.", "Description", "Unit", "Quantity", "Rate", "Amount", "Line id"]);
  assert.equal(rows[3][1], "أعمال الحفر");
  assert.equal(rows[4][0], "1.01");
  assert.equal(rows[4][1], "حفر & ردم <عميق>");
  assert.equal(rows[4][3], 1250.5);
  assert.equal(rows[4][6], line.id);
  const provisionalRow = rows.find((row) => row[6] === provisional.id);
  assert.equal(provisionalRow[5], 450000.5);
  assert.match(String(provisionalRow[1]), /provisional sum/);

  // A sheet read back gives the same lines.
  const guess = guessColumns(rows);
  const again = rowsToSections(rows, guess.columns, guess.headerRow + 1, "Works");
  assert.deepEqual(
    again.sections.flatMap((section) => section.lines.map((item) => [item.ref, item.quantity])),
    [
      ["1.01", "1250.5"],
      ["2.01", "1"],
    ],
  );
});

test("bidder amounts are exact and rounded half up; provisional sums count, rate-only lines do not", () => {
  assert.equal(lineAmount("2.5", "0.33"), "0.83");
  assert.equal(lineAmount("1250.5", "125.5"), "156937.75");
  assert.equal(lineAmount("0.001", "0.01"), "0.00");
  const item = newLine({ ref: "1", description: "a", unit: "m3", quantity: "10" });
  const second = newLine({ ref: "2", description: "b", unit: "m2", quantity: "2.5" });
  const provisional = newLine({ ref: "3", description: "c", kind: "provisional", quantity: "1", amount: "50000" });
  const rateOnly = newLine({ ref: "4", description: "d", kind: "rateOnly" });
  const sheet = {
    title: "x",
    currency: "EGP",
    sections: [newSection("A", [item, second]), newSection("B", [provisional, rateOnly])],
  };
  const first = pricedTotals(sheet, { [item.id]: "125.5", [rateOnly.id]: "30" });
  assert.equal(first.total, "51255.00");
  assert.deepEqual(first.missing, [second.id]);
  const done = pricedTotals(sheet, { [item.id]: "125.5", [second.id]: "0.33", [rateOnly.id]: "30" });
  assert.equal(done.total, "51255.83");
  assert.equal(done.sections[sheet.sections[0].id], "1255.83");
  assert.deepEqual(done.missing, []);
});

test("a priced copy of the app's Excel is read back by line id, and every doubt is reported", async () => {
  const item = newLine({ ref: "1", description: "a", unit: "m3", quantity: "10" });
  const second = newLine({ ref: "2", description: "b", unit: "m2", quantity: "4" });
  const third = newLine({ ref: "3", description: "c", unit: "m2", quantity: "1" });
  const fourth = newLine({ ref: "4", description: "d", unit: "m2", quantity: "1" });
  const provisional = newLine({ ref: "5", description: "e", kind: "provisional", quantity: "1", amount: "100" });
  const sheet = {
    title: "x",
    currency: "EGP",
    sections: [newSection("A", [item, second, third, fourth, provisional])],
  };
  const labels = {
    sheetName: "BOQ",
    currency: "Currency",
    no: "No.",
    description: "Description",
    unit: "Unit",
    quantity: "Quantity",
    rate: "Rate",
    amount: "Amount",
    lineId: "Line id",
    subtotal: "Subtotal",
    grandTotal: "Total",
    provisional: "provisional sum",
    rateOnly: "rate only",
  };
  // The download carries the rates already saved.
  const sheets = await readExcelFile(Buffer.from(sheetToXlsx(sheet, labels, false, { [item.id]: "12.5" })));
  const rows = sheets[0].data.map((row) => [...row]);
  const rowOf = (id) => rows.findIndex((row) => row[6] === id);
  assert.equal(rows[rowOf(item.id)][4], 12.5);
  // The bidder fills the rest in Excel: one amount typed by hand, one rate with too many decimals, one left empty,
  // one quantity changed, and one line deleted.
  rows[rowOf(second.id)][4] = 20;
  rows[rowOf(second.id)][5] = 90;
  rows[rowOf(third.id)][4] = "7.456";
  rows[rowOf(third.id)][3] = 2;
  rows.splice(rowOf(fourth.id), 1);
  const read = readPricedRows(rows, sheet);
  assert.equal(read.ok, true);
  assert.deepEqual(read.rates, { [item.id]: "12.5", [second.id]: "20", [third.id]: "7.46" });
  const kinds = read.report.map((entry) => [entry.lineId, entry.kind]);
  assert.deepEqual(kinds, [
    [second.id, "amount-differs"],
    [third.id, "quantity-changed"],
    [third.id, "rounded"],
    [fourth.id, "line-missing"],
  ]);
  assert.deepEqual(readPricedRows([["a", "b"]], sheet), { ok: false, reason: "no-line-ids" });
});

test("comparison marks the lowest rate and rates far from the middle, and downloads as Excel", async () => {
  const lines = [
    { id: "l1", ref: "1", description: "Concrete", unit: "m3", quantity: "10", kind: "item", amount: null },
    { id: "l2", ref: "2", description: "PS", unit: "LS", quantity: "1", kind: "provisional", amount: "500" },
  ];
  const bid = (bidId, rate, total) => ({
    bidId,
    companyLabel: `Co ${bidId}`,
    status: "priced",
    total,
    lines: { l1: { rate, amount: lineAmount("10", rate) }, l2: { rate: null, amount: "500.00" } },
    sections: { s1: total },
  });
  const data = {
    currency: "EGP",
    viewer: { lineByLine: true },
    sheet: { title: "BOQ", sections: [{ id: "s1", title: "Works", lines }] },
    // Middle rate 100: 60 is 40% below, 125 is 25% above (not flagged), 100 equals.
    bids: [
      bid("a", "100", "1500.00"),
      bid("b", "60", "1100.00"),
      bid("c", "125", "1750.00"),
      { bidId: "d", companyLabel: "PDF", status: "not-from-sheet" },
    ],
  };
  const marks = comparisonMarks(data);
  assert.deepEqual(marks.l1, { lowest: ["b"], outliers: ["b"], median: "100.00" });
  assert.equal(marks.l2, undefined);
  const labels = {
    sheetName: "Comparison",
    currency: "Currency",
    no: "No.",
    description: "Description",
    unit: "Unit",
    quantity: "Qty",
    rate: "Rate",
    amount: "Amount",
    lineId: "id",
    subtotal: "Subtotal",
    grandTotal: "Total",
    provisional: "PS",
    rateOnly: "Rate only",
    lowestKey: "Lowest",
    outlierKey: "Far",
  };
  const sheets = await readExcelFile(Buffer.from(comparisonToXlsx(data, labels, true)));
  const rows = sheets[0].data;
  assert.deepEqual(rows[2].slice(4), ["Co a", null, "Co b", null, "Co c", null]);
  const line = rows.find((row) => row[0] === "1");
  assert.deepEqual(line.slice(3), [10, 100, 1000, 60, 600, 125, 1250]);
  const total = rows.find((row) => row[1] === "Total");
  assert.deepEqual([total[5], total[7], total[9]], [1500, 1100, 1750]);
});

test("cheapest per category and the warning on a low bid with empty lines", () => {
  const bid = (bidId, total, a, b, extra) => ({
    bidId,
    companyLabel: `Co ${bidId}`,
    status: "priced",
    total,
    totalMinor: Math.round(Number(total) * 100),
    sections: { s1: a, s2: b },
    lines: {},
    emptyLines: 0,
    notAddedLines: 0,
    adjustedTotal: total,
    emptyBySection: {},
    ...extra,
  });
  const data = {
    currency: "EGP",
    viewer: { lineByLine: true },
    sheet: {
      title: "BOQ",
      sections: [
        { id: "s1", title: "Civil", lines: [] },
        { id: "s2", title: "Plumbing", lines: [] },
      ],
    },
    bids: [
      bid("a", "150.00", "100.00", "50.00", { emptyLines: 1, adjustedTotal: "230.00", emptyBySection: { s2: 1 } }),
      bid("b", "210.00", "120.00", "90.00"),
    ],
  };
  const [civil, plumbing] = categoryRows(data);
  assert.deepEqual(
    civil.cells.map((cell) => cell.lowest),
    [true, false],
  );
  assert.deepEqual(
    plumbing.cells.map((cell) => [cell.lowest, cell.lowestComplete, cell.empty]),
    [
      [true, false, 1],
      [false, true, 0],
    ],
  );
  assert.deepEqual(lowBidWarning(data), {
    bidId: "a",
    company: "Co a",
    emptyLines: 1,
    notAddedLines: 0,
    adjustedTotal: "230.00",
    cheaper: { company: "Co b", adjustedTotal: "210.00" },
  });
  assert.equal(lowBidWarning({ ...data, bids: [data.bids[1], bid("c", "300.00", "1.00", "1.00")] }), null);
});
