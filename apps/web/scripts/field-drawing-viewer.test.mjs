import {
  arrowHead,
  clampZoom,
  cloudPath,
  safePixelRatio,
  shapeElements,
  toPage,
  toPixels,
  visibleMarkups,
} from "../src/app/(main)/dashboard/site/drawing-markup/markup-geometry.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const DIR = "app/(main)/dashboard/site/drawing-markup";

test("page points map to sheet pixels and back, clamped to the sheet", () => {
  assert.deepEqual(toPixels([0.5, 0.25], 800, 600), [400, 150]);
  assert.deepEqual(toPage([400, 150], 800, 600), [0.5, 0.25]);
  assert.deepEqual(toPage([-20, 900], 800, 600), [0, 1]);
});

test("each saved shape becomes SVG elements in the saved colour", () => {
  const pin = shapeElements({ type: "pin", points: [[0.5, 0.5]], number: 7, color: "blue" }, 1000, 700);
  assert.equal(pin[0].tag, "circle");
  assert.equal(pin[0].attributes.fill, "#1570ef");
  assert.equal(pin[1].text, "7");
  const arrow = shapeElements(
    {
      type: "arrow",
      points: [
        [0, 0],
        [0.5, 0.5],
      ],
    },
    1000,
    1000,
  );
  assert.deepEqual(
    arrow.map((element) => element.tag),
    ["line", "path"],
  );
  assert.match(arrowHead([0, 0], [100, 0]), /L100 0/);
  assert.match(cloudPath([0, 0], [100, 50]), /^M0 0( A[\d.]+ [\d.]+ 0 0 1 [\d.]+ [\d.]+)+ Z$/);
  const text = shapeElements({ type: "text", points: [[0.1, 0.2]], text: "Check cover" }, 1000, 1000);
  assert.equal(text[0].text, "Check cover");
  assert.equal(
    shapeElements(
      {
        type: "pen",
        points: [
          [0, 0],
          [0.1, 0.1],
          [0.2, 0.1],
        ],
      },
      1000,
      1000,
    )[0].attributes.points,
    "0,0 100,100 200,100",
  );
});

test("a page shows its own file's shared marks first, then own drafts, and hides replaced ones", () => {
  const base = { fileVersionId: "f1", page: 1, replacedByMarkupId: null };
  const shown = visibleMarkups(
    [
      { ...base, markupId: "draft", state: "draft", createdAt: "2026-12-09T08:00:00Z" },
      { ...base, markupId: "old", state: "shared", createdAt: "2026-12-08T08:00:00Z", replacedByMarkupId: "new" },
      { ...base, markupId: "new", state: "shared", createdAt: "2026-12-09T09:00:00Z" },
      { ...base, markupId: "other-page", state: "shared", createdAt: "2026-12-09T09:00:00Z", page: 2 },
      { ...base, markupId: "old-file", state: "shared", createdAt: "2026-12-09T09:00:00Z", fileVersionId: "f0" },
    ],
    "f1",
    1,
  );
  assert.deepEqual(
    shown.map((markup) => markup.markupId),
    ["new", "draft"],
  );
});

test("zoom stays between the whole sheet and 8x, and phones are spared huge canvases", () => {
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(20), 8);
  assert.equal(safePixelRatio(1000, 700, 2), 2);
  assert.ok(safePixelRatio(4000, 3000, 3) < 3);
});

test("the viewer runs no file scripts, prefers the phone copy, and is a keyboard-closable dialog in EN and AR", async () => {
  const viewer = await read(`${DIR}/field-drawing-viewer.tsx`);
  assert.match(viewer, /import\("pdfjs-dist\/legacy\/build\/pdf\.mjs"\)/, "pdf.js loads only when a drawing opens");
  assert.match(viewer, /enableXfa: false/);
  assert.match(viewer, /const kept = await keptDrawingFile\(fileVersionId\);/);
  assert.match(viewer, /role="dialog"\s+aria-modal="true"/);
  assert.match(viewer, /if \(event\.key === "Escape"\) escapeAction\.current\(\);/);
  assert.match(viewer, /else requestLeave\("close"\);/);
  assert.match(
    viewer,
    /style=\{\{ touchAction: "pan-x pan-y" \}\}/,
    "two-finger zoom is ours, one-finger drag scrolls",
  );
  const copy = await read(`${DIR}/viewer-copy.ts`);
  assert.equal(copy.match(/marksUnavailable: /g)?.length, 2);
  const handover = await read("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx");
  assert.match(handover, /<OpenFieldDrawingButton/);
  const phone = await read("app/(main)/dashboard/site/site-drawings-on-phone.tsx");
  assert.match(phone, /<OpenFieldDrawingButton/);
});
