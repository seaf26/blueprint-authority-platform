import { pagePins, pictureBox } from "../src/app/(main)/dashboard/site/drawing-markup/markup-geometry.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dir = "src/app/(main)/dashboard/site";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the picture box holds the whole markup, is never tiny, and stays on the sheet", () => {
  const shapes = [
    { type: "pin", points: [[0.5, 0.5]], number: 1 },
    {
      type: "cloud",
      points: [
        [0.45, 0.45],
        [0.55, 0.6],
      ],
      color: "red",
      width: 3,
    },
  ];
  const box = pictureBox(shapes, [0.5, 0.5], 1000, 700);
  assert.ok(box.x <= 450 && box.x + box.width >= 550, "covers the cloud across");
  assert.ok(box.y <= 315 && box.y + box.height >= 420, "covers the cloud down");
  assert.ok(box.width >= 233 && box.height >= 233, "at least a third of the shorter side");

  const corner = pictureBox([{ type: "pin", points: [[0.99, 0.01]], number: 2 }], [0.99, 0.01], 1000, 700);
  assert.ok(corner.x >= 0 && corner.y >= 0 && corner.x + corner.width <= 1000 && corner.y + corner.height <= 700);

  const whole = pictureBox(
    [
      {
        type: "line",
        points: [
          [0, 0],
          [1, 1],
        ],
      },
    ],
    [0.5, 0.5],
    1000,
    700,
  );
  assert.deepEqual(whole, { x: 0, y: 0, width: 1000, height: 700 }, "never larger than the sheet");
});

test("pins are found on every markup shown", () => {
  const a = {
    markupId: "a",
    shapes: [
      { type: "pin", points: [[0.1, 0.1]], number: 1 },
      {
        type: "rect",
        points: [
          [0, 0],
          [1, 1],
        ],
      },
    ],
  };
  const b = { markupId: "b", shapes: [{ type: "pin", points: [[0.2, 0.2]], number: 3 }] };
  const pins = pagePins([a, b]);
  assert.deepEqual(
    pins.map(({ markup, shape }) => `${markup.markupId}:${shape.number}`),
    ["a:1", "b:3"],
  );
});

test("a pin asks the server who may raise, and only shared marks raise", () => {
  const viewer = read(`${dir}/drawing-markup/field-drawing-viewer.tsx`);
  assert.match(viewer, /\/raise-options`/);
  assert.match(viewer, /markup\.state === "shared"\) void loadRaiseOptions\(\)/);
  assert.match(viewer, /data-testid="markup-pin"/);
  assert.match(viewer, /section", kind === "ncr" \? "review" : "submit"/);
  const card = read(`${dir}/drawing-markup/markup-toolbar.tsx`);
  assert.match(card, /if \(!shared\) body = .*raiseShareFirst/);
  const route = read("src/app/api/contracts/[contractId]/field-documents/[shopDrawingId]/raise-options/route.ts");
  assert.match(route, /callMarkupApi\(session\.handle, path, "GET"\)/);
});

test("the NCR and RFI forms take the pin's handoff once, for their own contract, with the picture", () => {
  const handoff = read(`${dir}/drawing-markup/markup-handoff.ts`);
  assert.match(handoff, /sessionStorage/);
  assert.match(handoff, /value\.kind !== kind \|\| value\.contractId !== contractId/);
  assert.match(handoff, /removeItem\(KEY\)/);
  for (const language of ["en", "ar"]) assert.match(handoff, new RegExp(`${language}: {\n    filledFrom:`));
  const rfi = read(`${dir}/site-rfi-form.tsx`);
  assert.match(rfi, /takeMarkupHandoff\("rfi", contractId\)/);
  assert.match(rfi, /setFile\(picture\)/);
  const ncr = read(`${dir}/site-ncr-workflow.tsx`);
  assert.match(ncr, /takeMarkupHandoff\("ncr", contractId\)/);
  assert.match(ncr, /required=\{!observationFile\}/);
  const page = read(`${dir}/page.tsx`);
  assert.match(page, /<details open=\{openSubmit\}/);
});
