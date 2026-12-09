import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dir = "src/app/(main)/dashboard/site/drawing-markup";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const api = "src/app/api/contracts/[contractId]/field-documents/[shopDrawingId]/compare-sources";

test("the compare routes only carry the session and pass the API's answer on", () => {
  const list = read(`${api}/route.ts`);
  assert.match(list, /callMarkupApi\(session\.handle, path, "GET"\)/);
  assert.match(list, /compare-sources`/);
  const content = read(`${api}/[kind]/[sourceId]/content/route.ts`);
  assert.match(content, /kind !== "earlier" && kind !== "design"/, "only the two known kinds are passed on");
  assert.match(content, /validIds\(contractId, shopDrawingId, sourceId\)/);
  assert.match(content, /"Cache-Control": "private, no-store, max-age=0"/);
  assert.match(content, /new Response\(result\.response\.body/, "the file is streamed, not buffered");
});

test("compare shows two sheets on one page and zoom, scrolling together, marks only on the current one", () => {
  const compare = read(`${dir}/markup-compare.tsx`);
  assert.match(compare, /md:flex-row/, "side by side on wide screens");
  assert.match(compare, /flex-col/, "stacked on a phone");
  assert.match(compare, /markups=\{\[\]\}/, "the other file has no marks");
  assert.match(compare, /follow\(left, right\)/);
  assert.match(compare, /follow\(right, left\)/);
  assert.match(compare, /Math\.min\(page, pdf\.numPages\)/, "a shorter file stays on its last page and says so");
  assert.match(compare, /event\.stopPropagation\(\)/, "Escape closes compare, not the whole viewer");
  assert.match(compare, /destroy\(\)/, "the other file is released when it is changed or closed");
  const viewer = read(`${dir}/field-drawing-viewer.tsx`);
  assert.match(
    viewer,
    /disabled=\{editing \|\| documentState\.status !== "ready"\}\s+onClick=\{\(\) => setComparing\(true\)\}/,
  );
});

test("compare wording exists in English and Arabic with every key in both", () => {
  const copy = read(`${dir}/viewer-copy.ts`);
  const keys = [
    "compare",
    "compareTitle",
    "compareWith",
    "compareCurrent",
    "compareEarlier",
    "compareDesign",
    "compareLoading",
    "compareNone",
    "compareFailed",
    "compareOpening",
    "compareSourceFailed",
    "compareNoPage",
  ];
  for (const key of keys)
    assert.equal(copy.split(new RegExp(`\n    ${key}: `)).length - 1, 2, `${key} in both languages`);
});
