import {
  fitsLimits,
  LIMITS,
  nextPinNumber,
  ownDraft,
  penShape,
  replaceableShared,
  shapeFromDrag,
  withMarkup,
} from "../src/app/(main)/dashboard/site/drawing-markup/markup-geometry.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const DIR = "app/(main)/dashboard/site/drawing-markup";
const mark = (overrides) => ({
  fileVersionId: "f1",
  page: 1,
  state: "shared",
  mine: false,
  ownCompany: false,
  replacesMarkupId: null,
  replacedByMarkupId: null,
  recordVersion: 1,
  createdAt: "2026-12-09T08:00:00Z",
  shapes: [],
  ...overrides,
});

test("a tiny drag or a dot makes no mark; long pen strokes are thinned to the server cap", () => {
  assert.equal(shapeFromDrag("rect", [0.5, 0.5], [0.501, 0.501], "red"), null);
  assert.deepEqual(shapeFromDrag("arrow", [0.1, 0.1], [0.3, 0.3], "blue").points, [
    [0.1, 0.1],
    [0.3, 0.3],
  ]);
  assert.equal(
    penShape(
      [
        [0.2, 0.2],
        [0.2001, 0.2],
      ],
      "red",
    ),
    null,
  );
  const long = Array.from({ length: 5000 }, (_, index) => [index / 5000, 0.5]);
  const pen = penShape(long, "red");
  assert.ok(pen.points.length <= LIMITS.penPoints);
  assert.deepEqual(pen.points.at(-1), long.at(-1), "the stroke still ends where the finger lifted");
});

test("pins number on from the highest shown on the page, including the ones being drawn", () => {
  const markups = [
    mark({ markupId: "a", shapes: [{ type: "pin", points: [[0.1, 0.1]], number: 4 }] }),
    mark({ markupId: "b", page: 2, shapes: [{ type: "pin", points: [[0.1, 0.1]], number: 9 }] }),
  ];
  assert.equal(nextPinNumber(markups, "f1", 1, []), 5);
  assert.equal(nextPinNumber(markups, "f1", 1, [{ type: "pin", points: [[0.2, 0.2]], number: 5 }]), 6);
  assert.equal(nextPinNumber([], "f1", 1, []), 1);
});

test("the tools stop before the server's shape and point limits", () => {
  const shapes = Array.from({ length: LIMITS.shapes - 1 }, () => ({ type: "pin", points: [[0, 0]] }));
  assert.equal(fitsLimits(shapes, 1), true);
  assert.equal(fitsLimits([...shapes, { type: "pin", points: [[0, 0]] }], 1), false);
  assert.equal(fitsLimits([{ type: "pen", points: Array(LIMITS.points - 1).fill([0, 0]) }], 2), false);
});

test("opening the tools reopens your own newest draft; a new version is offered only for your company's shared marks", () => {
  const markups = [
    mark({ markupId: "theirs", state: "draft", mine: false, ownCompany: true }),
    mark({ markupId: "old", state: "draft", mine: true, ownCompany: true, createdAt: "2026-12-08T08:00:00Z" }),
    mark({ markupId: "new", state: "draft", mine: true, ownCompany: true, createdAt: "2026-12-09T09:00:00Z" }),
  ];
  assert.equal(ownDraft(markups, "f1", 1).markupId, "new");
  assert.equal(ownDraft(markups, "f1", 2), null);
  const shared = [mark({ markupId: "ours", ownCompany: true }), mark({ markupId: "other" })];
  assert.equal(replaceableShared(shared, "f1", 1).markupId, "ours");
  assert.equal(
    replaceableShared([...shared, mark({ markupId: "r", state: "draft", replacesMarkupId: "ours" })], "f1", 1),
    null,
  );
});

test("a shared replacement retires the old marks in the list", () => {
  const list = [mark({ markupId: "old", ownCompany: true })];
  const after = withMarkup(list, mark({ markupId: "new", replacesMarkupId: "old", ownCompany: true }));
  assert.equal(after.find((item) => item.markupId === "old").replacedByMarkupId, "new");
  const draftOnly = withMarkup(list, mark({ markupId: "d", state: "draft", replacesMarkupId: "old" }));
  assert.equal(draftOnly.find((item) => item.markupId === "old").replacedByMarkupId, null);
});

test("saving sends the CSRF token; Share and Discard ask first; one finger draws, two zoom", async () => {
  const api = await read(`${DIR}/markup-api.ts`);
  assert.match(api, /"X-CSRF-Token": csrf/);
  assert.match(api, /commands\/share`, "POST", \{\s*recordVersion,?\s*\}/);
  const viewer = await read(`${DIR}/field-drawing-viewer.tsx`);
  assert.match(viewer, /onShare=\{\(\) => setConfirm\(\{ kind: "share" \}\)\}/);
  assert.match(viewer, /onDiscard=\{\(\) => setConfirm\(\{ kind: "discard" \}\)\}/);
  assert.match(viewer, /if \(pointers\.current\.size > 0\) \{\s+cancelStroke\(\);/);
  assert.match(viewer, /touchAction: tool === "move" \? "pan-x pan-y" : "none"/);
  assert.match(viewer, /if \(editing && dirty\) setConfirm\(\{ kind: "leave", then \}\);/);
  const copy = await read(`${DIR}/viewer-copy.ts`);
  for (const key of ["shareBody:", "discardBody:", "leaveBody:", "tooMany:", "offline:", "conflict:"]) {
    assert.equal(copy.split(key).length - 1, 2, `${key} in English and Arabic`);
  }
});
