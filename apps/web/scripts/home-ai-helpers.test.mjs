import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const row = read("../src/app/(main)/dashboard/_home/ai-helpers-row.tsx");
const home = read("../src/app/(main)/dashboard/_home/role-home.tsx");
const ask = read("../src/app/(main)/dashboard/projects/[projectId]/project-ask-box.tsx");
const prequal = read("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/prequal-answers-review.tsx");
const site = read("../src/lib/i18n/site-create-copy.ts");

test("Home shows the AI helpers at the top of the side column, after the tasks and projects", () => {
  // Owner 16 Dec 2026: one card in the wide main column left a gap, so the helpers moved to the side column.
  const waiting = home.indexOf('aria-labelledby="home-waiting"');
  const projects = home.indexOf('aria-labelledby="home-projects"');
  const aside = home.indexOf("<aside");
  const helpers = home.indexOf("<AiHelpersRow locale={locale} />");
  const figures = home.indexOf("<Figures");
  assert.ok(waiting > 0 && projects > waiting && aside > projects && helpers > aside && figures > helpers);
});

test("no empty box: the row is not drawn while the AI is off or the person has no helper", () => {
  assert.match(row, /result\.helpers\.length > 0\)\s*setData/);
  assert.match(row, /if \(!data \|\| cards\.length === 0\) return null;/);
});

test("each shortcut opens the form or box where the helper lives", () => {
  for (const form of ["site-daily-progress-report", "site-inspection-request", "site-rfi-form"]) {
    assert.ok(site.includes(`"${form}":`), `${form} is a Site create form`);
    assert.ok(row.includes(`site("${form}")`));
  }
  assert.match(row, /site\("site-ncr-workflow"\)/);
  assert.match(ask, /id="ask-your-project"/);
  assert.match(ask, /window\.location\.hash !== "#ask-your-project"/);
  assert.match(row, /#ask-your-project/);
  assert.match(prequal, /id="prequal-answers"/);
  assert.match(row, /\/evaluation#prequal-answers/);
  assert.match(row, /"\/dashboard\/company\/price-buildups"/);
});

test("English and Arabic words match", () => {
  const block = (from, to) => row.slice(row.indexOf(from) + from.length, row.indexOf(to));
  const names = (text) => [...text.matchAll(/^\s+"?([\w-]+)"?: /gm)].map((match) => match[1]).sort();
  assert.deepEqual(names(block("  en: {", "  ar: {")), names(block("  ar: {", "} as const;")));
});
