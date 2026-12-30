import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

// Spec 350 (owner go-ahead 11 Dec 2026): the Site Assistant drafts the daily report; the engineer issues it.

test("talk through the day only fills in the report and never issues it", async () => {
  const panel = await read("src/app/(main)/dashboard/site/site-daily-report-assistant.tsx");
  const form = await read("src/app/(main)/dashboard/site/daily-progress-report-form.tsx");

  assert.doesNotMatch(panel, /type="submit"/);
  assert.doesNotMatch(panel, /daily-reports\/submit|\/revise|\/sheet/);
  assert.match(panel, /site-daily-report-assistant\/drafts/);
  assert.match(panel, /if \(!available\) return null;/);
  // Tap to start, tap again to stop; stops by itself at the 2-minute voice note limit.
  assert.match(panel, /onClick=\{\(\) => \(talkingNow\.current \? void endTalk\(\) : startTalk\(\)\)\}/);
  assert.match(panel, /MAX_VOICE_NOTE_SECONDS \* 1000/);
  // Phones end recognition after a pause: it restarts while the engineer is still talking.
  assert.match(
    panel,
    /talkingNow\.current &&\s*recognition\.current === listener &&\s*!speechBlocked\.current &&\s*restarts\.current < 30/,
  );
  // ...but a refused microphone or dead speech service never restarts in a loop.
  assert.match(panel, /"not-allowed", "service-not-allowed", "audio-capture"/);
  // The form as it stands goes with every request, so hand-typed changes are kept.
  assert.match(panel, /body\.append\("current", JSON\.stringify\(currentReport\(\)\)\)/);
  assert.match(panel, /shrinkPhoto\(photo\)/);

  // The form's own Issue button is the only way to send; the assistant is gone once a report is issued.
  assert.match(
    form,
    /\{!locked \? \(\s*<div className=\{assistantOn \? "px-6 pb-4" : undefined\}>\s*<SiteDailyReportAssistant/,
  );
  assert.match(form, /const manualHidden = assistantOn && !manualOpen && !locked;/);
  assert.match(form, /<div hidden=\{manualHidden\}/);
  assert.match(form, /onInvalidCapture=\{\(\) => setManualOpen\(true\)\}/);
  assert.match(form, /onFallback=\{\(\) => setManualOpen\(true\)\}/);
  assert.match(form, /kept\.length >= MAX_VOICE_NOTES/);
});

test("rate-library links are never chosen by the assistant", async () => {
  const form = await read("src/app/(main)/dashboard/site/daily-progress-report-form.tsx");

  assert.match(form, /filter\(\(\[key\]\) => key !== "rateItemId" && key !== "itemCode"\)/);
  assert.match(form, /rateItemId: \(activity && links\.get\(activity\)\?\.rateItemId\) \|\| null/);
});

test("the browser never holds the AI key and the draft route checks origin and CSRF", async () => {
  const route = await read("src/app/api/contracts/[contractId]/site-daily-report-assistant/drafts/route.ts");
  const server = await read("src/server/auth/site-assistant.ts");
  const panel = await read("src/app/(main)/dashboard/site/site-daily-report-assistant.tsx");

  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(route, /message\.length > 4000/);
  assert.match(route, /current\.length > 40000/);
  assert.match(server, /\/site\/daily-report-assistant\/drafts/);
  for (const source of [route, server, panel]) {
    assert.doesNotMatch(source, /ANTHROPIC_API_KEY|sk-ant-|api\.anthropic\.com/);
  }
});

test("the daily report words are in English and Arabic and say nothing is issued until Issue", async () => {
  const [, copy] = (await read("src/app/(main)/dashboard/site/site-assistant-copy.ts")).split(
    "export const dailyReportAssistantCopy",
  );

  assert.match(copy, /Nothing is issued until you press Issue\./);
  assert.match(copy, /لا يصدر شيء حتى تضغط إصدار\./);
  for (const key of ["declined", '"limit-reached"', "busy", "disabled", "other", "photo"]) {
    assert.equal(copy.split(new RegExp(`\\n\\s+${key}:`)).length - 1, 2, `${key} has EN and AR text`);
  }
});
