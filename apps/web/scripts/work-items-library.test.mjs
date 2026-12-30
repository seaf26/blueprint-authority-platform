import React from "react";

import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

/** Spec 359 part 2: the work-items library page (category tree, both languages, read-only view). */
const require = createRequire(import.meta.url);

function loadTypescript(path, mocks = {}) {
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loaded = { exports: {} };
  const localRequire = (name) => mocks[name] ?? require(name);
  new Function("require", "module", "exports", outputText)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

const native =
  (name) =>
  ({ children, asChild: _asChild, ...props }) =>
    React.createElement(name, props, children);

const copyModule = loadTypescript(new URL("../src/lib/i18n/work-items-copy.ts", import.meta.url));
const ratesModule = loadTypescript(new URL("../src/lib/company/rates.ts", import.meta.url), {
  "@/lib/boq-csv.mjs": { parseCsv: () => [] },
});
const workModule = loadTypescript(new URL("../src/lib/company/work-items.ts", import.meta.url), {
  "./rates": ratesModule,
});
const boqSheet = await import("../src/lib/boq-sheet.mjs");
const excelModule = loadTypescript(new URL("../src/lib/company/work-items-excel.ts", import.meta.url));
const { RatesWorkspace } = loadTypescript(
  new URL("../src/app/(main)/dashboard/company/rates/rates-workspace.tsx", import.meta.url),
  {
    "@/components/ui/button": { Button: native("button") },
    "@/components/ui/card": {
      Card: native("section"),
      CardContent: native("div"),
      CardHeader: native("header"),
      CardTitle: native("h3"),
    },
    "@/lib/company/rates": ratesModule,
    "@/lib/company/work-items": workModule,
    "@/lib/company/work-items-excel": excelModule,
    "@/lib/boq-sheet.mjs": boqSheet,
    "@/lib/i18n/work-items-copy": copyModule,
  },
);

const group = (id, csiCode, nameAr, nameEn, extra = {}) => ({
  id,
  starter: true,
  csiCode,
  nameAr,
  nameEn,
  notes: null,
  active: true,
  recordVersion: 1,
  ...extra,
});
const tree = {
  canEdit: true,
  notGroupedCount: 1,
  categories: [
    {
      ...group("c1", "03", "أعمال الخرسانة", "Concrete works"),
      subcategories: [
        {
          ...group("s1", "03 30 00", "خرسانة مسلحة", "Cast-in-place reinforced concrete"),
          categoryId: "c1",
          itemCount: 1,
        },
        {
          ...group("s2", "03 40 00", "خرسانة سابقة الصب", "Precast concrete", { active: false }),
          categoryId: "c1",
          itemCount: 0,
        },
      ],
    },
  ],
};
const item = (id, code, subcategoryId, descriptionAr, descriptionEn) => ({
  id,
  code,
  subcategoryId,
  description: descriptionAr ?? descriptionEn,
  descriptionAr,
  descriptionEn,
  nameAr: null,
  nameEn: null,
  unit: "m3",
  defaultQuantity: null,
  discipline: null,
  crew: null,
  outputPerDay: null,
  notes: null,
  parts: [],
  cost: { material: 0, labour: 0, equipment: 0, total: 0 },
  recordVersion: 1,
  updatedAt: "",
  active: true,
});
const items = [
  item("i1", "RC-01", "s1", "خرسانة مسلحة للأعمدة", "Reinforced concrete for columns"),
  item("i2", "OLD-07", null, null, "Supply and fix steel door"),
];

const render = (locale, canEdit = true, canSeeCosts = true, shown = items) =>
  renderToStaticMarkup(
    React.createElement(RatesWorkspace, {
      locale,
      initial: { items: shown, canEdit, canSeeCosts },
      initialTree: { ...tree, canEdit },
    }),
  );

test("the Arabic page shows the tree in Arabic with CSI codes, hides switched-off rows and lists Not grouped", () => {
  const html = render("ar");
  assert.match(html, /أعمال الخرسانة/);
  assert.match(html, /03 30 00/);
  assert.match(html, /خرسانة مسلحة للأعمدة/);
  assert.match(html, /Reinforced concrete for columns/, "the other language shows small under the main one");
  assert.match(html, /غير مصنف/);
  assert.doesNotMatch(html, /سابقة الصب/, "switched-off subcategories are hidden until asked for");
  assert.match(html, /إضافة باب/);
});

test("the English page leads with English and a read-only viewer gets no edit buttons", () => {
  const html = render("en", false);
  assert.match(html, /Concrete works/);
  assert.match(html, /Cast-in-place reinforced concrete/);
  assert.match(html, /You can read the library/);
  assert.doesNotMatch(html, />Add category</);
  assert.doesNotMatch(html, />Edit</);
});

test("site people and document controllers read the library with no costs and are told why; readers who may see costs do", () => {
  const priced = { ...items[0], cost: { material: 44100, labour: 1554, equipment: 0, total: 45654 } };
  assert.match(render("en", false, true, [priced]), /45,654\.00/);
  for (const [locale, note] of [
    ["en", /Costs are not shown to site managers, site engineers and document controllers/],
    ["ar", /لا تظهر التكاليف لمدير الموقع ومهندس الموقع ومراقب الوثائق/],
  ]) {
    const html = render(locale, false, false, [{ ...priced, parts: [], cost: null }]);
    assert.match(html, /RC-01/);
    assert.match(html, note);
    assert.doesNotMatch(html, /Direct cost|التكلفة المباشرة/);
    assert.doesNotMatch(render(locale, false, true, [priced]), note);
  }
});

test("price build-ups leave the menu of site people and document controllers only", () => {
  const { sidebarItemsFor } = loadTypescript(new URL("../src/navigation/sidebar/sidebar-items.ts", import.meta.url), {
    "@/lib/i18n/dashboard-locale": loadTypescript(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url)),
  });
  const urls = (...roles) =>
    JSON.stringify(
      sidebarItemsFor(
        "en",
        ["Contractor"],
        roles.map((roleId) => ({ roleId, permissionIds: ["contract.read"] })),
      ),
    );
  const buildups = /company\/price-buildups/;
  for (const role of ["contractor-site-manager", "contractor-site-engineer", "contractor-document-controller"]) {
    assert.doesNotMatch(urls(role), buildups);
    assert.match(urls(role), /company\/rates/);
    assert.match(urls(role, "contractor-director"), buildups);
  }
  assert.match(urls("contractor-buyer"), buildups);
  assert.match(urls("contractor-estimator"), buildups);
  assert.match(urls(), buildups);
});

