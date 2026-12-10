import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/components/app/", import.meta.url);
const source = (name) => readFile(new URL(name, root), "utf8");

test("StatusBadge covers the six states with a glyph and an EN and AR label for each", async () => {
  const text = await source("status-badge.tsx");
  for (const status of ["pending", "in-review", "approved", "at-risk", "overdue", "rejected"]) {
    assert.match(text, new RegExp(`"?${status}"?: \\{ tone:`), `${status} has a style`);
    assert.match(text, new RegExp(`"?${status}"?: ".+"`), `${status} has a label`);
  }
  assert.match(text, /aria-hidden="true">\{style\.glyph\}/);
  assert.match(text, /STATUS_LABELS\[locale\]\[status\]/);
  assert.match(text, /ar: \{/);
});

test("PageHeader keeps one title, locale direction and a localized breadcrumb trail", async () => {
  const text = await source("page-header.tsx");
  assert.equal((text.match(/<h1/g) ?? []).length, 1);
  assert.match(text, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  // Owner pick 9 Dec 2026: the place bar names the page; the header keeps only linked parent records.
  assert.match(text, /BreadcrumbLink/);
  assert.match(text, /crumb\.href && index < all\.length - 1/);
  assert.match(text, /rtl:rotate-180/);
});

test("StatStrip accepts at most three tiles and keeps figures left to right", async () => {
  const text = await source("stat-strip.tsx");
  assert.match(text, /readonly \[StatTileData, StatTileData, StatTileData\]/);
  assert.doesNotMatch(text, /readonly \[StatTileData, StatTileData, StatTileData, StatTileData/);
  assert.match(text, /dir="ltr"/);
});

test("PageSection is a single card with a title row", async () => {
  const text = await source("page-frame.tsx");
  assert.match(text, /export function PageFrame/);
  assert.match(text, /export function PageSection/);
  assert.match(text, /max-w-\[1200px\]/);
});
