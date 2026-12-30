import {
  columnChoices,
  dateOrder,
  findColumns,
  parseCsv,
  readCsv,
  readMoney,
  readStatement,
  readStatementDay,
  statementGap,
} from "../src/lib/company/bank-statement.mjs";
import assert from "node:assert/strict";
import test from "node:test";

// Spec 384: reading a bank statement in the browser. Every figure here is made up.
const read = (rows, more = {}) => {
  const found = findColumns(rows);
  return readStatement(rows, { ...found, ...more });
};
const amounts = (result) => result.rows.map((row) => row.amountMinor);

test("money is read from its digits, to the piastre, and what is unclear is refused", () => {
  const minor = (cell) => readMoney(cell)?.minor;
  assert.equal(minor("1,234,567.89"), 123456789);
  assert.equal(minor("١٬٢٣٤٫٥٠"), 123450);
  assert.equal(minor("(400.00)"), -40000);
  assert.equal(minor("400-"), -40000);
  assert.equal(minor("−400"), -40000);
  assert.equal(minor("EGP 2,000"), 200000);
  assert.equal(minor("2000 ج.م"), 200000);
  assert.equal(minor(0.1 + 0.2), 30);
  assert.equal(minor(1234567.89), 123456789);
  assert.equal(minor(71164000.01), 7116400001);
  assert.deepEqual(readMoney("500.00 DR"), { minor: 50000, side: "out" });
  assert.deepEqual(readMoney("500.00 CR"), { minor: 50000, side: "in" });
  for (const empty of [null, "", "  ", "-", "—"]) assert.equal(readMoney(empty), null, String(empty));
  for (const bad of ["1.234,50", "12,50", "1.234", 1.005, "abc", "12 Nov", true, "9".repeat(20)])
    assert.equal(readMoney(bad), false, String(bad));
});

test("days are read day first, unless the file itself shows the month first", () => {
  assert.equal(readStatementDay("05/11/2026"), "2026-11-05");
  assert.equal(readStatementDay("05/11/2026", true), "2026-05-11");
  assert.equal(readStatementDay("٥/١١/٢٠٢٦"), "2026-11-05");
  assert.equal(readStatementDay("5-Nov-26"), "2026-11-05");
  assert.equal(readStatementDay("5 نوفمبر 2026"), "2026-11-05");
  assert.equal(readStatementDay("2026-11-05T10:20:00"), "2026-11-05");
  assert.equal(readStatementDay("05/11/2026 14:22"), "2026-11-05");
  assert.equal(readStatementDay("20261105"), "2026-11-05");
  assert.equal(readStatementDay(new Date("2026-11-05T00:00:00Z")), "2026-11-05");
  for (const bad of ["31/02/2026", "05/11", 46331, "100200300", "", null])
    assert.equal(readStatementDay(bad), null, String(bad));
  assert.deepEqual(dateOrder(["05/11/2026", "06/11/2026"]), { monthFirst: false, sure: false });
  assert.deepEqual(dateOrder(["05/11/2026", "13/11/2026"]), { monthFirst: false, sure: true });
  assert.deepEqual(dateOrder(["11/05/2026", "11/13/2026"]), { monthFirst: true, sure: true });
  assert.deepEqual(dateOrder(["13/11/2026", "11/13/2026", "01/02/2026"]), { monthFirst: false, sure: false });
  assert.deepEqual(dateOrder(["2026-11-05"]), { monthFirst: false, sure: true });
});

test("an English statement with titles above it, a running balance and a total", () => {
  const rows = parseCsv(
    [
      "Synthetic Bank",
      "Account Number,100200300400",
      'Opening Balance,,,,,"7,440,800.00"',
      "Date,Description,Reference,Debit,Credit,Balance",
      '21/11/2026,"Transfer to Delta Steel, Cairo",T-900,"324,000.00",,"7,116,800.00"',
      '30/11/2026,Account keeping,,400.00,,"7,116,400.00"',
      ',Total,,"324,400.00",,',
      'Closing Balance,,,,,"7,116,400.00"',
    ].join("\r\n"),
  );
  const result = read(rows);
  assert.equal(result.status, "ready");
  assert.deepEqual(amounts(result), [-32400000, -40000]);
  assert.deepEqual(
    [result.openingMinor, result.closingMinor, result.from, result.to, result.leftOut],
    [744080000, 711640000, "2026-11-21", "2026-11-30", 1],
  );
  assert.equal(result.rows[0].description, "Transfer to Delta Steel, Cairo");
  assert.equal(result.rows[0].reference, "T-900");
  assert.ok(result.rows.every((row) => row.problems.length === 0));
  assert.equal(statementGap(result.openingMinor, result.closingMinor, result.rows), 0);
});

test("an Arabic statement, newest first, gives the same rows in order", () => {
  const rows = [
    ["التاريخ", "البيان", "رقم المرجع", "مدين", "دائن", "الرصيد"],
    ["٣٠/١١/٢٠٢٦", "مصروفات بنكية", "", "٤٠٠٫٠٠", "", "٧٬١١٦٬٤٠٠٫٠٠"],
    ["٢١/١١/٢٠٢٦", "تحويل", "T-900", "٣٢٤٬٠٠٠٫٠٠", "", "٧٬١١٦٬٨٠٠٫٠٠"],
  ];
  const result = read(rows);
  assert.deepEqual(amounts(result), [-32400000, -40000]);
  assert.equal(result.openingMinor, 744080000);
  assert.equal(result.closingMinor, 711640000);
  assert.deepEqual(
    result.rows.map((row) => row.line),
    [3, 2],
  );
});

