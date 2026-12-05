import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  commandForUnfreezeIntent,
  isTerminalUnfreezeResponse,
  unfreezeIntent,
} from "../src/lib/design-unfreeze-retry.mjs";

const componentPath = new URL(
  "../src/app/(main)/dashboard/projects/[projectId]/design/discipline-readiness.tsx",
  import.meta.url,
);
const unfreezeRoutePath = new URL(
  "../src/app/api/design/projects/[projectId]/disciplines/[discipline]/unfreeze/route.ts",
  import.meta.url,
);

test("discipline freeze and reasoned unfreeze send the double-submit CSRF token required by their BFF routes", async () => {
  const source = await readFile(componentPath, "utf8");
  const routeSource = await readFile(unfreezeRoutePath, "utf8");

  assert.match(source, /function csrfToken\(\)/);
  assert.match(source, /"X-CSRF-Token": csrf/);
  assert.match(source, /<DialogContent lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\} showCloseButton=\{false\}>/);
  assert.match(source, /<Textarea[\s\S]{0,220}maxLength=\{2000\}/);
  assert.doesNotMatch(source, /window\.prompt/);
  assert.doesNotMatch(source, /window\.confirm/);
  assert.match(source, /<AlertDialog open=\{confirmDiscardUnfreeze\}/);
  assert.match(source, /function requestCloseUnfreeze\(\)/);
  assert.match(source, /if \(unfreezeReason\) \{\s*setConfirmDiscardUnfreeze\(true\)/);
  assert.match(source, /copy\.discardReason/);
  assert.match(source, /\/unfreeze/);
  assert.match(source, /reason: reason\.trim\(\)/);
  assert.match(source, /command_id: command\.commandId/);
  assert.match(routeSource, /key !== "command_id"/);
  assert.match(routeSource, /commandId: input\.command_id/);
});

test("Design revision decisions use a localized in-app confirmation without changing the command body", async () => {
  const decisionSource = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/decision-controls.tsx", import.meta.url), "utf8");
  const pageSource = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx", import.meta.url), "utf8");
  const localeSource = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

  assert.match(decisionSource, /<DialogContent lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\} showCloseButton=\{false\}>/);
  assert.match(decisionSource, /command_id: commandId/);
  assert.match(decisionSource, /business_version: revision\.businessVersion/);
  assert.match(decisionSource, /concurrency_version: revision\.recordVersion/);
  assert.doesNotMatch(decisionSource, /window\.confirm/);
  assert.match(pageSource, /locale=\{locale\}/);
  assert.match(localeSource, /confirmationTitle: "Confirm design decision"/);
  assert.match(localeSource, /confirmationTitle: "تأكيد قرار التصميم"/);
});

test("the reasoned unfreeze dialog keeps its required copy localized and the reason bounded", async () => {
  const source = await readFile(componentPath, "utf8");
  const localeSource = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

  assert.match(source, /required[\s\S]{0,100}maxLength=\{2000\}/);
  assert.match(source, /copy\.unfreezeReasonLabel/);
  assert.match(source, /copy\.reasonCount/);
  for (const copy of ["Reason for reopening", "سبب إعادة الفتح", "Reopen discipline", "إعادة فتح التخصص"]) {
    assert.ok(localeSource.includes(copy), `Expected localized dialog copy: ${copy}`);
  }
  assert.match(localeSource, /discardReason: "Discard reason"/);
  assert.match(localeSource, /discardReason: "إهمال السبب"/);
});

test("a confirmed freeze refreshes the server-owned five-discipline readiness projection", async () => {
  const source = await readFile(componentPath, "utf8");

  assert.match(
    source,
    /response\.status === 201 && body\?\.status === "frozen"[\s\S]{0,200}refreshPage\(\)/,
  );
  assert.match(source, /freezeAllowedDisciplines\.includes\(item\.discipline\)/);
  assert.match(source, /setFreezeTarget\(\{/);
  assert.match(source, /void freeze\(target\.discipline, target\.recordId, target\.businessVersion, target\.concurrencyVersion\)/);
});

test("unfreeze retries retain their command ID only through ambiguous outcomes", () => {
  const intent = unfreezeIntent({
    projectId: "00000000-0000-0000-0000-000000000001",
    discipline: "architectural",
    recordId: "00000000-0000-0000-0000-000000000010",
    businessVersion: 2,
    concurrencyVersion: 2,
    reason: "Reopen after the coordination review.",
  });
  const first = commandForUnfreezeIntent(null, intent, () => "00000000-0000-4000-8000-000000000100");
  const retry = commandForUnfreezeIntent(first, intent, () => "00000000-0000-4000-8000-000000000101");
  const nextIntent = commandForUnfreezeIntent(first, `${intent}-new`, () => "00000000-0000-4000-8000-000000000101");

  assert.equal(retry.commandId, first.commandId);
  assert.equal(nextIntent.commandId, "00000000-0000-4000-8000-000000000101");
  assert.equal(isTerminalUnfreezeResponse(502), false);
  assert.equal(isTerminalUnfreezeResponse(409), true);
});

test("freeze and reopen buttons leave 'Working…' as soon as the server answers, not when the page refresh ends", async () => {
  const source = await readFile(componentPath, "utf8");

  // The request has its own busy flag, always cleared when the request settles.
  assert.match(source, /const \[pending, setPending\] = useState\(false\)/);
  assert.equal((source.match(/setPending\(true\);\n    try \{/g) ?? []).length, 2);
  assert.equal((source.match(/\} finally \{\n      setPending\(false\);\n    \}/g) ?? []).length, 2);
  // The refresh that follows runs in a separate transition that does not drive the buttons.
  assert.match(source, /const \[, startRefresh\] = useTransition\(\)/);
  assert.match(source, /startRefresh\(\(\) => router\.refresh\(\)\)/);
  assert.doesNotMatch(source, /startTransition\(async/);
  // A confirmed freeze or reopen shows immediately, until the refreshed data replaces it.
  assert.match(source, /confirmState\(discipline, "frozen"\)/);
  assert.match(source, /confirmState\(discipline, "open"\)/);
  assert.match(source, /confirmedStates\.result === result/);
});
