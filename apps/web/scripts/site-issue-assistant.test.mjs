import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Spec 351: Snap and speak on the RFI and NCR forms (owner go-ahead 11 Dec 2026).
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const site = "../src/app/(main)/dashboard/site/";
const rfi = read(`${site}site-rfi-form.tsx`);
const ncr = read(`${site}site-ncr-workflow.tsx`);
const copy = read(`${site}site-assistant-copy.ts`);
const availability = read("../src/app/api/contracts/[contractId]/site-issue-assistant/[kind]/route.ts");
const drafts = read("../src/app/api/contracts/[contractId]/site-issue-assistant/[kind]/drafts/route.ts");
const server = read("../src/server/auth/site-assistant.ts");

test("the RFI form uses the shared panel and only picks one of its own drawings", () => {
  assert.match(rfi, /endpoint="site-issue-assistant\/rfi"/);
  assert.match(rfi, /words=\{assistantWords\}/);
  assert.match(rfi, /currentForm=\{\(\) => \(\{ drawingId: drawingChosen \? drawingId : "", subject, question \}\)\}/);
  assert.match(rfi, /draft\.drawingId && drawings\.some\(\(item\) => item\.id === draft\.drawingId\)/);
  // The panel never sends: the form's own Submit button stays the only way out.
  assert.doesNotMatch(rfi.split("function applyAssistantDraft")[1].split("function reset")[0], /submit\(|fetch\(/);
  assert.match(rfi, /onInvalidCapture=\{\(\) => setManualOpen\(true\)\}/);
});

test("the NCR form keeps the deadline unless the engineer said one", () => {
  assert.match(ncr, /endpoint="site-issue-assistant\/ncr"/);
  assert.match(ncr, /if \(draft\.deadline\) setDeadline\(draft\.deadline\);/);
  assert.match(ncr, /disciplines\.find\(\(value\) => value === draft\.discipline\)/);
  assert.doesNotMatch(
    ncr.split("function applyAssistantDraft")[1].split("function deadlineText")[0],
    /raise\(|fetch\(/,
  );
  assert.match(ncr, /missing: assistantWords\.noDeadline/);
});

test("both panels have the same words in English and Arabic", () => {
  const section = copy.split("export const issueAssistantCopy")[1];
  assert.ok(section, "issueAssistantCopy exists");
  for (const kind of ["rfi", "ncr"]) {
    const block = section.split(`  ${kind}: {`)[1].split(/\n {2}\},/)[0];
    const [en, ar] = block.split("\n    ar: {");
    const keys = (text) => [...text.matchAll(/^ {6}(\w+):/gm)].map((match) => match[1]).sort();
    assert.deepEqual(keys(en), keys(ar), `${kind} keys match`);
    assert.match(ar, /\.\.\.siteAssistantCopy\.ar/);
  }
});

test("the web routes accept only the RFI and NCR assistants and re-check every answer", () => {
  for (const route of [availability, drafts]) assert.match(route, /kind !== "rfi" && kind !== "ncr"/);
  assert.match(drafts, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(drafts, /current\.length > 30000/);
  assert.match(
    server,
    /NCR_DISCIPLINES = new Set\(\["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"\]\)/,
  );
  assert.match(server, /LOCAL_DATE_TIME = \/\^\\d\{4\}-\\d\{2\}-\\d\{2\}T\\d\{2\}:\\d\{2\}\$\//);
});
