import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Spec 353: "Ask your project" on the project Overview (owner decisions 11 Dec 2026).
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const folder = "../src/app/(main)/dashboard/projects/[projectId]/";
const box = read(`${folder}project-ask-box.tsx`);
const page = read(`${folder}page.tsx`);
const route = read("../src/app/api/projects/[projectId]/ask/route.ts");
const server = read("../src/server/auth/site-assistant.ts");

test("the Overview shows the box, which hides itself unless the API says this person may ask", () => {
  assert.match(page, /<ProjectAskBox locale=\{locale\} projectId=\{result\.project\.id\} \/>/);
  assert.match(box, /result\?\.status === "ready" && result\.available === true && holds\)\s+setRemaining/);
  assert.match(box, /if \(remaining === null\) return null;/);
});

test("the box only reads: it posts the question and shows the answer, nothing else", () => {
  const fetches = box.match(/fetch\(/g) ?? [];
  assert.equal(fetches.length, 2, "one availability read and one question");
  assert.match(box, /"X-CSRF-Token": csrfToken\(\) \?\? ""/);
  assert.match(
    box,
    /JSON\.stringify\(\{ question: asked\.slice\(0, 500\), history: history\.slice\(-16\), locale \}\)/,
  );
  // Records the person cannot open are named without a link.
  assert.match(box, /source\.open \? \(/);
  // Nothing is kept: no storage of the chat.
  assert.doesNotMatch(box, /localStorage|sessionStorage|indexedDB/);
});

test("English and Arabic words match", () => {
  const keys = (block) => [...block.matchAll(/^ {4}([a-zA-Z]+):/gm)].map((match) => match[1]).sort();
  const en = box.split("  en: {")[1].split("\n  },\n  ar: {")[0];
  const ar = box.split("  ar: {")[1].split("\n  },\n} as const;")[0];
  assert.deepEqual(keys(en), keys(ar));
  assert.ok(keys(en).includes("disclaimer"));
});

test("the page route checks origin, token and shape before asking", () => {
  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(route, /\["question", "history", "locale"\]\.includes\(key\)/);
  assert.match(route, /body\.question\.length > 500/);
  assert.match(server, /\/api\/v1\/projects\/\$\{encodeURIComponent\(projectId\)\}\/ask/);
  // Only known kinds with real ids come back to the browser.
  assert.match(server, /SOURCE_KINDS\.has\(item\.kind\)/);
});

test("the Site page shows the same box only to the resident engineer and the contractor's site manager", () => {
  const site = read("../src/app/(main)/dashboard/site/page.tsx");
  assert.match(site, /forRoles=\{\["execution-resident-engineer", "contractor-site-manager"\]\}/);
  assert.match(box, /const roleKey = forRoles\?\.join\(","\) \?\? "";/);
  assert.match(box, /\}, \[projectId, roleKey\]\);/);
});
