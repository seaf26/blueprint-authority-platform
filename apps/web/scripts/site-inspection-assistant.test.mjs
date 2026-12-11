import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

// Spec 301 (owner go-ahead 7 Dec 2026): Site Assistant drafts the inspection request; the engineer submits.

test("the assistant panel only fills in the form and never submits the request", async () => {
  const panel = await read("src/app/(main)/dashboard/site/site-inspection-assistant.tsx");
  const form = await read("src/app/(main)/dashboard/site/site-inspection-request-form.tsx");

  assert.match(panel, /type="button"/);
  assert.doesNotMatch(panel, /site-inspections\/submit|site-inspections\/follow-up|\/evidence/);
  // Spec 351: the same panel serves the RFI and NCR forms; the inspection request keeps its own endpoint.
  assert.match(panel, /endpoint = "site-inspection-assistant"/);
  assert.match(panel, /\$\{endpoint\}\/drafts/);
  assert.match(panel, /onDraft\(result\.draft as D, \{/);
  // Hidden unless the server says the assistant is on for this engineer.
  assert.match(panel, /if \(!available\) return null;/);
  // Photos are shrunk on the phone before upload.
  assert.match(panel, /MAX_EDGE = 1568/);

  // The form applies only choices that exist in its own option list.
  assert.match(form, /function applyAssistantDraft\(draft: SiteAssistantDraft, notes\?: SiteAssistantNotes\)/);
  assert.match(
    form,
    /candidate\.id === draft\.workItem\?\.workItemId && candidate\.discipline === draft\.workItem\?\.discipline/,
  );
  assert.match(form, /contractId && !staged && !submitted \? \(\s*<SiteInspectionAssistant/);
});

test("design C: one held button snaps the photo and listens, and the full form waits behind Fill in by hand", async () => {
  const panel = await read("src/app/(main)/dashboard/site/site-inspection-assistant.tsx");
  const form = await read("src/app/(main)/dashboard/site/site-inspection-request-form.tsx");

  // Rear camera, one hold: press snaps and listens, release sends.
  assert.match(panel, /facingMode: \{ ideal: "environment" \}/);
  assert.match(panel, /onPointerDown=/);
  assert.match(panel, /onPointerUp=\{\(\) => void endHold\(\)\}/);
  assert.match(panel, /listener\.lang = locale === "ar" \? "ar-EG" : "en-GB"/);
  // The snapped photo becomes the request's evidence photo; desktop keeps Add photo with the rear-camera hint.
  assert.match(panel, /onPhoto\(taken\)/);
  assert.match(panel, /capture="environment"/);
  // The assistant never sends: the form's own submit button is the only Send.
  assert.doesNotMatch(panel, /type="submit"/);
  // Manual form hidden only while the assistant is on; it opens on fallback, on invalid fields, or by hand.
  assert.match(form, /const manualHidden = assistantOn && !manualOpen && !staged && !submitted;/);
  assert.match(form, /<div hidden=\{manualHidden\}/);
  assert.match(form, /onFallback=\{\(\) => setManualOpen\(true\)\}/);
  assert.match(form, /onInvalidCapture=\{\(\) => setManualOpen\(true\)\}/);
  assert.match(form, /workItemKey/);
  // Owner 8 Dec 2026: browser speech only, and the held voice is kept as one of the request's voice notes.
  assert.doesNotMatch(panel, /transcri(be|ption)-api|whisper|deepgram/i);
  assert.match(panel, /startRecording\(\);/);
  assert.match(panel, /onRecording\(note, lastRecording\.current\)/);
  assert.match(form, /onRecording=\{takeAssistantRecording\}/);
  assert.match(form, /kept\.length >= MAX_VOICE_NOTES/);
});

test("the browser never holds the AI key and the draft route checks origin and CSRF", async () => {
  const route = await read("src/app/api/contracts/[contractId]/site-inspection-assistant/drafts/route.ts");
  const server = await read("src/server/auth/site-assistant.ts");
  const panel = await read("src/app/(main)/dashboard/site/site-inspection-assistant.tsx");

  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  assert.match(route, /photo\.size > 5 \* 1024 \* 1024/);
  assert.match(server, /^import "server-only";/);
  assert.match(server, /\/site\/inspection-assistant\/drafts/);
  for (const source of [route, server, panel]) {
    assert.doesNotMatch(source, /ANTHROPIC_API_KEY|sk-ant-|api\.anthropic\.com/);
  }
});

test("the panel speaks English and Arabic and says nothing is sent until the engineer presses Send", async () => {
  // The file also holds the spec 350 daily report words; this test covers the inspection request part only.
  const [copy] = (await read("src/app/(main)/dashboard/site/site-assistant-copy.ts")).split(
    "export const dailyReportAssistantCopy",
  );

  assert.match(copy, /Nothing is sent until you press Send\./);
  assert.match(copy, /لا يُرسل شيء حتى تضغط إرسال\./);
  assert.match(copy, /tap the microphone in the box/);
  for (const key of ["declined", '"limit-reached"', "busy", "disabled", "other"]) {
    assert.equal(copy.split(new RegExp(`\\n\\s+${key}:`)).length - 1, 2, `${key} has EN and AR text`);
  }
});
