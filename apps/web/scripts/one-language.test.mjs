import assert from "node:assert/strict";
import test from "node:test";

import { oneLanguage } from "../src/lib/i18n/one-language.mjs";

test("a title typed in both languages shows the reader's side", () => {
  assert.equal(oneLanguage("Ground Floor Plan – مسقط الدور الأرضي", "en"), "Ground Floor Plan");
  assert.equal(oneLanguage("Ground Floor Plan – مسقط الدور الأرضي", "ar"), "مسقط الدور الأرضي");
  assert.equal(oneLanguage("التجمع الخامس – Fifth Settlement, New Cairo", "en"), "Fifth Settlement, New Cairo");
  assert.equal(oneLanguage("Blinding C15, 10 cm | خرسانة عادية C15", "ar"), "خرسانة عادية C15");
});

test("anything else is left as written", () => {
  for (const text of ["Plan – Level 2", "مسقط – الدور الأرضي", "A – B – مسقط", "Structural plan · 1:100", ""]) {
    assert.equal(oneLanguage(text, "en"), text);
  }
  assert.equal(oneLanguage(null, "en"), null);
});
