import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const route = new URL(
  "../src/app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/[revisionId]/[action]/route.ts",
  import.meta.url,
);
const controls = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/decision-controls.tsx",
  import.meta.url,
);
const submission = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/submission-controls.tsx",
  import.meta.url,
);
const submitRoute = new URL(
  "../src/app/api/design/projects/[projectId]/drawings/[drawingId]/submit/route.ts",
  import.meta.url,
);
const bff = new URL("../src/server/auth/bff.ts", import.meta.url);
const page = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx",
  import.meta.url,
);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Design decision BFF route requires trusted origin, CSRF, and a server session before parsing commands", async () => {
  const source = await readFile(route, "utf8");

  assert.match(source, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(source, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(source, /new Set\(\["signoff", "approve", "reject"\]\)/);
  assert.match(source, /Object\.keys\(input\)\.some\(\(key\) => !allowedKeys\.includes\(key\)\)/);
  assert.match(source, /action: action as "signoff" \| "approve" \| "reject"/);
});

test("Design decisions cross the BFF with only exact revision IDs and versions on the current session", async () => {
  const source = await readFile(bff, "utf8");

  assert.match(source, /export async function submitProjectDesignRevisionDecision/);
  assert.match(source, /design\.signoff\.record/);
  assert.match(source, /design\.ceo\.\$\{input\.action\}/);
  assert.match(source, /recordType: "design\.drawing-revision"/);
  assert.match(source, /expectedConcurrencyVersion: input\.concurrencyVersion/);
  assert.match(source, /Authorization: `Bearer \$\{accessToken\}`/);
  assert.match(source, /commands\/\$\{pathAction\}/);
});

test("revision decision controls are state-gated, send CSRF and preserve command identity for retries", async () => {
  const [controlSource, pageSource, localeSource] = await Promise.all([
    readFile(controls, "utf8"),
    readFile(page, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(controlSource, /revision\.status === "submitted" && revision\.fileVersionId/);
  assert.match(controlSource, /revision\.status === "pending-ceo-approval"/);
  assert.match(controlSource, /revision\.status === "approved"/);
  assert.match(controlSource, /revision\.status === "rejected"/);
  assert.match(controlSource, /"X-CSRF-Token": csrf/);
  assert.match(controlSource, /commandRef\.current/);
  assert.match(controlSource, /business_version: revision\.businessVersion/);
  assert.match(controlSource, /concurrency_version: revision\.recordVersion/);
  assert.match(localeSource, /ownerHelper: "Owner CEO decision\. The technical signer cannot decide this revision\."/);
  assert.match(localeSource, /ownerHelper: "قرار الرئيس التنفيذي للمالك\. لا يجوز للمراجع الفني نفسه اتخاذ القرار\."/);
  assert.match(controlSource, /revision\.status === "awaiting_evidence"\) return/);
  assert.match(pageSource, /<DecisionControls[\s\S]*?copy=\{copy\.decisionControls\}/);
  assert.match(pageSource, /<DecisionControls[\s\S]*?projectId=\{result\.projectId\}/);
});

test("Design draft submission is capability-gated and uses the authenticated CSRF-protected BFF", async () => {
  const [submissionSource, routeSource, bffSource, pageSource] = await Promise.all([
    readFile(submission, "utf8"),
    readFile(submitRoute, "utf8"),
    readFile(bff, "utf8"),
    readFile(page, "utf8"),
  ]);

  assert.match(submissionSource, /revision\.status !== "draft" \|\| !revision\.fileVersionId \|\| !canSubmit/);
  assert.match(submissionSource, /commandRef\.current/);
  assert.match(submissionSource, /"X-CSRF-Token": csrf/);
  assert.match(submissionSource, /business_version: revision\.businessVersion/);
  assert.match(submissionSource, /concurrency_version: revision\.recordVersion/);
  assert.match(routeSource, /requestHasTrustedOrigin\(request\).*requestHasValidCsrf\(request\)/s);
  assert.match(routeSource, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(routeSource, /Object\.keys\(input\)\.some\(\(key\) => !\["command_id", "revision_id", "business_version", "concurrency_version"\]\.includes\(key\)\)/);
  assert.match(bffSource, /export async function submitProjectDesignDrawingRevision/);
  assert.match(bffSource, /commandType: "design\.drawing\.submit"/);
  assert.match(bffSource, /recordType: "design\.drawing-revision"/);
  assert.match(bffSource, /commands\/submit/);
  assert.match(pageSource, /canSubmit=\{result\.canSubmit\}/);
  assert.match(pageSource, /copy=\{copy\.submissionControls\}/);
});
