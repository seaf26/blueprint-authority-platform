import {
  excerpt,
  normaliseSearch,
  parseProjectSearch,
  projectIdFromPath,
  projectSearchApiPath,
  projectSearchHref,
} from "../src/app/(main)/dashboard/projects/[projectId]/search/project-search.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const P = "11111111-1111-4111-8111-111111111111";
const D = "22222222-2222-4222-8222-222222222222";
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const group = (items = [], extra = {}) => ({ available: true, more: false, complete: true, items, ...extra });

test("search words are trimmed, spaces collapsed, and kept within 2 to 100 characters", () => {
  assert.equal(normaliseSearch("  S-101   slab "), "S-101 slab");
  assert.equal(normaliseSearch("a"), null);
  assert.equal(normaliseSearch("   "), null);
  assert.equal(normaliseSearch("x".repeat(101)), null);
  assert.equal(normaliseSearch(42), null);
  assert.equal(normaliseSearch("ملاحظة"), "ملاحظة");
});

test("the open project is read from the address and search addresses are encoded", () => {
  assert.equal(projectIdFromPath(`/dashboard/projects/${P.toUpperCase()}/design`), P);
  assert.equal(projectIdFromPath(`/dashboard/projects/${P}`), P);
  assert.equal(projectIdFromPath("/dashboard/projects"), null);
  assert.equal(projectIdFromPath("/dashboard/projects/not-a-uuid/design"), null);
  assert.equal(projectSearchHref(P, "S-101 & slab"), `/dashboard/projects/${P}/search?q=S-101%20%26%20slab`);
  assert.equal(projectSearchApiPath(P, "A/B"), `/api/v1/projects/${P}/design/search?q=A%2FB`);
});

test("the search answer is read only when every group and row is understood", () => {
  const drawing = { drawingId: D, drawingNumber: "S-101", title: "Slab", discipline: "structural" };
  const comment = {
    commentId: D,
    drawingId: D,
    drawingNumber: "S-101",
    discipline: "structural",
    classification: "major",
    state: "open",
    text: "Cover too thin",
  };
  const transmittal = {
    transmittalId: D,
    issueNumber: null,
    stage: "draft",
    consultantLabel: "Delta",
    recipientLabel: "Nile",
    disciplines: ["structural"],
  };
  const good = {
    projectId: P,
    query: "s-1",
    drawings: group([drawing]),
    comments: group([comment]),
    transmittals: group([transmittal]),
  };
  const parsed = parseProjectSearch(good);
  assert.equal(parsed.drawings.items[0].drawingNumber, "S-101");
  assert.equal(parsed.transmittals.items[0].issueNumber, null);
  assert.equal(
    parseProjectSearch({ ...good, comments: { available: false, more: false, complete: true, items: [] } }).comments
      .available,
    false,
  );
  for (const bad of [
    { ...good, drawings: group([{ ...drawing, discipline: "electrical" }]) },
    { ...good, comments: group([{ ...comment, commentId: "x" }]) },
    { ...good, transmittals: group([{ ...transmittal, stage: "lost" }]) },
    { ...good, drawings: { available: false, more: false, complete: true, items: [drawing] } },
    { ...good, drawings: group(Array.from({ length: 21 }, () => drawing)) },
    { ...good, projectId: "x" },
    { ...good, transmittals: undefined },
  ]) {
    assert.equal(parseProjectSearch(bad), null);
  }
});

test("a long comment is shortened around the first match", () => {
  const text = `${"a ".repeat(200)}the cover is too thin here ${"b ".repeat(200)}`;
  const short = excerpt(text, "COVER", 60);
  assert.ok(short.includes("cover is too thin"));
  assert.ok(short.startsWith("…") && short.endsWith("…"));
  assert.equal(excerpt("Short note", "x"), "Short note");
});

test("the header search offers this project's search, and the page labels exist in both languages", async () => {
  const dialog = await source("app/(main)/dashboard/_components/header/search-dialog.tsx");
  assert.match(dialog, /const projectId = projectIdFromPath\(pathname\);/);
  assert.match(dialog, /router\.push\(projectSearchHref\(projectId, projectQuery\)\)/);
  const page = await source("app/(main)/dashboard/projects/[projectId]/search/page.tsx");
  assert.match(page, /projectSearchApiPath\(projectId, query\)/);
  assert.match(page, /<form method="get"/);
  const locale = await source("lib/i18n/dashboard-locale.ts");
  const blocks = locale.split("    projectSearch: {\n").slice(1);
  assert.equal(blocks.length, 2, "one block per language");
  const keys = blocks.map((block) =>
    [...block.slice(0, block.indexOf("\n    },\n")).matchAll(/^ {6}([a-zA-Z]+):/gm)].map((m) => m[1]).join(","),
  );
  assert.equal(keys[0], keys[1], "English and Arabic have the same search labels");
  assert.equal(locale.match(/ {6}projectAction: /g)?.length, 2);
});
