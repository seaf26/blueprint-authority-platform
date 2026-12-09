import {
  endTicks,
  formatMetres,
  measureMetres,
  metresPerPointFromKnownLength,
  metresPerPointFromSheetScale,
  parseMetres,
  shapeElements,
  sheetLength,
} from "../src/app/(main)/dashboard/site/drawing-markup/markup-geometry.mjs";
import assert from "node:assert/strict";
import test from "node:test";

// An A3 landscape sheet: 1190.55 x 841.89 PDF points (420 x 297 mm).
const A3 = [1190.55, 841.89];

test("at 1:100 a line across the whole A3 width is 42 m", () => {
  const scale = metresPerPointFromSheetScale(100);
  assert.ok(Math.abs(measureMetres([0, 0.5], [1, 0.5], ...A3, scale) - 42) < 0.01);
  assert.ok(Math.abs(measureMetres([0.5, 0], [0.5, 1], ...A3, scale) - 29.7) < 0.01, "height uses the page height");
  assert.equal(metresPerPointFromSheetScale(0), null);
});

test("a known length sets the scale, and other lines are measured with it", () => {
  const scale = metresPerPointFromKnownLength([0.1, 0.1], [0.3, 0.1], ...A3, 6);
  assert.ok(Math.abs(measureMetres([0.1, 0.5], [0.4, 0.5], ...A3, scale) - 9) < 1e-9);
  assert.equal(metresPerPointFromKnownLength([0.1, 0.1], [0.1, 0.1], ...A3, 6), null, "a dot cannot set a scale");
  assert.ok(Math.abs(sheetLength([0, 0], [1, 1], 3, 4) - 5) < 1e-9);
});

test("lengths are labelled in metres with sensible precision", () => {
  assert.equal(formatMetres(4), "4.00 m");
  assert.equal(formatMetres(0.456), "0.46 m");
  assert.equal(formatMetres(123.45), "123.5 m");
  assert.equal(formatMetres(2500.4), "2500 m");
});

test("typed lengths accept Arabic digits and either decimal sign, and refuse nonsense", () => {
  assert.equal(parseMetres("4.5"), 4.5);
  assert.equal(parseMetres("٤٫٥"), 4.5);
  assert.equal(parseMetres("4,5 m"), 4.5);
  assert.equal(parseMetres("١٢ م"), 12);
  assert.equal(parseMetres("0"), null);
  assert.equal(parseMetres("abc"), null);
  assert.equal(parseMetres("-3"), null);
});

test("the viewer keeps the scale per exact file and page, and saves the length on the measure mark", async () => {
  const { readFile } = await import("node:fs/promises");
  const viewer = await readFile(
    new URL("../src/app/(main)/dashboard/site/drawing-markup/field-drawing-viewer.tsx", import.meta.url),
    "utf8",
  );
  assert.match(viewer, /`ba-markup-scale:\$\{fileVersionId\}:\$\{page\}`/);
  assert.match(
    viewer,
    /type: "measure",[\s\S]{0,80}text: formatMetres\(measureMetres\(from, to, pageSize\.width, pageSize\.height, scale\.metresPerPoint\)\)/,
  );
  assert.match(
    viewer,
    /if \(scalePanel\?\.calibrating\) setScalePanel\(\{ calibrating: true, line: \[from, to\] \}\);/,
  );
});

test("a measure mark is drawn as a dimension line with end ticks and its saved length", () => {
  const parts = shapeElements(
    {
      type: "measure",
      points: [
        [0.1, 0.5],
        [0.5, 0.5],
      ],
      text: "4.00 m",
    },
    1000,
    1000,
  );
  assert.deepEqual(
    parts.map((part) => part.tag),
    ["line", "path", "text"],
  );
  assert.equal(parts[2].text, "4.00 m");
  assert.equal(endTicks([0, 0], [100, 0], 5), "M0 -5 L0 5 M100 -5 L100 5");
});
