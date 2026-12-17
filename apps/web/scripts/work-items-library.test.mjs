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

const render = (locale, canEdit = true) =>
  renderToStaticMarkup(
    React.createElement(RatesWorkspace, {
      locale,
      initial: { items, canEdit },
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

test("both languages have the same words, and a name falls back to the other language", () => {
  assert.deepEqual(Object.keys(copyModule.workItemsCopy.ar).sort(), Object.keys(copyModule.workItemsCopy.en).sort());
  assert.equal(workModule.inLanguage("ar", null, "Doors"), "Doors");
  assert.equal(workModule.inLanguage("en", "أبواب", "  "), "أبواب");
  assert.equal(workModule.otherLanguage("en", "أبواب", "Doors"), "أبواب");
  assert.equal(workModule.otherLanguage("en", null, "Doors"), "");
});
