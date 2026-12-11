import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const panel = read("../src/app/(main)/dashboard/company/price-buildups/[buildupId]/boq-rate-suggestions.tsx");
const editor = read("../src/app/(main)/dashboard/company/price-buildups/[buildupId]/buildup-editor.tsx");
const route = read("../src/app/api/company/price-buildups/[buildupId]/rate-suggestions/route.ts");

test("only wording and units are sent: never quantities, costs or rates", () => {
  const body = panel.slice(panel.indexOf("lines: batch.map("), panel.indexOf("}),\n        }),"));
  assert.match(body, /line: line\.index/);
  assert.doesNotMatch(body, /quantity|manualRate|rate:|cost/);
  assert.match(route, /\["line", "ref", "description", "unit"\]\.includes\(key\)/);
});

test("the editor shows suggestions only to editors and applies them one by one or with Accept all", () => {
  assert.match(editor, /\{editable \? \(\s*<BoqSuggestPanel/);
  assert.match(editor, /editable && openSuggestions\[index\] \?/);
  // Each suggestion gets its own full-width row under its line.
  assert.match(editor, /<td className="px-1 pb-2" colSpan=\{9\}>\s*<BoqLineSuggestion/);
  assert.match(editor, /onAccept=\{\(\) => acceptSuggestions\(\[index\]\)\}/);
  assert.match(editor, /onAcceptAll=\{\(\) => acceptSuggestions\(Object\.keys\(openSuggestions\)\.map\(Number\)\)\}/);
  // A suggestion only applies while its line keeps the wording it was made for.
  assert.match(
    editor,
    /lines\[Number\(at\)\]\?\.description === item\.description && !lines\[Number\(at\)\]\?\.rateItemId/,
  );
  // Accepting fills the line in the browser; nothing is sent to save it.
  assert.doesNotMatch(panel, /price-buildups\/\$\{encodeURIComponent\(buildupId\)\}`,\s*\{\s*method: "PUT"/);
});

test("the panel is hidden unless the API says the AI is on for this person", () => {
  assert.match(panel, /result\?\.status === "ready" && result\.available === true\) setRemaining/);
  assert.match(panel, /if \(remaining === null\) return null;/);
});

test("English and Arabic words match", () => {
  const block = (from, to) => panel.slice(panel.indexOf(from) + from.length, panel.indexOf(to));
  const names = (text) => [...text.matchAll(/^\s+"?([\w-]+)"?: /gm)].map((match) => match[1]).sort();
  assert.deepEqual(names(block("  en: {", "  ar: {")), names(block("  ar: {", "} as const;")));
});
