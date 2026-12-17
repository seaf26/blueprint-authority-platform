import readExcelFile from "read-excel-file/node";

import {
  guessColumns,
  newLine,
  newSection,
  pastedRows,
  readDecimal,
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
