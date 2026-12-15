import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const panel = read("../src/app/(main)/dashboard/_components/header/site-agent-button.tsx");
const layout = read("../src/app/(main)/dashboard/layout.tsx");
const fill = read("../src/lib/agent-fill.ts");
const forms = {
  "inspection-request": read("../src/app/(main)/dashboard/site/site-inspection-request-form.tsx"),
  rfi: read("../src/app/(main)/dashboard/site/site-rfi-form.tsx"),
  ncr: read("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx"),
  "daily-report": read("../src/app/(main)/dashboard/site/daily-progress-report-form.tsx"),
};
const siteCopy = read("../src/lib/i18n/site-create-copy.ts");
const sitePage = read("../src/app/(main)/dashboard/site/page.tsx");

test("the Agent button is in the top bar on every page and hidden while the AI is off", () => {
  assert.match(layout, /<SiteAgentButton locale=\{locale\} \/>/);
  assert.match(panel, /data\.available !== true/);
  assert.match(panel, /if \(!places \|\| places\.length === 0\) return null;/);
});

test("every step waits for Confirm, and Confirm only fills the form: nothing is sent from the panel", () => {
  assert.match(panel, /function confirm\(index: number\)/);
  assert.doesNotMatch(panel, /site-rfis\/submit|site-ncrs\/raise|daily-reports\/submit|inspection-requests/);
  assert.match(fill, /Nothing is sent: the person checks the form and presses its Send button\./);
});

test("each site form takes the agent's draft and shows its own review card", () => {
  for (const [form, source] of Object.entries(forms)) {
    assert.match(source, new RegExp(`useAgentFill\\("${form}", contractId \\|\\| null, \\w+ === "ready" && assistantOn`), form);
    assert.match(source, /applyAssistantDraft\(fill\.draft as /, form);
  }
});

test("each step opens the form it filled on the Site page", () => {
  for (const anchor of ["site-inspection-request", "site-rfi-form", "site-daily-progress-report"])
    assert.ok(siteCopy.includes(`"${anchor}":`) && panel.includes(`"${anchor}"`), anchor);
  assert.match(sitePage, /<section id="site-ncr-workflow">/);
  assert.match(panel, /ncr: "site-ncr-workflow"/);
});

test("English and Arabic words match", () => {
  const block = (from, to) => panel.slice(panel.indexOf(from) + from.length, panel.indexOf(to));
  const names = (text) => [...text.matchAll(/^\s+"?([\w-]+)"?: /gm)].map((match) => match[1]).sort();
  assert.deepEqual(names(block("  en: {", "  ar: {")), names(block("  ar: {", "} as const;")));
});
