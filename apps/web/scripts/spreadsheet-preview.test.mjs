import {
  columnLetter,
  detectSpreadsheetBytes,
  formatSpreadsheetCell,
  shapeSheets,
} from "../src/lib/files/spreadsheet-preview.mjs";
import { readBoundedPrivateFilePreview } from "../src/lib/tenders/private-file-preview.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const oldExcel = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);

test("workbook bytes are told apart from other files", () => {
  assert.equal(detectSpreadsheetBytes(zip), "xlsx");
  assert.equal(detectSpreadsheetBytes(oldExcel), "xls");
  assert.equal(detectSpreadsheetBytes(new TextEncoder().encode("%PDF-1.7")), null);
});

test("column letters follow Excel", () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter), [
    "A",
    "B",
    "Z",
    "AA",
    "AB",
    "AZ",
    "BA",
    "ZZ",
    "AAA",
  ]);
});

test("empty rows and columns at the end are dropped and big sheets are capped", () => {
  const [sheet] = shapeSheets([
    {
      sheet: "BOQ",
      data: [
        ["Item", "Qty", null, null],
        [1, 20, " ", null],
        [null, null, null, null],
      ],
    },
  ]);
  assert.equal(sheet.name, "BOQ");
  assert.deepEqual(sheet.rows, [
    ["Item", "Qty"],
    [1, 20],
  ]);
  assert.equal(sheet.cutRows, false);

  const big = shapeSheets([{ sheet: "Big", data: Array.from({ length: 5 }, () => [1, 2, 3, 4]) }], {
    maxRows: 2,
    maxColumns: 3,
  })[0];
  assert.equal(big.rows.length, 2);
  assert.equal(big.rows[0].length, 3);
  assert.equal(big.rowCount, 5);
  assert.equal(big.columnCount, 4);
  assert.equal(big.cutRows, true);
  assert.equal(big.cutColumns, true);
});

test("cells show in the reader's language", () => {
  assert.deepEqual(formatSpreadsheetCell(1234567.5, "en"), { text: "1,234,567.5", numeric: true });
  assert.equal(formatSpreadsheetCell(1234567.5, "ar").numeric, true);
  assert.match(formatSpreadsheetCell(1234567.5, "ar").text, /[٠-٩]/);
  assert.equal(formatSpreadsheetCell(new Date(Date.UTC(2026, 11, 17)), "en").text, "17 Dec 2026");
  assert.deepEqual(formatSpreadsheetCell(null, "en"), { text: "", numeric: false });
  assert.deepEqual(formatSpreadsheetCell("خرسانة", "ar"), { text: "خرسانة", numeric: false });
});

test("the shared file reader passes workbooks through only where the page asks", async () => {
  assert.deepEqual(await readBoundedPrivateFilePreview(new Response(zip)), { status: "unsupported" });
  const asked = await readBoundedPrivateFilePreview(new Response(zip), undefined, { spreadsheets: true });
  assert.equal(asked.status, "ready");
  assert.equal(asked.format, "spreadsheet");
  const old = await readBoundedPrivateFilePreview(new Response(oldExcel), undefined, { spreadsheets: true });
  assert.equal(old.format, "spreadsheet");
});

test("both previews that list Excel files use the viewer", async () => {
  const tender = await readFile(
    new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx", import.meta.url),
    "utf8",
  );
  const register = await readFile(
    new URL(
      "../src/app/(main)/dashboard/projects/[projectId]/documents/project-document-register.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(tender, /spreadsheets: true/);
  assert.match(tender, /<SpreadsheetPreview/);
  assert.match(register, /<SpreadsheetPreview/);
});