test("both languages have the same words, and a name falls back to the other language", () => {
  assert.deepEqual(Object.keys(copyModule.workItemsCopy.ar).sort(), Object.keys(copyModule.workItemsCopy.en).sort());
  assert.equal(workModule.inLanguage("ar", null, "Doors"), "Doors");
  assert.equal(workModule.inLanguage("en", "أبواب", "  "), "أبواب");
  assert.equal(workModule.otherLanguage("en", "أبواب", "Doors"), "أبواب");
  assert.equal(workModule.otherLanguage("en", null, "Doors"), "");
});

test("the Excel download reads back into the same rows, and the Key column is hidden", async () => {
  const { IMPORT_FIELDS, EXCEL_HEADER, libraryTable, readSheetRows } = excelModule;
  const header = IMPORT_FIELDS.map((field) => EXCEL_HEADER[field]);
  const table = libraryTable(items, tree.categories);
  assert.deepEqual(
    table.map((row) => row[0]),
    ["RC-01", "OLD-07"],
    "grouped items first, not grouped last",
  );
  const bytes = boqSheet.tableToXlsx("Work items", header, table, { rtl: true, hidden: [11] });
  const { default: readExcelFile } = await import("read-excel-file/node");
  const sheets = await readExcelFile(Buffer.from(bytes));
  const read = readSheetRows(sheets[0].data);
  assert.equal(read.ok, true);
  assert.deepEqual(read.columns, [...IMPORT_FIELDS]);
  assert.equal(read.rows[0].line, 2);
  assert.equal(read.rows[0].code, "RC-01");
  assert.equal(read.rows[0].categoryEn, "Concrete works");
  assert.equal(read.rows[0].csiCode, "03 30 00");
  assert.equal(read.rows[0].key, "i1");
  assert.equal(read.rows[1].subcategoryAr, null);
  assert.match(new TextDecoder().decode(bytes), /hidden="1"/);
});

