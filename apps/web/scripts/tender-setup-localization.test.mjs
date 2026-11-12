import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/tenders/setup/page.tsx", import.meta.url);
const workspaceFile = new URL("../src/app/(main)/dashboard/tenders/setup/tender-setup-workspace.tsx", import.meta.url);

const requiredCopy = [
  "metadataTitle",
  "metadataDescription",
  "title",
  "description",
  "accessRequired",
  "loadFailed",
  "workFields",
  "noWorkFields",
  "projectQualificationRules",
  "criteriaVersions",
  "createCriteriaVersion",
  "errors",
];

function section(source, locale) {
  const localeStart = source.indexOf(`  ${locale}: {`);
  assert.notEqual(localeStart, -1);
  const start = source.indexOf("      tenderSetup: {", localeStart);
  const end = source.indexOf("      projectList: {", start);
  assert.ok(start >= 0 && end > start, `expected ${locale} Tender setup messages`);
  return source.slice(start, end);
}

test("Tender setup screen and status copy support English and Arabic", async () => {
  const [locale, page, workspace] = await Promise.all([
    readFile(localeFile, "utf8"),
    readFile(pageFile, "utf8"),
    readFile(workspaceFile, "utf8"),
  ]);

  for (const language of ["en", "ar"]) {
    const messages = section(locale, language);
    for (const key of requiredCopy) assert.match(messages, new RegExp(`\\b${key}:`));
  }

  assert.match(page, /generateMetadata/);
  assert.match(page, /lang=\{locale\}/);
  assert.match(page, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(workspace, /lang=\{locale\}/);
  assert.match(workspace, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(workspace, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-US"\)/);
  assert.match(workspace, /<pre dir="ltr"/);
  assert.match(workspace, /<Textarea[\s\S]*?dir="ltr"/);
  assert.match(workspace, /<Input\s+id="criteria-project-id"\s+dir="ltr"/);
  assert.doesNotMatch(workspace, /setStatus\(\{ kind: "message", text: "(?:Your |The |Enter |Load |Saved\.)/);
});
