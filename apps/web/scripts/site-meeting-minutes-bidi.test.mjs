import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const dashboard = new URL("../src/app/(main)/dashboard/site/site-meeting-minutes.tsx", import.meta.url);

test("meeting minutes isolate exact identifiers and preserve authored text direction", async () => {
  const source = await readFile(dashboard, "utf8");

  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(source, /lang=\{locale\}/);
  assert.match(source, /<bdi dir="auto">\{minutes\.meetingType\}<\/bdi>/);
  assert.match(source, /<bdi dir="auto">\{minutes\.agenda\}<\/bdi>/);
  assert.match(source, /<bdi dir="auto">\{decision\}<\/bdi>/);
  assert.match(source, /<bdi dir="auto">\{action\.title\}<\/bdi>/);
  assert.match(source, /<bdi dir="ltr">\{action\.ownerAccountId\}<\/bdi>/);
  assert.match(source, /<Input\s+dir="auto"\s+value=\{meetingType\}/);
  assert.match(source, /<Textarea\s+dir="ltr"\s+value=\{attendees\}/);
  assert.match(source, /<Textarea\s+dir="ltr"\s+value=\{issuedFiles\}/);
  assert.match(source, /<Textarea\s+dir="ltr"\s+value=\{requiredSignatures\}/);
  assert.match(source, /<Textarea\s+dir="auto"\s+value=\{agenda\}/);
  assert.match(source, /<Textarea\s+dir="auto"\s+value=\{decisions\}/);
  assert.match(source, /<Textarea\s+dir="auto"\s+value=\{actions\}/);

  assert.match(source, /\/site-meeting-minutes/);
  for (const requestField of [
    "meetingMinutesRef",
    "supersedesMinutesRef",
    "meetingType",
    "meetingDate",
    "attendeeAccountIds",
    "agenda",
    "decisions",
    "actions",
    "issuedFileVersionIds",
    "requiredSignatureAccountIds",
  ]) {
    assert.match(source, new RegExp(`\\b${requestField}\\b`));
  }
  assert.match(source, /completionEvidenceFileVersionIds/);
  assert.match(source, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-GB"\)\.format\(index \+ 1\)/);
  assert.match(source, /"X-CSRF-Token": csrf\(\)/);
  assert.doesNotMatch(source, /localizedMeetingText|translateMeetingText|normalizeMeetingText/);
});