test("a company's own sheet is matched loosely, and a single description column takes the language of its text", () => {
  const { readSheetRows } = excelModule;
  const own = readSheetRows([
    ["Rates 2026"],
    [],
    ["Item No", "Description", "UOM", "Qty", "Sub-category", "CSI"],
    ["A-1", "حفر في تربة عادية", "م3", "1,200", "الحفر", "31 23 16"],
    [null, null, null, null, null, null],
    [101, "ردم بناتج الحفر", "م3", 50, null, null],
  ]);
  assert.equal(own.ok, true);
  assert.deepEqual(own.columns, ["code", "descriptionAr", "unit", "defaultQuantity", "subcategoryAr", "csiCode"]);
  assert.deepEqual(
    own.rows.map((row) => [row.line, row.code, row.defaultQuantity]),
    [
      [4, "A-1", "1,200"],
      [6, "101", 50],
    ],
  );
  assert.deepEqual(
    readSheetRows([
      ["Description", "Unit"],
      ["x", "m"],
    ]),
    { ok: false, reason: "noCode" },
  );
  assert.deepEqual(
    readSheetRows([
      ["Code", "Unit"],
      ["x", "m"],
    ]),
    { ok: false, reason: "noDescription" },
  );
  assert.deepEqual(readSheetRows([["الكود", "البيان"]]), { ok: false, reason: "empty" });
});

test("every API problem word and file reason has text in both languages", () => {
  const problems = [
    "notText",
    "tooLong",
    "codeBad",
    "codeTwice",
    "codeTaken",
    "csiBad",
    "quantityBad",
    "keyUnknown",
    "descriptionMissing",
    "unitMissing",
    "subcategoryMissing",
    "subcategoryNameMissing",
    "subcategoryUnclear",
    "categoryMissing",
    "groupOff",
  ];
  for (const locale of ["en", "ar"]) {
    const words = copyModule.workItemsCopy[locale];
    assert.deepEqual(Object.keys(words.problems).sort(), [...problems].sort());
    assert.deepEqual(Object.keys(words.readProblems).sort(), [
      "empty",
      "noCode",
      "noDescription",
      "notExcel",
      "tooMany",
    ]);
    assert.deepEqual(Object.keys(words.fields).sort(), [...excelModule.IMPORT_FIELDS].sort());
  }
});

// Spec 359 part 4: the library inside the tender BOQ sheet.
const boqLibraryCopyModule = loadTypescript(new URL("../src/lib/i18n/boq-library-copy.ts", import.meta.url));
const boqLibrary = loadTypescript(
  new URL("../src/app/(main)/dashboard/projects/[projectId]/tenders/new/boq-library.tsx", import.meta.url),
  {
    "@/components/ui/button": { Button: native("button") },
    "@/lib/company/rates": ratesModule,
    "@/lib/company/work-items": workModule,
    "@/lib/i18n/boq-library-copy": boqLibraryCopyModule,
    "@/lib/i18n/dashboard-locale": {
      interpolate: (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? "")),
    },
  },
);
const readyLibrary = { status: "ready", items, categories: tree.categories, canEdit: true };

test("the BOQ picker lists switched-on library items by category in the reader's language", () => {
  const html = renderToStaticMarkup(
    React.createElement(boqLibrary.LibraryPicker, {
      locale: "ar",
      library: readyLibrary,
      room: 10,
      onAdd: () => undefined,
      onClose: () => undefined,
    }),
  );
  assert.match(html, /إضافة بنود من مكتبتك/);
  assert.match(html, /أعمال الخرسانة › خرسانة مسلحة/);
  assert.match(html, /03 30 00/);
  assert.match(html, /RC-01/);
  assert.match(html, /خرسانة مسلحة للأعمدة/);
  assert.match(html, /OLD-07/, "not grouped items can be picked too");
  assert.doesNotMatch(html, /سابقة الصب/, "switched-off subcategories are not offered");
});

test("saving a typed line offers only switched-on subcategories and both languages have the same words", () => {
  const html = renderToStaticMarkup(
    React.createElement(boqLibrary.SaveToLibrary, {
      locale: "en",
      library: readyLibrary,
      line: { description: "Waterproofing membrane 4 mm", unit: "m2" },
      onSaved: () => undefined,
      onClose: () => undefined,
    }),
  );
  assert.match(html, /Save this line to your library/);
  assert.match(html, /03 30 00 · Cast-in-place reinforced concrete/);
  assert.doesNotMatch(html, /Precast/);
  assert.match(html, /Waterproofing membrane 4 mm/);
  const { en, ar } = boqLibraryCopyModule.boqLibraryCopy;
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
});

test("a section title carries both category names and fits the tender's 128-character limit", () => {
  assert.equal(
    workModule.categoryTitle({ nameAr: "أعمال الخرسانة", nameEn: "Concrete works" }),
    "Concrete works / أعمال الخرسانة",
  );
  assert.equal(workModule.categoryTitle({ nameAr: "أعمال الخرسانة", nameEn: null }), "أعمال الخرسانة");
  assert.equal(workModule.categoryTitle({ nameAr: "س".repeat(100), nameEn: "E".repeat(100) }, 128).length, 128);
});
