import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 11 Dec 2026 (UX plan step 6): job guides in English and Arabic, on a Help page, printable.
// The 14th, for the storekeeper, came with the stores (spec 366); the 15th, for the Equipment Manager, with spec 367;
// the 16th, for the Buyer, with spec 364;
// the 17th, for the Accountant, with spec 370.
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("there are 17 guides, each with English and Arabic text, tasks and steps", async () => {
  const guides = await source("lib/help/guides.ts");
  const ids = [...guides.matchAll(/^ {4}id: "([a-z-]+)",$/gm)].map((match) => match[1]);
  assert.equal(ids.length, 17, ids.join(", "));
  assert.equal(new Set(ids).size, 17);
  // Every t("…", "…") pair has non-empty English and Arabic sides, and the Arabic side is in Arabic.
  const pairs = [...guides.matchAll(/t\(\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)",?\s*\)/g)];
  assert.ok(pairs.length > 150, `only ${pairs.length} texts`);
  for (const [, en, ar] of pairs) {
    assert.ok(en.trim().length > 0 && ar.trim().length > 0, en);
    assert.match(ar, /[\u0600-\u06FF]/, `not Arabic: ${ar}`);
  }
});

test("the Help page puts the person's own guide first and every guide prints on its own", async () => {
  const help = await source("app/(main)/dashboard/help/page.tsx");
  assert.match(help, /guidesFor\(roleIds, companyTypes\)/);
  assert.ok(help.indexOf('id="help-yours"') < help.indexOf('id="help-all"'));
  const guide = await source("app/(main)/dashboard/help/[guideId]/page.tsx");
  assert.match(guide, /@media print/);
  assert.match(guide, /#help-guide, #help-guide \* \{ visibility: visible !important; \}/);
  assert.match(guide, /<PrintGuideButton label=\{copy\.print\} \/>/);
});

test("Help and guides is in everyone's menu, in English and Arabic", async () => {
  const menu = await source("navigation/sidebar/sidebar-items.ts");
  assert.match(menu, /id: "help",\s*title: "Help and guides",\s*url: "\/dashboard\/help",/);
  assert.match(menu, /help: messages\.help,/);
  const locale = await source("lib/i18n/dashboard-locale.ts");
  assert.match(locale, /help: "Help and guides",/);
  assert.match(locale, /help: "المساعدة والأدلة",/);
});

test("each guide has a screenshot in English and Arabic, with a caption", async () => {
  const { existsSync } = await import("node:fs");
  const guides = await source("lib/help/guides.ts");
  const ids = [...guides.matchAll(/^ {4}id: "([a-z-]+)",$/gm)].map((match) => match[1]);
  const screens = guides.slice(guides.indexOf("export const GUIDE_SCREENS"));
  for (const id of ids) {
    assert.match(screens, new RegExp(`"${id}": t\\(`), `no caption for ${id}`);
    for (const locale of ["en", "ar"]) {
      assert.ok(existsSync(new URL(`../public/help/${id}-${locale}.jpg`, import.meta.url)), `${id}-${locale}.jpg`);
    }
  }
  const page = await source("app/(main)/dashboard/help/[guideId]/page.tsx");
  assert.match(page, /src=\{`\/help\/\$\{guide\.id\}-\$\{locale\}\.jpg`\}/);
});
