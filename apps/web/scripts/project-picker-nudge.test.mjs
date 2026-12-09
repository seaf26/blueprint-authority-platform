import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Owner request 2026-12-09: hovering a locked sidebar entry highlights the "Choose project" button with a short
// animation and says why the entry is locked, in English and Arabic.
const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("locked sidebar entries light up the project picker and explain why", async () => {
  const [nav, picker, css, globals, locale] = await Promise.all([
    source("app/(main)/dashboard/_components/sidebar/nav-main.tsx"),
    source("app/(main)/dashboard/_components/header/project-context-switcher.tsx"),
    source("styles/project-picker-nudge.css"),
    source("app/globals.css"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  assert.match(nav, /<SidebarMenuItem data-needs-project=\{item\.disabled \? "" : undefined\}>/);
  assert.match(nav, /aria-describedby=\{item\.disabled \? PROJECT_FIRST_HINT_ID : undefined\}/);
  assert.match(picker, /data-project-picker="" data-has-project=\{activeProject \? "" : undefined\}/);
  assert.match(picker, /\{activeProject \? null : \(/);
  assert.match(picker, /\{copy\.projectFirstHint\}/);
  assert.match(globals, /@import "\.\.\/styles\/project-picker-nudge\.css";/);
  // Only while no project is chosen, theme tokens only, a still highlight when motion is reduced.
  assert.match(css, /\[data-project-picker\]:not\(\[data-has-project\]\) > button \{[\s\S]*?animation: project-picker-nudge/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*animation: none;/);
  assert.match(css, /\[dir="rtl"\] \[data-project-picker-hint\]/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  assert.match(locale, /projectFirstHint: "Choose a project first to open this page"/);
  assert.match(locale, /projectFirstHint: "اختر مشروعًا أولًا لفتح هذه الصفحة"/);
});