test("within one day the running balance shows which row came first", () => {
  const rows = [
    ["Date", "Details", "Withdrawals", "Deposits", "Balance"],
    ["05/11/2026", "Second", 30, null, 120],
    ["05/11/2026", "First", null, 50, 150],
  ];
  const result = read(rows);
  assert.deepEqual(
    result.rows.map((row) => row.description),
    ["First", "Second"],
  );
  assert.equal(result.openingMinor, 10000);
  assert.equal(result.closingMinor, 12000);
});

test("one amount column works with a sign, with DR and CR, and with a type column", () => {
  const head = ["Date", "Narrative", "Amount"];
  assert.deepEqual(amounts(read([head, ["05/11/2026", "a", "-10.00"], ["06/11/2026", "b", "20.00"]])), [-1000, 2000]);
  assert.deepEqual(
    amounts(read([head, ["05/11/2026", "a", "10.00 DR"], ["06/11/2026", "b", "20.00 CR"]])),
    [-1000, 2000],
  );
  const typed = read([
    [...head, "Dr/Cr"],
    ["05/11/2026", "a", "10.00", "D"],
    ["06/11/2026", "b", "20.00", "C"],
    ["07/11/2026", "c", "5.00", "?"],
  ]);
  assert.deepEqual(amounts(typed), [-1000, 2000, null]);
  assert.deepEqual(typed.rows[2].problems, ["side"]);
});

test("a doubtful row is marked, never dropped and never guessed", () => {
  const rows = [
    ["Date", "Description", "Debit", "Credit", "Balance"],
    ["05/11/2026", "Good", "10.00", "", "90.00"],
    ["soon", "No day", "10.00", "", "80.00"],
    ["06/11/2026", "Both", "10.00", "5.00", "75.00"],
    ["07/11/2026", "Odd amount", "12,5", "", "62.50"],
    ["08/11/2026", "No amount", "", "", ""],
    ["09/11/2026", "Reversal", "-10.00", "", ""],
    ["10/11/2026", "Good again", "", "1.00", "73.50"],
    ["11/11/2026", "Balance jumps", "1.00", "", "70.00"],
  ];
  const result = read(rows);
  assert.deepEqual(
    result.rows.map((row) => row.problems),
    [[], ["date"], ["both"], ["amount"], ["none"], ["minus"], [], ["balance"]],
  );
  assert.equal(statementGap(result.openingMinor, result.closingMinor, result.rows), null);
  assert.equal(statementGap(10000, 9000, [{ amountMinor: -1100 }]), -100);
});

test("the account number column is never read and never offered", () => {
  const rows = [
    ["Account No", "Date", "Description", "Amount", "رقم الحساب"],
    ["100200300400", "05/11/2026", "Fee", "-1.00", "100200300400"],
  ];
  const { headerRow, columns } = findColumns(rows);
  assert.deepEqual(columns, { on: 1, description: 2, amount: 3 });
  assert.deepEqual(
    columnChoices(rows, headerRow).map((one) => one.index),
    [1, 2, 3],
  );
  assert.doesNotMatch(JSON.stringify(readStatement(rows, { headerRow, columns })), /100200300400/);
});

test("a file without known titles waits for the person to choose the columns", () => {
  const rows = [["05/11/2026", "Fee", "-1.00"]];
  const found = findColumns(rows);
  assert.equal(found.headerRow, -1);
  assert.equal(readStatement(rows, found).status, "columns");
  const result = readStatement(rows, { headerRow: -1, columns: { on: 0, description: 1, amount: 2 } });
  assert.deepEqual(amounts(result), [-100]);
  assert.equal(readStatement([["Date", "Amount"]], findColumns([["Date", "Amount"]])).status, "empty");
  const many = [["Date", "Amount"], ...Array.from({ length: 2001 }, () => ["05/11/2026", "1.00"])];
  assert.equal(read(many).status, "tooMany");
});

test("CSV files with other separators, quotes over two lines and the old Arabic page are read", () => {
  assert.deepEqual(parseCsv("sep=;\r\nDate;Amount\r\n05/11/2026;1,000.00"), [
    ["Date", "Amount"],
    ["05/11/2026", "1,000.00"],
  ]);
  assert.deepEqual(parseCsv('Date\tText\n05/11/2026\t"two\nlines ""here"""'), [
    ["Date", "Text"],
    ["05/11/2026", 'two\nlines "here"'],
  ]);
  // "التاريخ;المبلغ" in windows-1256
  const old = Uint8Array.from([0xc7, 0xe1, 0xca, 0xc7, 0xd1, 0xed, 0xce, 0x3b, 0xc7, 0xe1, 0xe3, 0xc8, 0xe1, 0xdb]);
  assert.deepEqual(readCsv(old), [["التاريخ", "المبلغ"]]);
  assert.deepEqual(readCsv(new TextEncoder().encode("\uFEFFDate,Amount")), [["Date", "Amount"]]);
});
